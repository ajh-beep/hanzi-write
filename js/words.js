// Words: HSK words of two or more characters. A word unlocks once every character in it is learned,
// and new words come most common first. Each new word is taught in five short steps.
'use strict';

const WordData = {
  all: [], byLevel: {}, byWord: new Map(), loaded: false,
  async load(base) {
    const res = await fetch(base + 'data/words.json');
    this.all = await res.json();
    this.byLevel = {};
    this.all.forEach((w, i) => {
      w.rank = i;
      w.chars = Array.from(w.w);
      (this.byLevel[w.l] ??= []).push(w);
      this.byWord.set(w.w, w);
    });
    this.loaded = true;
  },
  word(s) { return this.byWord.get(s); },
  unlocked(w) { return w.chars.every(c => Progress.status(c) !== 'new'); },
};

/// Word progress: the same review boxes as characters, saved separately.
const WordProgress = Object.assign({}, Progress, { key: 'words', items: Storage.get('words', {}) });

const Words = {
  sentencePool: [],

  ready() {
    return WordData.all.filter(w => w.l <= Settings.wordMaxLevel && WordProgress.status(w.w) === 'new' && WordData.unlocked(w));
  },
  due() { return WordProgress.dueCharacters().map(s => WordData.word(s)).filter(Boolean); },
  learned(list = WordData.all) { return list.filter(w => WordProgress.status(w.w) !== 'new').length; },

  /// Wrong answers: words you can read that share a character with this one first (明天 for 今天),
  /// then other words of the same length. Meanings never repeat, so each choice is distinguishable.
  /// `mates` (words just met in the same group) come first, so choices test which new word is which.
  lookalikes(word, n = 3, mates = []) {
    const meanings = new Set([fold(word.m)]);
    const pool = [];
    const add = list => {
      for (const x of list) {
        if (pool.length >= 8) return;
        if (x.w === word.w || pool.includes(x) || meanings.has(fold(x.m))) continue;
        meanings.add(fold(x.m));
        pool.push(x);
      }
    };
    const fromMates = [];
    for (const x of shuffle(mates)) {
      if (fromMates.length >= Math.min(2, n) || x.w === word.w || meanings.has(fold(x.m))) continue;
      meanings.add(fold(x.m));
      fromMates.push(x);
    }
    const shares = x => x.chars.some(c => word.chars.includes(c));
    const sameLength = x => x.chars.length === word.chars.length;
    const readable = WordData.all.filter(x => WordData.unlocked(x));
    add(readable.filter(shares).slice(0, 4));
    add(shuffle(readable.filter(sameLength).slice(0, 200)));
    add(WordData.all.filter(shares).slice(0, 4));
    add(shuffle(WordData.all.filter(sameLength).slice(0, 400)));
    return shuffle(fromMates.concat(shuffle(pool.slice(0, Math.max(n, 5))).slice(0, n - fromMates.length)));
  },

  /// Sentences to show the word in use: the grammar examples plus freshly generated ones.
  buildSentencePool() {
    const list = [];
    for (const p of Grammar.all) for (const ex of p.examples) list.push({ zh: ex.zh, en: ex.en });
    try {
      for (const d of Sentences.generator().generate(300, new Set(), 3000)) list.push({ zh: d.sentence.chinese, en: d.sentence.english });
    } catch { /* the generator needs a few known words; grammar examples still work */ }
    this.sentencePool = list;
  },
  /// Short sentences containing the word, fewest unlearned characters first.
  sentencesFor(word) {
    const unknown = zh => hanziIn(zh).filter(c => Progress.status(c) === 'new').length;
    const seen = new Set();
    return shuffle(this.sentencePool)
      .filter(s => s.zh.includes(word.w) && hanziIn(s.zh).length <= 16 && !seen.has(s.zh) && seen.add(s.zh))
      .map(s => ({ ...s, unknown: unknown(s.zh) }))
      .filter(s => s.unknown <= 2)
      .sort((a, b) => a.unknown - b.unknown);
  },
};

