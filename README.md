# Nest Quest

A shared, gamified household task tracker for two people. Check things off, fill your daily ring, keep streaks going, and hit a weekly goal together to unlock a reward you choose.

It runs as a website on GitHub Pages that you can add to your phone's home screen, with Supabase holding the data and keeping both phones in sync live.

## What it does

- **Recurring and one-off tasks.** Every day, weekdays, weekends, certain days, or "3 times a week" (optionally only on some days). Once a day, several times a day (water, 8 times), or at set times (skincare at 8 AM and 7 PM). One-offs can have a due date, like booking a hotel before a trip.
- **Each or either.** "Each" tasks are tracked per person (skincare). "Either" tasks are done once anyone logs them (watering plants), and either of you can undo them.
- **Points, three looks.** Every check-in earns the task's points. Each person shows theirs as stars, hearts or a progress bar.
- **Daily ring with partial credit.** Today's progress is how much of what's due is done, so 3 of 8 glasses of water counts as part of a task.
- **Streaks.** A run of fully done days (or weeks, for weekly tasks). From 3 days or 2 weeks in a row, each one earns a 5 point bonus.
- **Weekly goal and reward.** Set a target (like 80% of the week's tasks) and a reward. Hitting it unlocks the reward for that week.
- **Two looks per person.** "Calm and light" or "Dark neon", plus cards or a list. Each person's choice is saved to their account.
- **Live sync.** A check-in on one phone shows up on the other within a second or two.

## How it's built

- **No build step.** Plain HTML, CSS and JavaScript modules in `web/`. GitHub Pages serves the folder as is, so there's nothing to install or compile, and any file can be edited straight on GitHub.
- **Supabase** for Postgres, sign-in and live updates. `supabase-js` is vendored in `web/vendor/` (MIT licence) so the app doesn't depend on a CDN and works offline once installed.
- **Database does the maths.** The database stores only tasks and check-ins. What's due today, progress, points, streaks and the weekly goal are worked out by SQL functions (`occurrences`, `today_summary`, `week_summary`, `task_streaks`, `points_summary`), so nothing can drift out of sync.
- **Security.** Sign-in is a 6-digit code emailed by Supabase (not a magic link, because an iPhone home screen app keeps its own storage apart from Safari). Public sign-ups are off. Row-level security on every table limits each person to their own household, and signed-out visitors get no access at all. That's why the publishable key in `web/js/config.js` is safe to be public.
- **Installable.** `manifest.webmanifest` and a service worker (`web/sw.js`) make it a home screen app with an offline shell.

```
web/                     the site GitHub Pages serves
  index.html
  css/theme.css          every color, font, radius and spacing, for both themes
  css/app.css            layout and components (uses only theme variables)
  js/config.js           Supabase URL and publishable key
  js/app.js              state, routing, actions
  js/views.js            screens
  js/board.js            builds the Today screen from tasks and check-ins
  js/components.js       icons, arc gauge, rings, stars/hearts
  js/api.js              all Supabase calls
  js/util.js             dates and labels
supabase/
  schema.sql             tables, rules, functions (run once)
  setup.sql              creates your household and links the two accounts
  seed.sql               optional example chores
.github/workflows/pages.yml   deploys web/ to GitHub Pages on every push to main
```

## Setup

You've already created the Supabase project, and its URL and publishable key are in `web/js/config.js`.

### 1. Create the database

In Supabase, open **SQL Editor**, paste all of `supabase/schema.sql`, and run it.

This project has "Grant API access to new tables automatically" turned off and "Enable RLS automatically" turned on. That's fine: `schema.sql` grants access explicitly, and only to signed-in users (the `authenticated` role), and turns on row-level security for every table itself.

### 2. Lock down sign-in

1. **Authentication > Sign In / Providers**: turn off **Allow new users to sign up**. Keep the **Email** provider on.
2. **Authentication > Emails > Magic Link** template: make sure the email shows the code. Replace the body with something like:
   ```html
   <h2>Your Nest Quest code</h2>
   <p>Type this code in the app: <strong>{{ .Token }}</strong></p>
   ```
   The same code works for sign-in on any device. If your project shows an **Email OTP Length** setting, 6 is what the app expects (it also accepts longer codes).
3. **Authentication > URL Configuration**: set **Site URL** to your Pages address, `https://rohitsuresh1993.github.io/nest-quest/`.

**About email delivery.** Supabase's built-in email only sends to people on your Supabase organization's team, and only a few emails an hour. Two ways to make sure both of you get codes:
- Invite the second person's email to your Supabase organization (Organization settings > Team), or
- Set up your own SMTP under **Authentication > Emails > SMTP Settings** (for example a free Resend or Brevo account). This also lifts the hourly limit.

You only sign in once per device, so the low limit rarely matters day to day.

### 3. Add the two of you

1. **Authentication > Users > Add user > Create new user**, once for each of you. Use your real email, any long random password (the app never uses it), and tick **Auto Confirm User**.
2. In **SQL Editor**, paste `supabase/setup.sql`, change the two example emails and names to yours, and run it. (Edit them in the SQL editor only. Please don't commit your emails to this public repo.)
3. Optional: run `supabase/seed.sql` to start with the example chores. You can edit or remove any of them in the app.

### 4. Turn on GitHub Pages

In this repo on GitHub: **Settings > Pages > Build and deployment > Source: GitHub Actions**. After that, every push to `main` deploys `web/` automatically (see the **Actions** tab). The site will be at:

**https://rohitsuresh1993.github.io/nest-quest/**

### 5. Put it on your phones

- **iPhone:** open the link in Safari, tap **Share > Add to Home Screen**, then open Nest Quest from the home screen and sign in there (it keeps its own sign-in, separate from Safari).
- **Android:** open it in Chrome and tap **Install app** (or menu > **Add to Home screen**).

## Good to know

- **Free Supabase projects pause after about a week with no activity.** Daily use keeps it awake. If it ever pauses, press **Restore** on the project in the Supabase dashboard; nothing is lost.
- **Days and weeks** follow the household time zone (Settings in the app, default America/Los_Angeles). Weeks start on Monday.
- **Logging late.** You can log a check-in for today or up to a week back through the database, but the app currently logs for today only.
- **Removing a task** hides it from now on but keeps its history, so past points and weeks don't change.

## Changing the look

All colors, fonts, corner radii and spacing are CSS variables in `web/css/theme.css`, with one block for **calm** and one for **neon**. The four category colors (`--olive`, `--pink`, `--butter`, `--blue`) each have a soft fill and a `-strong` accent. Change values there and both the cards and list views follow.

## Running it locally

```sh
cd web
python3 -m http.server 8000
# open http://localhost:8000
```

It talks to the same Supabase project, so sign in with your code as usual. Add `http://localhost:8000` under **Authentication > URL Configuration > Redirect URLs** if Supabase asks for it.

## How points work, in detail

- Each check-in earns the task's points at the time you log it (changing a task's points later doesn't rewrite history).
- Stars and hearts: one per 10 points earned today.
- Streak bonus: 5 points for every fully done day once a task's streak reaches 3, and every fully done week once a weekly task's streak reaches 2. Shared ("either") streak bonuses go to everyone on the task. The bonus amount is `public.streak_bonus()` in `schema.sql`.
- Daily ring: each task due today counts as one, with partial credit for multi-step tasks. Weekly tasks ("3 times a week") count toward the week, not the daily ring.
- Weekly goal: every task due Monday to Sunday, with partial credit, against the household target. Once reached, that week stays unlocked.
