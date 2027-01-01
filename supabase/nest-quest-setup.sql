-- =====================================================================
-- NEST QUEST: complete Supabase setup in one file
--
-- Before you run this:
--   Add both of you under Authentication > Users (see README step 2).
--
-- Then:
--   1. Type your two emails and names in the box just below.
--   2. Paste this whole file into Supabase > SQL Editor and press Run.
--
-- It creates the database, the security rules, your household with nine
-- starter categories, and (unless you switch it off below) a sample week
-- of chores. If anything fails, nothing is saved, so you can fix it and
-- run the whole file again.
-- =====================================================================

begin;  -- everything below is saved together, or not at all

create temp table nq_setup (
  email1 text, name1 text,
  email2 text, name2 text,
  add_example_chores boolean
);

insert into nq_setup values (
  -- ▼▼▼ TYPE YOUR DETAILS HERE ▼▼▼
  'person1@example.com', 'Person 1',
  'person2@example.com', 'Person 2',
  true   -- false = start with no chores
  -- ▲▲▲ ─────────────────────── ▲▲▲
);

-- =====================================================================
-- Nest Quest database setup
-- Run this whole file once in the Supabase SQL editor (Dashboard > SQL).
-- Stored: households, members, tasks, task_assignees, checkins, rewards.
-- Derived (never stored): what's due, progress, points, streaks.
-- =====================================================================

-- ---------- Types -----------------------------------------------------

-- A category's icon is either an emoji or a Material Symbols icon name.
create type public.icon_type as enum ('emoji', 'material');

-- ---------- Tables ----------------------------------------------------

create table public.households (
  id                uuid primary key default gen_random_uuid(),
  name              text not null default 'Our Nest',
  time_zone         text not null default 'America/Los_Angeles',
  weekly_target_pct int  not null default 80 check (weekly_target_pct between 1 and 100),
  current_reward    text check (length(current_reward) <= 80),
  created_at        timestamptz not null default now()
);

create table public.members (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  household_id   uuid not null references public.households(id) on delete cascade,
  display_name   text not null check (length(display_name) between 1 and 40),
  progress_style text not null default 'stars' check (progress_style in ('stars','hearts','flames')),
  show_percent   boolean not null default true,
  theme          text not null default 'calm'  check (theme in ('calm','neon')),
  view_mode      text not null default 'cards' check (view_mode in ('cards','list')),
  created_at     timestamptz not null default now(),
  unique (user_id, household_id)
);

-- Categories belong to a household and are managed in the app (Settings > Categories).
-- color is the one color the person picks; the app derives light and dark variants from it.
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 24),
  color        text not null default '#8f8a80' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon_type    public.icon_type not null default 'emoji',
  icon         text not null default '' check (length(icon) <= 40),
  sort_order   int  not null default 0,
  created_at   timestamptz not null default now(),
  unique (id, household_id)
);
create unique index categories_name_per_household on public.categories (household_id, lower(btrim(name)));

-- kind:   'recurring' (uses repeat) or 'one_off' (optional due_date)
-- mode:   'each'   = every person on the task does it
--         'either' = one check-in from anyone on the task covers everyone
-- repeat: 'daily'    = every day
--         'days'     = on the weekdays in days_of_week (0 = Sunday ... 6 = Saturday)
--         'per_week' = times_per_week times a week; days_of_week optionally limits which days
-- Slots per day: one per entry in times_of_day (e.g. 08:00 and 19:00), otherwise times_per_day.
create table public.tasks (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  title          text not null check (length(title) between 1 and 80),
  notes          text check (length(notes) <= 500),
  category_id    uuid not null,
  points         int  not null default 10 check (points between 0 and 100),
  kind           text not null default 'recurring' check (kind in ('recurring','one_off')),
  mode           text not null default 'each' check (mode in ('each','either')),
  repeat         text check (repeat in ('daily','days','per_week')),
  days_of_week   int[]  not null default '{}' check (days_of_week <@ '{0,1,2,3,4,5,6}'::int[]),
  times_of_day   time[] not null default '{}' check (cardinality(times_of_day) <= 24),
  times_per_day  int  not null default 1 check (times_per_day between 1 and 24),
  times_per_week int  not null default 1 check (times_per_week between 1 and 14),
  due_date       date,
  starts_on      date,
  archived_on    date,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (id, household_id),
  -- A category in use can't be deleted; delete_category() moves its tasks first.
  foreign key (category_id, household_id) references public.categories(id, household_id) on delete restrict,
  check ((kind = 'one_off' and repeat is null) or (kind = 'recurring' and repeat is not null)),
  check (repeat is distinct from 'days' or cardinality(days_of_week) > 0)
);

