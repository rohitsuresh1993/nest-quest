// Reusable pieces of markup: icons, the arc gauge, rings, score displays.
import { esc, initials } from './util.js';

const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const icon = {
  today: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  tasks: I('<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>'),
  week: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  settings: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="2.6"'),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  flame: I('<path d="M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-3.5 3.5C12 7 11 4 9 2c0 4-4 6-4 12 0 4 3 8 7 8z" fill="currentColor" stroke="none"/>'),
  edit: I('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
  grid: I('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  list: I('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
  logout: I('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>'),
  chev: I('<path d="M9 6l6 6-6 6"/>'),
  back: I('<path d="M15 6l-6 6 6 6"/>'),
};

// Segmented semicircle gauge, coloured through the category hues like the reference.
export function gauge(pct, label) {
  const n = 12, cx = 120, cy = 118, r = 92, w = 26;
  const hues = ['pink', 'pink', 'pink', 'olive', 'olive', 'olive', 'blue', 'blue', 'blue', 'butter', 'butter', 'butter'];
  const on = Math.round((Math.max(0, Math.min(100, pct)) / 100) * n);
  const gap = 0.055; // radians between segments
  const step = Math.PI / n;
  let segs = '';
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI - i * step - gap / 2, a1 = Math.PI - (i + 1) * step + gap / 2;
    const p = (a, rr) => `${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy - rr * Math.sin(a)).toFixed(2)}`;
    const ro = r + w / 2, ri = r - w / 2;
    const d = `M${p(a0, ro)} A${ro} ${ro} 0 0 1 ${p(a1, ro)} L${p(a1, ri)} A${ri} ${ri} 0 0 0 ${p(a0, ri)} Z`;
    const lit = i < on;
    const color = lit ? `var(--${hues[i]})` : 'var(--track)';
    segs += `<path class="seg${lit ? ' on' : ''}" d="${d}" fill="${color}" style="color:${color}" stroke="${color}" stroke-width="7" stroke-linejoin="round"/>`;
  }
  return `<div class="gauge" role="img" aria-label="${Math.round(pct)}% ${esc(label)}">
    <svg viewBox="0 0 240 132">${segs}</svg>
    <div class="readout"><div class="pct">${Math.round(pct)}%</div><div class="label">${esc(label)}</div></div>
  </div>`;
}

export function ring(done, due, { size = '', text } = {}) {
  const r = 15.5, c = 2 * Math.PI * r;
  const f = due > 0 ? Math.min(1, done / due) : 0;
  return `<div class="ring ${size}" aria-hidden="true"><svg viewBox="0 0 36 36">
      <circle class="trk" cx="18" cy="18" r="${r}" fill="none" stroke-width="4"/>
      <circle class="val" cx="18" cy="18" r="${r}" fill="none" stroke-width="4" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - f)).toFixed(2)}" ${f === 0 ? 'stroke-opacity="0"' : ''}/>
    </svg><span class="txt">${esc(text ?? `${done}/${due}`)}</span></div>`;
}

export function avatar(member, size = '') {
  return `<span class="avatar ${size}" title="${esc(member?.display_name)}">${esc(initials(member?.display_name))}</span>`;
}

// One score, three looks. 10 points = one star or heart. "bar" shows today's progress.
export function score(style, points, frac) {
  if (style === 'bar') {
    return `<div class="bar" aria-label="${Math.round(frac * 100)}% of today done"><i style="width:${Math.round(frac * 100)}%"></i></div>`;
  }
  const n = Math.floor(points / 10);
  const glyph = style === 'hearts' ? '<span class="heart">♥</span>' : '<span class="star">★</span>';
  const shown = Math.min(n, 10);
  const more = n > 10 ? `<span class="more">+${n - 10}</span>` : '';
  const none = n === 0 ? '<span class="more">first one at 10 pts</span>' : '';
  return `<div class="score" aria-label="${n} ${style}">${glyph.repeat(shown)}${more}${none}</div>`;
}
