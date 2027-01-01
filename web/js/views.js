// Screens. Each returns an HTML string; app.js wires up the actions.
import { esc, prettyDate, prettyTime, scheduleLabel, greeting, localHour, DAY_SHORT, catClass, catIcon, categoryVars } from './util.js';
import { MATERIAL_ICONS, EMOJI_SUGGESTIONS, COLOR_PRESETS } from './icons.js';
import { icon, gauge, ring, avatar, score, pips, glyph } from './components.js';
import { buildBoard, buildWeek, peopleOn, dayComplete, stripKind, historyFor, daysStrip, weeksStrip } from './board.js';

// ---------- Shell ----------
export function shell(route, content) {
  const link = (r, ic, label) =>
    `<a href="#/${r}" aria-label="${label}" title="${label}" ${route === r ? 'aria-current="page"' : ''}>${ic}<span class="lbl">${label}</span></a>`;
  const fab = route === 'week' || route === 'today' || route === 'tasks'
    ? `<a class="fab" href="#/task/new" aria-label="Add a task">${icon.plus}</a>` : '';
  return `<div class="shell">
    <nav class="nav" aria-label="Main">
      <div class="brand"><div class="brand-mark"></div></div>
      ${link('week', icon.week, 'Week')}
      ${link('today', icon.today, 'Today')}
      ${link('tasks', icon.tasks, 'Tasks')}
      <div class="spacer"></div>
      ${link('settings', icon.settings, 'Settings')}
    </nav>
    <main class="main" id="main">${content}</main>
    ${fab}
  </div>`;
}

const statusWord = (p) => (p >= 100 ? 'All done' : p >= 75 ? 'Near complete' : p >= 40 ? 'Good progress' : p > 0 ? 'Getting going' : "Let's start");
const styleOf = (m) => (['stars', 'hearts', 'flames'].includes(m?.progress_style) ? m.progress_style : 'stars');

const catOf = (s, t) => s.catById[t.category_id];
function catChip(s, t) {
  const c = catOf(s, t);
  return `<span class="cat">${catIcon(c)}${esc(c?.name || 'No category')}</span>`;
}
const DAY1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

// Monday to Sunday dots that fill in on done days. Today's dot logs when allowed.
function daysStripHtml(cells, style, task, { small = false } = {}) {
  return `<div class="wstrip ${small ? 'sm' : ''}">${cells.map((c, n) => {
    const day = `<span class="dl">${DAY1[n]}</span>`;
    let mark;
    if (c.state === 'off') mark = '<span class="nil">·</span>';
    else if (c.state === 'partial') mark = `<span class="frac">${c.done}/${c.due}</span>`;
    else mark = glyph(style, c.state === 'done');
    const cls = `cell st-${c.state}${c.isToday ? ' is-today' : ''}`;
    return !small && c.canAct
      ? `<button class="${cls}" data-act="check" data-task="${task.id}" aria-label="Log ${esc(task.title)} today">${day}${mark}</button>`
      : `<span class="${cls}">${day}${mark}</span>`;
  }).join('')}</div>`;
}
// The last four weeks for weekly tasks.
function weeksStripHtml(weeks, style, { small = false } = {}) {
  return `<div class="wstrip weeks ${small ? 'sm' : ''}">${weeks.map((c, n) => {
    const lbl = n === 3 ? 'This wk' : prettyDate(c.w, { month: 'short', day: 'numeric' });
    const mark = c.state === 'off' ? '<span class="nil">·</span>' : glyph(style, c.state === 'done');
    return `<span class="cell st-${c.state}${n === 3 ? ' is-today' : ''}"><span class="dl">${esc(lbl)}</span>${mark}</span>`;
  }).join('')}</div>`;
}

function viewToggle(view) {
  return `<div class="seg-ctrl" role="group" aria-label="Show tasks as">
    <button data-act="view" data-v="cards" aria-pressed="${view === 'cards'}" aria-label="Cards">${icon.grid}</button>
    <button data-act="view" data-v="list" aria-pressed="${view === 'list'}" aria-label="List">${icon.list}</button>
  </div>`;
}

