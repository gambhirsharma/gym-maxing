-- create profiles: one row per signed-in user, keyed by their auth id.
create table public.profiles (
  id             text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name   text check (char_length(display_name) <= 60),
  home_gym       text check (char_length(home_gym) <= 80),
  goal           text check (goal in ('strength', 'hypertrophy', 'fat_loss', 'endurance', 'general')),
  experience     text check (experience in ('beginner', 'intermediate', 'advanced')),
  height_cm      numeric(5, 1) check (height_cm between 50 and 260),
  weight_kg      numeric(5, 1) check (weight_kg between 20 and 400),
  training_days  smallint check (training_days between 0 and 7),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles for select
  to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles for insert
  to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update
  to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
create policy "profiles_delete_own" on public.profiles for delete
  to authenticated using ((select auth.uid()) = id);

-- The key is the user's own id: the insert/update policies pin it to auth.uid(),
-- so a user can never write (or move a row to) another user's id.
grant select, insert, update, delete on public.profiles to authenticated;
