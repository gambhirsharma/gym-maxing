-- Sets and reps targets per exercise: { "A01": { "sets": 4, "reps": 8 }, ... }.
-- Exercises without an entry use the app's default (3 x 10). Kept apart from `week`, which
-- the MCP server replaces as a whole. Grants and RLS on plans are table-level and cover it.
alter table public.plans
  add column targets jsonb not null default '{}'::jsonb check (jsonb_typeof(targets) = 'object');