// ---------- Week (the default screen) ----------
export function weekView(s) {
  const me = s.me, style = styleOf(me);
  const view = me.view_mode === 'list' ? 'list' : 'cards';
  const wk = buildWeek(s);
  const w = s.week || { pct: 0, target_pct: 80, reward: null };
  const hour = localHour(s.household.time_zone);

  const summary = me.show_percent
    ? `${gauge(w.pct, `of this week · goal ${w.target_pct}%`)}`
    : `<div class="week-dots">${wk.days.map((d, n) => {
        const c = dayComplete(s, d);
        const cls = d === s.today ? 'is-today' : d > s.today ? 'is-future' : '';
        return `<div class="wd ${cls}"><span class="muted">${DAY_SHORT[(n + 1) % 7].slice(0, 1)}</span>${c === null ? '<span class="nil">·</span>' : glyph(style, c)}</div>`;
      }).join('')}</div>`;

  const rewardLine = w.unlocked_at
    ? `<div class="reward unlocked"><span class="gift" aria-hidden="true">🎉</span><div><div class="reward-title">Reward unlocked</div>${esc(w.reward || 'You hit this week’s goal')}</div></div>`
    : `<div class="reward"><span class="gift" aria-hidden="true">🎁</span><div>${w.reward ? `<span class="reward-title">${esc(w.reward)}</span><div class="muted" style="font-size:var(--fs-xs)">when you hit this week’s goal</div>` : '<span class="muted">No reward set. <a href="#/settings">Add one</a></span>'}</div></div>`;

  const groups = [['days', 'Through the week'], ['pips', 'Times a week'], ['weeks', 'Once a week'], ['once', 'One-offs']];
  const body = wk.items.length
    ? groups.map(([p, title]) => {
        const items = wk.items.filter((i) => i.kind === p);
        if (!items.length) return '';
        const inner = items.map((i) => weekItem(i, s, wk.days, style, view)).join('');
        return `<h2 class="section">${title}</h2>${view === 'list' ? `<div class="list">${inner}</div>` : `<div class="cards">${inner}</div>`}`;
      }).join('')
    : `<div class="panel empty"><p>No tasks yet. Tap + to add your first one.</p>
        <a class="btn" href="#/task/new">${icon.plus} Add a task</a></div>`;

  return `
  <header class="top">
    <h1 class="greet">${esc(greeting(hour))}, ${esc(me.display_name)} 👋</h1>
    <div class="top-actions">
      <span class="pill-date">Week of ${esc(prettyDate(s.ws, { month: 'short', day: 'numeric' }))}</span>
      ${viewToggle(view)}
      <a class="btn add-top" href="#/task/new">${icon.plus}<span>Add</span></a>
    </div>
  </header>
  <div class="today-grid">
    <section class="panel day-panel area-day">
      <h3>This week</h3>
      ${summary}
      <div>${rewardLine}<div class="people">${s.members.map((m) => personRow(s, m, 'week')).join('')}</div></div>
    </section>
    <div class="area-tasks">${body}</div>
    <div class="area-week">${streaksPanel(s, style)}${pastWeeksPanel(s)}</div>
  </div>`;
}

function weekItem(i, s, days, style, view) {
  const t = i.task;
  const who = i.whose ? ` · ${esc(i.whose.display_name)}’s` : '';
  const undo = i.undo ? `<button class="undo" data-act="undo" data-id="${i.undo.id}" aria-label="Undo">${icon.undo}</button>` : '';
  const logBtn = (inner, label) => i.canAct
    ? `<button class="pipbtn" data-act="check" data-task="${t.id}" aria-label="${esc(label)}">${inner}</button>`
    : `<span class="pipbtn is-static">${inner}</span>`;
  let strip;
  if (i.kind === 'pips') {
    strip = `<div class="counter">${logBtn(pips(i.done, i.due, style), `Log one for ${t.title}`)}${undo}</div>`;
  } else if (i.kind === 'weeks') {
    strip = `<div class="counter">${weeksStripHtml(i.weeks, style)}${i.canAct ? `<button class="check" data-act="check" data-task="${t.id}" aria-label="Mark ${esc(t.title)} done">${icon.check}</button>` : undo}</div>`;
  } else if (i.kind === 'once') {
    strip = `<div class="counter"><span class="muted" style="font-size:var(--fs-sm)">${i.complete ? 'Done' : esc(scheduleLabel(t, s.today))}</span>${i.complete ? undo : (i.canAct ? `<button class="check" data-act="check" data-task="${t.id}" aria-label="Mark ${esc(t.title)} done">${icon.check}</button>` : '')}</div>`;
  } else {
    strip = daysStripHtml(i.cells.map((c) => ({ ...c, isToday: c.d === s.today })), style, t);
  }
  const sub = `${esc(scheduleLabel(t, s.today))}${who}`;
  if (view === 'list') {
    return `<div class="lrow wk ${catClass(t.category_id)} ${i.complete ? 'done' : ''}">
      <span class="dot"></span>
      <div><a class="title plain" href="#/task/${t.id}">${esc(t.title)}</a><div class="sched">${sub}</div></div>
      <div class="ctrl wide">${strip}</div>
    </div>`;
  }
  return `<article class="tcard ${catClass(t.category_id)} ${i.complete ? 'done' : ''}">
    <div class="row">${catChip(s, t)}
      <a class="edit-link" href="#/task/${t.id}" aria-label="Edit ${esc(t.title)}">${icon.edit}</a></div>
    <div class="title">${esc(t.title)}</div>
    <div class="sched">${sub}</div>
    <div class="foot">${strip}</div>
  </article>`;
}

function streaksPanel(s, style) {
  const streaks = s.streaks.filter((x) => x.streak > 1).sort((a, b) => b.streak - a.streak);
  const name = (uid) => (uid ? s.members.find((m) => m.user_id === uid)?.display_name : 'Together');
  const task = (tid) => s.tasks.find((t) => t.id === tid);
  return `<section class="panel"><h3>Streaks</h3>
    ${streaks.length ? streaks.map((x) => `<div class="stat-row ${catClass(task(x.task_id)?.category_id)}"><div>${esc(task(x.task_id)?.title || 'Removed task')} <span class="muted">· ${esc(name(x.user_id))}</span></div>
      <div class="pts"><span class="streak">${icon.flame}</span> ${x.streak} ${x.period === 'week' || (task(x.task_id) && stripKind(task(x.task_id)) === 'weeks') ? 'weeks' : 'days'}</div></div>`).join('')
      : '<p class="muted" style="margin:0">Finish a task a few days in a row to start a streak. From 3 days (or 2 weeks) each one earns a 5 point bonus.</p>'}
  </section>`;
}

