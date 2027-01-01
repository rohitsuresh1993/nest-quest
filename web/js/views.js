// Screens. Each returns an HTML string; app.js wires up the actions.
import { esc, prettyDate, prettyTime, scheduleLabel, greeting, localHour, DAY_SHORT } from './util.js';
import { icon, gauge, ring, avatar, score } from './components.js';
import { buildBoard, peopleOn } from './board.js';

// ---------- Shell ----------
export function shell(route, content) {
  const link = (r, ic, label) =>
    `<a href="#/${r}" aria-label="${label}" title="${label}" ${route === r ? 'aria-current="page"' : ''}>${ic}<span class="lbl">${label}</span></a>`;
  const fab = route === 'today' || route === 'tasks'
    ? `<a class="fab" href="#/task/new" aria-label="Add a task">${icon.plus}</a>` : '';
  return `<div class="shell">
    <nav class="nav" aria-label="Main">
      <div class="brand"><div class="brand-mark"></div></div>
      ${link('today', icon.today, 'Today')}
      ${link('tasks', icon.tasks, 'Tasks')}
      ${link('week', icon.week, 'Week')}
      <div class="spacer"></div>
      ${link('settings', icon.settings, 'Settings')}
    </nav>
    <main class="main" id="main">${content}</main>
    ${fab}
  </div>`;
}

const statusWord = (p) => (p >= 100 ? 'All done' : p >= 75 ? 'Near complete' : p >= 40 ? 'Good progress' : p > 0 ? 'Getting going' : "Let's start");

// ---------- Today ----------
export function todayView(s) {
  const b = buildBoard(s);
  const me = s.me;
  const mySum = s.summary.find((x) => x.user_id === me.user_id) || { due: 0, done: 0 };
  const myPct = mySum.due ? (100 * mySum.done) / mySum.due : 0;
  const view = me.view_mode === 'list' ? 'list' : 'cards';
  const hour = localHour(s.household.time_zone);
  const total = b.today.length, doneN = b.today.filter((i) => i.complete).length;

  const section = (title, items, extra = '') => items.length
    ? `<h2 class="section">${esc(title)} <span class="count">${extra}</span></h2>${renderItems(items, s, view)}` : '';

  const main = s.tasks.length === 0
    ? `<div class="panel empty"><p>No tasks yet. Add your first one, or run the example chores in <code>supabase/seed.sql</code>.</p>
        <a class="btn" href="#/task/new">${icon.plus} Add a task</a></div>`
    : `${section('Today', b.today, `${doneN} of ${total} done`)}
       ${section('This week', b.week)}
       ${section('To-dos', b.todo)}
       ${section('Coming up', b.upcoming)}
       ${!b.today.length && !b.week.length && !b.todo.length ? '<div class="panel empty">Nothing due today. Enjoy it.</div>' : ''}`;

  return `
  <header class="top">
    <h1 class="greet">${esc(greeting(hour))}, ${esc(me.display_name)} 👋</h1>
    <div class="top-actions">
      <span class="pill-date">${esc(prettyDate(s.today))}</span>
      <div class="seg-ctrl" role="group" aria-label="Show tasks as">
        <button data-act="view" data-v="cards" aria-pressed="${view === 'cards'}" aria-label="Cards">${icon.grid}</button>
        <button data-act="view" data-v="list" aria-pressed="${view === 'list'}" aria-label="List">${icon.list}</button>
      </div>
      <a class="btn add-top" href="#/task/new">${icon.plus}<span>Add</span></a>
    </div>
  </header>
  <div class="today-grid">
    <section class="panel day-panel area-day">
      <h3>Your day</h3>
      ${gauge(myPct, statusWord(myPct))}
      <div class="people">${s.members.map((m) => personRow(s, m)).join('')}</div>
    </section>
    <div class="area-tasks">${main}</div>
    <div class="area-week">${weekPanel(s)}</div>
  </div>`;
}

function personRow(s, m) {
  const sum = s.summary.find((x) => x.user_id === m.user_id) || { due: 0, done: 0, checkin_points: 0, bonus_points: 0 };
  const pts = sum.checkin_points + sum.bonus_points;
  const frac = sum.due ? sum.done / sum.due : 0;
  return `<div class="person">
    ${avatar(m)}
    <div><div class="name">${esc(m.display_name)}</div>${score(m.progress_style, pts, frac)}</div>
    <div class="pts">${pts} pts</div>
  </div>`;
}

