// DOM helpers, icons and the drawing components (rice-grid board, stroke-order animation).
'use strict';

const SVGNS = 'http://www.w3.org/2000/svg';

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false || k === '') continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/// Replaces an element's children, skipping null/false and flattening arrays.
function setKids(el, ...kids) { el.replaceChildren(); append(el, kids); }

/// h('button', { class: 'x', onclick: fn, disabled: true }, 'Text', child…)
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk.startsWith('--') ? sk : sk.replace(/[A-Z]/g, m => '-' + m.toLowerCase()), sv);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, kids);
  return el;
}

function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  append(el, kids);
  return el;
}

function icon(inner, cls = 'icon') {
  const el = s('svg', { viewBox: '0 0 24 24', class: cls, fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  el.innerHTML = inner;
  return el;
}
const Icons = {
  gear: () => icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  back: () => icon('<polyline points="15 18 9 12 15 6"/>'),
  play: () => icon('<polygon points="7 4 19 12 7 20 7 4" fill="currentColor"/>'),
  prev: () => icon('<polyline points="17 18 11 12 17 6"/><line x1="7" y1="6" x2="7" y2="18"/>'),
  next: () => icon('<polyline points="7 18 13 12 7 6"/><line x1="17" y1="6" x2="17" y2="18"/>'),
  hint: () => icon('<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>'),
  undo: () => icon('<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>'),
  clear: () => icon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>'),
  order: () => icon('<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8" fill="currentColor"/>'),
  check: () => icon('<polyline points="20 6 9 17 4 12"/>'),
  cross: () => icon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  search: () => icon('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
  explain: () => icon('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>'),
  chevron: () => icon('<polyline points="9 18 15 12 9 6"/>', 'icon chev'),
  warn: () => icon('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function haptic(ok) {
  if (!Settings.haptics || !navigator.vibrate) return;
  try { navigator.vibrate(ok ? 15 : [25, 50, 25]); } catch { /* not supported */ }
}

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 1800);
  setTimeout(() => t.remove(), 2300);
}

// ---- Glyph drawing ----

const GLYPH_FLIP = 'matrix(1 0 0 -1 0 900)';
const glyphPath = (d, cls, opacity = null) => s('path', { d, class: cls, transform: GLYPH_FLIP, opacity });
function polyD(pts) {
  if (!pts.length) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  if (pts.length === 1) d += ` L${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += ` L${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
  return d;
}

function riceGrid() {
  const g = s('g', { class: 'grid' }, s('rect', { x: 0, y: 0, width: 1024, height: 1024, class: 'paper' }));
  if (Settings.showGrid) {
    for (const [x1, y1, x2, y2] of [[512, 0, 512, 1024], [0, 512, 1024, 512], [0, 0, 1024, 1024], [1024, 0, 0, 1024]]) {
      g.append(s('line', { x1, y1, x2, y2, class: 'guide' }));
    }
  }
  return g;
}

function startMarker(pt, n) {
  return s('g', { class: 'marker' }, s('circle', { cx: pt[0], cy: pt[1], r: 36 }),
    s('text', { x: pt[0], y: pt[1], 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(n)));
}

/// The point `dist` glyph units along a polyline, and the direction of travel there.
function alongPolyline(pts, dist) {
  let left = dist;
  for (let i = 1; i < pts.length; i++) {
    const seg = StrokeMatcher.dist(pts[i - 1], pts[i]);
    if (seg === 0) continue;
    const dir = [(pts[i][0] - pts[i - 1][0]) / seg, (pts[i][1] - pts[i - 1][1]) / seg];
    if (left <= seg) return { pt: [pts[i - 1][0] + dir[0] * left, pts[i - 1][1] + dir[1] * left], dir, index: i };
    left -= seg;
  }
  const n = pts.length;
  const a = pts[Math.max(0, n - 2)], b = pts[n - 1];
  const seg = StrokeMatcher.dist(a, b) || 1;
  return { pt: b, dir: [(b[0] - a[0]) / seg, (b[1] - a[1]) / seg], index: n };
}

/// Numbered badges at each stroke's starting end, with an arrow showing which way it's drawn.
/// `indices` are the strokes to mark; `current` (if any) is highlighted and the rest are muted.
/// Arrows are drawn under all badges, and badges keep clear of each other and of arrowheads.
/// Each stroke's own hue, so a number, its arrow and its stroke share a colour. Neighbouring
/// strokes get far-apart hues (golden-angle steps).
const strokeHue = i => Math.round((215 + i * 137.508) % 360);

function strokeGuides(medians, indices, current = null) {
  // Smaller badges when there are many to fit.
  const R = indices.length > 12 ? 26 : indices.length > 7 ? 29 : 32;
  const arrows = s('g'), badges = s('g');
  const marks = [];
  for (const i of indices) {
    const m = medians[i];
    if (!m || !m.length) continue;
    const len = StrokeMatcher.length(m);
    const { dir } = alongPolyline(m, Math.min(70, Math.max(len * 0.4, 1)));
    const on = current === null || i === current;
    let tip = null;
    if (len > 70) {
      const shaft = Math.min(len * 0.5, 200);
      const t = alongPolyline(m, shaft);
      const pts = m.slice(0, t.index).concat([t.pt]);
      const back = alongPolyline(pts, Math.max(0, StrokeMatcher.length(pts) - 26));
      const u = t.dir, p = [-u[1], u[0]];
      const head = [t.pt, [t.pt[0] - u[0] * 40 + p[0] * 22, t.pt[1] - u[1] * 40 + p[1] * 22],
        [t.pt[0] - u[0] * 40 - p[0] * 22, t.pt[1] - u[1] * 40 - p[1] * 22]];
      arrows.append(s('g', { class: `sg${on ? ' on' : ''}`, style: `--sh:${strokeHue(i)}` },
        s('path', { d: polyD(pts.slice(0, back.index).concat([back.pt])), class: 'arrow' }),
        s('path', { d: `M${head.map(q => q.map(v => v.toFixed(1)).join(' ')).join(' L')} Z`, class: 'head' })));
      tip = [t.pt[0] - u[0] * 16, t.pt[1] - u[1] * 16];
    }
    marks.push({ i, on, start: m[0], dir, tip });
  }
  const tips = marks.map(k => k.tip).filter(Boolean);
  const placed = [];
  // The highlighted stroke gets the best spot; the rest fit around it.
  const order = marks.slice().sort((a, b) => (b.on - a.on) || (a.i - b.i));
  const badgeEls = [];
  for (const k of order) {
    const ideal = [k.start[0] - k.dir[0] * (R + 12), k.start[1] - k.dir[1] * (R + 12)];
    let pos = ideal.slice();
    for (let n = 0; n < 8; n++) {
      const near = placed.map(q => [q, R * 2 + 4]).concat(tips.map(q => [q, R + 22]))
        .find(([q, min]) => StrokeMatcher.dist(q, pos) < min);
      if (!near) break;
      const [q, min] = near;
      let away = [pos[0] - q[0], pos[1] - q[1]];
      let d = Math.hypot(...away);
      if (d < 1) { away = [-k.dir[1], k.dir[0]]; d = 1; }
      const push = min - d + 2;
      pos = [pos[0] + (away[0] / d) * push, pos[1] + (away[1] / d) * push];
    }
    pos = pos.map(v => Math.min(1024 - R - 4, Math.max(R + 4, v)));
    placed.push(pos);
    // A badge pushed away from its stroke gets a thin line back to where the stroke starts.
    const moved = StrokeMatcher.dist(pos, ideal) > 12;
    badgeEls.push([k, s('g', { class: `sg${k.on ? ' on' : ''}`, style: `--sh:${strokeHue(k.i)}` },
      moved ? s('line', { x1: k.start[0].toFixed(1), y1: k.start[1].toFixed(1), x2: pos[0].toFixed(1), y2: pos[1].toFixed(1), class: 'leader' }) : null,
      s('circle', { cx: pos[0].toFixed(1), cy: pos[1].toFixed(1), r: R, class: 'badge' }),
      s('text', { x: pos[0].toFixed(1), y: pos[1].toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': R + 4 }, String(k.i + 1)))]);
  }
  // Paint muted badges first so the highlighted one sits on top.
  badgeEls.sort((a, b) => a[0].on - b[0].on).forEach(([, el]) => badges.append(el));
  return s('g', { class: 'stroke-guides' }, arrows, badges);
}

let maskSeq = 0;
/// A stroke filled progressively along its median, like a brush moving.
function revealStroke(path, median, cls) {
  const id = 'rv' + (++maskSeq);
  const len = Math.max(1, StrokeMatcher.length(median));
  const brush = s('path', { d: polyD(median), class: 'brush', 'stroke-dasharray': `${len} ${len + 400}`, 'stroke-dashoffset': len });
  const g = s('g', { opacity: 0 },
    s('defs', null, s('mask', { id, maskUnits: 'userSpaceOnUse', x: -200, y: -200, width: 1424, height: 1424 }, brush)),
    s('g', { mask: `url(#${id})` }, glyphPath(path, cls)));
  return {
    el: g,
    play(seconds) {
      return new Promise(resolve => {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const total = reduce ? 1 : seconds * 1000;
        const t0 = performance.now();
        const frame = now => {
          const t = Math.min(1, (now - t0) / total);
          g.setAttribute('opacity', 1);
          brush.setAttribute('stroke-dashoffset', len * (1 - easeInOut(t)));
          if (t < 1 && g.isConnected) requestAnimationFrame(frame); else resolve();
        };
        requestAnimationFrame(frame);
      });
    },
  };
}

/// The square board the learner writes on. Nothing is judged until session.check().
function WritingBoard(session) {
  const svg = s('svg', { viewBox: '0 0 1024 1024', class: 'board', role: 'img' });
  const base = s('g');
  const live = s('path', { class: 'ink' });
  svg.append(riceGrid(), base, live);
  let pts = null;
  const api = { el: svg, onChange: null };

  const toGlyph = e => {
    const r = svg.getBoundingClientRect();
    return [(e.clientX - r.left) * 1024 / r.width, (e.clientY - r.top) * 1024 / r.height];
  };
  // Finger input uses touch events. On iPhone Safari, drawing with pointer events either loses the
  // stroke (the touch gets cancelled) or, with pointer capture, swallows the next tap on any button.
  // Mouse and pen still use pointer events.
  const start = p => { if (session.isChecked) return false; pts = [p]; live.setAttribute('d', polyD(pts)); return true; };
  const move = list => {
    if (!pts) return;
    for (const p of list) if (StrokeMatcher.dist(pts[pts.length - 1], p) >= 3) pts.push(p);
    live.setAttribute('d', polyD(pts));
  };
  const end = () => {
    if (!pts) return;
    session.addStroke(pts);
    pts = null;
    live.setAttribute('d', '');
    api.update();
    api.onChange?.();
  };

  let touchId = null;
  const ours = e => [...e.changedTouches].find(t => t.identifier === touchId);
  svg.addEventListener('touchstart', e => {
    if (touchId !== null || e.touches.length > 1) return;
    const t = e.changedTouches[0];
    if (start(toGlyph(t))) { touchId = t.identifier; e.preventDefault(); }
  }, { passive: false });
  svg.addEventListener('touchmove', e => {
    const t = ours(e);
    if (!t) return;
    e.preventDefault();
    move([toGlyph(t)]);
  }, { passive: false });
  const touchEnd = e => {
    if (!ours(e)) return;
    touchId = null;
    end();
  };
  svg.addEventListener('touchend', touchEnd);
  svg.addEventListener('touchcancel', touchEnd);

  svg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || (e.button && e.button !== 0)) return;
    if (!start(toGlyph(e))) return;
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  svg.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || !pts) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    move((events.length ? events : [e]).map(toGlyph));
  });
  const pointerEnd = e => { if (e.pointerType !== 'touch') end(); };
  svg.addEventListener('pointerup', pointerEnd);
  svg.addEventListener('pointercancel', pointerEnd);

  api.update = (playHint = false) => {
    base.replaceChildren();
    let corrections = null;
    const d = session.data;
    if (session.mode === 'trace' && !session.isChecked) {
      d.paths.forEach((p, i) => {
        const el = glyphPath(p, i >= session.nextStroke ? 'outline tint' : 'outline');
        if (i >= session.nextStroke) el.setAttribute('style', `--sh:${strokeHue(i)}`);
        base.append(el);
      });
    } else if (session.isChecked) d.paths.forEach(p => base.append(glyphPath(p, 'outline', 0.7)));
    if (session.hintStroke !== null && !session.isChecked) {
      const r = revealStroke(d.paths[session.hintStroke], d.medians[session.hintStroke], 'hint');
      base.append(r.el);
      if (playHint) r.play(0.9); else r.el.setAttribute('opacity', 1), r.play(0.01);
    }
    if (session.results) {
      const missed = [];
      session.results.slice(0, session.strokeCount).forEach((r, i) => {
        if (r === 'correct') return;
        base.append(glyphPath(d.paths[i], 'answer'));
        missed.push(i);
      });
      corrections = missed.length ? strokeGuides(d.medians, missed) : null;
    }
    session.userStrokes.forEach((st, i) => {
      const wrong = session.results && i < session.results.length && session.results[i] !== 'correct';
      base.append(s('path', { d: polyD(st), class: wrong ? 'ink wrong' : 'ink' }));
    });
    if (corrections) base.append(corrections);
    // Trace (a new character): number every stroke still to draw and show its direction.
    // Guided: only the next stroke.
    if (!session.isChecked && session.nextStroke < session.strokeCount) {
      const next = session.nextStroke;
      if (session.mode === 'trace') {
        const rest = []; for (let i = next; i < session.strokeCount; i++) rest.push(i);
        base.append(strokeGuides(d.medians, rest, next));
      } else if (session.mode === 'guided') {
        base.append(strokeGuides(d.medians, [next], next));
      }
    }
    svg.setAttribute('aria-label', session.isChecked ? `Writing board. ${session.summary}`
      : `Writing board, ${session.userStrokes.length} of ${session.strokeCount} strokes drawn`);
  };
  api.update();
  return api;
}

/// Animated stroke order with replay and stroke-by-stroke stepping.
function StrokeOrderView(data, { controls = true } = {}) {
  const outline = s('g');
  data.paths.forEach(p => outline.append(glyphPath(p, 'outline')));
  const drawn = s('g'), anim = s('g'), markers = s('g');
  const svg = s('svg', { viewBox: '0 0 1024 1024', class: 'board order', role: 'img', 'aria-label': 'Stroke order animation. Tap to replay.' },
    riceGrid(), outline, drawn, anim, markers);
  let shown = 0, autoPlay = true, token = 0;
  const count = data.paths.length;
  const counter = h('span', { class: 'count' });
  const prevBtn = h('button', { class: 'icon-btn', 'aria-label': 'Previous stroke', onclick: () => step(-1) }, Icons.prev());
  const nextBtn = h('button', { class: 'icon-btn', 'aria-label': 'Next stroke', onclick: () => step(1) }, Icons.next());

  const draw = () => {
    const chart = autoPlay && shown === count;
    setKids(drawn, ...data.paths.slice(0, shown).map((p, i) => {
      const el = glyphPath(p, chart ? 'chart-fill' : !autoPlay && i === shown - 1 ? 'accent-fill' : 'ink-fill');
      if (chart) el.setAttribute('style', `--sh:${strokeHue(i)}`);
      return el;
    }));
    markers.replaceChildren();
    // Stepping: the next stroke's number and direction. Finished playing: every stroke numbered.
    if (!autoPlay && shown < count) markers.append(strokeGuides(data.medians, [shown], shown));
    else if (autoPlay && shown === count) markers.append(strokeGuides(data.medians, data.medians.map((_, i) => i)));
    counter.textContent = `${shown}/${count}`;
    prevBtn.disabled = shown === 0;
    nextBtn.disabled = shown >= count;
  };
  const play = async () => {
    autoPlay = true;
    const my = ++token;
    shown = 0; anim.replaceChildren(); draw();
    await sleep(250);
    for (let i = 0; i < count; i++) {
      if (token !== my || !svg.isConnected) return;
      const r = revealStroke(data.paths[i], data.medians[i], 'accent-fill');
      setKids(anim, r.el);
      const seconds = (0.25 + StrokeMatcher.length(data.medians[i]) / 1024 * 0.6) / Math.max(Settings.animationSpeed, 0.25);
      await r.play(seconds);
      await sleep(80);
      if (token !== my) return;
      shown = i + 1;
      anim.replaceChildren();
      draw();
    }
  };
  const step = delta => {
    autoPlay = false; token++;
    anim.replaceChildren();
    shown = Math.min(Math.max(shown + delta, 0), count);
    draw();
  };
  svg.addEventListener('click', () => play());
  draw();
  requestAnimationFrame(() => play());
  const ctl = controls ? h('div', { class: 'order-controls' }, prevBtn,
    h('button', { class: 'icon-btn', 'aria-label': 'Play stroke order', onclick: () => play() }, Icons.play()), nextBtn, counter) : null;
  return h('div', { class: 'order-view' }, svg, ctl);
}

// ---- Small controls ----

function segmented(options, value, onChange, label) {
  return h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label },
    options.map(([v, text]) => h('button', {
      class: v === value ? 'on' : '', role: 'radio', 'aria-checked': v === value ? 'true' : 'false',
      onclick: () => { if (v !== value) onChange(v); },
    }, text)));
}

function stepper(value, min, max, stepBy, label, onChange) {
  return h('div', { class: 'row stepper-row' },
    h('span', { class: 'grow' }, label),
    h('div', { class: 'stepper' },
      h('button', { 'aria-label': 'Fewer', disabled: value <= min, onclick: () => onChange(Math.max(min, value - stepBy)) }, '−'),
      h('button', { 'aria-label': 'More', disabled: value >= max, onclick: () => onChange(Math.min(max, value + stepBy)) }, '+')));
}

function toggle(label, value, onChange, id) {
  return h('label', { class: 'row toggle-row', for: id },
    h('span', { class: 'grow' }, label),
    h('input', { type: 'checkbox', role: 'switch', id, checked: value, onchange: e => onChange(e.target.checked) }));
}

function selectRow(label, options, value, onChange, id) {
  return h('label', { class: 'row', for: id },
    h('span', { class: 'grow' }, label),
    h('select', { id, onchange: e => onChange(e.target.value) },
      options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
}

function statusDot(status, due = false) {
  if (status === 'new') return null;
  return h('span', { class: `dot ${status}${due ? ' due' : ''}`, 'aria-label': status });
}

function section(title, ...kids) {
  return h('section', { class: 'group' }, title ? h('h2', { class: 'group-title' }, title) : null, kids);
}
