-- ───────────────────────────────────────────────────────────────────
-- Link uw_assumptions to specific Space rows.
--
-- Phase 1 added project_uuid; this is the more granular link so a
-- specific GLCP row (e.g. WhisperPha-1-01) maps to the exact suite
-- in the spaces table (e.g. 310101). The GlcpCompareCard prefers
-- this match over project-level matching.
--
-- Also sets the id default to gen_random_uuid() on buildings + spaces
-- so future bare-INSERTs work cleanly (same pattern as
-- 20260531220000 did for development_projects).
-- ───────────────────────────────────────────────────────────────────

alter table public.uw_assumptions
  add column if not exists space_uuid uuid references public.spaces(id) on delete set null;

create index if not exists uw_assumptions_space_uuid_idx on public.uw_assumptions(space_uuid);

alter table public.buildings alter column id set default gen_random_uuid();
alter table public.spaces alter column id set default gen_random_uuid();