-- No rows for a task means "everyone in the household".
create table public.task_assignees (
  task_id      uuid not null,
  household_id uuid not null,
  user_id      uuid not null,
  primary key (task_id, user_id),
  foreign key (task_id, household_id) references public.tasks(id, household_id) on delete cascade,
  foreign key (user_id, household_id) references public.members(user_id, household_id) on delete cascade
);

-- One row per log. Only task_id (and optionally local_date) come from the app;
-- a trigger fills in the rest and picks the next free slot.
--   period_key: the day (daily/days), the Monday of the week (per_week), or 2000-01-01 (one-off)
--   scope:      the person for 'each' tasks, the all-zero uuid for 'either' tasks
create table public.checkins (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  task_id      uuid not null,
  user_id      uuid not null default auth.uid(),
  local_date   date not null,
  slot         int  not null,
  period_key   date not null,
  scope        uuid not null,
  points       int  not null default 0,
  created_at   timestamptz not null default now(),
  foreign key (task_id, household_id) references public.tasks(id, household_id) on delete cascade,
  foreign key (user_id, household_id) references public.members(user_id, household_id) on delete cascade,
  unique (task_id, period_key, slot, scope)
);
create index checkins_task_period_idx on public.checkins (task_id, period_key);
create index checkins_household_date_idx on public.checkins (household_id, local_date);

create table public.rewards (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  week_start   date not null,
  target_pct   int  not null check (target_pct between 1 and 100),
  reward       text check (length(reward) <= 80),
  unlocked_at  timestamptz,
  unique (household_id, week_start)
);

-- ---------- Small helpers ---------------------------------------------

create or replace function public.my_household() returns uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.members where user_id = auth.uid()
$$;

create or replace function public.household_today() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone h.time_zone)::date
  from public.households h where h.id = public.my_household()
$$;

-- Weeks start on Monday.
create or replace function public.week_start(d date) returns date
language sql immutable set search_path = '' as $$
  select (d - ((extract(isodow from d)::int - 1)))::date
$$;

-- Slots per period. Also readable from the API as a computed column: tasks?select=*,task_slots
create or replace function public.task_slots(t public.tasks) returns int
language sql immutable set search_path = '' as $$
  select case
    when t.kind = 'one_off'           then 1
    when t.repeat = 'per_week'        then t.times_per_week
    when cardinality(t.times_of_day) > 0 then cardinality(t.times_of_day)
    else t.times_per_day end
$$;

create or replace function public.streak_bonus() returns int
language sql immutable as $$ select 5 $$;

-- Who is on each task (no assignee rows = everyone).
create view public.task_people with (security_invoker = true) as
select t.id as task_id, t.household_id, m.user_id
from public.tasks t
join public.members m on m.household_id = t.household_id
where not exists (select 1 from public.task_assignees a where a.task_id = t.id)
   or exists (select 1 from public.task_assignees a where a.task_id = t.id and a.user_id = m.user_id);

-- Who a task is "owed by": one row per person for 'each', one shared row (user_id null) for 'either'.
create view public.task_units with (security_invoker = true) as
select distinct p.task_id, p.household_id,
       case when t.mode = 'each' then p.user_id end as user_id
from public.task_people p
join public.tasks t on t.id = p.task_id;

-- ---------- Triggers ----------------------------------------------------

create or replace function public.tasks_before_write() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare today date;
begin
  select (now() at time zone h.time_zone)::date into today
  from public.households h where h.id = new.household_id;
  if tg_op = 'INSERT' then
    new.starts_on := coalesce(new.starts_on, today);
    new.created_by := auth.uid();
  else
    new.starts_on := coalesce(new.starts_on, old.starts_on, today);
    new.created_by := old.created_by;
    if new.household_id <> old.household_id then
      raise exception 'Tasks can''t move between households';
    end if;
  end if;
  if new.kind = 'one_off' then new.repeat := null; end if;
  if new.kind = 'recurring' then new.due_date := null; end if;
  -- archiving always uses the household's today
  if new.archived_on is not null and (tg_op = 'INSERT' or old.archived_on is null) then
    new.archived_on := today;
  end if;
  new.times_of_day := array(select distinct x from unnest(new.times_of_day) x order by x);
  new.days_of_week := array(select distinct x from unnest(new.days_of_week) x order by x);
  return new;
