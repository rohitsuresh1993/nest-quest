// Nest Quest: state, routing and actions.
import * as api from './api.js';
import { localDate, weekStart, debounce, categoryCss, catIcon } from './util.js';
import * as V from './views.js';

const root = document.getElementById('app');
const s = {
  session: null, me: null, members: [], household: null, categories: [], catById: {}, tasks: [], assignees: [],
  occ: [], histOcc: [], summary: [], week: null, streaks: [], weekPoints: [], checkins: [], rewards: [],
  today: null, ws: null, route: 'today', param: null, loaded: false,
  auth: { stage: 'email', email: '', error: '', busy: false },
  pop: null, dirty: false, busy: false,
};

// ---------- Theme ----------
function applyTheme(theme) {
  const t = theme === 'neon' ? 'neon' : 'calm';
  document.documentElement.dataset.theme = t;
  localStorage.setItem('nq-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'neon' ? '#0c0e13' : '#f8f4ea');
}
applyTheme(localStorage.getItem('nq-theme'));

// Each category's colors for both themes, made from the one color picked for it.
function applyCategoryStyles(categories) {
  let el = document.getElementById('cat-styles');
  if (!el) { el = document.createElement('style'); el.id = 'cat-styles'; document.head.appendChild(el); }
  el.textContent = categoryCss(categories);
}

// ---------- Toast ----------
let toastTimer;
function toast(msg, error = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = `toast${error ? ' error' : ''}`;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), error ? 4500 : 2600);
}

// ---------- Routing ----------
function parseRoute() {
  const [, r = 'week', p = null] = (location.hash || '#/week').split('/');
  s.route = ['today', 'tasks', 'week', 'settings', 'task', 'categories', 'category'].includes(r) ? r : 'week';
  s.param = p;
  s.dirty = false;
}
window.addEventListener('hashchange', () => { parseRoute(); render(); window.scrollTo(0, 0); });

// ---------- Rendering ----------
function render() {
  if (!api.configured) {
    root.innerHTML = V.messageView('Almost there', 'Add your Supabase URL and key to <code>web/js/config.js</code>. The README explains where to find them.');
    return;
  }
  if (!s.session) { root.innerHTML = V.authView(s.auth); return; }
  if (!s.loaded) { root.innerHTML = '<div class="center"><div class="brand-mark" aria-label="Loading"></div></div>'; return; }
  if (!s.me) {
    root.innerHTML = V.messageView("You're signed in",
      'This account isn’t part of a household yet. Add this email in <code>supabase/nest-quest-setup.sql</code> and run it, then reload.',
      '<button class="btn secondary" data-act="sign-out" style="margin-top:16px">Sign out</button>');
    return;
  }
  let content;
  switch (s.route) {
    case 'tasks': content = V.tasksView(s); break;
    case 'week': content = V.weekView(s); break;
    case 'settings': content = V.settingsView(s); break;
    case 'categories': content = V.categoriesView(s); break;
    case 'category': {
      const cat = s.param && s.param !== 'new' ? s.categories.find((c) => c.id === s.param) : null;
      content = s.param && s.param !== 'new' && !cat
        ? '<div class="panel empty">That category was removed. <a href="#/categories">Back</a></div>'
        : V.categoryEditorView(s, cat);
      break;
    }
    case 'task': {
      const task = s.param && s.param !== 'new' ? s.tasks.find((t) => t.id === s.param) : null;
      if (s.param && s.param !== 'new' && !task) { content = '<div class="panel empty">That task was removed. <a href="#/tasks">Back to tasks</a></div>'; break; }
      content = V.editorView(s, task);
      break;
    }
    case 'today': content = V.todayView(s); break;
    default: content = V.weekView(s);
  }
  const navRoute = { task: 'tasks', categories: 'tasks', category: 'tasks' }[s.route] || s.route;
  root.innerHTML = V.shell(navRoute, content);
  const form = root.querySelector('form[data-form="task"], form[data-form="category"]');
  if (form) syncEditor(form);
  if (root.querySelector('form[data-form="category"]')) updateCatPreview();
  s.pop = null;
}

// ---------- Data ----------
async function load() {
  const core = await api.loadCore();
  Object.assign(s, core);
  s.me = core.members.find((m) => m.user_id === s.session.user.id) || null;
  s.catById = Object.fromEntries(core.categories.map((c) => [c.id, c]));
  applyCategoryStyles(core.categories);
  if (!s.me || !s.household) { s.loaded = true; return; }
  applyTheme(s.me.theme);
  s.today = localDate(s.household.time_zone);
  s.ws = weekStart(s.today);
  const wasUnlocked = s.week?.unlocked_at;
  Object.assign(s, await api.loadDerived(s.today, s.ws));
  if (s.loaded && !wasUnlocked && s.week?.unlocked_at) {
    toast(`Weekly goal reached! ${s.week.reward ? `Reward: ${s.week.reward}` : ''}`);
  }
  s.loaded = true;
}

