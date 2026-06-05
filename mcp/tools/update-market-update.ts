// =============================================================================
// Tool: update_market_update
// Patch a single market_updates row. Metadata is shallow-merged.
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    id: z.string().uuid().describe('UUID of the market_update row.'),
    source: z.string().optional(),
    observedDate: z.string().describe('YYYY-MM-DD').optional(),
    title: z.string().optional(),
    observation: z.string().nullable().optional(),
    market: z.string().nullable().optional(),
    submarket: z.string().nullable().optional(),
    assetType: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    attachmentLink: z.string().nullable().optional(),
    tags: z.array(z.string()).optional(),
    metadata: z.record(z.string(), z.unknown()).describe('Shallow-merged into existing metadata. Pass {icHighlight: true} to flag without disturbing other keys.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

const MAP: Record<string, string> = {
  source: 'source',
  observedDate: 'observed_date',
  title: 'title',
  observation: 'observation',
  market: 'market',
  submarket: 'submarket',
  assetType: 'asset_type',
  url: 'url',
  attachmentLink: 'attachment_link',
  tags: 'tags',
};

export const updateMarketUpdateTool = {
  name: 'update_market_update',
  description:
    'Patch a market_update row. Common flows: flip icHighlight to true once a ' +
    'previously logged observation becomes relevant to an upcoming IC memo; ' +
    'append a tag; refine the title after re-reading the source.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const [camel, snake] of Object.entries(MAP)) {
      if (camel in args) patch[snake] = (args as Record<string, unknown>)[camel];
    }

    const sb = getServiceClient();

    if (args.metadata !== undefined) {
      const { data: existing, error: readErr } = await sb
        .from('market_updates')
        .select('metadata')
        .eq('id', args.id)
        .single();
      if (readErr) throw new Error(`Read existing metadata failed: ${readErr.message}`);
      patch.metadata = { ...(existing?.metadata ?? {}), ...args.metadata };
    }

    if (Object.keys(patch).length === 1) {
      throw new Error('update_market_update: no fields to update');
    }

    const { data, error } = await sb
      .from('market_updates')
      .update(patch)
      .eq('id', args.id)
      .select('*')
      .single();
    if (error) throw new Error(`update_market_update failed: ${error.message}`);
    if (!data) throw new Error(`market_update ${args.id} not found`);
    return { updated: data, patched_fields: Object.keys(patch).filter((k) => k !== 'updated_at') };
  },
} as const;