function weekPanel(s) {
  const w = s.week;
  if (!w) return '';
  const unlocked = !!w.unlocked_at;
  const rewardText = w.reward
    ? `<span class="reward-title">${esc(w.reward)}</span>`
    : '<span class="muted">No reward set yet</span>';
  return `<section class="panel">
    <h3>This week</h3>
    <div class="row" style="display:flex;justify-content:space-between;font-size:var(--fs-sm)">
      <span><b>${w.pct}%</b> done</span><span class="muted">Goal ${w.target_pct}%</span>
    </div>
    <div class="bar" style="height:10px"><i style="width:${Math.min(100, w.pct)}%"></i><span class="target" style="left:${w.target_pct}%"></span></div>
    <div class="reward ${unlocked ? 'unlocked' : ''}" style="margin-top:var(--space-4)">
      <span class="gift" aria-hidden="true">${unlocked ? '🎉' : '🎁'}</span>
      <div>${unlocked ? '<div class="reward-title">Goal reached!</div>' : ''}${rewardText}
        <div><a href="#/week" class="muted" style="font-size:var(--fs-xs)">${w.reward ? 'Change' : 'Set one'}</a></div></div>
    </div>
  </section>`;
}

function renderItems(items, s, view) {
  if (view === 'list') return `<div class="list">${items.map((i) => taskRow(i, s)).join('')}</div>`;
  return `<div class="cards">${items.map((i) => taskCard(i, s)).join('')}</div>`;
}