function pastWeeksPanel(s) {
  const past = s.rewards.filter((r) => r.week_start !== s.ws);
  if (!past.length) return '';
  return `<section class="panel"><h3>Past weeks</h3>${past.map((r) => `<div class="stat-row"><div>Week of ${esc(prettyDate(r.week_start, { month: 'short', day: 'numeric' }))}<div class="muted" style="font-size:var(--fs-xs)">${esc(r.reward || 'No reward')}</div></div>
    <div>${r.unlocked_at ? '🎉 Reached' : '<span class="muted">Missed</span>'}</div></div>`).join('')}</section>`;
}

function personRow(s, m, scope) {
  const style = styleOf(m);
  let pts, frac;
  if (scope === 'week') {
    const p = s.weekPoints.find((x) => x.user_id === m.user_id) || { checkin_points: 0, bonus_points: 0 };
    pts = p.checkin_points + p.bonus_points;
    frac = (s.week?.pct || 0) / 100;
  } else {
    const sum = s.summary.find((x) => x.user_id === m.user_id) || { due: 0, done: 0, checkin_points: 0, bonus_points: 0 };
    pts = sum.checkin_points + sum.bonus_points;
    frac = sum.due ? sum.done / sum.due : 0;
  }
  // Each person's own choice decides whether a percentage shows next to their name.
  return `<div class="person">
    ${avatar(m)}
    <div><div class="name">${esc(m.display_name)}</div>${score(style, pts, frac, m.show_percent && scope !== 'week')}</div>
    <div class="pts">${pts} pts${m.show_percent && scope !== 'week' ? `<div class="muted" style="font-weight:500">${Math.round(frac * 100)}%</div>` : ''}</div>
  </div>`;
}

// ---------- Today ----------
export function todayView(s) {
  const b = buildBoard(s);
  const me = s.me, style = styleOf(me);
  const mySum = s.summary.find((x) => x.user_id === me.user_id) || { due: 0, done: 0 };
  const myPct = mySum.due ? (100 * mySum.done) / mySum.due : 0;
  const view = me.view_mode === 'list' ? 'list' : 'cards';
  const hour = localHour(s.household.time_zone);
  const mineToday = b.today.concat(b.todo).filter((i) => i.onIt);
  const doneN = mineToday.filter((i) => i.complete).length;

  const section = (title, items, extra = '') => items.length
    ? `<h2 class="section">${esc(title)} <span class="count">${extra}</span></h2>${renderItems(items, s, view)}` : '';

  const main = s.tasks.length === 0
    ? `<div class="panel empty"><p>No tasks yet. Tap + to add your first one.</p>
        <a class="btn" href="#/task/new">${icon.plus} Add a task</a></div>`
    : `${section('Today', b.today, `${b.today.filter((i) => i.complete).length} of ${b.today.length} done`)}
       ${section('This week', b.week)}
       ${section('To-dos', b.todo)}
       ${section('Coming up', b.upcoming)}
       ${!b.today.length && !b.week.length && !b.todo.length ? '<div class="panel empty">Nothing due today. Enjoy it.</div>' : ''}`;

  const summary = me.show_percent
    ? gauge(myPct, statusWord(myPct))
    : `<div class="day-pips">${pips(doneN, mineToday.length, style)}
        <div class="muted">${mineToday.length - doneN > 0 ? `${mineToday.length - doneN} to go` : mineToday.length ? 'All done' : 'Nothing due'}</div></div>`;

  return `
  <header class="top">
    <h1 class="greet">${esc(greeting(hour))}, ${esc(me.display_name)} 👋</h1>
    <div class="top-actions">
      <span class="pill-date">${esc(prettyDate(s.today))}</span>
      ${viewToggle(view)}
      <a class="btn add-top" href="#/task/new">${icon.plus}<span>Add</span></a>
    </div>
  </header>
  <div class="today-grid">
    <section class="panel day-panel area-day">
      <h3>Your day</h3>
      ${summary}
      <div class="people">${s.members.map((m) => personRow(s, m, 'day')).join('')}</div>
    </section>
    <div class="area-tasks">${main}</div>
  </div>`;
}

function renderItems(items, s, view) {
  if (view === 'list') return `<div class="list">${items.map((i) => taskRow(i, s)).join('')}</div>`;
  return `<div class="cards">${items.map((i) => taskCard(i, s)).join('')}</div>`;
}

