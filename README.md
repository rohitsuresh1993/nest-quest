# Nest Quest

A shared, gamified household task tracker for two people. Check things off, fill your daily ring, keep streaks going, and hit a weekly goal together to unlock a reward you choose.

It runs as a website on GitHub Pages that you can add to your phone's home screen, with Supabase holding the data and keeping both phones in sync live.

## What it does

- **Recurring and one-off tasks.** Every day, weekdays, weekends, certain days, or "3 times a week" (optionally only on some days). Once a day, several times a day (water, 8 times), or at set times (skincare at 8 AM and 7 PM). One-offs can have a due date, like booking a hotel before a trip.
- **Each or either.** "Each" tasks are tracked per person (skincare). "Either" tasks are done once anyone logs them (watering plants), and either of you can undo them.
- **Week first.** The app opens on the week: each task shows Monday to Sunday dots that fill in on done days, weekly tasks show the last four weeks, and "3 times a week" tasks show a row of icons. Today is one tap away.
- **Icons that fill in.** Repeated tasks (water 8 times a day, gym 3 times a week) show that many grey stars, hearts or flames that fill in as you log. Each person picks their icon.
- **Percentages are optional.** Each person can show or hide the % gauge and numbers.
- **Your own categories.** Add, rename, reorder and remove categories, each with a color and an emoji or Material icon. Light and dark versions of the color are worked out for you.
- **Points.** Every check-in earns the task's points, shown as your icons (one per 10 points).
- **Partial credit.** Progress counts how much of what's due is done, so 3 of 8 glasses of water counts as part of a task.
- **Streaks.** A run of fully done days (or weeks, for weekly tasks). From 3 days or 2 weeks in a row, each one earns a 5 point bonus.
- **Weekly goal and reward.** Set a target (like 80% of the week's tasks) and a reward. Hitting it unlocks the reward for that week.
- **Two looks per person.** "Calm and light" or "Dark neon", plus cards or a list. Each person's choices are saved to their account.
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
  nest-quest-setup.sql   the one file to paste into Supabase (built by build.sh)
  schema.sql             tables, rules and functions, for reading or reuse
  header.sql, household.sql, build.sh   the pieces nest-quest-setup.sql is built from
.github/workflows/pages.yml   deploys web/ to GitHub Pages on every push to main
```

## Setup

Your Supabase project's URL and publishable key are already in `web/js/config.js`. Everything below is done once.

### 1. Lock down sign-in (Supabase > Authentication)

1. **Sign In / Providers:** turn off **Allow new users to sign up**. Keep **Email** on.
2. **Emails > Magic Link** template: replace the body so the email shows the code, for example:
   ```html
   <h2>Your Nest Quest code</h2>
   <p>Type this code in the app: <strong>{{ .Token }}</strong></p>
   ```
3. **URL Configuration:** set **Site URL** to `https://rohitsuresh1993.github.io/nest-quest/`.

### 2. Add the two of you (Authentication > Users)

**Add user > Create new user**, once for each of you: your real email, any long random password (the app never uses it), and tick **Auto Confirm User**.

**About email delivery:** Supabase's built-in email only sends to people on your Supabase organization's team, a few emails an hour. So invite the second person's email under **Organization settings > Team**, or set up your own email sender under **Authentication > Emails > SMTP Settings** (for example a free Resend or Brevo account). You only sign in once per device.

### 3. Run the setup file (Supabase > SQL Editor)

1. Open `supabase/nest-quest-setup.sql`.
2. In the box near the top, replace the two example emails and names with yours (please do this in the SQL editor only, not in this public repo). Change `true` to `false` if you'd rather start without the sample chores.
3. Paste the whole file into a new query in the **SQL Editor** and press **Run**.

It creates the tables, security rules and grants (this project has automatic API access turned off, so the file grants access itself, only to signed-in users), your household, nine starter categories and the sample week. If anything fails, nothing is saved, so fix it and run the whole file again.

### 4. Turn on GitHub Pages and merge

In this repo on GitHub: **Settings > Pages > Build and deployment > Source: GitHub Actions**. Then merge the pull request. Every push to `main` deploys `web/` (see the **Actions** tab) to:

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

All colors, fonts, corner radii and spacing are CSS variables in `web/css/theme.css`, with one block for **calm** and one for **neon**. Category colors come from the categories themselves: `categoryVars` in `web/js/util.js` turns each category's one color into a soft card fill and a dark label color for calm, and a soft neon accent for dark neon, so both looks stay readable whatever color you pick.

Material icons come from Google's Material Symbols font. The picker lists common ones, and any other name from fonts.google.com/icons can be typed in.

## Changing the database

Edit `supabase/schema.sql`, then run `sh supabase/build.sh` to rebuild `nest-quest-setup.sql`. Once your project is set up, apply changes as small SQL snippets in the SQL Editor rather than re-running the whole file.

## Running it locally

```sh
cd web
python3 -m http.server 8000
# open http://localhost:8000
```

It talks to the same Supabase project, so sign in with your code as usual. Add `http://localhost:8000` under **Authentication > URL Configuration > Redirect URLs** if Supabase asks for it.

## How points work, in detail

- Each check-in earns the task's points at the time you log it (changing a task's points later doesn't rewrite history).
- Stars, hearts or flames next to your name: one per 10 points.
- Streak bonus: 5 points for every fully done day once a task's streak reaches 3, and every fully done week once a weekly task's streak reaches 2. Shared ("either") streak bonuses go to everyone on the task. The bonus amount is `public.streak_bonus()` in `schema.sql`.
- Daily ring: each task due today counts as one, with partial credit for multi-step tasks. Weekly tasks ("3 times a week") count toward the week, not the daily ring.
- Weekly goal: every task due Monday to Sunday, with partial credit, against the household target. Once reached, that week stays unlocked.
