// =============================================================================
// Tool: find_comparable_leases
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    deal_id: z.string().describe('UUID of the deal to find comps for.'),
    limit: z.number().int().min(1).max(200).describe('Max comps. Default 50, cap 200.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const findComparableLeasesTool = {
  name: 'find_comparable_leases',
  description:
    'Pull lease comps relevant to a specific deal. Filters to comps in the ' +
    'same market as the deal. Returns the full set unranked — Claude applies ' +
    'judgment on which comps actually compare (per your direction; ranking ' +
    'criteria vary by query). Use list_lease_comps when you want all comps; ' +
    'this is the deal-scoped shortcut.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 50, 200);
    const sb = getServiceClient();

    const { data: deal, error: dErr } = await sb
      .from('deals')
      .select('id, deal_name, market, project_uuid')
      .eq('id', args.deal_id)
      .maybeSingle();
    if (dErr) throw new Error(`find_comparable_leases deal lookup failed: ${dErr.message}`);
    if (!deal) throw new Error(`Deal ${args.deal_id} not found`);

    // The deal table doesn't have a `market` column directly; pull it via the
    // project if we have project_uuid. Fall back to rent_roll for the deal.
    type Deal = { id: string; deal_name: string; market: string | null; project_uuid: string | null };
    const d = deal as Deal;
    let market: string | null = d.market;
    if (!market && d.project_uuid) {
      const { data: p } = await sb
        .from('projects')
        .select('market')
        .eq('id', d.project_uuid)
        .maybeSingle();
      market = (p as { market: string | null } | null)?.market ?? null;
    }

    let q = sb
      .from('lease_comps')
      .select('*')
      .order('signed_date', { ascending: false })
      .limit(limit);
    if (market) q = q.ilike('market', market);

    const { data, error } = await q;
    if (error) throw new Error(`find_comparable_leases failed: ${error.message}`);
    return {
      count: data?.length ?? 0,
      deal: { id: d.id, name: d.deal_name, market },
      comps: data ?? [],
    };
  },
} as const;
