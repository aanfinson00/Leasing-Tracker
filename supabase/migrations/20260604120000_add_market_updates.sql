-- ───────────────────────────────────────────────────────────────────
-- Market Updates — first-class table for external observations
-- (cap-rate moves, tenant news, broker reports, internal pulse notes).
--
-- Powers the "Market" tab + IC-memo storyline assembly. Each row is a
-- single discrete observation: one rate move, one news item, one
-- report highlight. Multiple highlights from one report = multiple rows.
--
-- Convention: tag observations as memo-worthy via metadata.icHighlight=true
-- + metadata.icNote="why this matters" so the Layer-3 memo drafter can
-- gather them by project/market without re-reading prose.
-- ───────────────────────────────────────────────────────────────────

create table if not exists public.market_updates (
  id              uuid primary key default gen_random_uuid(),
  source          text not null,
  observed_date   date not null,
  title           text not null,
  observation     text,
  market          text,
  submarket       text,
  asset_type      text,
  url             text,
  attachment_link text,
  tags            text[] not null default '{}',
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists market_updates_observed_date_idx on public.market_updates(observed_date desc);
create index if not exists market_updates_market_idx        on public.market_updates(market);
create index if not exists market_updates_submarket_idx     on public.market_updates(submarket);
create index if not exists market_updates_asset_type_idx    on public.market_updates(asset_type);

alter table public.market_updates enable row level security;

drop policy if exists "market_updates: anon all access" on public.market_updates;
create policy "market_updates: anon all access" on public.market_updates
  for all to anon using (true) with check (true);
