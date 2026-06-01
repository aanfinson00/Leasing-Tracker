// =============================================================================
// Tool: expiring_leases
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    months: z.number().int().min(1).max(60).describe('Lookahead window in months (default 12).').optional(),
    project_uuid: z.string().uuid().describe('Filter to one project.').optional(),
    market: z.string().describe('Filter to one market (case-insensitive substring match on rent_roll.market).').optional(),
    include_past: z.boolean().describe('If true, also include leases that have already expired but not been re-let (lease_end < today). Default false.').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 100, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const expiringLeasesTool = {
  name: 'expiring_leases',
  description:
    'Lease expiration pipeline: rent_roll rows whose lease_end falls inside ' +
    'the next N months (default 12). Sorted ascending by lease_end so the ' +
    'nearest-term renewals surface first. Optional filters: project_uuid, ' +
    'market substring, include_past to also surface already-expired-but-not-re-let ' +
    'leases. Each row includes tenant_name, lease_end, leasable_sf, in-place rent ' +
    'PSF, and the project + building context for follow-up.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const months = args.months ?? 12;
    const limit = Math.min(args.limit ?? 100, 500);
    const sb = getServiceClient();

    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const horizon = new Date(today);
    horizon.setMonth(horizon.getMonth() + months);
    const horizonIso = horizon.toISOString().slice(0, 10);

    let q = sb
      .from('rent_roll')
      .select('*')
      .not('lease_end', 'is', null)
      .lte('lease_end', horizonIso)
      .order('lease_end', { ascending: true })
      .limit(limit);

    if (!args.include_past) q = q.gte('lease_end', todayIso);
    if (args.project_uuid) q = q.eq('project_uuid', args.project_uuid);
    if (args.market) q = q.ilike('market', `%${args.market}%`);

    const { data, error } = await q;
    if (error) throw new Error(`expiring_leases failed: ${error.message}`);

    return {
      count: data?.length ?? 0,
      window_months: months,
      from_date: args.include_past ? null : todayIso,
      to_date: horizonIso,
      leases: data ?? [],
    };
  },
} as const;
