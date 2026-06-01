// =============================================================================
// Tool: vacant_spaces
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    project_uuid: z.string().uuid().describe('Filter to spaces inside one project (joins via buildings).').optional(),
    market: z.string().describe('Filter to spaces whose parent project sits in this market (case-insensitive).').optional(),
    min_sf: z.number().min(0).describe('Min area_sf.').optional(),
    max_sf: z.number().min(0).describe('Max area_sf.').optional(),
    only_leasable: z.boolean().describe('If true, exclude un-split parent spaces (default true).').optional(),
    limit: z.number().int().min(1).max(500).describe('Max rows. Default 100, cap 500.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

interface SpaceRow {
  id: string;
  building_uuid: string;
  parent_space_uuid: string | null;
  occupied: boolean;
  area_sf: number | string | null;
  [k: string]: unknown;
}

export const vacantSpacesTool = {
  name: 'vacant_spaces',
  description:
    'List leasable spaces marked vacant (spaces.occupied=false). Optional ' +
    'filters: project_uuid, market (joined via buildings → projects), min_sf, ' +
    'max_sf, only_leasable. Returns each space with its building name and ' +
    'project name/code for context. Drives the "what do I have to lease?" ' +
    'daily question.',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const limit = Math.min(args.limit ?? 100, 500);
    const onlyLeasable = args.only_leasable ?? true;
    const sb = getServiceClient();

    // 1. If filtering by project_uuid or market, resolve to a list of
    //    building uuids first (spaces don't store project_uuid directly).
    let buildingFilter: string[] | null = null;
    if (args.project_uuid || args.market) {
      let bQ = sb.from('buildings').select('id, project_uuid');
      if (args.project_uuid) bQ = bQ.eq('project_uuid', args.project_uuid);
      if (args.market) {
        const { data: ps, error: pErr } = await sb
          .from('projects')
          .select('id')
          .ilike('market', args.market);
        if (pErr) throw new Error(`vacant_spaces project market lookup failed: ${pErr.message}`);
        const ids = (ps ?? []).map((p) => (p as { id: string }).id);
        if (ids.length === 0) return { count: 0, spaces: [] };
        bQ = bQ.in('project_uuid', ids);
      }
      const { data: bs, error: bErr } = await bQ;
      if (bErr) throw new Error(`vacant_spaces buildings lookup failed: ${bErr.message}`);
      buildingFilter = (bs ?? []).map((b) => (b as { id: string }).id);
      if (buildingFilter.length === 0) return { count: 0, spaces: [] };
    }

    // 2. Pull spaces (vacant only).
    let q = sb
      .from('spaces')
      .select('*')
      .eq('occupied', false)
      .order('bay_index', { ascending: true, nullsFirst: false })
      .order('code', { ascending: true })
      .limit(limit);
    if (buildingFilter) q = q.in('building_uuid', buildingFilter);
    if (args.min_sf != null) q = q.gte('area_sf', args.min_sf);
    if (args.max_sf != null) q = q.lte('area_sf', args.max_sf);

    const { data, error } = await q;
    if (error) throw new Error(`vacant_spaces failed: ${error.message}`);
    let rows = (data ?? []) as SpaceRow[];

    // 3. Hide un-split parents whose children are present (children
    //    supersede them as leasable units).
    if (onlyLeasable && rows.length > 0) {
      const parentIdsWithChildren = new Set(
        rows.filter((r) => r.parent_space_uuid).map((r) => r.parent_space_uuid as string)
      );
      rows = rows.filter((r) => !parentIdsWithChildren.has(r.id));
    }

    // 4. Enrich with building + project context (single round-trip).
    if (rows.length === 0) return { count: 0, spaces: [] };
    const buildingIds = Array.from(new Set(rows.map((r) => r.building_uuid)));
    const { data: bldgs } = await sb
      .from('buildings')
      .select('id, name, building_ordinal, project_uuid, project_id')
      .in('id', buildingIds);
    const buildingsById = new Map((bldgs ?? []).map((b) => [(b as { id: string }).id, b]));
    const projectUuids = Array.from(
      new Set((bldgs ?? []).map((b) => (b as { project_uuid: string | null }).project_uuid).filter(Boolean) as string[])
    );
    const { data: projs } = projectUuids.length > 0
      ? await sb.from('projects').select('id, project_code, name, market').in('id', projectUuids)
      : { data: [] };
    const projectsById = new Map((projs ?? []).map((p) => [(p as { id: string }).id, p]));

    const enriched = rows.map((r) => {
      const b = buildingsById.get(r.building_uuid) as undefined | {
        id: string; name: string; building_ordinal: number | null;
        project_uuid: string | null; project_id: string;
      };
      const p = b?.project_uuid ? projectsById.get(b.project_uuid) as undefined | {
        project_code: string; name: string; market: string | null;
      } : null;
      return {
        ...r,
        _building_name: b?.name ?? null,
        _building_ordinal: b?.building_ordinal ?? null,
        _project_code: p?.project_code ?? b?.project_id ?? null,
        _project_name: p?.name ?? null,
        _market: p?.market ?? null,
      };
    });

    return { count: enriched.length, spaces: enriched };
  },
} as const;
