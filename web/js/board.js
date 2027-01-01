// Turns tasks + today's occurrences + check-ins into what the Today screen shows.
import { slotsFor, dow, addDays, weekStart } from './util.js';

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

// Which strip suits a task: a row of icons for "N times a week", the last 4 weeks
// for weekly tasks (one day a week, or once a week), otherwise Monday to Sunday.
export function stripKind(t) {
  if (t.kind !== 'recurring') return 'once';
  if (t.repeat === 'per_week') return t.times_per_week === 1 ? 'weeks' : 'pips';
  if (t.repeat === 'days' && t.days_of_week?.length === 1) return 'weeks';
  return 'days';
}

// This person's rows for a task (their own for 'each', the shared one for 'either').
// Falls back to the first other person's rows when they aren't on the task.
function unitRows(s, t, rows) {
  const me = s.me.user_id;
  let mine = t.mode === 'either' ? rows.filter((r) => r.user_id === null) : rows.filter((r) => r.user_id === me);
  let whose = null;
  if (!mine.length) {
    const other = rows.find((r) => r.user_id);
    if (other) {
      mine = rows.filter((r) => r.user_id === other.user_id);
      whose = s.members.find((m) => m.user_id === other.user_id);
    }
  }
  return { mine, whose };
}

export function daysStrip(s, mine, canActToday) {
  return Array.from({ length: 7 }, (_, n) => addDays(s.ws, n)).map((d) => {
    const r = mine.find((x) => x.day === d && x.period === 'day');
    if (!r) return { d, state: 'off' };
    const done = Math.min(r.slots_done, r.slots_due);
    const state = done >= r.slots_due ? 'done'
      : d < s.today ? (done > 0 ? 'partial' : 'missed')
      : d === s.today ? (done > 0 ? 'partial' : 'today') : 'future';
    return { d, state, done, due: r.slots_due, canAct: canActToday && d === s.today && state !== 'done' };
  });
}

export function weeksStrip(s, mine) {
  return [-21, -14, -7, 0].map((n) => addDays(s.ws, n)).map((w) => {
    const rs = mine.filter((x) => weekStart(x.day) === w);
    if (!rs.length) return { w, state: 'off' };
    if (rs.every((x) => x.slots_done >= x.slots_due)) return { w, state: 'done' };
    if (w < s.ws) return { w, state: 'missed' };
    const dueDay = rs[0].period === 'week' ? s.today : rs[0].day;
    return { w, state: dueDay < s.today ? 'missed' : dueDay === s.today ? 'today' : 'future' };
  });
}

// History rows for one task, for the small strips on the Today screen.
export function historyFor(s, t) {
  const rows = s.histOcc.filter((o) => o.task_id === t.id);
  return unitRows(s, t, rows).mine;
}

export function buildWeek(s) {
  const me = s.me.user_id;
  const days = Array.from({ length: 7 }, (_, n) => addDays(s.ws, n));
  const byTask = {};
  for (const o of s.histOcc) (byTask[o.task_id] ||= []).push(o);
  const items = [];

  for (const t of s.tasks) {
    const all = byTask[t.id] || [];
    const rows = all.filter((o) => o.day >= s.ws || (o.period === 'week' && o.period_key === s.ws));
    if (!rows.length) continue;
    const people = peopleOn(s, t);
    const onIt = people.includes(me);
    const { mine, whose } = unitRows(s, t, rows);
    if (!mine.length) continue;
    const kind = stripKind(t);
    const todayCan = onIt && !whose;
    const item = { task: t, kind, period: rows[0].period, onIt, whose, people };
    const allowedToday = !(t.repeat === 'per_week' && t.days_of_week?.length && !t.days_of_week.includes(dow(s.today)));
    const cur = mine.find((r) => r.period === 'week') || mine.find((r) => r.day === s.today) || mine[0];

    if (kind === 'pips' || kind === 'weeks' || kind === 'once') {
      item.due = cur.slots_due;
      item.done = Math.min(cur.slots_done, cur.slots_due);
      item.complete = item.done >= item.due;
      const dueToday = kind === 'once' || cur.period === 'week' || cur.day === s.today;
      item.canAct = todayCan && allowedToday && dueToday && !item.complete;
      item.undo = lastUndoable(s, t, cur.period_key, me);
      if (kind === 'weeks') item.weeks = weeksStrip(s, unitRows(s, t, all).mine);
      if (kind === 'once') item.day = cur.day;
    } else {
      item.cells = daysStrip(s, mine, todayCan);
      item.complete = item.cells.every((c) => c.state === 'off' || c.state === 'done');
    }
    items.push(item);
  }

  const order = (t) => s.catById[t.category_id]?.sort_order ?? 999;
  const rank = { days: 0, pips: 1, weeks: 2, once: 3 };
  items.sort((a, b) => (rank[a.kind] - rank[b.kind]) || (order(a.task) - order(b.task))
    || a.task.title.localeCompare(b.task.title));
  return { days, items };
}

function lastUndoable(s, t, periodKey, me) {
  return s.checkins
    .filter((c) => c.task_id === t.id && c.period_key === periodKey && (c.user_id === me || t.mode === 'either'))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] || null;
}

// For the day summary and week strip when percentages are off:
// did I finish everything due on this day?
export function dayComplete(s, day) {
  const me = s.me.user_id;
  const rows = s.histOcc.filter((o) => o.day === day && o.period !== 'week');
  const mineRows = rows.filter((o) => {
    const t = s.tasks.find((x) => x.id === o.task_id);
    if (!t) return false;
    return o.user_id === me || (o.user_id === null && peopleOn(s, t).includes(me));
  });
  if (!mineRows.length) return null;
  return mineRows.every((o) => o.slots_done >= o.slots_due);
}
