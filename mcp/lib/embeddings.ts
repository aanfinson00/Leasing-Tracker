// =============================================================================
// Embedding provider abstraction.
//
// Default: OpenAI text-embedding-3-small (1536 dim — matches the
// vector(1536) declared in 20260604130000_add_corpus_embeddings.sql).
//
// To swap providers, set EMBEDDING_PROVIDER + EMBEDDING_MODEL env vars
// AND update the pgvector column dimension in a follow-up migration.
// Voyage / Cohere can be added by extending the provider switch.
//
// Required env: OPENAI_API_KEY (or whichever provider's key matches
// EMBEDDING_PROVIDER).
// =============================================================================

type Provider = 'openai';

const PROVIDER: Provider = (process.env.EMBEDDING_PROVIDER as Provider) || 'openai';
const MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const EXPECTED_DIM = Number(process.env.EMBEDDING_DIM ?? 1536);

interface OpenAIEmbeddingResponse {
  data: Array<{ embedding: number[]; index: number }>;
  model: string;
  usage: { prompt_tokens: number; total_tokens: number };
}

async function embedOpenAIBatch(texts: string[]): Promise<number[][]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, input: texts }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenAI embeddings ${res.status}: ${body.slice(0, 400)}`);
  }
  const json = (await res.json()) as OpenAIEmbeddingResponse;
  // Order is guaranteed by index — but the API returns them sorted; we
  // re-sort defensively in case that changes.
  const sorted = [...json.data].sort((a, b) => a.index - b.index);
  const vectors = sorted.map((d) => d.embedding);
  for (const v of vectors) {
    if (v.length !== EXPECTED_DIM) {
      throw new Error(`Embedding dimension mismatch: got ${v.length}, expected ${EXPECTED_DIM}. Update the vector(<dim>) in corpus_embeddings.`);
    }
  }
  return vectors;
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  // Clip individual inputs — OpenAI's 8191-token limit per input. We
  // approximate with a char budget; the embedder is happy as long as it
  // doesn't exceed the limit.
  const clipped = texts.map((t) => t.length > 24_000 ? t.slice(0, 24_000) : t);
  if (PROVIDER === 'openai') return embedOpenAIBatch(clipped);
  throw new Error(`Unsupported EMBEDDING_PROVIDER: ${PROVIDER}`);
}

export async function embed(text: string): Promise<number[]> {
  const [v] = await embedBatch([text]);
  return v;
}

// Convenience for pgvector: convert a JS number[] to Postgres array literal.
// pgvector accepts both `[1,2,3]` and `[1, 2, 3]` text formats on insert.
export function vectorLiteral(v: number[]): string {
  return `[${v.join(',')}]`;
}
