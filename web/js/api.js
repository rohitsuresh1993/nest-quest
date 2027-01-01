// All talking to Supabase goes through here.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const configured = !/YOUR-/.test(SUPABASE_URL + SUPABASE_ANON_KEY);

export const sb = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

function unwrap({ data, error }) {
  if (error) throw new Error(error.message || 'Something went wrong');
  return data;
}

// ---------- Sign-in with a 6-digit email code ----------
export async function sendCode(email) {
  unwrap(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } }));
}
export async function verifyCode(email, token) {
  return unwrap(await sb.auth.verifyOtp({ email, token, type: 'email' }));
}
export async function getSession() {
  return unwrap(await sb.auth.getSession()).session;
}
export function onAuth(cb) {
  return sb.auth.onAuthStateChange((_event, session) => cb(session));
}
export async function signOut() { await sb.auth.signOut(); }

// ---------- Loading ----------
export async function loadCore() {
  const [members, household, categories, tasks, assignees] = await Promise.all([
    sb.from('members').select('*').order('created_at').then(unwrap),
    sb.from('households').select('*').maybeSingle().then(unwrap),
    sb.from('categories').select('*').order('sort_order').order('name').then(unwrap),
    sb.from('tasks').select('*').is('archived_on', null).order('created_at').then(unwrap),
    sb.from('task_assignees').select('task_id,user_id').then(unwrap),
  ]);
  return { members, household, categories, tasks, assignees };
}

export async function loadDerived(today, ws) {
  const [occ, histOcc, summary, week, streaks, weekPoints, checkins, rewards] = await Promise.all([
    sb.rpc('occurrences', { p_from: today, p_to: today }).then(unwrap),
    sb.rpc('occurrences', { p_from: addDaysIso(ws, -21), p_to: addDaysIso(ws, 6) }).then(unwrap),
    sb.rpc('today_summary').then(unwrap),
    sb.rpc('week_summary').then(unwrap),
    sb.rpc('task_streaks').then(unwrap),
    sb.rpc('points_summary', { p_from: ws, p_to: addDaysIso(ws, 6) }).then(unwrap),
    sb.from('checkins').select('id,task_id,user_id,local_date,slot,period_key,created_at')
      .or(`period_key.gte.${ws},period_key.eq.2000-01-01`).then(unwrap),
    sb.from('rewards').select('*').order('week_start', { ascending: false }).limit(8).then(unwrap),
  ]);
  return { occ, histOcc, summary, week: week?.[0] || null, streaks, weekPoints, checkins, rewards };
}
function addDaysIso(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------- Actions ----------
export async function checkIn(taskId, slot = null) {
  const row = { task_id: taskId };
  if (slot !== null) row.slot = slot;
  unwrap(await sb.from('checkins').insert(row));
}
export async function undoCheckin(id) {
  const rows = unwrap(await sb.from('checkins').delete().eq('id', id).select('id'));
  if (!rows?.length) throw new Error("That check-in can't be undone by you");
}

const TASK_FIELDS = ['title', 'notes', 'category_id', 'points', 'kind', 'mode', 'repeat',
  'days_of_week', 'times_of_day', 'times_per_day', 'times_per_week', 'due_date'];

// assigneeIds: the people on the task. Everyone selected is stored as "no rows" (= everyone).
export async function saveTask(task, assigneeIds, householdId, allMemberIds) {
  const row = Object.fromEntries(TASK_FIELDS.map((k) => [k, task[k]]));
  let id = task.id;
  if (id) {
    unwrap(await sb.from('tasks').update(row).eq('id', id));
  } else {
    id = unwrap(await sb.from('tasks').insert({ ...row, household_id: householdId }).select('id').single()).id;
  }
  unwrap(await sb.from('task_assignees').delete().eq('task_id', id));
  const everyone = allMemberIds.every((m) => assigneeIds.includes(m));
  if (!everyone && assigneeIds.length) {
    unwrap(await sb.from('task_assignees').insert(
      assigneeIds.map((user_id) => ({ task_id: id, user_id, household_id: householdId }))));
  }
  return id;
}
export async function archiveTask(id, today) {
  unwrap(await sb.from('tasks').update({ archived_on: today }).eq('id', id));
}
export async function updateMe(userId, fields) {
  unwrap(await sb.from('members').update(fields).eq('user_id', userId));
}
export async function updateHousehold(id, fields) {
  unwrap(await sb.from('households').update(fields).eq('id', id));
}
// ---------- Categories ----------
export async function saveCategory(cat, householdId) {
  const row = { name: cat.name, color: cat.color, icon_type: cat.icon_type, icon: cat.icon, sort_order: cat.sort_order };
  if (cat.id) unwrap(await sb.from('categories').update(row).eq('id', cat.id));
  else unwrap(await sb.from('categories').insert({ ...row, household_id: householdId }));
}
export async function reorderCategories(ids) {
  await Promise.all(ids.map((id, n) => sb.from('categories').update({ sort_order: n + 1 }).eq('id', id).then(unwrap)));
}
export async function deleteCategory(id, moveTo) {
  unwrap(await sb.rpc('delete_category', { p_id: id, p_move_to: moveTo || null }));
}

export async function setReward(target, reward) {
  unwrap(await sb.rpc('set_reward', { p_target: target, p_reward: reward }));
}

// ---------- Live sync: any change in the household reloads the view ----------
export function subscribe(onChange) {
  const ch = sb.channel('nest-quest');
  for (const table of ['checkins', 'categories', 'tasks', 'task_assignees', 'members', 'households', 'rewards']) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table }, onChange);
  }
  ch.subscribe();
  return () => sb.removeChannel(ch);
}
