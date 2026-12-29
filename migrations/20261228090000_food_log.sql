-- Food log: what was eaten on each date, a daily calorie goal, and a cap on AI estimates.
-- Meal photos are never stored: they go to the model and are dropped.
create table public.food_entries (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  eaten_on   date not null,
  name       text not null check (char_length(name) between 1 and 120),
  calories   integer not null check (calories between 0 and 10000),
  protein_g  integer not null default 0 check (protein_g between 0 and 1000),
  carbs_g    integer not null default 0 check (carbs_g between 0 and 1000),
  fat_g      integer not null default 0 check (fat_g between 0 and 1000),
  source     text not null default 'manual' check (source in ('photo', 'text', 'manual')),
  created_at timestamptz not null default now()
);

create index food_entries_user_date_idx on public.food_entries (user_id, eaten_on desc);

alter table public.food_entries enable row level security;

create policy "food_entries_select_own" on public.food_entries for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "food_entries_insert_own" on public.food_entries for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "food_entries_update_own" on public.food_entries for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "food_entries_delete_own" on public.food_entries for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.food_entries to authenticated;

-- Covered by the grants and policies profiles already has.
alter table public.profiles
  add column calorie_goal integer check (calorie_goal between 500 and 10000);

-- One row per AI estimate, so the API server can limit what one account spends per day.
-- No grant and no policy on purpose: only server code (service_role) touches it.
create table public.food_estimates (
  id         bigint generated always as identity primary key,
  user_id    text not null references auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index food_estimates_user_idx on public.food_estimates (user_id, created_at desc);

alter table public.food_estimates enable row level security;
