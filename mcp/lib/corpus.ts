// =============================================================================
// Corpus document assemblers.
//
// One function per supported parent_type. Each produces a flattened,
// human-readable string that summarises the entity for embedding.
//
// Design rules:
//   1. Field names included in the text — embedding models work better
//      when the *attribute* is in the prose ("Tenant: ACME Logistics"
//      embeds differently than "ACME Logistics").
//   2. Skip nulls — empty fields just add noise.
//   3. Cap at ~2-4k chars per entity. Most entities are well under.
//   4. The output is what gets stored in corpus_embeddings.document_text
//      so it must be re-renderable for humans (used by find_similar).
// =============================================================================

type Row = Record<string, unknown>;

function line(label: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    return `${label}: ${value.join(', ')}`;
  }
  return `${label}: ${String(value)}`;
}

function compose(header: string, lines: Array<string | null>): string {
  return [header, ...lines.filter((l): l is string => l !== null)].join('\n');
}

// ── Deals ─────────────────────────────────────────────────────────
export function dealDocument(d: Row): string {
  return compose(`DEAL: ${d.deal_name ?? '(unnamed)'}`, [
    line('Project code', d.deal_id),
    line('Tenant', d.prospect_tenant),
    line('Broker', d.broker_rep),
    line('Building', d.building),
    line('Space', d.space_id),
    line('Transaction', d.transaction),
    line('Status', d.status),
    line('Priority', d.priority),
    line('Min SF', d.min_sf),
    line('Max SF', d.max_sf),
    line('Target rent PSF', d.target_rent),
    line('Term (mo)', d.proposed_term_months),
    line('Free rent (mo)', d.free_rent_months),
    line('TI PSF', d.ti_per_sf),
    line('TI note', d.ti_note),
    line('Probability %', d.probability_pct),
    line('Expected start', d.expected_start),
    line('Notes', d.notes),
    line('Current summary', d.current_summary),
  ]);
}

// ── Lease comps ──────────────────────────────────────────────────
export function leaseCompDocument(c: Row): string {
  return compose(`LEASE COMP: ${c.property_name ?? c.building_address ?? '(unnamed)'}`, [
    line('Address', c.building_address),
    line('Market', c.market),
    line('Property type', c.property_type),
    line('Building type', c.building_type),
    line('Tenant', c.tenant_name),
    line('Tenant industry', c.tenant_industry),
    line('Transaction type', c.transaction_type),
    line('Signed date', c.signed_date),
    line('Delivery date', c.delivery_date),
    line('Lease SF', c.lease_sf),
    line('Building SF', c.building_sf),
    line('Base rent PSF', c.base_rent_psf),
    line('Effective rent PSF', c.effective_rent_psf),
    line('Rent type', c.rent_type),
    line('Term (mo)', c.term_months),
    line('Free rent (mo)', c.free_rent_months),
    line('TI PSF', c.ti_psf),
    line('Escalation %', c.escalation_pct),
    line('Options', c.options),
    line('Confidence', c.confidence),
    line('Source', c.source),
    line('Notes', c.notes),
  ]);
}

// ── Sales comps ──────────────────────────────────────────────────
export function salesCompDocument(c: Row): string {
  return compose(`SALES COMP: ${c.property_name ?? c.building_address ?? '(unnamed)'}`, [
    line('Address', c.building_address),
    line('Market', c.market),
    line('Property type', c.property_type),
    line('Building type', c.building_type),
    line('Sale date', c.sale_date),
    line('Sale price', c.sale_price),
    line('Price PSF', c.price_psf),
    line('Cap rate', c.cap_rate),
    line('NOI', c.noi),
    line('Building SF', c.building_sf),
    line('Land acres', c.land_acres),
    line('Year built', c.year_built),
    line('Occupancy %', c.occupancy_pct),
    line('Buyer', c.buyer),
    line('Seller', c.seller),
    line('Confidence', c.confidence),
    line('Source', c.source),
    line('Notes', c.notes),
  ]);
}

