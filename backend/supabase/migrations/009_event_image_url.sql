-- URL zdjęcia / grafiki wydarzenia ze źródła (GAK, NCK, GBT / og:image).

alter table public.events
  add column if not exists image_url text;

comment on column public.events.image_url is 'URL zdjęcia / grafiki wydarzenia ze źródła (np. GAK, NCK, og:image).';
