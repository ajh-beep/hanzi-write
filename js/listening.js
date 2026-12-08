// Tone drill: hear a word you know, in a random voice and speed, and pick the pinyin with the
// tones you heard. Wrong choices differ from the right one by one tone. Words whose tones change
// when spoken (two third tones together, 一 and 不) are left out, so what you hear always
// matches what's written.
'use strict';

const TONE_MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
const MARKED_VOWELS = {};
for (const [v, marks] of Object.entries(TONE_MARKS)) Array.from(marks).forEach((m, i) => { MARKED_VOWELS[m] = [v, i + 1]; });
const isPinyinVowel = c => c in TONE_MARKS || c in MARKED_VOWELS;

/// A tone-drill item for a word, or null if its pinyin can't be read reliably syllable by syllable.
function toneItem(zh, py, meaning) {
  const hz = hanziIn(zh);
  if (!hz.length || hz.length > 3 || hz.some(c => c === '一' || c === '不') || /[,，\s]/.test(py.trim())) return null;
  const letters = Array.from(py.normalize('NFC').toLowerCase());
  const groups = [];
  let cur = null;
  letters.forEach((c, i) => {
    if (!isPinyinVowel(c)) { cur = null; return; }
    if (!cur) { cur = { marks: [] }; groups.push(cur); }
    if (MARKED_VOWELS[c]) cur.marks.push(i);
  });
  if (groups.length !== hz.length || groups.some(g => g.marks.length > 1)) return null;
  const tones = groups.map(g => (g.marks.length ? MARKED_VOWELS[letters[g.marks[0]]][1] : 5));
  const marks = groups.map(g => g.marks[0] ?? null);
  if (tones.every(t => t === 5) || hasSandhi(tones)) return null;
  return { zh, py: letters.join(''), letters, tones, marks, meaning: cap(meaning) };
}
const hasSandhi = tones => tones.some((t, i) => t === 3 && tones[i + 1] === 3);

/// The pinyin of `item` written with other tones.
function withTones(item, tones) {
  const out = item.letters.slice();
  tones.forEach((t, k) => {
    const at = item.marks[k];
    if (at === null) return;
    out[at] = TONE_MARKS[MARKED_VOWELS[item.letters[at]][0]][t - 1];
  });
  return out.join('');
}

/// Up to `n` wrong choices, each one tone away from the right answer, spread across syllables.
function toneDistractors(item, n = 3) {
  const singles = [];
  item.tones.forEach((t, k) => {
    if (t === 5) return;
    for (const other of [1, 2, 3, 4]) {
      if (other === t) continue;
      const tones = item.tones.slice();
      tones[k] = other;
      if (!hasSandhi(tones)) singles.push({ k, tones });
    }
  });
  const out = [], used = new Set();
  // Take one change per syllable in turn, so every syllable has to be listened to.
  const bySyllable = {};
  for (const s of shuffle(singles)) (bySyllable[s.k] ??= []).push(s);
  const lists = Object.values(bySyllable);
  while (out.length < n && lists.some(l => l.length)) {
    for (const l of lists) {
      const s = l.shift();
      if (!s || out.length >= n) continue;
      const py = withTones(item, s.tones);
      if (!used.has(py)) { used.add(py); out.push(py); }
    }
  }
  return out;
}