// ── Market updates ───────────────────────────────────────────────
export function marketUpdateDocument(u: Row): string {
  const tags = Array.isArray(u.tags) ? u.tags : [];
  const meta = (u.metadata ?? {}) as Record<string, unknown>;
  return compose(`MARKET UPDATE: ${u.title ?? '(no title)'}`, [
    line('Source', u.source),
    line('Observed date', u.observed_date),
    line('Market', u.market),
    line('Submarket', u.submarket),
    line('Asset type', u.asset_type),
    line('Observation', u.observation),
    line('Tags', tags),
    line('Memo-worthy', meta.icHighlight === true ? 'yes' : null),
    line('Memo note', meta.icNote),
  ]);
}

// ── Development projects ─────────────────────────────────────────
export function devProjectDocument(p: Row): string {
  return compose(`DEV PROJECT: ${p.project_name ?? '(unnamed)'}`, [
    line('Market', p.market),
    line('Submarket', p.submarket),
    line('County', p.county),
    line('City', p.city),
    line('Address', p.address),
    line('Phase', p.phase),
    line('Total SF', p.total_sf),
    line('Acres', p.acres),
    line('Building count', p.building_count),
    line('Start date', p.start_date),
    line('Expected delivery', p.expected_delivery_date),
    line('Actual delivery', p.actual_delivery_date),
    line('PM', p.pm_name),
    line('GC', p.gc_name),
    line('Architect', p.architect),
    line('Risk level', p.risk_level),
    line('Status summary', p.status_summary),
    line('Notes', p.notes),
  ]);
}

// ── Activities ───────────────────────────────────────────────────
export function activityDocument(a: Row): string {
  return compose(`ACTIVITY: ${a.type ?? 'note'}`, [
    line('Parent', `${a.parent_type}/${a.parent_id}`),
    line('Date', a.date),
    line('Author', a.author),
    line('Summary', a.summary),
  ]);
}

// ── Scenarios ────────────────────────────────────────────────────
export function scenarioDocument(s: Row): string {
  const inputs = (s.inputs ?? {}) as Record<string, unknown>;
  const results = (s.results ?? {}) as Record<string, unknown>;
  return compose(`SCENARIO: ${s.name ?? '(unnamed)'}`, [
    line('Deal id', s.deal_id),
    line('Base rate PSF', inputs.baseRatePSF),
    line('Lease term (mo)', inputs.leaseTermMonths),
    line('Free rent (mo)', inputs.freeRentMonths),
    line('TI PSF', inputs.tiAllowancePSF),
    line('Escalation', inputs.escalation),
    line('Lease commencement', inputs.leaseCommencement),
    line('NPV', results.npv),
    line('IRR', results.irr),
    line('Effective rent PSF', results.effectiveRentPSF),
  ]);
}

// ── Contacts ─────────────────────────────────────────────────────
export function contactDocument(c: Row): string {
  return compose(`CONTACT: ${c.first_name ?? ''} ${c.last_name ?? ''}`.trim() || '(unnamed)', [
    line('Type', c.contact_type),
    line('Company', c.company_name),
    line('Title', c.title),
    line('Notes', c.notes),
  ]);
}

// ── Projects (hierarchy) ─────────────────────────────────────────
export function projectDocument(p: Row): string {
  return compose(`PROJECT: ${p.name ?? p.project_code ?? '(unnamed)'}`, [
    line('Project code', p.project_code),
    line('Address', p.address),
    line('Market', p.market),
    line('Submarket', p.submarket),
    line('City', p.city),
    line('County', p.county),
  ]);
}

// ── Dispatch ────────────────────────────────────────────────────
export const ASSEMBLERS: Record<string, (r: Row) => string> = {
  deal: dealDocument,
  lease_comp: leaseCompDocument,
  sales_comp: salesCompDocument,
  market_update: marketUpdateDocument,
  dev_project: devProjectDocument,
  activity: activityDocument,
  scenario: scenarioDocument,
  contact: contactDocument,
  project: projectDocument,
};

// parent_type → source table for the backfill sweep.
export const SOURCE_TABLES: Record<string, string> = {
  deal: 'deals',
  lease_comp: 'lease_comps',
  sales_comp: 'sales_comps',
  market_update: 'market_updates',
  dev_project: 'development_projects',
  activity: 'activities',
  scenario: 'scenarios',
  contact: 'contacts',
  project: 'projects',
};
