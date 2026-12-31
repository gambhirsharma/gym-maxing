-- Keep the edited estimate rows with each meal so a later edit can change grams again.
alter table public.food_entries
  add column if not exists items jsonb not null default '[]'::jsonb;