// The control that logs progress, shared by cards and rows.
function control(i, s) {
  const t = i.task;
  const style = styleOf(s.me);
  const hasTimes = t.repeat !== 'per_week' && t.kind === 'recurring' && t.times_of_day?.length > 0;
  const dis = i.canAct ? '' : 'disabled';
  if (!i.onIt && t.mode === 'either') {
    return i.due > 1 ? pips(i.done, i.due, style) : glyph(style, i.complete);
  }
  if (!i.onIt) return '';
  if (hasTimes) {
    const taken = new Map(i.scoped.map((c) => [c.slot, c]));
    return `<div class="slots">${t.times_of_day.map((tm, idx) => {
      const c = taken.get(idx);
      const mineToUndo = c && i.undoable.includes(c);
      return c
        ? `<button class="slot on" data-act="undo" data-id="${c.id}" ${mineToUndo ? '' : 'disabled'} aria-label="Undo ${esc(prettyTime(tm))}">${glyph(style, true)} ${esc(prettyTime(tm))}</button>`
        : `<button class="slot" data-act="check" data-task="${t.id}" data-slot="${idx}" ${dis} aria-label="Done at ${esc(prettyTime(tm))}">${glyph(style, false)} ${esc(prettyTime(tm))}</button>`;
    }).join('')}</div>`;
  }
  if (i.due > 1) {
    // Repeated tasks (water 8 times, gym 3 times a week): a row of icons that fill in.
    const last = i.undoable[0];
    const row = i.canAct && !i.complete
      ? `<button class="pipbtn" data-act="check" data-task="${t.id}" aria-label="Log one for ${esc(t.title)}, ${i.done} of ${i.due} done">${pips(i.done, i.due, style)}</button>`
      : `<span class="pipbtn is-static">${pips(i.done, i.due, style)}</span>`;
    return `<div class="counter">${row}${last ? `<button class="undo" data-act="undo" data-id="${last.id}" aria-label="Undo one">${icon.undo}</button>` : ''}</div>`;
  }
  if (i.complete) {
    const last = i.undoable[0];
    return `<button class="check is-done" ${last ? `data-act="undo" data-id="${last.id}"` : 'disabled'} aria-label="Done. Tap to undo">${icon.check}</button>`;
  }
  return `<button class="check" data-act="check" data-task="${t.id}" ${dis} aria-label="Mark ${esc(t.title)} done">${icon.check}</button>`;
}

function whoLine(i, s) {
  const bits = [];
  if (i.others.length) {
    bits.push(i.others.map((o) => `<span class="partner">${avatar(o.member, 'sm')}${o.done >= o.due ? 'done' : `${o.done}/${o.due}`}</span>`).join(''));
  } else if (i.task.mode === 'either' && s.members.length > 1) {
    const who = i.scoped[0] && s.members.find((m) => m.user_id === i.scoped[0].user_id);
    bits.push(`<span class="avatars">${i.people.map((p) => avatar(s.members.find((m) => m.user_id === p), 'sm')).join('')}</span>`);
    if (i.complete && who) bits.push(`<span>by ${esc(who.display_name)}</span>`);
  }
  if (i.streak > 1) bits.push(`<span class="streak" title="Streak">${icon.flame}${i.streak}${i.streakPeriod === 'week' || stripKind(i.task) === 'weeks' ? 'w' : ''}</span>`);
  bits.push(`<span>+${i.task.points}</span>`);
  return `<div class="meta">${bits.join('')}</div>`;
}

function subline(i, s) {
  let txt = scheduleLabel(i.task, s.today);
  if (!i.allowedToday) txt += ' · not today';
  if (!i.onIt) txt += ' · not on your list';
  return txt;
}

// On Today, once-a-day tasks show this week's dots and weekly tasks the last 4 weeks.
function miniStrip(i, s) {
  const t = i.task, style = styleOf(s.me);
  const kind = stripKind(t);
  if (kind === 'days' && i.due === 1) {
    const cells = daysStrip(s, historyFor(s, t), false).map((c) => ({ ...c, isToday: c.d === s.today }));
    return daysStripHtml(cells, style, t, { small: true });
  }
  if (kind === 'weeks') return weeksStripHtml(weeksStrip(s, historyFor(s, t)), style, { small: true });
  return '';
}

function taskCard(i, s) {
  const t = i.task;
  const wide = i.due > 1 && !(t.times_of_day?.length && t.repeat !== 'per_week');
  return `<article class="tcard ${catClass(t.category_id)} ${i.complete ? 'done' : ''} ${s.pop === t.id ? 'pop' : ''}">
    <div class="row">${catChip(s, t)}
      <a class="edit-link" href="#/task/${t.id}" aria-label="Edit ${esc(t.title)}">${icon.edit}</a></div>
    <div class="title">${esc(t.title)}</div>
    <div class="sched">${esc(subline(i, s))}</div>
    ${miniStrip(i, s)}
    ${wide ? `<div>${control(i, s)}</div><div class="foot">${whoLine(i, s)}</div>` : `<div class="foot">${whoLine(i, s)}${control(i, s)}</div>`}
  </article>`;
}