// The control that logs progress, shared by cards and rows.
function control(i, s) {
  const t = i.task;
  const hasTimes = t.repeat !== 'per_week' && t.kind === 'recurring' && t.times_of_day?.length > 0;
  const dis = i.canAct ? '' : 'disabled';
  if (!i.onIt && !i.others.length && t.mode === 'either') {
    return ring(i.done, i.due, { text: i.complete ? '✓' : `${i.done}/${i.due}` });
  }
  if (hasTimes && (i.onIt)) {
    const taken = new Map(i.scoped.map((c) => [c.slot, c]));
    return `<div class="slots">${t.times_of_day.map((tm, idx) => {
      const c = taken.get(idx);
      const mineToUndo = c && i.undoable.includes(c);
      return c
        ? `<button class="slot on" data-act="undo" data-id="${c.id}" ${mineToUndo ? '' : 'disabled'} aria-label="Undo ${esc(prettyTime(tm))}">✓ ${esc(prettyTime(tm))}</button>`
        : `<button class="slot" data-act="check" data-task="${t.id}" data-slot="${idx}" ${dis} aria-label="Done at ${esc(prettyTime(tm))}">${esc(prettyTime(tm))}</button>`;
    }).join('')}</div>`;
  }
  if (!i.onIt) return '';
  if (i.due > 1) {
    const last = i.undoable[0];
    return `<div class="counter">
      ${last ? `<button class="undo" data-act="undo" data-id="${last.id}" aria-label="Undo one">${icon.undo}</button>` : ''}
      ${ring(i.done, i.due)}
      ${i.complete ? '' : `<button class="check" data-act="check" data-task="${t.id}" ${dis} aria-label="Log one for ${esc(t.title)}">${icon.plus}</button>`}
    </div>`;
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
  if (i.streak > 1) bits.push(`<span class="streak" title="Streak">${icon.flame}${i.streak}${i.streakPeriod === 'week' ? 'w' : ''}</span>`);
  bits.push(`<span>+${i.task.points}</span>`);
  return `<div class="meta">${bits.join('')}</div>`;
}

function subline(i, s) {
  let txt = scheduleLabel(i.task, s.today);
  if (i.section === 'week') txt += ` · ${i.done} of ${i.due} this week`;
  if (!i.allowedToday) txt += ' · not today';
  if (!i.onIt) txt += ' · not on your list';
  return txt;
}

function taskCard(i, s) {
  const t = i.task;
  return `<article class="tcard c-${esc(t.color)} ${i.complete ? 'done' : ''} ${s.pop === t.id ? 'pop' : ''}">
    <div class="row"><span class="cat">${esc(t.category)}</span>
      <a class="edit-link" href="#/task/${t.id}" aria-label="Edit ${esc(t.title)}">${icon.edit}</a></div>
    <div class="title">${esc(t.title)}</div>
    <div class="sched">${esc(subline(i, s))}</div>
    <div class="foot">${whoLine(i, s)}${control(i, s)}</div>
  </article>`;
}

function taskRow(i, s) {
  const t = i.task;
  const slotsRow = i.onIt && t.kind === 'recurring' && t.repeat !== 'per_week' && t.times_of_day?.length > 0;
  return `<div class="lrow c-${esc(t.color)} ${i.complete ? 'done' : ''} ${slotsRow ? 'has-slots' : ''}">
    <span class="dot"></span>
    <div><div class="title">${esc(t.title)}</div><div class="sched">${esc(subline(i, s))}</div>${whoLine(i, s)}</div>
    <div class="ctrl">${control(i, s)}</div>
  </div>`;
}

// ---------- All tasks ----------
export function tasksView(s) {
  const byCat = {};
  for (const t of s.tasks) (byCat[t.category] ||= []).push(t);
  const cats = Object.keys(byCat).sort();
  const body = cats.length ? cats.map((c) => `<div class="group-title">${esc(c)}</div>
    <div class="list">${byCat[c].map((t) => `<a class="lrow c-${esc(t.color)}" href="#/task/${t.id}">
        <span class="dot"></span>
        <div><div class="title">${esc(t.title)}</div>
          <div class="sched">${esc(scheduleLabel(t, s.today))} · ${t.mode === 'either' ? 'either of you' : 'each of you'} · +${t.points}</div></div>
        <div class="ctrl"><span class="avatars">${peopleOn(s, t).map((p) => avatar(s.members.find((m) => m.user_id === p), 'sm')).join('')}</span>
          <span class="chev">${icon.chev}</span></div></a>`).join('')}</div>`).join('')
    : '<div class="panel empty">No tasks yet.</div>';
  return `<header class="top"><h1 class="greet">Tasks</h1>
    <div class="top-actions"><a class="btn add-top" href="#/task/new">${icon.plus}<span>Add</span></a></div></header>${body}`;
}

// ---------- Task editor ----------
export function editorView(s, task) {
  const isNew = !task;
  const t = task || {
    title: '', category: 'Home', color: 'olive', points: 10, kind: 'recurring', mode: s.members.length > 1 ? 'either' : 'each',
    repeat: 'daily', days_of_week: [], times_of_day: [], times_per_day: 1, times_per_week: 1, due_date: null, notes: '',
  };
  const how = t.kind === 'one_off' ? 'daily'
    : t.repeat === 'daily' ? 'daily'
    : t.repeat === 'per_week' ? 'per_week'
    : eq(t.days_of_week, [1, 2, 3, 4, 5]) ? 'weekdays'
    : eq(t.days_of_week, [0, 6]) ? 'weekends' : 'days';
  const timing = t.times_of_day?.length ? 'times' : t.times_per_day > 1 ? 'count' : 'once';
  const people = task ? peopleOn(s, task) : s.members.map((m) => m.user_id);
  const cats = [...new Set(s.tasks.map((x) => x.category).concat(['Home', 'Chores', 'Self care', 'Health', 'Errands']))].sort();
  const dayBoxes = (name, sel) => `<div class="days">${DAY_SHORT.map((d, n) =>
    `<label><input type="checkbox" name="${name}" value="${n}" ${sel.includes(n) ? 'checked' : ''}><span>${d.slice(0, 2)}</span></label>`).join('')}</div>`;
  const times = t.times_of_day?.length ? t.times_of_day : ['08:00'];
  const radio = (name, val, label, cur) => `<label><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}><span>${label}</span></label>`;

  return `<header class="top"><h1 class="greet">${isNew ? 'New task' : 'Edit task'}</h1>
    <div class="top-actions"><a class="btn secondary" href="#/${isNew ? 'today' : 'tasks'}">Cancel</a></div></header>
  <form class="form panel" data-form="task" data-id="${task?.id || ''}" novalidate>
    <label class="field"><span class="lbl">What</span>
      <input class="input" name="title" required maxlength="80" value="${esc(t.title)}" placeholder="e.g. Kitchen reset" autocomplete="off"></label>

    <div class="field"><span class="lbl">Category and color</span>
      <input class="input" name="category" list="cats" maxlength="24" value="${esc(t.category)}">
      <datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="swatches" role="radiogroup" aria-label="Color">${['olive', 'pink', 'butter', 'blue'].map((c) =>
        `<label class="c-${c}"><input type="radio" name="color" value="${c}" ${t.color === c ? 'checked' : ''} aria-label="${c}"><span></span></label>`).join('')}</div>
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
    category: String(f.get('category') || '').trim() || 'Home',
    color: f.get('color') || 'olive',
    points: Math.max(0, Math.min(100, Number(f.get('points') || 0))),
    kind: f.get('kind'),
    mode: f.get('mode') || 'each',
    notes: String(f.get('notes') || '').trim() || null,
    repeat: null, days_of_week: [], times_of_day: [], times_per_day: 1, times_per_week: 1, due_date: null,
  };
  if (!task.title) throw new Error('Give the task a name');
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

// ---------- Week ----------
export function weekView(s) {
  const w = s.week || { pct: 0, target_pct: 80, reward: null };
  const streaks = s.streaks.filter((x) => x.streak > 1).sort((a, b) => b.streak - a.streak);
  const name = (uid) => (uid ? s.members.find((m) => m.user_id === uid)?.display_name : 'Together');
  const title = (tid) => s.tasks.find((t) => t.id === tid);
  return `<header class="top"><h1 class="greet">This week</h1>
      <div class="top-actions"><span class="pill-date">From ${esc(prettyDate(w.week_start || s.ws))}</span></div></header>
  <div class="week-grid">
    <section class="panel">
      ${gauge(w.pct, `Goal ${w.target_pct}%`)}
      <div class="reward ${w.unlocked_at ? 'unlocked' : ''}" style="justify-content:center;margin-top:var(--space-3)">
        <span class="gift" aria-hidden="true">${w.unlocked_at ? '🎉' : '🎁'}</span>
        <div>${w.unlocked_at ? '<div class="reward-title">Goal reached!</div>' : ''}${w.reward ? esc(w.reward) : '<span class="muted">No reward set</span>'}</div>
      </div>
      <form class="form" data-form="reward" style="margin-top:var(--space-4)">
        <label class="field"><span class="lbl">Weekly goal</span>
          <div class="inline"><input class="input" type="number" name="target" min="1" max="100" value="${w.target_pct}" style="max-width:110px"><span class="muted">% of the week's tasks</span></div></label>
        <label class="field"><span class="lbl">Reward when you hit it</span>
          <input class="input" name="reward" maxlength="80" value="${esc(s.household.current_reward || '')}" placeholder="e.g. Takeout night"></label>
        <div><button class="btn" type="submit">Save goal</button></div>
        <span class="hint muted" style="font-size:var(--fs-xs)">Changes apply to this week unless it's already unlocked, and to every week after.</span>
      </form>
    </section>
    <div>
      <section class="panel"><h3>Points this week</h3>
        ${s.members.map((m) => {
          const p = s.weekPoints.find((x) => x.user_id === m.user_id) || { checkin_points: 0, bonus_points: 0 };
          const tot = p.checkin_points + p.bonus_points;
          return `<div class="stat-row"><div class="person" style="grid-template-columns:auto 1fr">${avatar(m)}<div><div class="name">${esc(m.display_name)}</div>${score(m.progress_style === 'bar' ? 'stars' : m.progress_style, tot, 0)}</div></div>
            <div class="pts"><b>${tot}</b> pts${p.bonus_points ? ` <span class="muted">(${p.bonus_points} streak bonus)</span>` : ''}</div></div>`;
        }).join('')}
      </section>
      <section class="panel"><h3>Streaks</h3>
        ${streaks.length ? streaks.map((x) => `<div class="stat-row"><div>${esc(title(x.task_id)?.title || 'Removed task')} <span class="muted">· ${esc(name(x.user_id))}</span></div>
          <div class="pts"><span class="streak c-${esc(title(x.task_id)?.color || 'olive')}">${icon.flame}</span> ${x.streak} ${x.period === 'week' ? 'weeks' : 'days'}</div></div>`).join('')
          : '<p class="muted" style="margin:0">Finish a task a few days in a row to start a streak. From 3 days (or 2 weeks) each one earns a 5 point bonus.</p>'}
      </section>
      <section class="panel"><h3>Past weeks</h3>
        ${s.rewards.filter((r) => r.week_start !== w.week_start).length
          ? s.rewards.filter((r) => r.week_start !== w.week_start).map((r) => `<div class="stat-row"><div>Week of ${esc(prettyDate(r.week_start, { month: 'short', day: 'numeric' }))}<div class="muted" style="font-size:var(--fs-xs)">${esc(r.reward || 'No reward')}</div></div>
            <div>${r.unlocked_at ? '🎉 Reached' : '<span class="muted">Missed</span>'}</div></div>`).join('')
          : '<p class="muted" style="margin:0">Nothing yet.</p>'}
      </section>
    </div>
  </div>`;
}

// ---------- Settings ----------
export function settingsView(s) {
  const me = s.me, h = s.household;
  const seg = (name, cur, opts) => `<div class="seg-ctrl">${opts.map(([v, l]) =>
    `<label><input type="radio" name="${name}" value="${v}" ${cur === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  const zones = [...new Set([h.time_zone, 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'Europe/London', 'Asia/Kolkata'])];
  return `<header class="top"><h1 class="greet">Settings</h1></header>
  <form class="form panel" data-form="me">
    <h3>You</h3>
    <label class="field"><span class="lbl">Your name</span><input class="input" name="display_name" maxlength="40" value="${esc(me.display_name)}"></label>
    <div class="field"><span class="lbl">Look</span>${seg('theme', me.theme, [['calm', 'Calm and light'], ['neon', 'Dark neon']])}</div>
    <div class="field"><span class="lbl">Show tasks as</span>${seg('view_mode', me.view_mode, [['cards', 'Cards'], ['list', 'List']])}</div>
    <div class="field"><span class="lbl">Show your points as</span>${seg('progress_style', me.progress_style, [['stars', '★ Stars'], ['hearts', '♥ Hearts'], ['bar', 'Progress bar']])}</div>
    <div><button class="btn" type="submit">Save</button></div>
  </form>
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
