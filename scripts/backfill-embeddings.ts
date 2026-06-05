// =============================================================================
// scripts/backfill-embeddings.ts
//
// Sweeps every embeddable entity, assembles its corpus document, embeds
// in batches, and upserts into public.corpus_embeddings.
//
// Run:    npx tsx scripts/backfill-embeddings.ts
// Filter: npx tsx scripts/backfill-embeddings.ts deal lease_comp
//         (positional args = parent_types to refresh; default = all)
//
// Env:    SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + OPENAI_API_KEY
//
// Safe to re-run. Documents that haven't changed are still re-embedded —
// a smarter diff (skip when document_text unchanged) is a future
// enhancement; today, idempotency matters more than minimizing API calls.
// =============================================================================

import { createClient } from '@supabase/supabase-js';
import { embedBatch, vectorLiteral } from '../mcp/lib/embeddings.js';
import { ASSEMBLERS, SOURCE_TABLES } from '../mcp/lib/corpus.js';

const BATCH = 64;

function getClient() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

async function backfillType(sb: ReturnType<typeof getClient>, parentType: string) {
  const table = SOURCE_TABLES[parentType];
  const assemble = ASSEMBLERS[parentType];
  if (!table || !assemble) {
    console.warn(`  · unknown parent_type: ${parentType}, skipping`);
    return { embedded: 0, skipped: 0 };
  }

  const { data, error } = await sb.from(table).select('*');
  if (error) throw new Error(`fetch ${table}: ${error.message}`);
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  if (rows.length === 0) {
    console.log(`  · ${parentType}: 0 rows`);
    return { embedded: 0, skipped: 0 };
  }

  let embedded = 0;
  let skipped = 0;

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const items = batch
      .map((r) => ({ id: r.id as string, doc: assemble(r) }))
      .filter((x) => {
        if (!x.id) {
          skipped++;
          return false;
        }
        if (!x.doc || x.doc.trim().length === 0) {
          skipped++;
          return false;
        }
        return true;
      });
    if (items.length === 0) continue;

    const vectors = await embedBatch(items.map((x) => x.doc));

    const upserts = items.map((x, j) => ({
      parent_type: parentType,
      parent_id: x.id,
      document_text: x.doc,
      embedding: vectorLiteral(vectors[j]),
      refreshed_at: new Date().toISOString(),
    }));

    const { error: upErr } = await sb
      .from('corpus_embeddings')
      .upsert(upserts, { onConflict: 'parent_type,parent_id' });
    if (upErr) throw new Error(`upsert ${parentType}: ${upErr.message}`);

    embedded += items.length;
    process.stdout.write(`\r  · ${parentType}: ${embedded}/${rows.length}`);
  }
  process.stdout.write('\n');
  return { embedded, skipped };
}

async function main() {
  const args = process.argv.slice(2);
  const types = args.length > 0 ? args : Object.keys(ASSEMBLERS);

  const sb = getClient();
  console.log(`Backfilling embeddings for: ${types.join(', ')}`);
  const started = Date.now();
  let totalEmbedded = 0;
  let totalSkipped = 0;

  for (const t of types) {
    const { embedded, skipped } = await backfillType(sb, t);
    totalEmbedded += embedded;
    totalSkipped += skipped;
  }

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\nDone. Embedded ${totalEmbedded} rows (${totalSkipped} skipped) in ${secs}s.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
