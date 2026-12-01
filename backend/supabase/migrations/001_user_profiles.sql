-- Profile użytkownika (konto = auth.users + ten wiersz)
-- Goście bez konta trzymają ten sam kształt danych w cookie, nie w DB.

create extension if not exists "pgcrypto";

create type public.age_range as enum (
  'under_18',
  '18_25',
  '26_40',
  '41_59',
  '60_plus'
);

create type public.interest as enum (
  'muzyka',
  'sport',
  'kultura',
  'rodzina',
  'rekodzielo',
  'natura',
  'jedzenie',
  'edukacja',
  'spotkania',
  'spacery'
);

create type public.discount_benefit as enum (
  'karta_duzej_rodziny',
  'senior',
  'mieszkanca',
  'student',
  'uczen',
  'niepelnosprawnosc',
  'bezrobotny'
);

create type public.transport_preference as enum (
  'pieszo',
  'rower',
  'tramwaj',
  'autobus',
  'samochod',
  'dowolny'
);

create type public.accessibility_need as enum (
  'mobilnosc',
  'wzrok',
  'sluch',
  'wózek',
  'bez_schodow',
  'latwy_jezyk',
  'cisza'
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,

  -- Dane konta
  nick text not null,
  email text not null,

  -- Ułatwienia kontaktu (opcjonalne)
  first_name text,
  last_name text,
  phone text,
  residence text,

  -- Profil preferencji (można pominąć przy starcie)
  age_range public.age_range,
  interests public.interest[] not null default '{}',
  discounts public.discount_benefit[] not null default '{}',
  preferred_transport public.transport_preference,
  accessibility_needs public.accessibility_need[] not null default '{}',

  profile_skipped boolean not null default false,
  profile_completed boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_nick_len check (char_length(nick) between 2 and 40),
  constraint profiles_interests_count check (
    cardinality(interests) = 0
    or (cardinality(interests) between 3 and 5)
  )
);

create unique index if not exists profiles_nick_unique on public.profiles (lower(nick));
create unique index if not exists profiles_email_unique on public.profiles (lower(email));

create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row
execute function public.set_profiles_updated_at();

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);
