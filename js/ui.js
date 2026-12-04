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
  svg.addEventListener('pointerdown', e => {
    if (session.isChecked || (e.button && e.button !== 0)) return;
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    pts = [toGlyph(e)];
    live.setAttribute('d', polyD(pts));
  });
  svg.addEventListener('pointermove', e => {
    if (!pts) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (events.length ? events : [e])) {
      const p = toGlyph(ev);
      if (StrokeMatcher.dist(pts[pts.length - 1], p) >= 3) pts.push(p);
    }
    live.setAttribute('d', polyD(pts));
  });
  const end = () => {
    if (!pts) return;
    session.addStroke(pts);
    pts = null;
    live.setAttribute('d', '');
    api.update();
    api.onChange?.();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  api.update = (playHint = false) => {
    base.replaceChildren();
    const d = session.data;
    if (session.mode === 'trace' || session.isChecked) d.paths.forEach(p => base.append(glyphPath(p, 'outline', session.isChecked ? 0.7 : null)));
    if (session.hintStroke !== null && !session.isChecked) {
      const r = revealStroke(d.paths[session.hintStroke], d.medians[session.hintStroke], 'hint');
      base.append(r.el);
      if (playHint) r.play(0.9); else r.el.setAttribute('opacity', 1), r.play(0.01);
    }
    if (session.results) {
      session.results.slice(0, session.strokeCount).forEach((r, i) => {
        if (r === 'correct') return;
        base.append(glyphPath(d.paths[i], 'answer'));
        if (d.medians[i][0]) base.append(startMarker(d.medians[i][0], i + 1));
      });
    }
    session.userStrokes.forEach((st, i) => {
      const wrong = session.results && i < session.results.length && session.results[i] !== 'correct';
      base.append(s('path', { d: polyD(st), class: wrong ? 'ink wrong' : 'ink' }));
    });
    if (session.mode === 'guided' && !session.isChecked && session.nextStroke < session.strokeCount) {
      const start = d.medians[session.nextStroke][0];
      if (start) base.append(startMarker(start, session.nextStroke + 1));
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
    setKids(drawn, ...data.paths.slice(0, shown).map((p, i) => glyphPath(p, !autoPlay && i === shown - 1 ? 'accent-fill' : 'ink-fill')));
    markers.replaceChildren();
    if (!autoPlay && shown < count && data.medians[shown][0]) markers.append(startMarker(data.medians[shown][0], shown + 1));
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