async function refresh({ force = false } = {}) {
  if (!s.session) return;
  try {
    await load();
    if (force || !s.dirty) render();
  } catch (e) {
    toast(e.message, true);
  }
}
const refreshSoon = debounce(() => refresh(), 350);

let unsubscribe = null;
async function startSession(session) {
  s.session = session;
  s.loaded = false;
  render();
  await refresh({ force: true });
  unsubscribe?.();
  if (s.me) unsubscribe = api.subscribe(refreshSoon);
}

// Re-check when the app comes back to the foreground, and when the day rolls over.
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSoon(); });
setInterval(() => {
  if (s.household && localDate(s.household.time_zone) !== s.today) refreshSoon();
}, 60_000);

// ---------- Actions ----------
async function run(fn, okMsg) {
  if (s.busy) return;
  s.busy = true;
  try {
    await fn();
    if (okMsg) toast(okMsg);
    await refresh({ force: true });
  } catch (e) {
    toast(e.message, true);
  } finally {
    s.busy = false;
  }
}

root.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  if (act === 'check') {
    s.pop = el.dataset.task;
    const slot = el.dataset.slot != null ? Number(el.dataset.slot) : null;
    run(() => api.checkIn(el.dataset.task, slot));
  } else if (act === 'undo') {
    run(() => api.undoCheckin(el.dataset.id), 'Undone');
  } else if (act === 'view') {
    const v = el.dataset.v;
    s.me.view_mode = v; render();
    run(() => api.updateMe(s.me.user_id, { view_mode: v }));
  } else if (act === 'sign-out') {
    unsubscribe?.(); unsubscribe = null;
    api.signOut();
  } else if (act === 'auth-back') {
    s.auth = { stage: 'email', email: s.auth.email, error: '', busy: false }; render();
  } else if (act === 'add-time') {
    el.insertAdjacentHTML('beforebegin', V.timeInput('12:00'));
    s.dirty = true;
  } else if (act === 'remove-time') {
    const times = el.closest('.times');
    if (times.querySelectorAll('input[name="time"]').length > 1) el.closest('.inline').remove();
    s.dirty = true;
  } else if (act === 'cat-move') {
    const ids = s.categories.map((c) => c.id);
    const from = ids.indexOf(el.dataset.id), to = from + Number(el.dataset.dir);
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    run(() => api.reorderCategories(ids));
  } else if (act === 'pick-color') {
    const form = el.closest('form');
    form.elements.color.value = el.dataset.color;
    s.dirty = true; updateCatPreview();
  } else if (act === 'pick-emoji') {
    const form = el.closest('form');
    form.elements.emoji.value = el.dataset.v;
    s.dirty = true; updateCatPreview();
  } else if (act === 'pick-material' || act === 'use-material') {
    const form = el.closest('form');
    const v = act === 'use-material'
      ? String(form.elements.mcustom.value || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
      : el.dataset.v;
    if (!v) return;
    form.elements.material.value = v;
    form.querySelectorAll('.icon-pick[data-act="pick-material"]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    s.dirty = true; updateCatPreview();
  } else if (act === 'delete-category') {
    const form = el.closest('form');
    const cat = s.categories.find((c) => c.id === form.dataset.id);
    if (!cat) return;
    const moveTo = form.elements.move_to?.value || null;
    const target = moveTo && s.categories.find((c) => c.id === moveTo);
    if (confirm(`Remove "${cat.name}"?${target ? ` Its tasks move to ${target.name}.` : ''}`)) {
      s.dirty = false;
      run(async () => { await api.deleteCategory(cat.id, moveTo); location.hash = '#/categories'; }, 'Category removed');
    }
  } else if (act === 'remove-task') {
    const form = el.closest('form');
    const t = s.tasks.find((x) => x.id === form.dataset.id);
    if (t && confirm(`Remove "${t.title}"? Its past check-ins stay in your history.`)) {
      s.dirty = false;
      run(async () => { await api.archiveTask(t.id, s.today); location.hash = '#/tasks'; }, 'Task removed');
    }
  }
});

function categoryFromForm(form) {
  const type = form.querySelector('[name="icon_type"]:checked')?.value || 'emoji';
  return {
    name: String(form.elements.name.value || '').trim(),
    color: form.elements.color.value || '#8f8a80',
    icon_type: type,
    icon: type === 'material' ? form.elements.material.value : String(form.elements.emoji.value || '').trim(),
  };
}
function updateCatPreview() {
  const form = root.querySelector('form[data-form="category"]');
  const box = document.getElementById('cat-preview');
  if (!form || !box) return;
  const c = categoryFromForm(form);
  box.innerHTML = V.categoryPreview(c.name, c.color, catIcon(c));
}

