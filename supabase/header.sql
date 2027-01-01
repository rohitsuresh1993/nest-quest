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
