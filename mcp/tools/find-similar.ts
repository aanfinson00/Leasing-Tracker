// =============================================================================
// Tool: find_similar
//
// Semantic retrieval across the corpus. Two modes:
//   1. Free-text: pass `query` (e.g. "industrial leases in Miami 60k SF").
//   2. By example: pass `parentType` + `parentId` to find rows similar
//      to an existing entity (e.g. "more comps like this one").
//
// Optional filter to restrict the corpus to specific parent_types
// (e.g. only lease_comp + sales_comp when assembling a memo's comp set).
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';
import { embed, vectorLiteral } from '../lib/embeddings.js';

const PARENT_TYPES = [
  'deal',
  'lease_comp',
  'sales_comp',
  'market_update',
  'dev_project',
  'activity',
  'scenario',
  'contact',
  'project',
] as const;

const argsSchema = z
  .object({
    query: z.string().min(1).describe('Free-text query. Mutually exclusive with parentType+parentId.').optional(),
    parentType: z.enum(PARENT_TYPES).describe('When using by-example mode, the parent_type of the seed entity.').optional(),
    parentId: z.string().uuid().describe('When using by-example mode, the uuid of the seed entity.').optional(),
    filterTypes: z.array(z.enum(PARENT_TYPES)).describe('Restrict matches to these parent_types. Default: any.').optional(),
    limit: z.number().int().min(1).max(50).describe('Max matches. Default 10, capped at 50.').optional(),
  })
  .strict()
  .refine((a) => Boolean(a.query) !== Boolean(a.parentType && a.parentId), {
    message: 'Provide either `query` (free-text) OR both `parentType` and `parentId` (by-example) — not both, not neither.',
  });

type Args = z.infer<typeof argsSchema>;

export const findSimilarTool = {
  name: 'find_similar',
  description:
    'Semantic search over the embedding corpus (deals, lease/sales comps, ' +
    'market_updates, dev_projects, activities, scenarios, contacts, projects). ' +
    'Use to find precedent: "comps similar to this prospect", "market updates ' +
    'relevant to South Florida industrial", "past deals like this one". Pass ' +
    'filterTypes to restrict (e.g. ["lease_comp"]). Requires corpus_embeddings ' +
    'to be populated — run scripts/backfill-embeddings.ts first.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();
    const limit = args.limit ?? 10;

    let queryEmbedding: unknown;
    let excludeId: string | null = null;

    if (args.query) {
      const v = await embed(args.query);
      queryEmbedding = vectorLiteral(v);
    } else {
      // by-example: pull the seed entity's stored embedding and reuse it
      // verbatim. Postgres can coerce the returned vector string back to
      // a vector(1536) on the RPC boundary.
      const { data: seed, error: seedErr } = await sb
        .from('corpus_embeddings')
        .select('embedding')
        .eq('parent_type', args.parentType!)
        .eq('parent_id', args.parentId!)
        .maybeSingle();
      if (seedErr) throw new Error(`Seed lookup failed: ${seedErr.message}`);
      if (!seed) {
        throw new Error(
          `No embedding for ${args.parentType}/${args.parentId}. ` +
          `Run scripts/backfill-embeddings.ts to populate the corpus, then retry.`
        );
      }
      queryEmbedding = seed.embedding;
      excludeId = args.parentId!;
    }

    const { data, error } = await sb.rpc('match_corpus', {
      query_embedding: queryEmbedding,
      filter_types: args.filterTypes ?? null,
      exclude_parent_id: excludeId,
      match_count: limit,
    });
    if (error) throw new Error(`match_corpus failed: ${error.message}`);
    return { count: data?.length ?? 0, matches: data ?? [] };
  },
} as const;
