-- =====================================================================
-- Your household, the two of you, and the optional sample chores
-- =====================================================================
do $$
declare
  cfg record;
  hid uuid;
  n   int;
begin
  select * into cfg from pg_temp.nq_setup;
  if cfg.email1 ilike '%@example.com' or cfg.email2 ilike '%@example.com' then
    raise exception 'Type your two emails in the box at the top of the file first.';
  end if;

  -- Creating the household also creates the nine starter categories.
  insert into public.households (name, time_zone, weekly_target_pct)
  values ('Our Nest', 'America/Los_Angeles', 80)
  returning id into hid;

  insert into public.members (user_id, household_id, display_name)
  select u.id, hid, btrim(v.display_name)
  from (values (cfg.email1, cfg.name1), (cfg.email2, cfg.name2)) as v(email, display_name)
  join auth.users u on lower(u.email) = lower(btrim(v.email));

  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'Found % of the 2 people. Check both emails match Authentication > Users exactly.', n;
  end if;

  -- Sample chores. 'each' = both of you do it; 'either' = one of you covers it.
  -- days_of_week: 0 = Sunday ... 6 = Saturday. Edit or remove any of these in the app.
  if cfg.add_example_chores then
    insert into public.tasks
      (household_id, title, category_id, points, kind, mode, repeat,
       days_of_week, times_of_day, times_per_day, times_per_week)
    select hid, v.title, c.id, v.points, v.kind, v.mode, v.repeat,
           v.days_of_week::int[], v.times_of_day::time[], v.times_per_day, v.times_per_week
    from (values
      ('Skincare',                     'Self care', 5, 'recurring', 'each',   'daily',    '{}',    '{08:00,19:00}', 1, 1),
      ('Drink water',                  'Health',    1, 'recurring', 'each',   'daily',    '{}',    '{}',            8, 1),
      ('Gym',                          'Fitness',  20, 'recurring', 'each',   'per_week', '{}',    '{06:00}',       1, 3),
      ('Bathroom clean',               'Cleaning', 15, 'recurring', 'either', 'days',     '{1}',   '{}',            1, 1),
      ('Room reset',                   'Cleaning', 10, 'recurring', 'either', 'days',     '{2}',   '{}',            1, 1),
      ('Laundry: wash and fold',       'Laundry',  15, 'recurring', 'either', 'days',     '{3}',   '{}',            1, 1),
      ('Living room and foyer reset',  'Cleaning', 10, 'recurring', 'either', 'days',     '{4}',   '{}',            1, 1),
      ('Water plants',                 'Plants',    5, 'recurring', 'either', 'days',     '{4}',   '{}',            1, 1),
      ('Kitchen reset',                'Kitchen',  10, 'recurring', 'either', 'days',     '{5}',   '{}',            1, 1),
      ('Second bedroom and bathroom',  'Cleaning', 15, 'recurring', 'either', 'per_week', '{0,6}', '{}',            1, 1),
      ('Groceries and meal planning',  'Errands',  15, 'recurring', 'either', 'days',     '{0}',   '{}',            1, 1)
    ) as v(title, category, points, kind, mode, repeat, days_of_week, times_of_day, times_per_day, times_per_week)
    join public.categories c on c.household_id = hid and c.name = v.category;
  end if;
end $$;

drop table pg_temp.nq_setup;

commit;
