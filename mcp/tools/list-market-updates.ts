// =============================================================================
// Tool: list_market_updates
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    market: z.string().describe('Filter to a market (substring match, case-insensitive).').optional(),
    submarket: z.string().describe('Filter to a submarket (substring match).').optional(),
    assetType: z.string().describe('Filter to an asset type (substring match).').optional(),
    source: z.string().describe('Filter by source (substring match).').optional(),
    observedAfter: z.string().describe('YYYY-MM-DD. Only observations on/after.').optional(),
    icHighlightOnly: z.boolean().describe('If true, return only rows tagged metadata.icHighlight=true (memo-worthy).').optional(),
    limit: z.number().int().min(1).max(200).describe('Max rows. Defaults to 50, capped at 200.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const listMarketUpdatesTool = {
  name: 'list_market_updates',
  description:
    'List market observations (cap-rate moves, tenant news, broker reports, ' +
    'internal pulse notes). Use when assembling market context for an IC memo, ' +
    'briefing a deal review, or sanity-checking what we recently logged about a ' +
    'submarket. Ordered by observed_date descending. Pass icHighlightOnly=true to ' +
    'pull just the memo-flagged items.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();
    const limit = args.limit ?? 50;

    let q = sb.from('market_updates').select('*').order('observed_date', { ascending: false, nullsFirst: false }).limit(limit);

    if (args.market) q = q.ilike('market', `%${args.market}%`);
    if (args.submarket) q = q.ilike('submarket', `%${args.submarket}%`);
    if (args.assetType) q = q.ilike('asset_type', `%${args.assetType}%`);
    if (args.source) q = q.ilike('source', `%${args.source}%`);
    if (args.observedAfter) q = q.gte('observed_date', args.observedAfter);
    if (args.icHighlightOnly) q = q.eq('metadata->>icHighlight', 'true');

    const { data, error } = await q;
    if (error) throw new Error(`list_market_updates failed: ${error.message}`);
    return { count: data?.length ?? 0, market_updates: data ?? [] };
  },
} as const;
