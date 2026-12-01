-- Dodatki pod scrapery (uruchomić po 002_events.sql)
-- Brak danych w źródle = NULL. Surowy rekord ze źródła w `raw` (do wglądu / obrony przed jury).

alter table public.events
  add column if not exists raw jsonb,
  add column if not exists first_seen_at timestamptz not null default now(),
  add column if not exists last_seen_at timestamptz not null default now(),
  add column if not exists is_active boolean not null default true,
  -- Pod krok AI: cytaty ze źródła, na których AI oparło klasyfikację (np. dostępność, wiek)
  add column if not exists ai_evidence jsonb,
  add column if not exists ai_processed_at timestamptz;

create index if not exists events_active_start_idx on public.events (is_active, start_date);

-- Log uruchomień scraperów (widać na demo, że dane są aktualne)
create table if not exists public.scrape_runs (
  id bigint generated always as identity primary key,
  source_name text not null,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  ok boolean not null,
  fetched integer not null default 0,
  upserted integer not null default 0,
  deactivated integer not null default 0,
  error text
);

create index if not exists scrape_runs_source_idx on public.scrape_runs (source_name, finished_at desc);

alter table public.scrape_runs enable row level security;

-- Publiczny odczyt; zapis tylko service role (brak policy insert/update)
create policy "scrape_runs_select_all"
  on public.scrape_runs for select
  using (true);
