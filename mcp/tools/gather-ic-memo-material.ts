// =============================================================================
// Tool: gather_ic_memo_material
//
// Given a projectId, assemble every signal a draft IC memo will want:
// project metadata, deals, scenarios, comps in market/asset, memo-flagged
// market_updates, semantically similar past deals + market context.
//
// This tool ONLY gathers — drafting prose is the skill's job. The output
// is a structured envelope keyed by memo section (exec_summary,
// project_overview, market_context, comparable_set, underwriting_snapshot,
// risk_factors, recommendation) plus raw material the skill can mine.
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';
import { embed, vectorLiteral } from '../lib/embeddings.js';

const argsSchema = z
  .object({
    projectId: z.string().uuid().describe('UUID of the project (projects.id). Use list_projects to find it.'),
    assetTypeHint: z.string().describe('Override the asset type used to filter comps + market_updates (e.g. "Industrial NN"). If omitted, inferred from buildings under the project.').optional(),
    compLimit: z.number().int().min(1).max(50).describe('Max comps to return per type. Default 10.').optional(),
    similarDealLimit: z.number().int().min(1).max(20).describe('Max semantically similar past deals. Default 5.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

interface Row {
  [k: string]: unknown;
}

export const gatherIcMemoMaterialTool = {
  name: 'gather_ic_memo_material',
  description:
    'Pull every signal a draft IC memo will want for a given project: ' +
    'project metadata, child buildings, deals + scenarios, current rent roll, ' +
    'comps in market/asset, memo-flagged market_updates, and semantically ' +
    'similar past deals. Returns a structured envelope grouped by memo section. ' +
    'Use as the data step before the draft-ic-memo skill composes prose.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();
    const compLimit = args.compLimit ?? 10;
    const similarLimit = args.similarDealLimit ?? 5;

    // ── 1. Project ────────────────────────────────────────────────
    const { data: project, error: projErr } = await sb
      .from('projects')
      .select('*')
      .eq('id', args.projectId)
      .maybeSingle();
    if (projErr) throw new Error(`Project lookup failed: ${projErr.message}`);
    if (!project) throw new Error(`No project with id "${args.projectId}".`);
    const proj = project as Row;

    // ── 2. Child buildings ────────────────────────────────────────
    const { data: buildings, error: bErr } = await sb
      .from('buildings')
      .select('*')
      .eq('project_uuid', args.projectId);
    if (bErr) throw new Error(`Buildings lookup failed: ${bErr.message}`);
    const blds = (buildings ?? []) as Row[];

    // Infer asset_type from first building if not provided.
    const assetType =
      args.assetTypeHint
      ?? (blds[0]?.building_type as string | undefined)
      ?? (blds[0]?.property_type as string | undefined)
      ?? null;

    // ── 3. Deals tied to the project ──────────────────────────────
    const { data: deals } = await sb
      .from('deals')
      .select('*')
      .eq('project_uuid', args.projectId);
    const dealRows = (deals ?? []) as Row[];
    const dealIds = dealRows.map((d) => d.id as string);

    // ── 4. Scenarios for those deals ──────────────────────────────
    let scenarios: Row[] = [];
    if (dealIds.length > 0) {
      const { data: sc } = await sb
        .from('scenarios')
        .select('*')
        .in('deal_id', dealIds);
      scenarios = (sc ?? []) as Row[];
    }

    // ── 5. Rent roll for the project ─────────────────────────────
    const { data: rentRoll } = await sb
      .from('rent_roll')
      .select('*')
      .eq('project_uuid', args.projectId);
    const rrRows = (rentRoll ?? []) as Row[];

    // ── 6. Activities tied to project or its deals ───────────────
    const { data: activities } = await sb
      .from('activities')
      .select('*')
      .or(
        [
          `and(parent_type.eq.project,parent_id.eq.${args.projectId})`,
          dealIds.length > 0
            ? `and(parent_type.eq.deal,parent_id.in.(${dealIds.join(',')}))`
            : null,
        ]
          .filter(Boolean)
          .join(',')
      )
      .order('date', { ascending: false })
      .limit(50);
    const actRows = (activities ?? []) as Row[];

    // ── 7. Lease + Sales comps in the same market / asset ────────
    const market = (proj.market ?? proj.submarket ?? null) as string | null;
    let leaseComps: Row[] = [];
    let salesComps: Row[] = [];
    if (market) {
      let lq = sb.from('lease_comps').select('*').ilike('market', `%${market}%`).order('signed_date', { ascending: false, nullsFirst: false }).limit(compLimit);
      if (assetType) lq = lq.ilike('property_type', `%${assetType}%`);
      const { data: lc } = await lq;
      leaseComps = (lc ?? []) as Row[];

      let sq = sb.from('sales_comps').select('*').ilike('market', `%${market}%`).order('sale_date', { ascending: false, nullsFirst: false }).limit(compLimit);
      if (assetType) sq = sq.ilike('property_type', `%${assetType}%`);
      const { data: sc } = await sq;
      salesComps = (sc ?? []) as Row[];
    }

    // ── 8. Memo-flagged market updates in scope ──────────────────
    let mu = sb
      .from('market_updates')
      .select('*')
      .eq('metadata->>icHighlight', 'true')
      .order('observed_date', { ascending: false, nullsFirst: false })
      .limit(20);
    if (market) mu = mu.ilike('market', `%${market}%`);
    if (assetType) mu = mu.ilike('asset_type', `%${assetType}%`);
    const { data: mUpdates } = await mu;
    const marketUpdates = (mUpdates ?? []) as Row[];

    // ── 9. Semantically similar past deals ───────────────────────
    let similarDeals: unknown[] = [];
    try {
      const seed = [
        proj.name as string,
        proj.market as string | null,
        proj.submarket as string | null,
        assetType,
        ...dealRows.map((d) => `${d.deal_name ?? ''} ${d.prospect_tenant ?? ''}`.trim()),
      ]
        .filter(Boolean)
        .join(' · ');
      if (seed) {
        const v = await embed(seed);
        const { data: matches, error: mErr } = await sb.rpc('match_corpus', {
          query_embedding: vectorLiteral(v),
          filter_types: ['deal'],
          exclude_parent_id: null,
          match_count: similarLimit,
        });
        if (!mErr) similarDeals = matches ?? [];
      }
    } catch (err) {
      // Embedding is best-effort — if env isn't configured, return material
      // without semantic recall rather than failing the whole gather call.
      console.warn('find_similar (deals) skipped:', (err as Error).message);
    }

    // ── 10. Envelope grouped by intended memo section ───────────
    return {
      project: proj,
      sections: {
        exec_summary: {
          project_name: proj.name,
          deal_count: dealRows.length,
          building_count: blds.length,
          active_tenant_count: rrRows.filter((r) => r.occupied === true).length,
          inferred_asset_type: assetType,
        },
        project_overview: {
          project: proj,
          buildings: blds,
          rent_roll: rrRows,
        },
        market_context: {
          market,
          asset_type: assetType,
          memo_flagged_updates: marketUpdates,
        },
        comparable_set: {
          lease_comps: leaseComps,
          sales_comps: salesComps,
        },
        underwriting_snapshot: {
          deals: dealRows,
          scenarios,
        },
        risk_factors: {
          // Pulled from a few signals the drafter can summarise:
          activities_recent: actRows.slice(0, 10),
          stalled_pending_items: [], // intentionally empty — extend later
        },
        recommendation: {
          // Drafter composes from the rest. Hint at signal strength here.
          similar_past_deals: similarDeals,
        },
      },
    };
  },
} as const;