function speakable() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }
function speak(text) {
  if (!speakable()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  const voice = speechSynthesis.getVoices().find(v => /^zh[-_]CN/i.test(v.lang)) ?? speechSynthesis.getVoices().find(v => /^zh/i.test(v.lang));
  if (voice) u.voice = voice;
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
function speakButton(text) {
  return speakable() ? h('button', { class: 'speak', 'aria-label': 'Play pronunciation', onclick: () => speak(text) }, Icons.sound()) : null;
}

// ---- Words tab ----

class WordsHome {
  constructor() { this.title = 'Words'; }

  content() {
    if (!WordData.loaded) return h('div', { class: 'card notice' }, h('p', { class: 'muted' }, 'The word list could not be loaded. Check your connection and reload the page.'));
    const due = Words.due();
    const ready = Words.ready();
    const reviewN = Math.min(due.length, Settings.sessionSize);
    const newN = Math.min(Settings.wordsPerSession, ready.length);
    const loaded = HanziData.strokesLoaded;
    return h('div', { class: 'stack' },
      tiles([[due.length, 'Due', 'accent'], [ready.length, 'Ready to learn', 'amber'], [Words.learned(), 'Known', 'jade']]),
      h('div', { class: 'actions' },
        primaryButton(!loaded ? 'Loading…' : reviewN ? `Review ${reviewN}` : 'Nothing due', () => this.startReview(due), !loaded || !reviewN),
        primaryButton(!loaded ? 'Loading…' : newN ? `Learn ${newN} new` : 'No new to learn', () => this.startLearn(ready), !loaded || !newN)),
      h('p', { class: 'footnote' }, 'A word unlocks once you’ve learned all of its characters. New words come most common first.'),
      section('New words', h('div', { class: 'card list' },
        stepper(Settings.wordsPerSession, 0, 20, 1, `${Settings.wordsPerSession} per session`, v => { Settings.wordsPerSession = v; saveSettings(); this.refresh(); }),
        selectRow('Introduce from', HanziData.levels.map(l => [l, l === 1 ? 'HSK 1' : `HSK 1–${l}`]), Settings.wordMaxLevel,
          v => { Settings.wordMaxLevel = Number(v); saveSettings(); this.refresh(); }, 'word-max-level'))),
      section('Quick drill', h('div', { class: 'card list' }, HanziData.levels.map(l => {
        const words = WordData.byLevel[l] ?? [];
        const n = Words.learned(words);
        const open = words.some(w => WordData.unlocked(w));
        return h('button', { class: 'row level-row', disabled: !loaded || !open, onclick: () => this.startDrill(l) },
          h('span', { class: 'level-name' }, `HSK ${l}`),
          h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * n) / Math.max(words.length, 1)}%` } })),
          h('span', { class: 'num muted small' }, `${n}/${words.length}`), Icons.play());
      })), h('p', { class: 'footnote' }, 'Ten random words you’ve unlocked from the level. New ones are taught; the rest are from memory.')));
  }

  startReview(due) {
    const items = due.slice(0, Settings.sessionSize).map(word => ({ word, kind: 'review' }));
    if (items.length) App.present(new WordSession('Review words', items));
  }

  startLearn(ready) {
    const items = ready.slice(0, Settings.wordsPerSession).map(word => ({ word, kind: 'learn' }));
    if (items.length) App.present(new WordSession('Learn words', items));
  }

  startDrill(level) {
    const picks = shuffle((WordData.byLevel[level] ?? []).filter(w => WordData.unlocked(w))).slice(0, 10);
    const items = picks.map(word => ({ word, kind: WordProgress.status(word.w) === 'new' ? 'learn' : 'review' }));
    if (items.length) App.present(new WordSession(`HSK ${level} drill`, items));
  }
}

// ---- A word session ----

const WORD_STEP_TITLES = {
  meet: 'New word', recognise: 'What does it mean?', pick: 'Which word is it?', write: 'Write it from memory', use: 'Fill the gap',
};

const WORD_STEPS = ['meet', 'recognise', 'pick', 'write', 'use'];

/// Splits new words into groups of 2–4, as even as possible (5 → 3 + 2, 6 → 3 + 3).
function wordGroups(list) {
  const count = Math.ceil(list.length / 4);
  const groups = [];
  let at = 0;
  for (let g = 0; g < count; g++) {
    const size = Math.ceil((list.length - at) / (count - g));
    groups.push(list.slice(at, at + size));
    at += size;
  }
  return groups;
}

/// Each step's last appearance of a word is where the word gets its grade.
function markLast(steps) {
  const seen = new Set();
  for (let i = steps.length - 1; i >= 0; i--) {
    steps[i].last = !seen.has(steps[i].item);
    seen.add(steps[i].item);
  }
  return steps;
}

class WordSession {
  constructor(title, items) {
    Words.buildSentencePool();
    Object.assign(this, { title, fill: true, needsStrokes: true, index: 0, results: [], requeued: new Set(), view: null });
    const learn = items.filter(it => it.kind === 'learn').map(it => it.word);
    const review = items.filter(it => it.kind !== 'learn');
    this.steps = markLast([
      ...wordGroups(learn).flatMap(group => this.lesson(group)),
      ...review.flatMap(it => this.sequence(this.plan(it))),
    ]);
  }

  /// New words in a group are all met first, then each later step runs for every word in the
  /// group in a shuffled order, so a question can be about any of them, not just the last one seen.
  lesson(group) {
    const items = group.map(word => this.plan({ word, kind: 'learn' }, group));
    const steps = [];
    for (const step of WORD_STEPS) {
      let round = items.filter(it => it.steps.includes(step));
      if (step !== 'meet') {
        round = shuffle(round);
        // Don't ask about the same word twice in a row across rounds.
        const prev = steps[steps.length - 1]?.item;
        if (round.length > 1 && round[0] === prev) [round[0], round[1]] = [round[1], round[0]];
      }
      steps.push(...round.map(item => ({ item, step })));
    }
    return steps;
  }

  sequence(item) { return item.steps.map(step => ({ item, step })); }

  /// New words: meet, recognise, pick, write, use. Reviews: pick, write, use.
  /// "Use" needs a sentence with the word in it, so some words skip it.
  plan({ word, kind }, mates = []) {
    const sentences = Words.sentencesFor(word);
    const item = {
      word, kind, others: Words.lookalikes(word, 3, mates),
      use: sentences[0] ?? null, example: kind === 'learn' ? sentences[1] ?? null : null,
      misses: 0, slips: 0,
    };
    item.steps = kind === 'learn' ? ['meet', 'recognise', 'pick', 'write'] : ['pick', 'write'];
    if (item.use && item.others.length >= 2) item.steps.push('use');
    return item;
  }

  /// Wrong picks or a forgotten character mean "again"; small slips mean "good".
  finish(item) {
    const grade = item.misses ? 'again' : item.slips ? 'good' : 'perfect';
    WordProgress.record(item.word.w, grade, true);
    this.results.push({ w: item.word.w, grade });
    if (grade === 'again' && !this.requeued.has(item.word.w)) {
      this.requeued.add(item.word.w);
      this.steps.push(...markLast(this.sequence(this.plan({ word: item.word, kind: 'review' }))));
    }
  }

  next() {
    const cur = this.steps[this.index];
    if (cur.last) this.finish(cur.item);
    this.index++;
    this.refresh();
  }

  content() {
    const cur = this.steps[this.index];
    if (!cur) return this.summary();
    if (!this.view || this.view.index !== this.index) this.view = { index: this.index, el: this.step(cur) };
    return h('div', { class: 'stack tight session' },
      h('progress', { value: this.index, max: this.steps.length }),
      h('div', { class: 'meta-row' }, h('span', null, WORD_STEP_TITLES[cur.step]), h('span', { class: 'num' }, `${this.index + 1} / ${this.steps.length}`)),
      this.view.el);
  }

  step({ item, step }) {
    const next = () => this.next();
    switch (step) {
      case 'meet': return meetStep(item, next);
      case 'recognise': return recogniseStep(item, ok => { if (!ok) item.slips++; next(); });
      case 'pick': return pickStep(item, ok => { if (!ok) item.misses++; next(); });
      case 'write': return writeWordStep(item, grades => {
        if (grades.includes('again')) item.misses++; else if (grades.includes('good')) item.slips++;
        next();
      });
      default: return useStep(item, ok => { if (!ok) item.slips++; next(); });
    }
  }

  summary() {
    const count = g => this.results.filter(r => r.grade === g).length;
    return h('div', { class: 'summary' },
      h('div', { class: 'big-mark jade' }, Icons.check()),
      h('h2', null, 'Session complete'),
      this.results.length ? [
        h('div', { class: 'tiles' }, [['Perfect', 'perfect'], ['Good', 'good'], ['Again', 'again']].map(([t, g]) =>
          h('div', { class: 'tile' }, h('span', { class: `tile-value grade-${g}` }, String(count(g))), h('span', { class: 'tile-label' }, t)))),
        h('div', { class: 'result-chars words' }, this.results.map(r => h('span', { class: `han grade-bg-${r.grade}` }, r.w))),
      ] : h('p', { class: 'muted' }, 'Nothing was practised.'),
      primaryButton('Done', () => App.dismiss()));
  }
}

/// The sentence with the word picked out.
function markWord(zh, word, cls = 'hl') {
  const at = zh.indexOf(word);
  if (at < 0) return zh;
  return [zh.slice(0, at), h('span', { class: cls }, word), zh.slice(at + word.length)];
}

/// A flashcard: the word on the front; tap to flip it over to the meaning and pinyin.
function meetStep(item, onNext) {
  const w = item.word;
  let flipped = false;
  const speakBtn = speakButton(w.w);
  speakBtn?.addEventListener('click', e => e.stopPropagation());
  const card = h('div', {
    class: 'flashcard', role: 'button', tabindex: '0', 'aria-pressed': 'false',
    'aria-label': `${w.w}. Tap to show the meaning`,
    onclick: () => flip(),
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } },
  }, h('div', { class: 'flashcard-inner' },
    h('div', { class: 'face front' }, h('span', { class: `han flash-word len-${Math.min(w.chars.length, 4)}` }, w.w)),
    h('div', { class: 'face back', 'aria-hidden': 'true' },
      h('span', { class: 'flash-meaning' }, cap(w.m)),
      h('span', { class: 'word-py-row flash-py' }, h('span', { class: 'word-py' }, w.p), speakBtn))));
  const next = primaryButton('Show meaning', () => (flipped ? onNext() : flip()));
  function flip() {
    flipped = !flipped;
    card.classList.toggle('flipped', flipped);
    card.setAttribute('aria-pressed', String(flipped));
    card.setAttribute('aria-label', flipped ? `${cap(w.m)}, ${w.p}. Tap to show the word` : `${w.w}. Tap to show the meaning`);
    card.querySelector('.front').setAttribute('aria-hidden', String(flipped));
    card.querySelector('.back').setAttribute('aria-hidden', String(!flipped));
    next.textContent = 'Got it';
  }
  // The meaning starts as big as the hanzi on the front and shrinks only until it fits: no word is
  // split, and it stays clear of the pinyin in the bottom quarter.
  const fit = () => {
    const el = card.querySelector('.flash-meaning'), face = card.querySelector('.back');
    if (!el.isConnected || !face.clientHeight) return;
    const room = face.clientHeight / 2 - 10;
    let size = 72;
    el.style.fontSize = `${size}px`;
    while (size > 26 && (el.scrollWidth > el.clientWidth + 1 || el.offsetHeight > room)) el.style.fontSize = `${size -= 2}px`;
  };
  requestAnimationFrame(fit);
  document.fonts?.ready.then(fit);
  // The example sits at the bottom, just above the button.
  return h('div', { class: 'word-step' },
    card,
    h('div', { class: 'step-end' },
      item.example ? h('div', { class: 'card example' },
        h('span', { class: 'tiny muted strong' }, 'Example'),
        h('span', { class: 'han example-zh' }, markWord(item.example.zh, w.w)),
        h('span', { class: 'muted small' }, item.example.en)) : null,
      next));
}

/// See the word, pick its meaning.
function recogniseStep(item, onDone) {
  const w = item.word;
  const options = shuffle([w, ...item.others]);
  let picked = null;
  const root = h('div', { class: 'word-step' });
  const render = () => setKids(root,
    h('div', { class: 'word-hero' }, h('span', { class: 'han word-big' }, w.w)),
    h('div', { class: 'choices' }, options.map(x => {
      let cls = 'choice';
      if (picked) cls += x === w ? ' right' : x === picked ? ' wrong' : ' faded';
      return h('button', { class: cls, onclick: () => { if (!picked) { picked = x; haptic(x === w); render(); } } },
        picked && x === w ? Icons.check() : picked && x === picked ? Icons.cross() : null,
        h('span', { class: 'grow' }, cap(x.m)),
        picked && x === w ? h('span', { class: 'py' }, w.p) : null);
    })),
    picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w))) : null);
  render();
  return root;
}

/// See the meaning, pick the word from look-alikes.
function pickStep(item, onDone) {
  const w = item.word;
  const options = shuffle([w, ...item.others]);
  let picked = null;
  const root = h('div', { class: 'word-step' });
  const render = () => setKids(root,
    h('p', { class: 'word-ask' }, cap(w.m)),
    h('div', { class: 'word-grid' }, options.map(x => {
      let cls = 'word-choice';
      if (picked) cls += x === w ? ' right' : x === picked ? ' wrong' : ' faded';
      return h('button', { class: cls, onclick: () => { if (!picked) { picked = x; haptic(x === w); render(); } } },
        h('span', { class: 'han' }, x.w),
        picked && x === w ? h('span', { class: 'sub' }, `${w.p} · ${cap(w.m)}`) : picked && x === picked ? h('span', { class: 'sub' }, cap(x.m)) : null);
    })),
    picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w))) : null);
  render();
  return root;
}

/// Write each character of the word from memory, one board at a time.
function writeWordStep(item, onDone) {
  const w = item.word;
  const grades = [];
  let k = 0, session = null, retry = null;
  const root = h('div', { class: 'question' });
  const make = (stage = null) => {
    const c = w.chars[k];
    const info = HanziData.hanzi(c), data = HanziData.strokeData(c);
    session = info && data ? new WritingSession(info, data, stage ?? 'recall', Settings.leniency) : null;
    retry = stage;
  };
  const isLast = () => k + 1 >= w.chars.length;
  const advance = () => { if (isLast()) onDone(grades); else { k++; make(); render(); } };
  const render = () => {
    const entries = w.chars.map((c, i) => (i < k || (i === k && session?.isChecked) ? c : null));
    const states = w.chars.map((_, i) => {
      if (i < k) return grades[i] === 'again' ? 'wrong' : 'correct';
      if (i === k) return session?.isChecked && !retry ? (session.allCorrect ? 'correct' : 'wrong') : 'current';
      return 'empty';
    });
    const hz = HanziData.hanzi(w.chars[k]);
    setKids(root,
      h('div', { class: 'prompt' },
        h('div', { class: 'word-prompt-meaning clamp2' }, cap(w.m)),
        h('div', { class: 'word-prompt-py' }, w.p)),
      sentenceSlots({ chinese: w.w }, entries, states),
      session ? writingArea(session, {
        onWatch: () => App.present(new StrokeOrderSheet(hz)),
        onChecked: s => {
          if (!retry) { grades[k] = s.grade; Progress.record(s.hanzi.c, s.grade, true); }
          // A clean walkthrough goes straight to a blank board for the same character.
          if (retry === 'trace' && s.allCorrect) make('recall');
          render();
        },
        result: s => resultCard(s, retry === 'trace'
          ? [button('Trace again', () => { make('trace'); render(); }), primaryButton('Now from memory', () => { make('recall'); render(); })]
          : [button('Retry', () => { make('trace'); render(); }), primaryButton(isLast() ? 'Continue' : 'Next character', advance)]),
      }) : loading('Loading strokes…'));
  };
  make();
  render();
  return root;
}

/// Fill the gap in a sentence with the right word.
function useStep(item, onDone) {
  const w = item.word, sentence = item.use;
  const options = shuffle([w, ...item.others]);
  let picked = null;
  const root = h('div', { class: 'word-step' });
  const render = () => {
    const at = sentence.zh.indexOf(w.w);
    const gapCls = picked ? (picked === w ? 'gap right' : 'gap wrong') : 'gap';
    setKids(root,
      h('p', { class: 'english' }, sentence.en),
      h('p', { class: 'han gap-sentence' }, sentence.zh.slice(0, at), h('span', { class: gapCls }, picked ? picked.w : ' '), sentence.zh.slice(at + w.w.length)),
      picked ? feedback(picked === w, picked === w ? null : sentence.zh) : h('div', { class: 'word-tiles' }, options.map(x =>
        h('button', { class: 'word-tile han', onclick: () => { picked = x; haptic(x === w); render(); } }, x.w))),
      picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w))) : null);
  };
  render();
  return root;
}
