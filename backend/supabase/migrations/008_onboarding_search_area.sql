-- New onboarding preferences, search radius, and location fields.
alter type public.interest add value if not exists 'literatura';
alter type public.interest add value if not exists 'kino';
alter type public.interest add value if not exists 'taniec';
alter type public.interest add value if not exists 'teatr';

alter table public.profiles
  add column if not exists include_paid_events boolean not null default true,
  add column if not exists search_district text,
  add column if not exists search_street text,
  add column if not exists search_radius_km integer not null default 5,
  add column if not exists search_latitude double precision,
  add column if not exists search_longitude double precision;

alter table public.profiles
  drop constraint if exists profiles_interests_count,
  drop constraint if exists profiles_search_radius_km_check,
  drop constraint if exists profiles_search_coordinates_pair;

alter table public.profiles
  add constraint profiles_interests_count check (
    cardinality(interests) = 0 or cardinality(interests) >= 3
  ),
  add constraint profiles_search_radius_km_check check (
    search_radius_km between 1 and 25
  ),
  add constraint profiles_search_coordinates_pair check (
    (search_latitude is null) = (search_longitude is null)
  );
