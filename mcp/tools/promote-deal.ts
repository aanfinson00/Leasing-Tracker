// =============================================================================
// Tool: promote_deal
// =============================================================================

import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getServiceClient } from '../db.js';
import type { AuthedToken } from '../auth.js';
import { toMcpInputSchema } from '../lib/zod-input.js';

const argsSchema = z
  .object({
    deal_id: z.string().uuid().describe('UUID of the deal to promote.'),
    skip_onboarding: z.boolean().describe('If true, do not auto-create the onboarding checklist.').optional(),
  })
  .strict();

type Args = z.infer<typeof argsSchema>;

interface DealRow {
  id: string;
  deal_name: string;
  deal_id: string | null;
  space_id: string | null;
  building: string | null;
  project_uuid: string | null;
  target_space_uuid: string | null;
  prospect_tenant: string | null;
  min_sf: number | null;
  max_sf: number | null;
  target_rent: number | string | null;
  proposed_term_months: number | null;
  free_rent_months: number | null;
  ti_per_sf: number | string | null;
  ti_note: string | null;
  expected_start: string | null;
  current_summary: string | null;
  notes: string | null;
  sharepoint_url: string | null;
  last_reval_uw_rent: number | string | null;
  status: string;
}

function addMonthsIso(iso: string | null, months: number | null): string | null {
  if (!iso || !months) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  d.setMonth(d.getMonth() + months);
  // Last day of month edge case is OK for our purposes — JS Date will roll over.
  return d.toISOString().slice(0, 10);
}

export const promoteDealTool = {
  name: 'promote_deal',
  description:
    'Promote a deal to the rent roll. Side effects (mirrors the UI Promote flow): ' +
    '(1) creates a new rent_roll row populated from the deal\'s target terms + ' +
    'tenant info, marked occupied=true and uw_basis=Actual; ' +
    '(2) flips the source deal\'s status to Executed (deal record is preserved, ' +
    'not deleted, for audit trail); ' +
    '(3) appends a status-change activity to the new rent_roll row noting the ' +
    'promotion; ' +
    '(4) auto-creates a fresh onboarding checklist (skip via skip_onboarding=true).',
  inputSchema: toMcpInputSchema(argsSchema),

  async handler(args: Args, _token: AuthedToken) {
    const sb = getServiceClient();
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);

    // 1. Load the deal.
    const { data: dealRaw, error: dErr } = await sb
      .from('deals')
      .select('*')
      .eq('id', args.deal_id)
      .maybeSingle();
    if (dErr) throw new Error(`promote_deal: deal lookup failed: ${dErr.message}`);
    if (!dealRaw) throw new Error(`promote_deal: deal ${args.deal_id} not found`);
    const deal = dealRaw as DealRow;

    const leasableSF = deal.max_sf ?? deal.min_sf ?? null;
    const leaseStart = deal.expected_start ?? today;
    const leaseTerm = deal.proposed_term_months ?? null;
    const leaseEnd = addMonthsIso(leaseStart, leaseTerm);
    const startingRent = Number(deal.target_rent) || null;

    // 2. Build + insert the rent_roll row.
    const newRowId = randomUUID();
    const rrInsert = {
      id: newRowId,
      deal_id: deal.deal_id,
      deal_name: deal.deal_name,
      project_uuid: deal.project_uuid,
      space_uuid: deal.target_space_uuid,
      space_id: deal.space_id,
      building: deal.building,
      tenant_name: deal.prospect_tenant,
      occupied: true,
      uw_basis: 'Actual',
      leasable_sf: leasableSF,
      lease_start: leaseStart,
      lease_term_months: leaseTerm,
      lease_end: leaseEnd,
      free_rent_months: deal.free_rent_months,
      ti_per_sf: Number(deal.ti_per_sf) || null,
      ti_note: deal.ti_note,
      starting_annual_rent_psf: startingRent,
      last_reval_uw_rent: Number(deal.last_reval_uw_rent) || null,
      current_summary: deal.current_summary,
      notes: deal.notes,
      sharepoint_url: deal.sharepoint_url,
      created_at: nowIso,
      updated_at: nowIso,
    };
    const { error: rrErr } = await sb.from('rent_roll').insert(rrInsert);
    if (rrErr) throw new Error(`promote_deal: rent_roll insert failed: ${rrErr.message}`);

    // 3. Flip the deal's status to Executed (preserve record for audit).
    const wasStatus = deal.status;
    const { error: upDealErr } = await sb
      .from('deals')
      .update({ status: 'Executed', last_updated: today, updated_at: nowIso })
      .eq('id', deal.id);
    if (upDealErr) throw new Error(`promote_deal: deal status update failed: ${upDealErr.message}`);

    // 4. Status-change activity on the new rent_roll row.
    const transitionActivity = {
      id: randomUUID(),
      parent_type: 'rentroll',
      parent_id: newRowId,
      date: today,
      type: 'status-change',
      summary: `${wasStatus} → Promoted to Rent Roll`,
      author: 'mcp:promote_deal',
      created_at: nowIso,
      metadata: { source_deal_id: deal.id, via: 'promote_deal MCP tool' },
    };
    const { error: actErr } = await sb.from('activities').insert(transitionActivity);
    if (actErr) {
      console.warn('promote_deal: activity insert failed (non-fatal):', actErr.message);
    }

    // 5. Auto-create onboarding checklist (idempotent).
    let onboardingId: string | null = null;
    if (!args.skip_onboarding) {
      const { data: existing } = await sb
        .from('onboarding_checklists')
        .select('id')
        .eq('rent_roll_id', newRowId)
        .maybeSingle();
      if (existing) {
        onboardingId = (existing as { id: string }).id;
      } else {
        const newChecklistId = randomUUID();
        const { error: obErr } = await sb.from('onboarding_checklists').insert({
          id: newChecklistId,
          rent_roll_id: newRowId,
          template_version: 1,
          items: [],
          created_at: nowIso,
          updated_at: nowIso,
        });
        if (obErr) {
          console.warn('promote_deal: onboarding insert failed (non-fatal):', obErr.message);
        } else {
          onboardingId = newChecklistId;
        }
      }
    }

    return {
      rent_roll_id: newRowId,
      deal_id: deal.id,
      previous_status: wasStatus,
      new_status: 'Executed',
      onboarding_checklist_id: onboardingId,
      transition_activity_id: transitionActivity.id,
    };
  },
} as const;
