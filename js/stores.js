// Data, progress, settings and stroke checking. Progress lives in this browser (localStorage).
// Ported from HanziStudy/Models/*Store.swift and Writing/*.swift.
'use strict';

const DAY = 24 * 60 * 60 * 1000;

const Storage = {
  get(key, fallback) {
    try { const raw = localStorage.getItem('hanzi.' + key); return raw === null ? fallback : JSON.parse(raw); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('hanzi.' + key, JSON.stringify(value)); } catch { /* storage unavailable: keep in memory only */ }
  },
};

// ---- Settings ----
const SETTINGS_DEFAULTS = {
  leniency: 1.0, showGrid: true, haptics: true, sessionSize: 20, newPerSession: 5, newMaxLevel: 1,
  animationSpeed: 1.0, sentencesPerSession: 10, sentenceTaskMix: '',
  wordsPerSession: 6, wordMaxLevel: 6, wordsView: 'hsk',
};
const Settings = Object.assign({}, SETTINGS_DEFAULTS, Storage.get('settings', {}));
function saveSettings() { Storage.set('settings', Settings); }

// ---- Characters ----
const HanziData = {
  all: [], byLevel: {}, byChar: new Map(), searchKeys: [], strokes: null, strokesLoaded: false, levels: [1, 2, 3, 4, 5, 6],
  async load(base) {
    const res = await fetch(base + 'data/hanzi_index.json?v=3');   // bump ?v when the file changes, to get past cached copies
    const entries = await res.json();
    this.all = entries;
    this.byLevel = {};
    for (const h of entries) {
      (this.byLevel[h.l] ??= []).push(h);
      if (!this.byChar.has(h.c)) this.byChar.set(h.c, h);
    }
    this.searchKeys = entries.map(h => fold(`${h.c} ${h.p} ${h.d} ${h.w.map(w => w.w).join(' ')}`));
  },
  async loadStrokes(base) {
    const res = await fetch(base + 'data/hanzi_strokes.json');
    this.strokes = await res.json();
    this.strokesLoaded = true;
  },
  hanzi(c) { return this.byChar.get(c); },
  strokeData(c) {
    const raw = this.strokes?.[c];
    if (!raw) return null;
    if (!raw._parsed) {
      raw._parsed = {
        paths: raw.s,
        medians: raw.m.map(flat => { const pts = []; for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], 900 - flat[i + 1]]); return pts; }),
      };
    }
    return raw._parsed;
  },
  search(query, level) {
    const q0 = query.trim();
    const pool = this.all.map((h, i) => [i, h]).filter(([, h]) => !level || h.l === level);
    if (!q0) return pool.map(([, h]) => h);
    const han = Array.from(q0).filter(isHan);
    if (han.length && han.length === Array.from(q0).filter(c => !/\s/.test(c)).length) {
      const seen = new Set();
      return han.filter(c => !seen.has(c) && seen.add(c)).map(c => this.byChar.get(c)).filter(h => h && (!level || h.l === level));
    }
    const q = fold(q0).replaceAll('v', 'u');
    const matches = pool.filter(([i]) => this.searchKeys[i].includes(q)).map(([, h]) => h);
    const exact = h => h.p.split(',').some(p => fold(p).trim() === q);
    return matches.sort((a, b) => (exact(b) - exact(a)) || ((a.f ?? a.id) - (b.f ?? b.id)));
  },
};
function fold(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
const primaryPinyin = h => h.p.split(',')[0].trim();
const shortDefinition = h => h.d.split(';').slice(0, 2).map(x => x.trim()).join('; ');
/// Meanings are stored lowercase; capitalise the first letter for display.
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// ---- Memory model ----
/// Each item keeps an estimate of how long it stays remembered (stability, in days) and how hard
/// it is for you (difficulty, 1–10), updated after every graded review. The next review comes
/// when the chance of still remembering it drops to 90%. The update rules and starting values are
/// the FSRS-4.5 defaults (open-spaced-repetition); a perfect answer counts as Good, a small slip
/// as Hard and a miss as Again.
const Memory = {
  w: [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755],
  retention: 0.9,
  /// An item missed this many times after a gap, and still not well remembered, is a trouble spot.
  leechLapses: 4,
  ratings: { again: 1, good: 2, perfect: 3 },
  clamp: (x, lo, hi) => Math.min(hi, Math.max(lo, x)),
  initialDifficulty(g) { return this.clamp(this.w[4] - (g - 3) * this.w[5], 1, 10); },
  /// The chance of remembering an item `t` days after its last review.
  recall(t, s) { return Math.pow(1 + (19 / 81) * t / s, -0.5); },
  /// Days until recall falls to the target (with a 90% target this equals the stability).
  interval(s) { return s * (Math.pow(this.retention, -2) - 1) * 81 / 19; },
  /// Items reviewed before this model existed start from their old box and success rate.
  seed(p, oldIntervals, successRate) {
    if (p.s || !(p.box > 0) || p.reviews === 0) return;
    const days = oldIntervals[p.box] ?? 1;
    p.s = days;
    p.d = this.clamp(4 + 4 * (1 - successRate), 1, 10);
    p.lastReview = p.lastPracticed ?? (p.due ? p.due - days * DAY : null);
  },
  /// Updates stability and difficulty for a review graded 1 (Again), 2 (Hard) or 3 (Good).
  review(p, g, now = Date.now()) {
    const w = this.w;
    if (!p.s) {
      p.s = w[g - 1];
      p.d = this.initialDifficulty(g);
    } else {
      const t = Math.max(0, (now - (p.lastReview ?? now)) / DAY);
      const r = this.recall(t, p.s);
      if (g === 1) {
        if (t >= 0.5) p.lapses = (p.lapses ?? 0) + 1;
        p.s = Math.min(p.s, w[11] * Math.pow(p.d, -w[12]) * (Math.pow(p.s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r)));
      } else {
        const hard = g === 2 ? w[15] : 1;
        p.s *= 1 + Math.exp(w[8]) * (11 - p.d) * Math.pow(p.s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hard;
      }
      const d = p.d - w[6] * (g - 3);
      p.d = this.clamp(w[7] * this.initialDifficulty(3) + (1 - w[7]) * d, 1, 10);
    }
    p.s = this.clamp(p.s, 0.1, 3650);
    p.lastReview = now;
  },
  /// When the next review is due after a successful answer: whole days, spread a little so items
  /// learned together don't all come back on the same day.
  nextDue(p, now = Date.now()) {
    let days = Math.max(1, Math.round(this.interval(p.s)));
    if (days >= 4) days = Math.round(days * (0.95 + Math.random() * 0.1));
    return now + Math.min(days, 1095) * DAY;
  },
  /// A box from stability, so "learning / known / mastered" keep their meaning.
  boxFor(s, max = 7) {
    const limits = [2, 5, 10, 21, 45, 90];
    let box = 1;
    while (box - 1 < limits.length && s >= limits[box - 1]) box++;
    return Math.min(box, max);
  },
  isLeech(p) { return !!p && (p.lapses ?? 0) >= this.leechLapses && (p.s ?? 0) < 21; },
};

// ---- Character progress ----
const Progress = {
  key: 'progress',
  items: Storage.get('progress', {}),
  /// The fixed intervals used before the memory model; only for starting old items off.
  intervals: { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30, 6: 60, 7: 120 },
  get(c) { return this.items[c]; },
  status(c) {
    const p = this.items[c];
    if (!p || p.box <= 0) return 'new';
    if (p.box <= 2) return 'learning';
    if (p.box <= 4) return 'known';
    return 'mastered';
  },
  isDue(c, now = Date.now()) { const p = this.items[c]; return !!p && p.box > 0 && p.due <= now; },
  dueCharacters(now = Date.now()) {
    return Object.entries(this.items).filter(([, p]) => p.box > 0 && p.due <= now).sort((a, b) => a[1].due - b[1].due).map(([c]) => c);
  },
  /// Items you keep forgetting, most often missed first.
  leeches() {
    return Object.entries(this.items).filter(([, p]) => Memory.isLeech(p)).sort((a, b) => b[1].lapses - a[1].lapses).map(([c]) => c);
  },
  record(c, grade, graded, now = Date.now()) {
    const p = this.items[c] ?? { box: 0, due: 0, reviews: 0, perfectCount: 0, practiceCount: 0, lastPracticed: null, lastGrade: null };
    Memory.seed(p, this.intervals, (p.perfectCount ?? 0) / Math.max(p.reviews ?? 1, 1));
    p.practiceCount += 1;
    p.lastPracticed = now;
    if (graded) {
      p.reviews += 1;
      p.lastGrade = grade;
      if (grade === 'perfect') p.perfectCount += 1;
      const g = Memory.ratings[grade] ?? 1;
      Memory.review(p, g, now);
      if (g === 1) { p.box = 1; p.due = now + 10 * 60 * 1000; }   // try again later in the session or day
      else { p.box = Memory.boxFor(p.s); p.due = Memory.nextDue(p, now); }
    } else if (p.box === 0) {
      p.box = 1; p.due = now;
    }
    this.items[c] = p;
    Storage.set(this.key, this.items);
    StudyLog.log(this.key === 'words' ? 'words' : 'chars', 1, now);
  },
  resetAll() { this.items = {}; Storage.set(this.key, this.items); },
};

function gradeFor(mistakes, hints, strokes) {
  const errors = mistakes + hints;
  if (errors === 0) return 'perfect';
  if (errors <= Math.max(1, Math.floor(strokes / 5))) return 'good';
  return 'again';
}
const GRADE_TITLES = { perfect: 'Perfect', good: 'Good', again: 'Keep practising' };

// ---- Daily activity: streaks and history ----
/// A local calendar day as 'YYYY-MM-DD'.
function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }

/// How much was practised each day: { 'YYYY-MM-DD': { chars, words, grammar, sentences } }.
const StudyLog = {
  kinds: ['chars', 'words', 'grammar', 'sentences', 'listening', 'reading'],
  items: Storage.get('activity', null),
  /// The first time, earlier practice is filled in from each character's and word's last practice date.
  seed() {
    if (this.items) return;
    this.items = {};
    for (const [kind, key] of [['chars', 'progress'], ['words', 'words']]) {
      for (const p of Object.values(Storage.get(key, {}))) if (p.lastPracticed) this.add(dayKey(p.lastPracticed), kind, 1);
    }
    Storage.set('activity', this.items);
  },
  add(day, kind, n) { const d = (this.items[day] ??= {}); d[kind] = (d[kind] ?? 0) + n; },
  log(kind, n = 1, now = Date.now()) { this.add(dayKey(now), kind, n); Storage.set('activity', this.items); },
  total(day) { const d = this.items[day]; return d ? this.kinds.reduce((t, k) => t + (d[k] ?? 0), 0) : 0; },
  /// Days in a row with practice, ending today (or yesterday, until today's practice is done).
  streak(now = Date.now()) {
    let t = this.total(dayKey(now)) ? now : addDays(now, -1), n = 0;
    while (this.total(dayKey(t))) { n++; t = addDays(t, -1); }
    return n;
  },
  best() {
    let best = 0, run = 0, prev = null;
    for (const day of Object.keys(this.items).filter(d => this.total(d)).sort()) {
      const [y, m, dd] = day.split('-').map(Number);
      const t = new Date(y, m - 1, dd).getTime();
      run = prev !== null && dayKey(addDays(prev, 1)) === day ? run + 1 : 1;
      best = Math.max(best, run);
      prev = t;
    }
    return best;
  },
  daysStudied() { return Object.keys(this.items).filter(d => this.total(d)).length; },
  resetAll() { this.items = {}; Storage.set('activity', this.items); },
};
StudyLog.seed();

// ---- Grammar ----
/// What each character is made of (data/components.json, from tools/build_components.py):
/// its parts, which strokes belong to each, and for pictophonetic characters which part gives the
/// meaning and which the sound. Loaded in the background; the character page shows it once ready.
const Components = {
  chars: {}, parts: {}, loaded: false,
  async load(base) {
    const d = await fetch(base + 'data/components.json?v=2').then(r => r.json());   // bump ?v when the file changes
    Object.assign(this, { chars: d.c, parts: d.p, loaded: true });
  },
  of(c) { return this.chars[c] ?? null; },
};

const Grammar = {
  all: [], byLevel: {}, items: Storage.get('grammar', {}),
  intervals: { 1: 1, 2: 3, 3: 7, 4: 21, 5: 60 },
  async load(base) {
    // The drills (wrong versions, look-alike words, minimal pairs) are optional: without them
    // the points still show, but can't be practised.
    const [all, drills] = await Promise.all([
      fetch(base + 'data/grammar.json').then(r => r.json()),
      fetch(base + 'data/grammar_drills.json?v=1').then(r => r.json()).catch(() => ({})),   // bump ?v when the file changes
    ]);
    this.all = all;
    this.byLevel = {};
    for (const p of this.all) { p.drill = drills[p.id] ?? null; (this.byLevel[p.level] ??= []).push(p); }
  },
  get levels() { return Object.keys(this.byLevel).map(Number).sort((a, b) => a - b); },
  point(id) { return this.all.find(p => p.id === id); },
  /// Opening a point's page starts it: it shows as Learning, with no review due until it's practised.
  open(point, now = Date.now()) {
    if (this.items[point.id]) return;
    this.items[point.id] = { box: 0, due: 0, practiceCount: 0, lastScore: null, opened: now };
    Storage.set('grammar', this.items);
  },
  /// Learning: opened, or practised without passing (or the last practice scored under 80%).
  /// Known: the last practice was passed. Mastered: passed, and remembered for three weeks or more.
  status(p) {
    const i = this.items[p.id];
    if (!i) return 'new';
    if (!(i.box > 0) || (i.lastScore ?? 0) < 0.8) return 'learning';
    return (i.s ?? (i.box >= 5 ? 21 : 0)) >= 21 ? 'mastered' : 'known';
  },
  practised(p) { return (this.items[p.id]?.practiceCount ?? 0) > 0; },
  learnedCount(level) { return (this.byLevel[level] ?? []).filter(p => ['known', 'mastered'].includes(this.status(p))).length; },
  practisedCount(level) { return (this.byLevel[level] ?? []).filter(p => this.status(p) !== 'new').length; },
  due(now = Date.now()) {
    return this.all.filter(p => { const i = this.items[p.id]; return i && i.box > 0 && i.due <= now; })
      .sort((a, b) => this.items[a.id].due - this.items[b.id].due);
  },
  record(point, correct, total, now = Date.now()) {
    if (total <= 0) return;
    const p = this.items[point.id] ?? { box: 0, due: 0, practiceCount: 0, lastScore: null };
    const score = correct / total;
    Memory.seed(p, this.intervals, p.lastScore ?? 0.5);
    p.practiceCount += 1;
    p.lastScore = score;
    // Every answer right counts as Good, 80% or more as Hard, less as Again.
    const g = score >= 1 ? 3 : score >= 0.8 ? 2 : 1;
    Memory.review(p, g, now);
    p.box = g === 1 ? 1 : Memory.boxFor(p.s, 5);
    p.due = g === 1 ? now + DAY : Memory.nextDue(p, now);
    this.items[point.id] = p;
    Storage.set('grammar', this.items);
    StudyLog.log('grammar', 1, now);
  },
  resetAll() { this.items = {}; Storage.set('grammar', this.items); },
};

// ---- Known words ----
/// Which words the learner knows, so practice only uses those: a single character once it's
/// learned, an HSK word once it's learned in Words, and anything else (看书, 中国人) when every
/// word it's made of is known. `knowsChar` and `extra` (words about to be learned) let Today plan
/// ahead. Returns a cached word → known test.
const OPAQUE_WORDS = new Set(['火车', '美国', '英国', '法国', '德国', '日本', '上海', '北京', '日语', '英语', '法语', '汉字', '可乐', '作家', '明年', '今年', '去年']);
const KnownWords = {
  make(knowsChar = c => Progress.status(c) !== 'new', extra = new Set()) {
    const cache = new Map();
    const hsk = w => typeof WordData !== 'undefined' && WordData.loaded && !!WordData.word(w);
    const learned = Object.keys(WordProgress.items).filter(w => WordProgress.status(w) !== 'new').concat([...extra]);
    const knows = w => {
      if (cache.has(w)) return cache.get(w);
      const cs = hanziIn(w), whole = cs.join('');
      let ok = true;
      if (cs.length === 1) ok = knowsChar(cs[0]);
      else if (cs.length > 1 && hsk(whole)) ok = extra.has(whole) || WordProgress.status(whole) !== 'new';
      // Names and words whose meaning can't be told from their characters, and that the Words tab
      // doesn't teach: known only inside a word you've learned (火车 in 火车站).
      else if (OPAQUE_WORDS.has(whole)) ok = learned.some(x => x.includes(whole));
      else {
        // Split into the longest HSK words, each of which must be known.
        for (let i = 0; i < cs.length && ok;) {
          let len = Math.min(4, cs.length - i);
          while (len > 1 && !hsk(cs.slice(i, i + len).join(''))) len--;
          ok = knows(cs.slice(i, i + len).join(''));
          i += len;
        }
      }
      cache.set(w, ok);
      return ok;
    };
    return knows;
  },
  /// HSK words you could learn now (every character known) that you haven't learned yet.
  ready() {
    if (typeof WordData === 'undefined' || !WordData.loaded) return [];
    return WordData.all.filter(w => w.l <= Settings.wordMaxLevel && WordProgress.status(w.w) === 'new' && WordData.unlocked(w) && Lessons.writable(w));
  },
};

// ---- Sentence tasks ----
const TASK_KINDS = ['build', 'write', 'chooseMissing', 'writeMissing', 'meaning'];
const TASK_TITLES = {
  build: 'Build the sentence', write: 'Write the sentence', chooseMissing: 'Choose the missing character',
  writeMissing: 'Write the missing character', meaning: 'Choose the meaning',
};
const FREQUENCIES = ['Off', 'Less', 'Normal', 'More'];
const FREQ_WEIGHTS = [0, 1, 3, 6];

class TaskMix {
  constructor(stored = '') {
    this.f = {};
    for (const part of stored.split(',')) {
      const [k, v] = part.split('=');
      if (TASK_KINDS.includes(k) && /^[0-3]$/.test(v ?? '')) this.f[k] = Number(v);
    }
  }
  get(kind) { return this.f[kind] ?? 2; }
  set(kind, value) { this.f[kind] = value; }
  get stored() { return TASK_KINDS.map(k => `${k}=${this.get(k)}`).join(','); }
  get enabled() { return TASK_KINDS.filter(k => this.get(k) !== 0); }
}

const Sentences = {
  saved: Storage.get('seen', { count: 0, keys: [] }),
  _keys: null,
  get keys() { return this._keys ??= new Set(this.saved.keys); },
  get seenCount() { return this.saved.count; },
  generator() { return new SentenceGenerator(c => Progress.status(c) !== 'new', KnownWords.make()); },
  canMakeSentence(gen) { return gen.generate(1, this.keys, 400).length > 0; },
  /// `favour`: words or characters to bring in first (Today's new ones), each in up to two sentences;
  /// `grammar`: a grammar point's practice id to bring in next.
  makeTasks(count, mix, gen, canWrite, favour = [], grammar = null) {
    if (!mix.enabled.length) return [];
    // Up to half the sentences each bring in a different word learned in the Words tab (due ones
    // first); the rest are picked as usual, so sessions don't repeat the same few words.
    const made = favour.length ? gen.generate(count * 10, this.keys, 5000) : gen.generate(count * 3, this.keys);
    const drafts = [], covered = new Set();
    const take = (list, itemsOf, limit) => {
      for (const d of list) {
        if (drafts.length >= limit) break;
        if (drafts.includes(d)) continue;
        const fresh = itemsOf(d).filter(x => !covered.has(x));
        if (!fresh.length) continue;
        drafts.push(d);
        fresh.forEach(x => covered.add(x));
      }
    };
    if (favour.length) {
      const uses = new Map();
      for (const d of made) {
        if (drafts.length >= Math.ceil(count * 0.6)) break;
        const fresh = favour.filter(x => d.sentence.chinese.includes(x) && (uses.get(x) ?? 0) < 2);
        if (!fresh.length) continue;
        drafts.push(d);
        fresh.forEach(x => uses.set(x, (uses.get(x) ?? 0) + 1));
      }
    }
    if (grammar) take(made, d => (d.sentence.grammar.has(grammar) ? [d] : []), Math.min(drafts.length + 2, Math.ceil(count * 0.8)));
    const due = d => this.learnedWordsIn(d.sentence).filter(w => WordProgress.isDue(w)).length;
    take(made.slice().sort((a, b) => due(b) - due(a)), d => this.learnedWordsIn(d.sentence), Math.ceil(count * (favour.length ? 0.8 : 0.5)));
    for (const d of made) { if (drafts.length >= count) break; if (!drafts.includes(d)) drafts.push(d); }
    drafts.splice(0, drafts.length, ...shuffle(drafts));
    const kinds = Sentences.plan(drafts.length, mix);
    return kinds.map((kind, i) => this.task(drafts[i], kind, mix, gen, canWrite));
  },
  /// Words from the Words tab that you've learned and that appear in this sentence.
  learnedWordsIn(sentence) {
    if (typeof WordProgress === 'undefined') return [];
    return Object.keys(WordProgress.items).filter(w => WordProgress.items[w].box > 0 && sentence.chinese.includes(w));
  },
  markSeen(sentence) {
    const keys = sentence.keys;
    if (keys.every(k => this.keys.has(k))) return;
    keys.forEach(k => this.keys.add(k));
    this.saved = { count: this.saved.count + 1, keys: [...this.keys] };
    Storage.set('seen', this.saved);
  },
  resetSeen() { this.saved = { count: 0, keys: [] }; this._keys = null; Storage.set('seen', this.saved); },
  unlockSuggestions(limit = 8) {
    const words = new Set([...Lexicon.pronouns, ...Lexicon.roles, ...Lexicon.nationalities, ...Lexicon.nouns, ...Lexicon.verbs,
      ...Lexicon.activities, ...Lexicon.places, ...Lexicon.transports, ...Lexicon.adjectives, ...Lexicon.times].map(x => x.zh).concat(Lexicon.grammarWords));
    const counts = {};
    for (const w of words) {
      const missing = [...new Set(hanziIn(w).filter(c => Progress.status(c) === 'new'))];
      if (missing.length === 1) counts[missing[0]] = (counts[missing[0]] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).slice(0, limit).map(([character, count]) => ({ character, count }));
  },
  missingCandidates(hz, focus = []) {
    const all = hz.map((_, i) => i);
    const focused = all.filter(i => focus.includes(hz[i]));
    if (focused.length) return focused;
    const single = all.filter(i => hz.filter(x => x === hz[i]).length === 1);
    return single.length ? single : all;
  },
  plan(n, mix) {
    const kinds = [];
    for (let i = 0; i < n; i++) {
      let options = mix.enabled;
      if (options.length > 1 && kinds.length) options = options.filter(k => k !== kinds[kinds.length - 1]);
      const total = options.reduce((t, k) => t + FREQ_WEIGHTS[mix.get(k)], 0);
      if (total <= 0) break;
      let r = randInt(total);
      for (const k of options) { r -= FREQ_WEIGHTS[mix.get(k)]; if (r < 0) { kinds.push(k); break; } }
    }
    return kinds;
  },
  task(draft, kind, mix, gen, canWrite, focus = []) {
    const order = [kind].concat(['writeMissing', 'chooseMissing', 'build', 'meaning', 'write'].filter(k => k !== kind && mix.get(k) !== 0));
    for (const k of order) {
      const t = this.make(k, draft, gen, canWrite, focus);
      if (t) return t;
    }
    return { sentence: draft.sentence, kind: 'build', targets: draft.sentence.hanzi.map((_, i) => i) };
  },
  make(kind, draft, gen, canWrite, focus) {
    const s = draft.sentence, hz = s.hanzi, all = hz.map((_, i) => i);
    const candidates = Sentences.missingCandidates(hz, focus);
    switch (kind) {
      case 'build': return { sentence: s, kind, targets: all };
      case 'write':
        if (hz.length > 5 || s.alternatives.length || !hz.every(canWrite)) return null;
        return { sentence: s, kind, targets: all };
      case 'writeMissing': {
        const c = candidates.filter(i => canWrite(hz[i]));
        return c.length ? { sentence: s, kind, targets: [c[randInt(c.length)]] } : null;
      }
      case 'chooseMissing':
        return candidates.length ? { sentence: s, kind, targets: [candidates[randInt(candidates.length)]] } : null;
      case 'meaning': {
        const wrong = gen.wrongMeanings(draft, 3);
        if (wrong.length < 2) return null;
        return { sentence: s, kind, targets: [], choices: shuffle(wrong.concat([s.english])) };
      }
    }
    return null;
  },
};

// ---- Stroke checking ----
const StrokeMatcher = {
  sampleCount: 24,
  minimumUserLength: 6,
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  length(pts) { let t = 0; for (let i = 1; i < pts.length; i++) t += this.dist(pts[i - 1], pts[i]); return t; },
  resample(points, count) {
    if (!points.length || count < 2) return [];
    const first = points[0], last = points[points.length - 1];
    const total = this.length(points);
    if (points.length < 2 || total <= 0) return Array(count).fill(first);
    const step = total / (count - 1);
    const result = [first];
    let segStart = first, travelled = 0, target = step, i = 1;
    while (i < points.length && result.length < count - 1) {
      const segEnd = points[i];
      const segLen = this.dist(segStart, segEnd);
      if (segLen > 0 && travelled + segLen >= target) {
        const t = (target - travelled) / segLen;
        const p = [segStart[0] + (segEnd[0] - segStart[0]) * t, segStart[1] + (segEnd[1] - segStart[1]) * t];
        result.push(p);
        travelled = target;
        segStart = p;
        target += step;
      } else {
        travelled += segLen;
        segStart = segEnd;
        i += 1;
      }
    }
    while (result.length < count) result.push(last);
    result[count - 1] = last;
    return result;
  },
  /// Overall tolerance on top of the Strict / Normal / Lenient setting. Tuned with
  /// tools/test_web_strictness.sh: readable writing in the right order should pass.
  base: 1.5,
  orderRatio: 0.5,
  evaluate(user, median, leniency) {
    leniency *= this.base;
    const n = this.sampleCount;
    const u = this.resample(user, n), m = this.resample(median, n);
    if (u.length !== n || m.length !== n) return { average: Infinity, ok: false };
    const d = u.map((p, i) => this.dist(p, m[i]));
    const average = d.reduce((a, b) => a + b, 0) / n;
    const maximum = Math.max(...d);
    const userLength = this.length(user), medianLength = this.length(median);
    let ok = average <= 165 * leniency && maximum <= 300 * leniency && d[0] <= 230 * leniency && d[n - 1] <= 230 * leniency;
    if (ok) {
      const minL = medianLength * (0.42 / leniency) - 70, maxL = medianLength * (2.8 * leniency) + 180;
      ok = userLength >= minL && userLength <= maxL;
    }
    if (ok && medianLength > 80 && userLength > 30) {
      const mv = [m[n - 1][0] - m[0][0], m[n - 1][1] - m[0][1]], uv = [u[n - 1][0] - u[0][0], u[n - 1][1] - u[0][1]];
      const mN = Math.hypot(...mv), uN = Math.hypot(...uv);
      if (mN > medianLength * 0.3 && uN > 15) {
        const cos = (mv[0] * uv[0] + mv[1] * uv[1]) / (mN * uN);
        if (cos < 0.35) ok = false;
      }
    }
    return { average, ok };
  },
  bestMatch(user, medians, from, to, leniency) {
    let best = null, bestD = Infinity;
    for (let i = from; i < to; i++) {
      const e = this.evaluate(user, medians[i], leniency);
      if (e.ok && e.average < bestD) { best = i; bestD = e.average; }
    }
    return best;
  },
  judge(user, medians, current, leniency) {
    const expected = this.evaluate(user, medians[current], leniency);
    if (expected.ok) {
      const other = this.bestMatch(user, medians, current + 1, medians.length, leniency);
      if (other !== null && this.evaluate(user, medians[other], leniency).average < expected.average * this.orderRatio) return { order: other };
      return 'correct';
    }
    const other = this.bestMatch(user, medians, current + 1, medians.length, leniency);
    return other !== null ? { order: other } : 'miss';
  },
};

/// One attempt at writing one character. Nothing is judged until check().
class WritingSession {
  constructor(hanzi, data, mode, leniency) {
    Object.assign(this, { hanzi, data, mode, leniency, userStrokes: [], hintsUsed: 0, hintStroke: null, results: null });
  }
  get strokeCount() { return this.data.medians.length; }
  get isChecked() { return this.results !== null; }
  get nextStroke() { return this.userStrokes.length; }
  get correctCount() { return this.results ? this.results.filter(r => r === 'correct').length : 0; }
  get mistakes() { return this.results ? this.results.filter(r => r !== 'correct').length : 0; }
  get allCorrect() { return this.isChecked && this.mistakes === 0; }
  /// Opening the character's page before checking (`peeked`) shows the answer, so it's a miss.
  get grade() { return this.peeked ? 'again' : gradeFor(this.mistakes, this.hintsUsed, this.strokeCount); }
  /// Reference strokes that need correcting (wrong, out of order or missing), in order.
  get mistakeStrokes() {
    return this.results ? this.results.slice(0, this.strokeCount).map((r, i) => (r === 'correct' ? -1 : i)).filter(i => i >= 0) : [];
  }
  /// The correction currently shown, as an index into mistakeStrokes.
  get focusStroke() { const m = this.mistakeStrokes; return m.length ? m[Math.min(this.focus ?? 0, m.length - 1)] : null; }
  /// One line about the correction in focus.
  describeMistake(i) {
    const r = this.results?.[i];
    if (r === 'missing') return `Stroke ${i + 1} is missing`;
    if (r && typeof r === 'object') return `Stroke ${i + 1}: you drew stroke ${r.order + 1} here`;
    return `Stroke ${i + 1} was off`;
  }
  addStroke(points) {
    if (this.isChecked || StrokeMatcher.length(points) < StrokeMatcher.minimumUserLength) return false;
    this.userStrokes.push(points); this.hintStroke = null; return true;
  }
  undo() { if (!this.isChecked && this.userStrokes.length) { this.userStrokes.pop(); this.hintStroke = null; } }
  clear() { if (!this.isChecked) { this.userStrokes = []; this.hintStroke = null; } }
  requestHint() {
    if (this.isChecked || this.nextStroke >= this.strokeCount) return false;
    this.hintsUsed += 1; this.hintStroke = this.nextStroke; return true;
  }
  /// Judges each drawn stroke against the reference in order.
  judgeAll(strokes) {
    const medians = this.data.medians;
    const out = strokes.map((stroke, i) => {
      if (i >= this.strokeCount) return 'extra';
      const j = StrokeMatcher.judge(stroke, medians, i, this.leniency);
      if (j === 'correct') return 'correct';
      if (j !== 'miss') return j;
      const earlier = StrokeMatcher.bestMatch(stroke, medians, 0, i, this.leniency);
      return earlier !== null ? { order: earlier } : 'wrong';
    });
    for (let i = strokes.length; i < this.strokeCount; i++) out.push('missing');
    return out;
  }

  /// The drawing scaled and moved so its overall box matches the reference strokes it attempts.
  /// Writing the whole character a bit smaller, larger or off-centre then isn't held against you;
  /// the scale change is capped so a scribble can't be stretched into a match.
  normalised() {
    const n = Math.min(this.userStrokes.length, this.strokeCount);
    if (n < 2) return null;
    const box = pts => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0, 1) };
    };
    const user = box(this.userStrokes.slice(0, n).flat());
    const ref = box(this.data.medians.slice(0, n).flat());
    const k = Math.min(1.6, Math.max(0.65, ref.size / user.size));
    return this.userStrokes.map(st => st.map(([x, y]) => [ref.cx + (x - user.cx) * k, ref.cy + (y - user.cy) * k]));
  }

  check() {
    if (this.isChecked || !this.userStrokes.length) return;
    // Judge the drawing as drawn and as resized to the reference; keep whichever reads better.
    let out = this.judgeAll(this.userStrokes);
    const scaled = this.normalised();
    if (scaled) {
      const alt = this.judgeAll(scaled);
      const good = r => r.filter(x => x === 'correct').length;
      if (good(alt) > good(out)) out = alt;
    }
    this.hintStroke = null;
    this.results = out;
  }
  get summary() {
    const r = this.results;
    if (!r) return '';
    if (this.mistakes === 0) return `All ${this.strokeCount} strokes correct`;
    const list = idx => (idx.length === 1 ? 'stroke ' : 'strokes ') + idx.map(i => i + 1).join(', ');
    const wrong = r.map((x, i) => (x === 'wrong' ? i : -1)).filter(i => i >= 0);
    const order = r.map((x, i) => (typeof x === 'object' ? i : -1)).filter(i => i >= 0);
    const missing = r.filter(x => x === 'missing').length, extra = r.filter(x => x === 'extra').length;
    const parts = [];
    if (wrong.length) parts.push(`${list(wrong)} wrong`);
    if (order.length) parts.push(`${list(order)} out of order`);
    if (missing) parts.push(`${missing} missing`);
    if (extra) parts.push(`${extra} extra`);
    return `${this.correctCount} of ${this.strokeCount} correct · ` + parts.join(', ');
  }
}
