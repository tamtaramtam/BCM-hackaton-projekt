-- Plany dnia zalogowanego użytkownika. Gość trzyma ten sam kształt w ciasteczku.

create table if not exists public.user_plans (
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  time_from text not null,
  time_to text not null,
  start jsonb not null,
  stops jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_date)
);

drop trigger if exists user_plans_set_updated_at on public.user_plans;
create trigger user_plans_set_updated_at
before update on public.user_plans
for each row
execute function public.set_profiles_updated_at();

alter table public.user_plans enable row level security;

drop policy if exists "user_plans_select_own" on public.user_plans;
create policy "user_plans_select_own"
  on public.user_plans for select
  using (auth.uid() = user_id);

drop policy if exists "user_plans_insert_own" on public.user_plans;
create policy "user_plans_insert_own"
  on public.user_plans for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_plans_update_own" on public.user_plans;
create policy "user_plans_update_own"
  on public.user_plans for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_plans_delete_own" on public.user_plans;
create policy "user_plans_delete_own"
  on public.user_plans for delete
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.user_plans to authenticated;