end $$;

create trigger tasks_before_write
before insert or update on public.tasks
for each row execute function public.tasks_before_write();

create or replace function public.checkins_before_insert() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  t public.tasks;
  today date;
  n int;
  dow int;
begin
  select * into t from public.tasks where id = new.task_id;
  if not found then raise exception 'Task not found'; end if;
  if t.archived_on is not null then raise exception 'This task was removed'; end if;

  new.household_id := t.household_id;
  new.user_id := coalesce(new.user_id, auth.uid());
  select (now() at time zone h.time_zone)::date into today
  from public.households h where h.id = t.household_id;
  new.local_date := coalesce(new.local_date, today);

  if new.local_date > today then raise exception 'Can''t log a day that hasn''t happened yet'; end if;
  if new.local_date < today - 7 then raise exception 'You can log up to a week back'; end if;
  if not exists (select 1 from public.task_people p
                 where p.task_id = t.id and p.user_id = new.user_id) then
    raise exception 'You''re not on this task';
  end if;

  if t.kind = 'recurring' then
    dow := extract(dow from new.local_date)::int;
    if new.local_date < t.starts_on then raise exception 'This task hadn''t started yet'; end if;
    if cardinality(t.days_of_week) > 0 and t.repeat in ('days','per_week')
       and not (dow = any(t.days_of_week)) then
      raise exception 'This task isn''t scheduled that day';
    end if;
  end if;

  new.period_key := case
    when t.kind = 'one_off'     then date '2000-01-01'
    when t.repeat = 'per_week'  then public.week_start(new.local_date)
    else new.local_date end;
  new.scope := case when t.mode = 'each' then new.user_id
                    else '00000000-0000-0000-0000-000000000000'::uuid end;

  n := public.task_slots(t);
  if new.slot is null then
    select min(s) into new.slot
    from generate_series(0, n - 1) s
    where not exists (select 1 from public.checkins c
                      where c.task_id = t.id and c.period_key = new.period_key
                        and c.scope = new.scope and c.slot = s);
    if new.slot is null then raise exception 'Already done'; end if;
  elsif new.slot < 0 or new.slot >= n then
    raise exception 'That slot doesn''t exist';
  end if;

  new.points := t.points;
  return new;
end $$;

create trigger checkins_before_insert
before insert on public.checkins
for each row execute function public.checkins_before_insert();

-- Every new household starts with nine categories; edit, add or remove them in the app.
create or replace function public.households_after_insert() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.categories (household_id, name, color, icon_type, icon, sort_order) values
    (new.id, 'Self care', '#e07aa8', 'emoji', '🧴', 1),
    (new.id, 'Health',    '#e0705f', 'emoji', '💧', 2),
    (new.id, 'Fitness',   '#8f6fd6', 'emoji', '🏋️', 3),
    (new.id, 'Cleaning',  '#6f8fe0', 'emoji', '🧽', 4),
    (new.id, 'Laundry',   '#4cb597', 'emoji', '🧺', 5),
    (new.id, 'Kitchen',   '#d9b42c', 'emoji', '🍳', 6),
    (new.id, 'Plants',    '#8fa23f', 'emoji', '🪴', 7),
    (new.id, 'Errands',   '#e0944a', 'emoji', '🛒', 8),
    (new.id, 'Other',     '#8f8a80', 'emoji', '✨', 9);
  return null;
end $$;

create trigger households_after_insert
after insert on public.households
for each row execute function public.households_after_insert();