function taskRow(i, s) {
  const t = i.task;
  const second = i.onIt && (i.due > 1 || (t.kind === 'recurring' && t.repeat !== 'per_week' && t.times_of_day?.length > 0));
  return `<div class="lrow ${catClass(t.category_id)} ${i.complete ? 'done' : ''} ${second ? 'has-slots' : ''}">
    <span class="dot"></span>
    <div><div class="title">${esc(t.title)}</div><div class="sched">${esc(subline(i, s))}</div>${whoLine(i, s)}</div>
    <div class="ctrl">${control(i, s)}</div>
  </div>`;
}

// ---------- All tasks ----------
export function tasksView(s) {
  const byCat = {};
  for (const t of s.tasks) (byCat[t.category_id] ||= []).push(t);
  const cats = s.categories.filter((c) => byCat[c.id]);
  const body = cats.length ? cats.map((c) => `<div class="group-title">${catIcon(c)} ${esc(c.name)}</div>
    <div class="list">${byCat[c.id].map((t) => `<a class="lrow ${catClass(t.category_id)}" href="#/task/${t.id}">
        <span class="dot"></span>
        <div><div class="title">${esc(t.title)}</div>
          <div class="sched">${esc(scheduleLabel(t, s.today))} · ${t.mode === 'either' ? 'either of you' : 'each of you'} · +${t.points}</div></div>
        <div class="ctrl"><span class="avatars">${peopleOn(s, t).map((p) => avatar(s.members.find((m) => m.user_id === p), 'sm')).join('')}</span>
          <span class="chev">${icon.chev}</span></div></a>`).join('')}</div>`).join('')
    : '<div class="panel empty">No tasks yet.</div>';
  return `<header class="top"><h1 class="greet">Tasks</h1>
    <div class="top-actions"><a class="btn secondary" href="#/categories">Categories</a><a class="btn add-top" href="#/task/new">${icon.plus}<span>Add</span></a></div></header>${body}`;
}

// ---------- Categories ----------
export function categoriesView(s) {
  const used = {};
  for (const t of s.tasks) used[t.category_id] = (used[t.category_id] || 0) + 1;
  return `<header class="top"><h1 class="greet">Categories</h1>
    <div class="top-actions"><a class="btn secondary" href="#/tasks">Done</a><a class="btn" href="#/category/new">${icon.plus}<span>New</span></a></div></header>
  <div class="list">${s.categories.map((c, n) => `<div class="lrow ${catClass(c.id)}">
      <span class="dot"></span>
      <a class="plain" href="#/category/${c.id}"><div class="title">${catIcon(c)} ${esc(c.name)}</div>
        <div class="sched">${used[c.id] ? `${used[c.id]} task${used[c.id] > 1 ? 's' : ''}` : 'No tasks yet'}</div></a>
      <div class="ctrl">
        <button class="icon-btn" data-act="cat-move" data-id="${c.id}" data-dir="-1" ${n === 0 ? 'disabled' : ''} aria-label="Move ${esc(c.name)} up">↑</button>
        <button class="icon-btn" data-act="cat-move" data-id="${c.id}" data-dir="1" ${n === s.categories.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(c.name)} down">↓</button>
      </div></div>`).join('')}</div>`;
}

export function categoryEditorView(s, cat) {
  const c = cat || { name: '', color: '#6f8fe0', icon_type: 'emoji', icon: '✨' };
  const inUse = cat ? s.tasks.filter((t) => t.category_id === cat.id).length : 0;
  const others = s.categories.filter((x) => !cat || x.id !== cat.id);
  const radio = (name, val, label, cur) => `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}><span>${label}</span></label>`;
  return `<header class="top"><h1 class="greet">${cat ? 'Edit category' : 'New category'}</h1>
    <div class="top-actions"><a class="btn secondary" href="#/categories">Cancel</a></div></header>
  <form class="form panel" data-form="category" data-id="${cat?.id || ''}" novalidate>
    <div class="cat-preview" id="cat-preview" aria-live="polite"></div>
    <label class="field"><span class="lbl">Name</span>
      <input class="input" name="name" required maxlength="24" value="${esc(c.name)}" placeholder="e.g. Pets" autocomplete="off"></label>
    <div class="field"><span class="lbl">Color</span>
      <div class="inline">${COLOR_PRESETS.map((hex) => `<button type="button" class="swatch" data-act="pick-color" data-color="${hex}" style="--sw:${hex}" aria-label="Use ${hex}"></button>`).join('')}
        <label class="swatch custom" aria-label="Any color"><input type="color" name="color" value="${esc(c.color)}"></label></div>
      <span class="hint">Light and dark versions are made from this color so both looks stay readable.</span></div>
    <div class="field"><span class="lbl">Icon</span>
      <div class="seg-ctrl">${radio('icon_type', 'emoji', 'Emoji', c.icon_type)}${radio('icon_type', 'material', 'Material icon', c.icon_type)}</div>
      <div data-show="icon_type=emoji" class="form" style="gap:var(--space-2)">
        <input class="input emoji-input" name="emoji" maxlength="16" value="${c.icon_type === 'emoji' ? esc(c.icon) : ''}" placeholder="Type or paste an emoji" autocomplete="off">
        <div class="icon-grid">${EMOJI_SUGGESTIONS.map((e) => `<button type="button" class="icon-pick" data-act="pick-emoji" data-v="${e}" aria-label="${e}"><span class="emo">${e}</span></button>`).join('')}</div>
      </div>
      <div data-show="icon_type=material" class="form" style="gap:var(--space-2)">
        <input class="input" type="search" name="msearch" placeholder="Search icons, e.g. pet" autocomplete="off" data-act="msearch">
        <input type="hidden" name="material" value="${c.icon_type === 'material' ? esc(c.icon) : ''}">
        <div class="icon-grid" id="mgrid">${MATERIAL_ICONS.map((n) => `<button type="button" class="icon-pick ${c.icon_type === 'material' && c.icon === n ? 'on' : ''}" data-act="pick-material" data-v="${n}" title="${n}" aria-label="${n.replace(/_/g, ' ')}"><span class="mi">${n}</span></button>`).join('')}</div>
        <span class="hint">Not listed? Type any Material Symbols name from fonts.google.com/icons, like <code>pets</code>, and press Use.</span>
        <div class="inline"><input class="input" name="mcustom" placeholder="icon_name" autocomplete="off" style="flex:1;min-width:0"><button type="button" class="btn secondary" data-act="use-material">Use</button></div>
      </div>
    </div>
    ${cat ? `<div class="field"><span class="lbl">Remove this category</span>
      ${inUse ? `<span class="hint">${inUse} task${inUse > 1 ? 's use' : ' uses'} it. Move ${inUse > 1 ? 'them' : 'it'} to:</span>
        <select class="input" name="move_to">${others.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select>` : ''}
      <div><button class="btn danger" type="button" data-act="delete-category" ${!others.length ? 'disabled' : ''}>Remove category</button></div></div>` : ''}
    <div class="form-actions"><button class="btn" type="submit">${cat ? 'Save' : 'Add category'}</button></div>
  </form>`;
}

