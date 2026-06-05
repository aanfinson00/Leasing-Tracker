// =============================================================================
// Tool: portfolio_cross_cut
//
// Group-and-aggregate over one of four core entities (rent_roll,
// lease_comp, sales_comp, deal). Aggregation happens client-side after
// a filtered fetch — keeps the surface small and avoids adding more
// RPC functions for every cross-cut variant.
//
// Use to answer: "rent roll exposure by submarket × asset_type",
// "average market rent PSF by asset_type in South Florida",
// "deal pipeline by status / weighted by probability", etc.
// =============================================================================

import { z } from 'zod';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

// Allowed group-by columns per entity. Restricted set keeps the tool
// predictable and prevents arbitrary column access.
const GROUP_COLUMNS: Record<string, string[]> = {
  rent_roll: ['market', 'submarket', 'building_id', 'occupied'],
  lease_comp: ['market', 'property_type', 'building_type', 'tenant_industry', 'transaction_type', 'rent_type'],
  sales_comp: ['market', 'property_type', 'building_type'],
  deal: ['status', 'priority', 'transaction', 'building'],
};

const argsSchema = z
  .object({
    entity: z.enum(['rent_roll', 'lease_comp', 'sales_comp', 'deal']).describe('Which corpus to slice.'),
    groupBy: z.array(z.string()).min(1).max(3).describe('Columns to group by. Allowed values depend on entity (see GROUP_COLUMNS).'),
    market: z.string().describe('Filter to a market (substring).').optional(),
    submarket: z.string().describe('Filter to a submarket (substring).').optional(),
    assetType: z.string().describe('Filter to a property_type / building_type / asset_type substring.').optional(),
    limitPerGroup: z.number().int().min(0).max(20).describe('Include this many sample rows per group (default 0 = aggregates only).').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

interface Row { [k: string]: unknown }

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function weightedAvg(values: Array<{ value: number | null; weight: number | null }>): number | null {
  let num = 0;
  let den = 0;
  for (const { value, weight } of values) {
    if (value == null || weight == null) continue;
    num += value * weight;
    den += weight;
  }
  return den > 0 ? num / den : null;
}

function simpleAvg(values: Array<number | null>): number | null {
  const xs = values.filter((x): x is number => x != null);
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function sum(values: Array<number | null>): number {
  return values.reduce<number>((a, b) => a + (b ?? 0), 0);
}

// Per-entity aggregation strategy. Returns the metrics block for one group.
function aggregate(entity: string, rows: Row[]): Record<string, unknown> {
  switch (entity) {
    case 'rent_roll': {
      const sfList = rows.map((r) => num(r.leasable_sf));
      const occupied = rows.filter((r) => r.occupied === true).length;
      const occupiedSf = sum(rows.filter((r) => r.occupied === true).map((r) => num(r.leasable_sf)));
      const totalSf = sum(sfList);
      const wRent = weightedAvg(
        rows.filter((r) => r.occupied === true).map((r) => ({
          value: num(r.starting_annual_rent_psf),
          weight: num(r.leasable_sf),
        }))
      );
      return {
        count: rows.length,
        occupied,
        vacant: rows.length - occupied,
        total_sf: totalSf,
        occupied_sf: occupiedSf,
        vacancy_pct: totalSf > 0 ? 1 - occupiedSf / totalSf : null,
        weighted_rent_psf: wRent,
      };
    }
    case 'lease_comp': {
      return {
        count: rows.length,
        avg_base_rent_psf: simpleAvg(rows.map((r) => num(r.base_rent_psf))),
        avg_effective_rent_psf: simpleAvg(rows.map((r) => num(r.effective_rent_psf))),
        avg_term_months: simpleAvg(rows.map((r) => num(r.term_months))),
        avg_ti_psf: simpleAvg(rows.map((r) => num(r.ti_psf))),
        avg_free_rent_months: simpleAvg(rows.map((r) => num(r.free_rent_months))),
        total_lease_sf: sum(rows.map((r) => num(r.lease_sf))),
      };
    }
    case 'sales_comp': {
      return {
        count: rows.length,
        avg_price_psf: simpleAvg(rows.map((r) => num(r.price_psf))),
        avg_cap_rate: simpleAvg(rows.map((r) => num(r.cap_rate))),
        total_building_sf: sum(rows.map((r) => num(r.building_sf))),
        avg_year_built: simpleAvg(rows.map((r) => num(r.year_built))),
      };
    }
    case 'deal': {
      const probWeightedSf = weightedAvg(
        rows.map((r) => ({
          value: num(r.max_sf) ?? num(r.min_sf),
          weight: num(r.probability_pct),
        }))
      );
      return {
        count: rows.length,
        sum_min_sf: sum(rows.map((r) => num(r.min_sf))),
        sum_max_sf: sum(rows.map((r) => num(r.max_sf))),
        avg_probability_pct: simpleAvg(rows.map((r) => num(r.probability_pct))),
        weighted_target_sf_by_probability: probWeightedSf,
      };
    }
    default:
      return { count: rows.length };
  }
}

export const portfolioCrossCutTool = {
  name: 'portfolio_cross_cut',
  description:
    'Group-and-aggregate one of: rent_roll, lease_comp, sales_comp, deal. ' +
    'Pass groupBy columns (1-3) + optional market/submarket/assetType filters. ' +
    'Returns aggregate metrics per group. Use for portfolio exposure cuts ' +
    '("rent roll by submarket × asset_type"), market sizing ("comp rents by ' +
    'asset_type"), pipeline rollups ("deals weighted by probability").',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const allowed = GROUP_COLUMNS[args.entity];
    const invalid = args.groupBy.filter((g) => !allowed.includes(g));
    if (invalid.length > 0) {
      throw new Error(
        `Invalid groupBy column(s) for ${args.entity}: ${invalid.join(', ')}. ` +
        `Allowed: ${allowed.join(', ')}`
      );
    }

    const sb = getServiceClient();
    const tableMap: Record<string, string> = {
      rent_roll: 'rent_roll',
      lease_comp: 'lease_comps',
      sales_comp: 'sales_comps',
      deal: 'deals',
    };
    const table = tableMap[args.entity];

    let q = sb.from(table).select('*');
    if (args.market) q = q.ilike('market', `%${args.market}%`);
    if (args.submarket) q = q.ilike('submarket', `%${args.submarket}%`);
    if (args.assetType) {
      // Different tables use different asset columns. We OR across them
      // so the user doesn't need to remember.
      const candidates = ['property_type', 'building_type', 'asset_type'];
      const ors = candidates.map((c) => `${c}.ilike.%${args.assetType}%`).join(',');
      q = q.or(ors);
    }

    const { data, error } = await q;
    if (error) throw new Error(`portfolio_cross_cut fetch failed: ${error.message}`);
    const rows = (data ?? []) as Row[];

    // Group by composite key.
    const groups = new Map<string, { key: Record<string, unknown>; rows: Row[] }>();
    for (const r of rows) {
      const key: Record<string, unknown> = {};
      for (const g of args.groupBy) key[g] = (r as Row)[g] ?? null;
      const id = JSON.stringify(key);
      const existing = groups.get(id);
      if (existing) existing.rows.push(r);
      else groups.set(id, { key, rows: [r] });
    }

    const limitPer = args.limitPerGroup ?? 0;
    const result = Array.from(groups.values())
      .map((g) => ({
        key: g.key,
        metrics: aggregate(args.entity, g.rows),
        sample_rows: limitPer > 0 ? g.rows.slice(0, limitPer) : undefined,
      }))
      .sort((a, b) => {
        // Default sort by count descending.
        const ca = (a.metrics.count as number) ?? 0;
        const cb = (b.metrics.count as number) ?? 0;
        return cb - ca;
      });

    return {
      entity: args.entity,
      group_by: args.groupBy,
      group_count: result.length,
      row_count: rows.length,
      groups: result,
    };
  },
} as const;
