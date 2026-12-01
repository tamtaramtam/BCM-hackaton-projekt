-- Pozwala znaleźć e-mail po nicku (do logowania).
-- Funkcja security definer — omija RLS, zwraca tylko e-mail.

create or replace function public.resolve_login_email(identifier text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := lower(trim(identifier));
  v_email text;
begin
  if v_id is null or v_id = '' then
    return null;
  end if;

  -- Jeśli to wygląda na e-mail, zwróć go wprost (po normalizacji).
  if position('@' in v_id) > 1 then
    return v_id;
  end if;

  select p.email
    into v_email
  from public.profiles p
  where lower(p.nick) = v_id
  limit 1;

  return v_email;
end;
$$;

revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;