// Live preview of a category chip in both looks.
export function categoryPreview(name, color, iconHtml) {
  const v = categoryVars(color);
  const chip = (t) => `<div class="pv" data-theme="${t}"><span class="cat" style="--c:${v[t].c};--c-strong:${v[t].strong};--c-ink:${v[t].ink}">${iconHtml}${esc(name || 'Category')}</span></div>`;
  return chip('calm') + chip('neon');
}

// ---------- Task editor ----------
export function editorView(s, task) {
  const isNew = !task;
  const t = task || {
    title: '', category_id: (s.categories.find((c) => c.name === 'Other') || s.categories[0])?.id, points: 10, kind: 'recurring', mode: s.members.length > 1 ? 'either' : 'each',
    repeat: 'daily', days_of_week: [], times_of_day: [], times_per_day: 1, times_per_week: 1, due_date: null, notes: '',
  };
  const how = t.kind === 'one_off' ? 'daily'
    : t.repeat === 'daily' ? 'daily'
    : t.repeat === 'per_week' ? 'per_week'
    : eq(t.days_of_week, [1, 2, 3, 4, 5]) ? 'weekdays'
    : eq(t.days_of_week, [0, 6]) ? 'weekends' : 'days';
  const timing = t.times_of_day?.length ? 'times' : t.times_per_day > 1 ? 'count' : 'once';
  const people = task ? peopleOn(s, task) : s.members.map((m) => m.user_id);
  const dayBoxes = (name, sel) => `<div class="days">${DAY_SHORT.map((d, n) =>
    `<label><input type="checkbox" name="${name}" value="${n}" ${sel.includes(n) ? 'checked' : ''}><span>${d.slice(0, 2)}</span></label>`).join('')}</div>`;
  const times = t.times_of_day?.length ? t.times_of_day : ['08:00'];
  const radio = (name, val, label, cur) => `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}><span>${label}</span></label>`;

  return `<header class="top"><h1 class="greet">${isNew ? 'New task' : 'Edit task'}</h1>
    <div class="top-actions"><a class="btn secondary" href="#/${isNew ? 'today' : 'tasks'}">Cancel</a></div></header>
  <form class="form panel" data-form="task" data-id="${task?.id || ''}" novalidate>
    <label class="field"><span class="lbl">What</span>
      <input class="input" name="title" required maxlength="80" value="${esc(t.title)}" placeholder="e.g. Kitchen reset" autocomplete="off"></label>

    <div class="field" role="radiogroup" aria-label="Category"><span class="lbl">Category</span>
      <div class="cat-pick">${s.categories.map((c) =>
        `<label class="${catClass(c.id)}"><input type="radio" name="category_id" value="${c.id}" ${t.category_id === c.id ? 'checked' : ''}><span>${catIcon(c)}${esc(c.name)}</span></label>`).join('')}
        <a class="btn ghost small" href="#/category/new">${icon.plus} New</a></div>
    </div>

    <div class="field"><span class="lbl">Type</span>
      <div class="seg-ctrl">${radio('kind', 'recurring', 'Repeats', t.kind)}${radio('kind', 'one_off', 'One-off', t.kind)}</div></div>

    <div data-show="kind=recurring" class="form" style="gap:var(--space-4)">
      <label class="field"><span class="lbl">How often</span>
        <select class="input" name="how">
          ${[['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekends', 'Every Saturday and Sunday'], ['days', 'On certain days'], ['per_week', 'A number of times a week']]
            .map(([v, l]) => `<option value="${v}" ${how === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
      <div class="field" data-show="how=days"><span class="lbl">Which days</span>${dayBoxes('days', t.repeat === 'days' ? t.days_of_week : [])}</div>
      <div class="field" data-show="how=per_week"><span class="lbl">Times a week</span>
        <input class="input" type="number" name="per_week" min="1" max="14" value="${t.times_per_week || 1}" style="max-width:120px">
        <span class="hint">Only on these days (leave empty for any day):</span>
        ${dayBoxes('pw_days', t.repeat === 'per_week' ? t.days_of_week : [])}</div>
      <div class="field" data-show="how!=per_week"><span class="lbl">Each day</span>
        <div class="seg-ctrl">${radio('timing', 'once', 'Once', timing)}${radio('timing', 'count', 'Several times', timing)}${radio('timing', 'times', 'At set times', timing)}</div>
        <div data-show="timing=count" class="inline"><input class="input" type="number" name="per_day" min="2" max="24" value="${Math.max(2, t.times_per_day || 2)}" style="max-width:120px"><span class="muted">times a day</span></div>
        <div data-show="timing=times" class="times" id="times">
          ${times.map((tm) => timeInput(tm)).join('')}
          <button type="button" class="btn secondary small" data-act="add-time" style="justify-self:start">${icon.plus} Add a time</button>
        </div>
      </div>
    </div>

    <label class="field" data-show="kind=one_off"><span class="lbl">Due date <span class="muted">(optional)</span></span>
      <input class="input" type="date" name="due_date" value="${esc(t.due_date || '')}"></label>

    ${s.members.length > 1 ? `<div class="field"><span class="lbl">Who</span>
      <div class="checks">${s.members.map((m) => `<label><input type="checkbox" name="people" value="${m.user_id}" ${people.includes(m.user_id) ? 'checked' : ''}> ${esc(m.display_name)}</label>`).join('')}</div>
      <div class="seg-ctrl" style="margin-top:var(--space-2)">${radio('mode', 'each', 'Each person does it', t.mode)}${radio('mode', 'either', 'Either one covers it', t.mode)}</div>
      <span class="hint">"Each" tracks everyone separately, like skincare. "Either" is done once anyone logs it, like watering plants.</span>
    </div>` : '<input type="hidden" name="mode" value="each">'}

    <label class="field"><span class="lbl">Points each time</span>
      <input class="input" type="number" name="points" min="0" max="100" value="${t.points}" style="max-width:120px"></label>

    <label class="field"><span class="lbl">Notes <span class="muted">(optional)</span></span>
      <textarea class="input" name="notes" maxlength="500">${esc(t.notes || '')}</textarea></label>

    <div class="form-actions">
      <button class="btn" type="submit">${isNew ? 'Add task' : 'Save'}</button>
      <span class="grow"></span>
      ${isNew ? '' : '<button class="btn danger" type="button" data-act="remove-task">Remove</button>'}
    </div>
  </form>`;
}
function timeInput(v) {
  return `<div class="inline"><input class="input" type="time" name="time" value="${esc(String(v).slice(0, 5))}">
    <button type="button" class="btn ghost small" data-act="remove-time" aria-label="Remove time">Remove</button></div>`;
}
export { timeInput };
function eq(a = [], b = []) { return a.length === b.length && [...a].sort().every((x, n) => x === [...b].sort()[n]); }

// Read the editor form into a task row. Returns { task, people } or throws a friendly error.
export function readEditor(form, s) {
  const f = new FormData(form);
  const all = (n) => f.getAll(n).map(Number);
  const task = {
    title: String(f.get('title') || '').trim(),
    category_id: f.get('category_id'),
    points: Math.max(0, Math.min(100, Number(f.get('points') || 0))),
    kind: f.get('kind'),
    mode: f.get('mode') || 'each',
    notes: String(f.get('notes') || '').trim() || null,
    repeat: null, days_of_week: [], times_of_day: [], times_per_day: 1, times_per_week: 1, due_date: null,
  };
  if (!task.title) throw new Error('Give the task a name');
  if (!s.categories.some((c) => c.id === task.category_id)) throw new Error('Pick a category');
  if (task.kind === 'one_off') {
    task.due_date = f.get('due_date') || null;
  } else {
    const how = f.get('how');
    if (how === 'daily') task.repeat = 'daily';
    if (how === 'weekdays') { task.repeat = 'days'; task.days_of_week = [1, 2, 3, 4, 5]; }
    if (how === 'weekends') { task.repeat = 'days'; task.days_of_week = [0, 6]; }
    if (how === 'days') {
      task.repeat = 'days'; task.days_of_week = all('days');
      if (!task.days_of_week.length) throw new Error('Pick at least one day');
    }
    if (how === 'per_week') {
      task.repeat = 'per_week';
      task.times_per_week = Math.max(1, Math.min(14, Number(f.get('per_week') || 1)));
      task.days_of_week = all('pw_days');
    } else {
      const timing = f.get('timing');
      if (timing === 'count') task.times_per_day = Math.max(2, Math.min(24, Number(f.get('per_day') || 2)));
      if (timing === 'times') {
        task.times_of_day = [...new Set(f.getAll('time').filter(Boolean))].sort();
        if (!task.times_of_day.length) throw new Error('Add at least one time');
      }
    }
  }
  const people = s.members.length > 1 ? f.getAll('people') : s.members.map((m) => m.user_id);
  if (!people.length) throw new Error('Pick at least one person');
  return { task, people };
}

// ---------- Settings ----------
export function settingsView(s) {
  const me = s.me, h = s.household;
  const seg = (name, cur, opts) => `<div class="seg-ctrl">${opts.map(([v, l]) =>
    `<label><input type="radio" name="${name}" value="${v}" ${cur === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  const zones = [...new Set([h.time_zone, 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'Europe/London', 'Asia/Kolkata'])];
  const w = s.week || {};
  return `<header class="top"><h1 class="greet">Settings</h1></header>
  <form class="form panel" data-form="me">
    <h3>You</h3>
    <label class="field"><span class="lbl">Your name</span><input class="input" name="display_name" maxlength="40" value="${esc(me.display_name)}"></label>
    <div class="field"><span class="lbl">Look</span>${seg('theme', me.theme, [['calm', 'Calm and light'], ['neon', 'Dark neon']])}</div>
    <div class="field"><span class="lbl">Show tasks as</span>${seg('view_mode', me.view_mode, [['cards', 'Cards'], ['list', 'List']])}</div>
    <div class="field"><span class="lbl">Your progress icons</span>
      ${seg('progress_style', styleOf(me), [['stars', `${glyph('stars')} Stars`], ['hearts', `${glyph('hearts')} Hearts`], ['flames', `${glyph('flames')} Flames`]])}</div>
    <label class="switch"><input type="checkbox" name="show_percent" ${me.show_percent ? 'checked' : ''}><span class="track"></span><span>Show percentages</span></label>
    <span class="hint muted" style="font-size:var(--fs-xs)">With this off you see icons instead of a % gauge. Only changes your own view.</span>
    <div><button class="btn" type="submit">Save</button></div>
  </form>
  <form class="form panel" data-form="reward">
    <h3>Weekly goal</h3>
    <label class="field"><span class="lbl">Goal</span>
      <div class="inline"><input class="input" type="number" name="target" min="1" max="100" value="${w.target_pct || h.weekly_target_pct}" style="max-width:110px"><span class="muted">% of the week's tasks</span></div></label>
    <label class="field"><span class="lbl">Reward when you hit it</span>
      <input class="input" name="reward" maxlength="80" value="${esc(h.current_reward || '')}" placeholder="e.g. Takeout night"></label>
    <span class="hint muted" style="font-size:var(--fs-xs)">Applies to this week unless it's already unlocked, and to every week after.</span>
    <div><button class="btn" type="submit">Save goal</button></div>
  </form>
  <div class="panel"><h3>Categories</h3><p class="muted" style="margin:0 0 var(--space-3)">Add your own, with a color and an emoji or icon.</p><a class="btn secondary" href="#/categories">Manage categories</a></div>
  <form class="form panel" data-form="household">
    <h3>Household</h3>
    <label class="field"><span class="lbl">Name</span><input class="input" name="name" maxlength="40" value="${esc(h.name)}"></label>
    <label class="field"><span class="lbl">Time zone</span>
      <select class="input" name="time_zone">${zones.map((z) => `<option ${z === h.time_zone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select>
      <span class="hint">Days roll over at midnight here.</span></label>
    <div><button class="btn" type="submit">Save</button></div>
  </form>
  <div class="panel"><button class="btn secondary" data-act="sign-out">${icon.logout} Sign out</button></div>`;
}

// ---------- Sign-in and other full-screen states ----------
export function authView(st) {
  const codeStep = st.stage === 'code';
  return `<div class="center"><div class="auth">
    <div class="brand-mark" aria-hidden="true"></div>
    <h1>Nest Quest</h1>
    <p>${codeStep ? `We emailed a code to <b>${esc(st.email)}</b>. Type it here.` : 'Sign in with your email. We’ll send you a code.'}</p>
    ${codeStep
      ? `<form class="form" data-form="code">
          <input class="input code-input" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required aria-label="Code" autofocus>
          <button class="btn" type="submit" ${st.busy ? 'disabled' : ''}>Sign in</button>
          <button class="btn ghost" type="button" data-act="auth-back">Use a different email</button>
        </form>`
      : `<form class="form" data-form="email">
          <input class="input" type="email" name="email" autocomplete="email" required placeholder="you@example.com" value="${esc(st.email || '')}" aria-label="Email">
          <button class="btn" type="submit" ${st.busy ? 'disabled' : ''}>Send code</button>
        </form>`}
    ${st.error ? `<p style="color:var(--danger);margin-top:var(--space-3)">${esc(st.error)}</p>` : ''}
  </div></div>`;
}

export function messageView(title, body, action = '') {
  return `<div class="center"><div class="auth"><div class="brand-mark" aria-hidden="true"></div>
    <h1>${esc(title)}</h1><div class="note">${body}</div>${action}</div></div>`;
}
