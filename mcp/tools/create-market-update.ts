// =============================================================================
// Tool: create_market_update
// Log a discrete external observation (rate move, tenant news, report
// highlight, internal pulse note). Pass icHighlight=true to flag it
// as memo-worthy at ingestion time so the IC drafter can find it later.
// =============================================================================

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    source: z.string().min(1).describe('Where the observation came from (e.g. "CBRE Q1 2026 Industrial", "WSJ", "Broker call · J. Smith").'),
    observedDate: z.string().describe('YYYY-MM-DD. When the observation applies (report date or rate move date).'),
    title: z.string().min(1).describe('Short headline (e.g. "Industrial cap rates +25bps Q1 2026").'),
    observation: z.string().describe('Optional longer narrative. Keep it factual — interpretation lives in IC memo prose.').optional(),
    market: z.string().describe('Top-level market (e.g. "Miami", "South Florida").').optional(),
    submarket: z.string().describe('Submarket (e.g. "Doral", "Hialeah").').optional(),
    assetType: z.string().describe('Asset type (e.g. "Industrial NN", "Office", "Retail").').optional(),
    url: z.string().describe('Source URL.').optional(),
    attachmentLink: z.string().describe('Optional SharePoint URL for source PDF / image.').optional(),
    tags: z.array(z.string()).describe('Free-form keyword tags for cross-cutting (e.g. ["cap-rate", "warehouse", "tenant-credit"]).').optional(),
    icHighlight: z.boolean().describe('If true, flag this row as memo-worthy at ingestion. Stored as metadata.icHighlight.').optional(),
    icNote: z.string().describe('Why this matters for IC. Stored as metadata.icNote.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

export const createMarketUpdateTool = {
  name: 'create_market_update',
  description:
    'Log a single market observation. Use when ingesting a broker report, ' +
    'noting a cap-rate move, capturing a tenant credit event, or recording an ' +
    'internal pulse note. One row = one discrete fact. Multiple highlights from ' +
    'one report = multiple rows. Pass icHighlight=true + icNote to flag the ' +
    'observation as memo-worthy at ingestion.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();

    const metadata: Record<string, unknown> = {};
    if (args.icHighlight !== undefined) metadata.icHighlight = args.icHighlight;
    if (args.icNote !== undefined) metadata.icNote = args.icNote;

    const row = {
      id: randomUUID(),
      source: args.source,
      observed_date: args.observedDate,
      title: args.title,
      observation: args.observation ?? null,
      market: args.market ?? null,
      submarket: args.submarket ?? null,
      asset_type: args.assetType ?? null,
      url: args.url ?? null,
      attachment_link: args.attachmentLink ?? null,
      tags: args.tags ?? [],
      metadata,
    };

    const { data, error } = await sb.from('market_updates').insert(row).select('*').single();
    if (error) throw new Error(`create_market_update failed: ${error.message}`);
    return { ok: true, market_update: data };
  },
} as const;
