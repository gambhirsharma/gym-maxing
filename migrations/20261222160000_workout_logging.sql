-- workout logging: logged sets, the weekly plan and per-date plan changes (issue #6).
-- Every table is owned by one user: own-row RLS, same as profiles.

-- ---------- Logged sets ----------
-- weight_kg is the number the user entered, read per load_type:
--   stack           weight on the pin
--   plates_per_side plates on ONE side (bar weight comes from the catalog)
--   dumbbell_each   one dumbbell
--   bodyweight      added weight (0 or null = bodyweight only)
--   assisted        counterweight
-- The app turns it into an "effective load" for comparisons (src/log/load.ts).
create table public.workout_sets (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null default auth.uid() references auth."user"(id) on delete cascade,
  performed_on  date not null,
  exercise_code text not null check (exercise_code ~ '^[A-Z][0-9]{2}$'),
  set_index     smallint not null check (set_index between 1 and 50),
  reps          smallint check (reps between 0 and 200),
  weight_kg     numeric(6, 2) check (weight_kg between 0 and 1000),
  load_type     text not null check (load_type in ('stack', 'plates_per_side', 'dumbbell_each', 'bodyweight', 'assisted')),
  rpe           numeric(3, 1) check (rpe between 1 and 10),
  source        text not null default 'app' check (source in ('app', 'mcp', 'import')),
  created_at    timestamptz not null default now()
);

create index workout_sets_user_exercise_idx on public.workout_sets (user_id, exercise_code, performed_on desc);
create index workout_sets_user_date_idx on public.workout_sets (user_id, performed_on);

alter table public.workout_sets enable row level security;

create policy "workout_sets_select_own" on public.workout_sets for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "workout_sets_insert_own" on public.workout_sets for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "workout_sets_update_own" on public.workout_sets for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "workout_sets_delete_own" on public.workout_sets for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.workout_sets to authenticated;

-- ---------- Weekly plan (one row per user) ----------
-- week: { "mon": { "name": "Push", "exercises": ["A10", ...] }, ..., "sun": {...} }
create table public.plans (
  user_id    text primary key default auth.uid() references auth."user"(id) on delete cascade,
  week       jsonb not null check (jsonb_typeof(week) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.plans enable row level security;

create policy "plans_select_own" on public.plans for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "plans_insert_own" on public.plans for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "plans_update_own" on public.plans for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "plans_delete_own" on public.plans for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.plans to authenticated;

-- ---------- Per-date changes to the weekly plan ----------
-- A row replaces the weekly template for that date: a moved or extra session,
-- or a skipped day (exercises = '{}').
create table public.plan_overrides (
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  date       date not null,
  name       text not null default '' check (char_length(name) <= 40),
  exercises  text[] not null default '{}' check (cardinality(exercises) <= 40),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.plan_overrides enable row level security;

create policy "plan_overrides_select_own" on public.plan_overrides for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "plan_overrides_insert_own" on public.plan_overrides for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "plan_overrides_update_own" on public.plan_overrides for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "plan_overrides_delete_own" on public.plan_overrides for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.plan_overrides to authenticated;