root.addEventListener('input', (ev) => {
  const cform = ev.target.closest('form[data-form="category"]');
  if (cform) {
    if (ev.target.name === 'msearch') {
      const q = ev.target.value.trim().toLowerCase().replace(/\s+/g, '_');
      cform.querySelectorAll('#mgrid .icon-pick').forEach((b) => b.classList.toggle('hidden', !!q && !b.dataset.v.includes(q)));
    }
    updateCatPreview();
  }
  if (ev.target.closest('form[data-form="task"], form[data-form="me"], form[data-form="household"], form[data-form="reward"], form[data-form="category"]')) s.dirty = true;
});
root.addEventListener('change', (ev) => {
  const form = ev.target.closest('form[data-form="task"], form[data-form="category"]');
  if (form) syncEditor(form);
  if (ev.target.closest('form[data-form="category"]')) updateCatPreview();
  if (ev.target.name === 'theme' && ev.target.closest('form[data-form="me"]')) applyTheme(ev.target.value);
});

// Show only the editor fields that apply.
function syncEditor(form) {
  const val = (n) => form.querySelector(`[name="${n}"]:checked`)?.value ?? form.querySelector(`[name="${n}"]`)?.value;
  form.querySelectorAll('[data-show]').forEach((el) => {
    const [, k, op, v] = el.dataset.show.match(/^(\w+)(!?=)(\w+)$/);
    const cur = val(k);
    el.classList.toggle('hidden', op === '=' ? cur !== v : cur === v);
  });
}

root.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const kind = form.dataset.form;
  const fd = new FormData(form);
  if (kind === 'email') {
    const email = String(fd.get('email') || '').trim();
    s.auth = { ...s.auth, email, busy: true, error: '' }; render();
    try {
      await api.sendCode(email);
      s.auth = { stage: 'code', email, busy: false, error: '' };
    } catch (e) {
      s.auth = { ...s.auth, busy: false, error: /signups? not allowed|not found|Signups/i.test(e.message)
        ? 'That email isn’t set up for this app.' : e.message };
    }
    render();
  } else if (kind === 'code') {
    const code = String(fd.get('code') || '').replace(/\D/g, '');
    s.auth = { ...s.auth, busy: true, error: '' }; render();
    try {
      await api.verifyCode(s.auth.email, code);
      s.auth = { stage: 'email', email: '', busy: false, error: '' };
    } catch (e) {
      s.auth = { ...s.auth, busy: false, error: 'That code didn’t work. Check the newest email, or send a new one.' };
      render();
    }
  } else if (kind === 'task') {
    let parsed;
    try { parsed = V.readEditor(form, s); } catch (e) { toast(e.message, true); return; }
    const id = form.dataset.id || null;
    s.dirty = false;
    run(async () => {
      await api.saveTask({ ...parsed.task, id }, parsed.people, s.household.id, s.members.map((m) => m.user_id));
      location.hash = id ? '#/tasks' : '#/today';
    }, id ? 'Saved' : 'Task added');
  } else if (kind === 'me') {
    const fields = {
      display_name: String(fd.get('display_name') || '').trim() || s.me.display_name,
      theme: fd.get('theme'), view_mode: fd.get('view_mode'), progress_style: fd.get('progress_style'),
      show_percent: fd.get('show_percent') === 'on',
    };
    s.dirty = false;
    run(() => api.updateMe(s.me.user_id, fields), 'Saved');
  } else if (kind === 'category') {
    const cat = categoryFromForm(form);
    if (!cat.name) { toast('Give the category a name', true); return; }
    if (!cat.icon) { toast(cat.icon_type === 'material' ? 'Pick an icon' : 'Add an emoji', true); return; }
    const id = form.dataset.id || null;
    const existing = id && s.categories.find((c) => c.id === id);
    cat.id = id;
    cat.sort_order = existing ? existing.sort_order : Math.max(0, ...s.categories.map((c) => c.sort_order)) + 1;
    s.dirty = false;
    run(async () => { await api.saveCategory(cat, s.household.id); location.hash = '#/categories'; }, id ? 'Saved' : 'Category added');
  } else if (kind === 'household') {
    const fields = { name: String(fd.get('name') || '').trim() || s.household.name, time_zone: fd.get('time_zone') };
    s.dirty = false;
    run(() => api.updateHousehold(s.household.id, fields), 'Saved');
  } else if (kind === 'reward') {
    const target = Math.max(1, Math.min(100, Number(fd.get('target') || 80)));
    s.dirty = false;
    run(() => api.setReward(target, String(fd.get('reward') || '')), 'Goal saved');
  }
});

// ---------- Start ----------
parseRoute();
if (!api.configured) {
  render();
} else {
  api.onAuth((session) => {
    const changedUser = session?.user?.id !== s.session?.user?.id;
    if (!session) { s.session = null; s.me = null; s.loaded = false; render(); return; }
    if (changedUser) setTimeout(() => startSession(session), 0); // don't call Supabase inside this callback
    else s.session = session;
  });
  api.getSession().then((session) => { if (session && !s.session) startSession(session); else if (!session) render(); })
    .catch((e) => { toast(e.message, true); render(); });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
