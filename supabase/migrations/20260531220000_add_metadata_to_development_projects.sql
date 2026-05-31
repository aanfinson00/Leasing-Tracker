-- ───────────────────────────────────────────────────────────────────
-- Add metadata jsonb escape hatch to development_projects.
--
-- Used for ingested-pipeline fields that don't map to dedicated columns
-- (e.g. yield_on_cost, avgNNNRent, landCost from Deal Bank import).
-- ───────────────────────────────────────────────────────────────────

alter table public.development_projects
  add column if not exists metadata jsonb not null default '{}'::jsonb;
