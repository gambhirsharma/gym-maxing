-- profile settings: body details, training preferences and display units.
-- Every new column is nullable or has a constant default, so this applies cleanly
-- to a table that already has rows.
alter table public.profiles
  add column sex             text check (sex in ('male', 'female', 'other')),
  add column birth_year      smallint check (birth_year between 1900 and 2100),
  add column session_minutes smallint check (session_minutes between 10 and 300),
  add column units           text not null default 'metric' check (units in ('metric', 'imperial'));
-- Grants and RLS policies from create_profiles are table-level, so they already cover these columns.