const Tones = {
  stats: Storage.get('tones', {}),
  /// Words and characters you know that work in the drill. `extra`: words to include even if new.
  pool(extra = []) {
    const items = [], seen = new Set();
    const add = (zh, py, m) => {
      if (seen.has(zh)) return;
      seen.add(zh);
      const it = toneItem(zh, py, m);
      if (it) items.push(it);
    };
    if (WordData.loaded) {
      for (const w of extra) { const x = WordData.word(w); if (x) add(x.w, x.p, x.m.split(';')[0]); }
      for (const w of WordData.all) if (WordProgress.status(w.w) !== 'new') add(w.w, w.p, w.m.split(';')[0]);
    }
    for (const hz of HanziData.all) if (Progress.status(hz.c) !== 'new') add(hz.c, hz.p, shortDefinition(hz).split(';')[0]);
    return items;
  },
  canDrill(extra = []) { return speakable() && this.pool(extra).length >= 6; },
  /// Items missed last time first, then `favour` (today's words), then other words before single
  /// characters, the least practised first.
  pick(count = 10, favour = []) {
    const pool = this.pool(favour);
    const chosen = [];
    const take = (list, limit) => { for (const it of list) { if (chosen.length >= limit) break; if (!chosen.includes(it)) chosen.push(it); } };
    const st = it => this.stats[it.zh] ?? { n: 0, miss: 0, lastOk: true };
    take(pool.filter(it => !st(it).lastOk).sort((a, b) => st(b).miss - st(a).miss), Math.ceil(count * 0.3));
    take(shuffle(pool.filter(it => favour.includes(it.zh))), Math.min(count, chosen.length + 4));
    const fewest = list => shuffle(list).sort((a, b) => st(a).n - st(b).n);
    take(fewest(pool.filter(it => hanziIn(it.zh).length > 1)), Math.ceil(count * 0.8));
    take(fewest(pool), count);
    return shuffle(chosen);
  },
  record(zh, ok) {
    const s = this.stats[zh] ?? { n: 0, miss: 0, lastOk: true };
    s.n += 1;
    if (!ok) s.miss += 1;
    s.lastOk = ok;
    this.stats[zh] = s;
    Storage.set('tones', this.stats);
    StudyLog.log('listening');
  },
  resetAll() { this.stats = {}; Storage.set('tones', this.stats); },
};

class ToneDrill {
  constructor(items, { title = 'Tones', onFinish = null } = {}) {
    Object.assign(this, { items, title, onFinish, index: 0, results: [], current: null, fill: true });
  }

  content() {
    if (this.index >= this.items.length) return this.summary();
    if (!this.current || this.current.index !== this.index) this.current = { index: this.index, el: this.question(this.items[this.index]) };
    return h('div', { class: 'stack tight session' },
      h('progress', { value: this.index, max: this.items.length }),
      h('div', { class: 'meta-row' }, h('span', null, 'Which did you hear?'), h('span', { class: 'num' }, `${this.index + 1} / ${this.items.length}`)),
      this.current.el);
  }

  question(item) {
    const options = shuffle([item.py, ...toneDistractors(item)]);
    let picked = null;
    const root = h('div', { class: 'question' });
    const bar = listenBar(item.zh);
    const render = () => {
      const ok = picked === item.py;
      setKids(root, bar,
        h('div', { class: 'choices tone-choices' }, options.map(o => {
          let cls = 'choice tone-choice';
          if (picked) cls += o === item.py ? ' right' : o === picked ? ' wrong' : ' faded';
          return h('button', { class: cls, onclick: () => {
            if (picked) return;
            picked = o;
            haptic(o === item.py);
            Tones.record(item.zh, o === item.py);
            this.results.push({ item, ok: o === item.py });
            render();
          } }, h('span', { class: 'grow pinyin-choice' }, o), picked && o === item.py ? Icons.check() : picked && o === picked ? Icons.cross() : null);
        })),
        picked ? [
          h('div', { class: 'card tone-reveal' }, h('span', { class: 'han tone-zh' }, item.zh),
            h('span', { class: 'grow' }, h('span', { class: 'strong block' }, item.meaning), h('span', { class: 'pinyin' }, item.py))),
          feedback(ok, null),
          h('div', { class: 'actions' }, primaryButton('Continue', () => {
            this.index++;
            if (this.index >= this.items.length) this.onFinish?.(this.results);
            this.refresh();
          }))] : null);
    };
    render();
    return root;
  }

  summary() {
    const right = this.results.filter(r => r.ok).length;
    const missed = this.results.filter(r => !r.ok);
    return h('div', { class: 'summary' },
      h('div', { class: `big-mark ${missed.length ? 'accent' : 'jade'}` }, Icons.check()),
      h('h2', null, `${right} of ${this.results.length} correct`),
      missed.length ? h('div', { class: 'card list' }, missed.map(r => h('div', { class: 'row' },
        h('span', { class: 'han strong' }, r.item.zh), h('span', { class: 'grow pinyin' }, r.item.py), speakButton(r.item.zh)))) : null,
      primaryButton('Done', () => App.dismiss()));
  }
}
