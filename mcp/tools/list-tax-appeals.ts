// =============================================================================
// Tool: list_tax_appeals
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    status: z.string().describe('Filter by status (Considering / Filed / Under Review / Hearing Scheduled / Settled / Withdrawn / Lost).').optional(),
    tax_year: z.number().int().describe('Filter by tax year.').optional(),
    jurisdiction: z.string().describe('Filter by jurisdiction substring.').optional(),
    open_only: z.boolean().describe('If true (default), include only Considering / Filed / Under Review / Hearing Scheduled.').optional(),
    hearing_within_days: z.number().int().min(0).max(365).describe('Show appeals with hearing_date in next N days.').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 100, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const OPEN_STATUSES = ['Considering', 'Filed', 'Under Review', 'Hearing Scheduled'];

export const listTaxAppealsTool = {
  name: 'list_tax_appeals',
  description:
    'List property tax appeals. Default filter open_only=true (Considering / ' +
    'Filed / Under Review / Hearing Scheduled). Optional filters: status, ' +
    'tax_year, jurisdiction, hearing_within_days. Returns full row including ' +
    'valuation triangle (assessed / proposed / market) and consultant terms.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 100, 500);
    const openOnly = args.open_only ?? true;
    const sb = getServiceClient();
    let q = sb
      .from('property_tax_appeals')
      .select('*')
      .order('hearing_date', { ascending: true, nullsFirst: false })
      .limit(limit);

    if (args.status) q = q.eq('status', args.status);
    else if (openOnly) q = q.in('status', OPEN_STATUSES);
    if (args.tax_year != null) q = q.eq('tax_year', args.tax_year);
    if (args.jurisdiction) q = q.ilike('jurisdiction', `%${args.jurisdiction}%`);
    if (args.hearing_within_days != null) {
      const horizon = new Date();
      horizon.setDate(horizon.getDate() + args.hearing_within_days);
      q = q.lte('hearing_date', horizon.toISOString().slice(0, 10));
    }

    const { data, error } = await q;
    if (error) throw new Error(`list_tax_appeals failed: ${error.message}`);
    return { count: data?.length ?? 0, appeals: data ?? [] };
  },
} as const;
