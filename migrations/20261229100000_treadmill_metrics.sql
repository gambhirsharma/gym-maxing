-- Treadmill (and other cardio) is logged as time, speed and calories.
-- Older cardio rows kept minutes in `reps`; the app still reads that.
alter table public.workout_sets
  add column duration_min numeric(6, 2) check (duration_min is null or duration_min between 0 and 300),
  add column speed_kmh    numeric(5, 2) check (speed_kmh is null or speed_kmh between 0 and 30),
  add column calories     smallint check (calories is null or calories between 0 and 5000);
