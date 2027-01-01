// Turns tasks + today's occurrences + check-ins into what the Today screen shows.
import { slotsFor, dow } from './util.js';

export function peopleOn(s, task) {
  const rows = s.assignees.filter((a) => a.task_id === task.id).map((a) => a.user_id);
  return rows.length ? rows : s.members.map((m) => m.user_id);
}

export function buildBoard(s) {
  const me = s.me.user_id;
  const occByTask = {};
  for (const o of s.occ) (occByTask[o.task_id] ||= []).push(o);
  const out = { today: [], week: [], todo: [], upcoming: [] };

  for (const t of s.tasks) {
    const rows = occByTask[t.id] || [];
    const people = peopleOn(s, t);
    let section, periodKey;
    if (rows.length) {
      periodKey = rows[0].period_key;
      section = rows[0].period === 'day' ? 'today' : rows[0].period === 'week' ? 'week' : 'todo';
    } else if (t.kind === 'one_off') {
      const doneBefore = s.checkins.some((c) => c.task_id === t.id);
      if (doneBefore || !t.due_date || t.due_date <= s.today) continue;
      section = 'upcoming';
      periodKey = '2000-01-01';
    } else {
      continue; // not scheduled today
    }

    const due = slotsFor(t);
    const onIt = people.includes(me);
    const mine = t.mode === 'either'
      ? rows.find((r) => r.user_id === null)
      : rows.find((r) => r.user_id === me);
    const others = t.mode === 'each'
      ? rows.filter((r) => r.user_id && r.user_id !== me)
          .map((r) => ({ member: s.members.find((m) => m.user_id === r.user_id), done: r.slots_done, due: r.slots_due }))
      : [];

    const scoped = s.checkins
      .filter((c) => c.task_id === t.id && c.period_key === periodKey && (t.mode === 'either' || c.user_id === me))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const undoable = scoped.filter((c) => c.user_id === me || t.mode === 'either');
    const done = mine ? Math.min(mine.slots_done, due) : 0;
    const allowedToday = !(t.repeat === 'per_week' && t.days_of_week?.length && !t.days_of_week.includes(dow(s.today)));
    const streakRow = s.streaks.find((x) => x.task_id === t.id && x.user_id === (t.mode === 'either' ? null : me));

    const item = {
      task: t, section, periodKey, people, onIt, due, done,
      complete: mine ? done >= due : others.length > 0 && others.every((o) => o.done >= o.due),
      others, scoped, undoable,
      canAct: onIt && allowedToday && !!(mine || section === 'upcoming'),
      allowedToday,
      streak: streakRow?.streak || 0, streakPeriod: streakRow?.period,
      firstTime: (t.times_of_day || [])[0] || '99:99',
    };
    out[section].push(item);
  }

  const order = (a, b) => (a.complete - b.complete) || (a.firstTime < b.firstTime ? -1 : a.firstTime > b.firstTime ? 1 : 0)
    || a.task.title.localeCompare(b.task.title);
  for (const k of Object.keys(out)) out[k].sort(order);
  out.upcoming.sort((a, b) => (a.task.due_date < b.task.due_date ? -1 : 1));
  return out;
}
