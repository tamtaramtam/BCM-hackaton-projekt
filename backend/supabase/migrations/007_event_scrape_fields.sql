-- Pola, które scrapery już potrafią wyciągnąć, a wcześniej zostawały tylko w `raw`.
-- Deduplikacja nadal: UNIQUE (source_name, external_id) + upsert z backendu.

alter table public.events
  add column if not exists ticket_url text,
  add column if not exists registration_url text,
  add column if not exists all_day boolean not null default false,
  add column if not exists is_online boolean;

-- Upsert zawsze ustawia external_id (fallback: source_url). Wymuś NOT NULL na nowych wierszach.
update public.events
set external_id = source_url
where external_id is null or btrim(external_id) = '';

alter table public.events
  alter column external_id set not null;

comment on column public.events.ticket_url is 'Link do biletów ze źródła (np. offers.url), bez zgadywania.';
comment on column public.events.registration_url is 'Link do zapisów (np. GBT registration_url).';
comment on column public.events.all_day is 'Wydarzenie całodniowe według źródła (GBT all_day).';
comment on column public.events.is_online is 'true/false gdy źródło jawnie podaje online/offline; NULL = brak danych.';
