-- Więcej zainteresowań dopasowanych do wydarzeń / atrakcji OSM
-- oraz wyższy limit liczby wyborów w ankiecie.

alter type public.interest add value if not exists 'film';
alter type public.interest add value if not exists 'teatr';
alter type public.interest add value if not exists 'wystawy';
alter type public.interest add value if not exists 'muzea';
alter type public.interest add value if not exists 'galerie';
alter type public.interest add value if not exists 'warsztaty';
alter type public.interest add value if not exists 'festiwale';
alter type public.interest add value if not exists 'parki';
alter type public.interest add value if not exists 'baseny';
alter type public.interest add value if not exists 'rozrywka';
alter type public.interest add value if not exists 'zoo';
alter type public.interest add value if not exists 'biblioteki';
alter type public.interest add value if not exists 'widoki';

alter table public.profiles drop constraint if exists profiles_interests_count;

alter table public.profiles
  add constraint profiles_interests_count check (
    cardinality(interests) = 0
    or (cardinality(interests) between 3 and 25)
  );
