// =============================================================================
// Tool: list_scenarios
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    deal_id: z.string().describe('Filter to scenarios attached to one deal. Omit for all scenarios.').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 100, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const listScenariosTool = {
  name: 'list_scenarios',
  description:
    'List UW scenarios (Lease Calculator inputs + results) saved against deals. ' +
    'Optionally filter by deal_id. Each row carries the full inputs/globals JSON ' +
    'blob and the cached results — Claude can read what was underwritten without ' +
    'opening the Lease Calc UI.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 100, 500);
    const sb = getServiceClient();
    let q = sb
      .from('scenarios')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (args.deal_id) q = q.eq('deal_id', args.deal_id);
    const { data, error } = await q;
    if (error) throw new Error(`list_scenarios failed: ${error.message}`);
    return { count: data?.length ?? 0, scenarios: data ?? [] };
  },
} as const;
