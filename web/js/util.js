// Small helpers: escaping, dates, labels.

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// YYYY-MM-DD for "now" in a time zone.
export function localDate(tz, d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function localHour(tz, d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d));
}
function parse(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function fmt(dt) { return dt.toISOString().slice(0, 10); }
export function addDays(iso, n) { const d = parse(iso); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
export function dow(iso) { return parse(iso).getUTCDay(); }
export function weekStart(iso) { return addDays(iso, -((dow(iso) + 6) % 7)); } // Monday
export function prettyDate(iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return parse(iso).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
}
export function prettyTime(t) {
  const [h, m] = t.split(':').map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m));
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function sameSet(a, b) { return a.length === b.length && a.every((x) => b.includes(x)); }

export function daysLabel(days) {
  const d = [...days].sort((a, b) => a - b);
  if (d.length === 7) return 'Every day';
  if (sameSet(d, [1, 2, 3, 4, 5])) return 'Weekdays';
  if (sameSet(d, [0, 6])) return 'Weekends';
  if (d.length === 1) return `Every ${DAY_LONG[d[0]]}`;
  return d.map((x) => DAY_SHORT[x]).join(', ');
}

export function slotsFor(t) {
  if (t.kind === 'one_off') return 1;
  if (t.repeat === 'per_week') return t.times_per_week;
  if (t.times_of_day?.length) return t.times_of_day.length;
  return t.times_per_day;
}

export function scheduleLabel(t, today) {
  const times = (t.times_of_day || []).map(prettyTime).join(' · ');
  if (t.kind === 'one_off') {
    if (!t.due_date) return 'Anytime';
    if (today && t.due_date < today) return `Was due ${prettyDate(t.due_date, { month: 'short', day: 'numeric' })}`;
    if (today && t.due_date === today) return 'Due today';
    return `Due ${prettyDate(t.due_date)}`;
  }
  if (t.repeat === 'per_week') {
    const n = t.times_per_week;
    let s = n === 1 ? 'Once a week' : `${n} times a week`;
    if (t.days_of_week?.length) s += ` · ${t.days_of_week.length === 2 && sameSet(t.days_of_week, [0, 6]) ? 'Sat or Sun' : t.days_of_week.map((x) => DAY_SHORT[x]).join(' or ')}`;
    if (times) s += ` · ${times}`;
    return s;
  }
  const base = t.repeat === 'daily' ? 'Every day' : daysLabel(t.days_of_week || []);
  if (times) return `${base} · ${times}`;
  if (t.times_per_day > 1) return `${base} · ${t.times_per_day} times`;
  return base;
}

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

export function greeting(hour) {
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------- Categories (rows from the categories table) ----------
export const catClass = (id) => (id ? `cat-${String(id).replace(/[^a-zA-Z0-9-]/g, '')}` : 'cat-none');

function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') ? hex.replace('#', '') : '8f8a80';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

// From the one color a person picks, derive readable variants for both themes.
//  calm: soft card fill, a dark chip color that white text reads on, a mid tone for rings
//  neon: bright soft-neon accent and ink that read on the dark slate cards
export function categoryVars(hex) {
  const { h, s } = hexToHsl(hex);
  const grey = s < 12;
  return {
    calm: { c: hsl(h, clamp(s, 0, 70), 72), strong: hsl(h, grey ? s : clamp(s, 30, 70), 30), fill: hsl(h, clamp(s, 0, 65), 88), ink: '#1c1b18' },
    neon: { c: hsl(h, grey ? s : clamp(s, 85, 100), 72), strong: hsl(h, grey ? s : clamp(s, 85, 100), 72), fill: 'var(--card-slate)', ink: hsl(h, grey ? s : clamp(s, 90, 100), 82) },
  };
}
export function categoryCss(categories) {
  const decl = (v) => `--c:${v.c};--c-strong:${v.strong};--c-fill:${v.fill};--c-ink:${v.ink};`;
  return categories.map((c) => {
    const v = categoryVars(c.color), cls = catClass(c.id);
    return `.${cls}{${decl(v.calm)}}[data-theme="neon"] .${cls}{${decl(v.neon)}}`;
  }).join('\n');
}
export function catIcon(cat) {
  if (!cat || !cat.icon) return '';
  return cat.icon_type === 'material'
    ? `<span class="mi" aria-hidden="true">${esc(cat.icon)}</span>`
    : `<span class="emo" aria-hidden="true">${esc(cat.icon)}</span>`;
}
