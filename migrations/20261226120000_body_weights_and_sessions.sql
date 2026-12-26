-- Dated body-weight log and ended workout sessions (issue #21).
-- Every table is owned by one user: own-row RLS, same as profiles.

-- One weigh-in per user per calendar day. profiles.weight_kg stays the latest value.
create table public.body_weights (
  user_id     text not null default auth.uid() references auth."user"(id) on delete cascade,
  measured_on date not null,
  weight_kg   numeric(5, 1) not null check (weight_kg between 20 and 400),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, measured_on)
);

create index body_weights_user_date_idx on public.body_weights (user_id, measured_on desc);

alter table public.body_weights enable row level security;

create policy "body_weights_select_own" on public.body_weights for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "body_weights_insert_own" on public.body_weights for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "body_weights_update_own" on public.body_weights for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "body_weights_delete_own" on public.body_weights for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.body_weights to authenticated;

-- A row means that date's gym session was finished.
create table public.workout_sessions (
  user_id  text not null default auth.uid() references auth."user"(id) on delete cascade,
  date     date not null,
  ended_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.workout_sessions enable row level security;

create policy "workout_sessions_select_own" on public.workout_sessions for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "workout_sessions_insert_own" on public.workout_sessions for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "workout_sessions_update_own" on public.workout_sessions for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "workout_sessions_delete_own" on public.workout_sessions for delete
  to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.workout_sessions to authenticated;