-- Delete a category, first moving any tasks in it (including removed ones) to another category.
create or replace function public.delete_category(p_id uuid, p_move_to uuid default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare hid uuid := public.my_household();
begin
  if hid is null then raise exception 'Not a member of a household'; end if;
  if exists (select 1 from public.tasks where category_id = p_id) then
    if p_move_to is null or p_move_to = p_id then
      raise exception 'Pick another category for the tasks in this one';
    end if;
    if not exists (select 1 from public.categories where id = p_move_to and household_id = hid) then
      raise exception 'That category doesn''t exist';
    end if;
    update public.tasks set category_id = p_move_to where category_id = p_id and household_id = hid;
  end if;
  delete from public.categories where id = p_id and household_id = hid;
  if not found then raise exception 'Category not found'; end if;
end $$;

-- ---------- Derived data ------------------------------------------------

-- Everything that is due between two dates, with how much of it is done.
--   period 'day'  : one row per scheduled day (daily / days)
--   period 'week' : one row per week (per_week), day = that Monday
--   period 'once' : one-offs, on the day they were done; if not done yet, on their
--                   due date, or today when overdue or undated
create or replace function public.occurrences(p_from date, p_to date)
returns table (task_id uuid, user_id uuid, period text, period_key date, day date,
               slots_due int, slots_done int, points int)
language sql stable security invoker set search_path = '' as $$
with
today as (select public.household_today() as d),
days  as (select g::date as d from generate_series(p_from, p_to, interval '1 day') g),
weeks as (select distinct public.week_start(d) as w from days),
units as (select u.task_id, u.user_id from public.task_units u),
occ as (
  select t.id as task_id, u.user_id, 'day'::text as period, d.d as period_key, d.d as day,
         public.task_slots(t) as slots_due
  from public.tasks t
  join units u on u.task_id = t.id
  cross join days d
  where t.kind = 'recurring' and t.repeat in ('daily','days')
    and d.d >= t.starts_on
    and (t.archived_on is null or d.d < t.archived_on)
    and (t.repeat = 'daily' or extract(dow from d.d)::int = any(t.days_of_week))
  union all
  select t.id, u.user_id, 'week', w.w, w.w, public.task_slots(t)
  from public.tasks t
  join units u on u.task_id = t.id
  cross join weeks w
  where t.kind = 'recurring' and t.repeat = 'per_week'
    and w.w + 6 >= t.starts_on
    and (t.archived_on is null or w.w < t.archived_on)
  union all
  select t.id, u.user_id, 'once', date '2000-01-01', o.day, 1
  from public.tasks t
  join units u on u.task_id = t.id
  cross join lateral (
    select coalesce(
      (select min(c.local_date) from public.checkins c
        where c.task_id = t.id and (u.user_id is null or c.user_id = u.user_id)),
      case when t.archived_on is not null then null
           when t.due_date is null or t.due_date < (select d from today) then (select d from today)
           else t.due_date end) as day
  ) o
  where t.kind = 'one_off' and o.day between p_from and p_to
)
select o.task_id, o.user_id, o.period, o.period_key, o.day, o.slots_due,
       coalesce(c.n, 0)::int, coalesce(c.pts, 0)::int
from occ o
left join lateral (
  select count(*) as n, sum(c.points) as pts
  from public.checkins c
  where c.task_id = o.task_id and c.period_key = o.period_key
    and (o.user_id is null or c.user_id = o.user_id)
) c on true
$$;

-- For each recurring task and person, how long the run of fully done periods is
-- at each period (0 when that period isn't fully done).
create or replace function public.streak_runs(p_from date, p_to date)
returns table (task_id uuid, user_id uuid, period text, period_key date, complete boolean, run_len int)
language sql stable security invoker set search_path = '' as $$
with o as (
  select x.*, (x.slots_done >= x.slots_due) as complete
  from public.occurrences(p_from, p_to) x
  where x.period in ('day','week')
),
g as (
  select o.*,
         row_number() over (partition by o.task_id, o.user_id order by o.period_key)
       - row_number() over (partition by o.task_id, o.user_id, o.complete order by o.period_key) as grp
  from o
)
select g.task_id, g.user_id, g.period, g.period_key, g.complete,
       case when g.complete
            then (row_number() over (partition by g.task_id, g.user_id, g.complete, g.grp
                                     order by g.period_key))::int
            else 0 end
from g
$$;

-- Current streak per task and person. Today (or this week) only counts once it's done,
-- so an unfinished today doesn't break yesterday's streak.
create or replace function public.task_streaks()
returns table (task_id uuid, user_id uuid, period text, streak int)
language sql stable security invoker set search_path = '' as $$
with today as (select public.household_today() as d),
r as (select s.* from today, public.streak_runs(today.d - 180, today.d) s)
select distinct on (r.task_id, r.user_id) r.task_id, r.user_id, r.period, r.run_len
from r, today
where not (not r.complete and r.period_key =
           case r.period when 'week' then public.week_start(today.d) else today.d end)
order by r.task_id, r.user_id, r.period_key desc
$$;

-- Points per person for a date range: check-in points plus streak bonuses.
-- A bonus is earned for every fully done day once a task's streak reaches 3 days,
-- and every fully done week once a weekly task's streak reaches 2 weeks.
-- Shared ('either') streak bonuses go to everyone on the task.
create or replace function public.points_summary(p_from date, p_to date)
returns table (user_id uuid, checkin_points int, bonus_points int)
language sql stable security invoker set search_path = '' as $$
with m as (
  select mm.user_id from public.members mm where mm.household_id = public.my_household()
),
cp as (
  select c.user_id, sum(c.points) as pts
  from public.checkins c
  where c.household_id = public.my_household() and c.local_date between p_from and p_to
  group by c.user_id
),
runs as (
  select r.* from public.streak_runs(p_from - 120, p_to) r
  where r.period_key between p_from and p_to
    and ((r.period = 'day' and r.run_len >= 3) or (r.period = 'week' and r.run_len >= 2))
),
bp as (
  select p.user_id, count(*) * public.streak_bonus() as pts
  from runs r
  join public.task_people p on p.task_id = r.task_id and (r.user_id is null or p.user_id = r.user_id)
  group by p.user_id
)
select m.user_id, coalesce(cp.pts, 0)::int, coalesce(bp.pts, 0)::int
from m left join cp on cp.user_id = m.user_id left join bp on bp.user_id = m.user_id
$$;

-- Today's ring per person: share of today's tasks done, with partial credit
-- (3 of 8 glasses of water = 0.375 of a task). Weekly tasks are left out of the daily ring.
create or replace function public.today_summary()
returns table (user_id uuid, due int, done numeric, checkin_points int, bonus_points int)
language sql stable security invoker set search_path = '' as $$
with d as (select public.household_today() as t),
o as (select x.* from d, public.occurrences(d.t, d.t) x where x.period <> 'week'),
po as (
  select p.user_id, least(o.slots_done, o.slots_due)::numeric / o.slots_due as frac
  from o join public.task_people p
    on p.task_id = o.task_id and (o.user_id is null or p.user_id = o.user_id)
),
agg as (select po.user_id, count(*) as due, sum(po.frac) as done from po group by po.user_id),
pts as (select s.* from d, public.points_summary(d.t, d.t) s)
select pts.user_id, coalesce(agg.due, 0)::int, round(coalesce(agg.done, 0), 3),
       pts.checkin_points, pts.bonus_points
from pts left join agg on agg.user_id = pts.user_id
$$;

-- The household's week: everything due Monday to Sunday, partial credit, against the target.
create or replace function public.week_summary(p_week_start date default null)
returns table (week_start date, due int, done numeric, pct int, target_pct int,
               reward text, unlocked_at timestamptz)
language sql stable security invoker set search_path = '' as $$
with w as (select coalesce(public.week_start(p_week_start),
                           public.week_start(public.household_today())) as ws),
o as (select x.* from w, public.occurrences(w.ws, w.ws + 6) x),
agg as (select count(*) as due,
               coalesce(sum(least(o.slots_done, o.slots_due)::numeric / o.slots_due), 0) as done
        from o),
h as (select * from public.households where id = public.my_household()),
r as (select rw.* from public.rewards rw, w
      where rw.household_id = public.my_household() and rw.week_start = w.ws)
select w.ws, agg.due::int, round(agg.done, 3),
       case when agg.due = 0 then 0 else floor(100 * agg.done / agg.due)::int end,
       coalesce(r.target_pct, h.weekly_target_pct),
       case when r.id is not null then r.reward else h.current_reward end,
       r.unlocked_at
from w cross join agg cross join h left join r on true
$$;

-- Marks the week's reward as unlocked once the target is reached. Stays unlocked after that.
create or replace function public.check_week_unlock(p_week_start date) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  hid uuid := public.my_household();
  ws  date := public.week_start(p_week_start);
  s   record;
begin
  if hid is null then return; end if;
  insert into public.rewards (household_id, week_start, target_pct, reward)
  select h.id, ws, h.weekly_target_pct, h.current_reward
  from public.households h where h.id = hid
  on conflict (household_id, week_start) do nothing;

  select * into s from public.week_summary(ws);
  if s.due > 0 and s.pct >= s.target_pct then
    update public.rewards set unlocked_at = now()
    where household_id = hid and week_start = ws and unlocked_at is null;
  end if;
end $$;

create or replace function public.checkins_after_insert() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.check_week_unlock(new.local_date);
  return null;
end $$;

create trigger checkins_after_insert
after insert on public.checkins
for each row execute function public.checkins_after_insert();

-- Set the weekly target and reward. Also updates this week, unless it's already unlocked.
create or replace function public.set_reward(p_target int, p_reward text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  hid uuid := public.my_household();
  ws  date := public.week_start(public.household_today());
  rw  text := nullif(btrim(p_reward), '');
begin
  if hid is null then raise exception 'Not a member of a household'; end if;
  update public.households set weekly_target_pct = p_target, current_reward = rw where id = hid;
  insert into public.rewards (household_id, week_start, target_pct, reward)
  values (hid, ws, p_target, rw)
  on conflict (household_id, week_start) do update
    set target_pct = excluded.target_pct, reward = excluded.reward
    where public.rewards.unlocked_at is null;
  perform public.check_week_unlock(ws);
end $$;

-- ---------- Row-level security -----------------------------------------
-- Every row is limited to the household of the signed-in person.

alter table public.households     enable row level security;
alter table public.categories     enable row level security;
alter table public.members        enable row level security;
alter table public.tasks          enable row level security;
alter table public.task_assignees enable row level security;
alter table public.checkins       enable row level security;
alter table public.rewards        enable row level security;

create policy "households: read own" on public.households
  for select to authenticated using (id = public.my_household());
create policy "households: update own" on public.households
  for update to authenticated using (id = public.my_household()) with check (id = public.my_household());

create policy "categories: read household" on public.categories
  for select to authenticated using (household_id = public.my_household());
create policy "categories: add" on public.categories
  for insert to authenticated with check (household_id = public.my_household());
create policy "categories: edit" on public.categories
  for update to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy "categories: delete" on public.categories
  for delete to authenticated using (household_id = public.my_household());

create policy "members: read household" on public.members
  for select to authenticated using (household_id = public.my_household());
create policy "members: update self" on public.members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and household_id = public.my_household());

create policy "tasks: read household" on public.tasks
  for select to authenticated using (household_id = public.my_household());
create policy "tasks: add" on public.tasks
  for insert to authenticated with check (household_id = public.my_household());
create policy "tasks: edit" on public.tasks
  for update to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy "tasks: delete" on public.tasks
  for delete to authenticated using (household_id = public.my_household());

create policy "assignees: read household" on public.task_assignees
  for select to authenticated using (household_id = public.my_household());
create policy "assignees: add" on public.task_assignees
  for insert to authenticated with check (household_id = public.my_household());
create policy "assignees: remove" on public.task_assignees
  for delete to authenticated using (household_id = public.my_household());

create policy "checkins: read household" on public.checkins
  for select to authenticated using (household_id = public.my_household());
create policy "checkins: log for yourself" on public.checkins
  for insert to authenticated
  with check (household_id = public.my_household() and user_id = auth.uid());
-- Undo: your own check-ins, or any check-in on a shared ('either') task.
create policy "checkins: undo" on public.checkins
  for delete to authenticated
  using (household_id = public.my_household()
         and (user_id = auth.uid() or scope = '00000000-0000-0000-0000-000000000000'::uuid));

create policy "rewards: read household" on public.rewards
  for select to authenticated using (household_id = public.my_household());
create policy "rewards: add" on public.rewards
  for insert to authenticated with check (household_id = public.my_household());
create policy "rewards: update" on public.rewards
  for update to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

-- ---------- API access ---------------------------------------------------
-- Explicit grants, so this works with "Grant API access to new tables
-- automatically" turned off. Only signed-in people (the authenticated role)
-- get access, and RLS above still limits them to their own household.
-- Signed-out visitors (anon) get nothing; sign-in itself doesn't need table access.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;

grant usage on schema public to authenticated;
grant select, update (name, time_zone, weekly_target_pct, current_reward)
  on public.households to authenticated;
grant select, update (display_name, progress_style, show_percent, theme, view_mode)
  on public.members to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update (name, color, icon_type, icon, sort_order), delete on public.categories to authenticated;
grant select, insert, delete on public.task_assignees to authenticated;
grant select, insert, delete on public.checkins to authenticated;
grant select, insert, update on public.rewards to authenticated;
grant select on public.task_people, public.task_units to authenticated;
grant execute on all functions in schema public to authenticated;

-- ---------- Live sync ----------------------------------------------------
alter publication supabase_realtime
  add table public.households, public.members, public.categories, public.tasks,
            public.task_assignees, public.checkins, public.rewards;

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
