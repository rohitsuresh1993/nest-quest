-- =====================================================================
-- Nest Quest household setup
-- Run after schema.sql, once both people exist under Authentication > Users.
-- Replace the two example emails and names below with yours before running.
-- (Your real emails only go into your Supabase project, never into this repo.)
-- =====================================================================
do $$
declare
  hid uuid;
  n   int;
begin
  insert into public.households (name, time_zone, weekly_target_pct)
  values ('Our Nest', 'America/Los_Angeles', 80)
  returning id into hid;

  insert into public.members (user_id, household_id, display_name)
  select u.id, hid, v.display_name
  from (values
    ('person1@example.com', 'Person 1'),
    ('person2@example.com', 'Person 2')
  ) as v(email, display_name)
  join auth.users u on lower(u.email) = lower(v.email);

  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'Found % of the 2 users. Check the emails match Authentication > Users exactly.', n;
  end if;
end $$;
