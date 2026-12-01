-- Wydarzenia z wielu źródeł + oceny w aplikacji
-- Brak danych w źródle = NULL (nie zgadujemy).

create type public.event_type as enum (
  'koncert',
  'spektakl',
  'wystawa',
  'warsztat',
  'spotkanie',
  'sport',
  'rodzinne',
  'film',
  'festiwal',
  'spacer',
  'inne'
);

create type public.event_genre as enum (
  'rock',
  'pop',
  'jazz',
  'klasyczna',
  'hiphop',
  'elektroniczna',
  'folk',
  'dramat',
  'romans',
  'kryminal',
  'komedia',
  'thriller',
  'fantasy',
  'reportaz',
  'poezja',
  'edukacja',
  'historia',
  'sztuka',
  'dla_dzieci',
  'inne'
);

create type public.audience_tag as enum (
  'wszyscy',
  'dzieci',
  'rodziny',
  'mlodziez',
  'dorosli',
  'seniorzy',
  'studenci',
  'turysci'
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),

  title text not null,
  description text,

  start_date date,
  end_date date,
  duration_days integer check (duration_days is null or duration_days >= 1),
  start_time time,
  end_time time,
  opening_hours jsonb not null default '[]'::jsonb,
  schedule_missing boolean not null default false,

  location_name text,
  location_address text,
  location_district text,
  location_city text not null default 'Gdańsk',
  location_latitude double precision,
  location_longitude double precision,
  location_raw text,

  price_amount_min numeric(10, 2),
  price_amount_max numeric(10, 2),
  price_currency text not null default 'PLN',
  price_is_free boolean,
  price_missing boolean not null default false,
  price_note text,

  event_type public.event_type not null default 'inne',
  genres public.event_genre[] not null default '{}',
  tags text[] not null default '{}',

  audience public.audience_tag[] not null default '{}',
  attractions text[] not null default '{}',
  organizer text,

  travel_how_to_get text,
  travel_parking text,
  travel_return_options text,
  travel_public_transport_hint text,
  travel_missing boolean not null default false,

  contact_phone text,
  contact_email text,
  contact_missing boolean not null default false,

  external_ratings jsonb not null default '[]'::jsonb,

  source_name text not null,
  source_url text not null,
  external_id text,
  category text,

  indoor boolean,
  accessibility_notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint events_title_len check (char_length(title) between 1 and 300),
  constraint events_source_unique unique (source_name, external_id)
);

create index if not exists events_start_date_idx on public.events (start_date);
create index if not exists events_event_type_idx on public.events (event_type);
create index if not exists events_district_idx on public.events (location_district);

create or replace function public.set_events_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
before update on public.events
for each row
execute function public.set_events_updated_at();

-- Oceny w naszej aplikacji
create table if not exists public.event_ratings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  score numeric(2, 1) not null check (score >= 1 and score <= 5),
  comment text,
  created_at timestamptz not null default now(),
  constraint event_ratings_comment_len check (
    comment is null or char_length(comment) <= 1000
  ),
  constraint event_ratings_one_per_user unique (event_id, user_id)
);

create index if not exists event_ratings_event_id_idx on public.event_ratings (event_id);

create or replace view public.event_rating_stats as
select
  event_id,
  avg(score)::numeric(3, 2) as average,
  count(*)::integer as ratings_count
from public.event_ratings
group by event_id;

alter table public.events enable row level security;
alter table public.event_ratings enable row level security;

-- Wydarzenia: publiczny odczyt (dane z otwartych źródeł)
create policy "events_select_all"
  on public.events for select
  using (true);

-- Zapisy/edycje eventów tylko przez service role (ingest z backendu)
-- (brak policy insert/update dla anon/authenticated = zablokowane przez RLS)

create policy "event_ratings_select_all"
  on public.event_ratings for select
  using (true);

create policy "event_ratings_insert_own"
  on public.event_ratings for insert
  with check (auth.uid() = user_id);

create policy "event_ratings_update_own"
  on public.event_ratings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "event_ratings_delete_own"
  on public.event_ratings for delete
  using (auth.uid() = user_id);
