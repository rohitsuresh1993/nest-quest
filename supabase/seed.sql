-- =====================================================================
-- Nest Quest example chores (optional)
-- Run after setup.sql to start with a sample week. Edit or remove any of
-- these in the app afterwards. Everyone in the household is on each task.
-- 'each'   = both of you do it (skincare, water, gym)
-- 'either' = one of you doing it covers it for both (household chores)
-- days_of_week: 0 = Sunday, 1 = Monday ... 6 = Saturday
-- =====================================================================
do $$
declare hid uuid;
begin
  select id into hid from public.households order by created_at limit 1;
  if hid is null then raise exception 'Run setup.sql first'; end if;

  insert into public.tasks
    (household_id, title, category, color, points, kind, mode, repeat,
     days_of_week, times_of_day, times_per_day, times_per_week)
  values
    (hid, 'Skincare',                     'Self care', 'pink',   5, 'recurring', 'each',   'daily',    '{}',    '{08:00,19:00}', 1, 1),
    (hid, 'Drink water',                  'Health',    'blue',   1, 'recurring', 'each',   'daily',    '{}',    '{}',            8, 1),
    (hid, 'Gym',                          'Health',    'blue',  20, 'recurring', 'each',   'per_week', '{}',    '{06:00}',       1, 3),
    (hid, 'Bathroom clean',               'Chores',    'olive', 15, 'recurring', 'either', 'days',     '{1}',   '{}',            1, 1),
    (hid, 'Room reset',                   'Chores',    'olive', 10, 'recurring', 'either', 'days',     '{2}',   '{}',            1, 1),
    (hid, 'Laundry: wash and fold',       'Chores',    'olive', 15, 'recurring', 'either', 'days',     '{3}',   '{}',            1, 1),
    (hid, 'Living room and foyer reset',  'Chores',    'olive', 10, 'recurring', 'either', 'days',     '{4}',   '{}',            1, 1),
    (hid, 'Water plants',                 'Chores',    'olive',  5, 'recurring', 'either', 'days',     '{4}',   '{}',            1, 1),
    (hid, 'Kitchen reset',                'Chores',    'olive', 10, 'recurring', 'either', 'days',     '{5}',   '{}',            1, 1),
    (hid, 'Second bedroom and bathroom',  'Chores',    'olive', 15, 'recurring', 'either', 'per_week', '{0,6}', '{}',            1, 1),
    (hid, 'Groceries and meal planning',  'Errands',   'butter',15, 'recurring', 'either', 'days',     '{0}',   '{}',            1, 1);
end $$;
