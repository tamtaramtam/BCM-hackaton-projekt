-- NAPRAWA: odpal TYLKO ten plik (nie 001 — typy już istnieją).
-- Tworzy profil automatycznie przy rejestracji (omija problem braku sesji / RLS).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nick text;
begin
  v_nick := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nick'), ''),
    split_part(new.email, '@', 1),
    'user'
  );

  if char_length(v_nick) < 2 then
    v_nick := 'user';
  end if;
  if char_length(v_nick) > 40 then
    v_nick := left(v_nick, 40);
  end if;

  insert into public.profiles (
    id,
    nick,
    email,
    first_name,
    last_name,
    phone,
    residence
  )
  values (
    new.id,
    v_nick,
    coalesce(new.email, ''),
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'residence'), '')
  )
  on conflict (id) do update set
    nick = excluded.nick,
    email = excluded.email,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    phone = excluded.phone,
    residence = excluded.residence,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Upewnij się, że polityki RLS pozwalają właścicielowi czytać/edytować profil
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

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
