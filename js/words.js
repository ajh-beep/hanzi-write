// Words: HSK words of two or more characters, studied by HSK level or by topic. New words come
// most common first, in small lessons built from one set of a topic (Fruit, Drinks…). A lesson
// teaches any character you haven't learned yet first, and those characters count toward its size.
'use strict';

const WordData = {
  all: [], byLevel: {}, byTopic: {}, byWord: new Map(), topics: [], topicById: {}, loaded: false,
  async load(base) {
    // A copy cached by an older version can be out of date: if a file doesn't look right, fetch
    // it again past every cache.
    const get = async (path, ok) => {
      const first = await fetch(base + path).then(r => r.json()).catch(() => null);
      return ok(first) ? first : fetch(base + path, { cache: 'reload' }).then(r => r.json());
    };
    const [words, topics] = await Promise.all([
      get('data/words.json', d => Array.isArray(d) && d.length > 0),
      get('data/topics.json', d => d && Array.isArray(d.topics) && d.words && typeof d.words === 'object'),
    ]);
    this.all = words;
    this.topics = topics.topics;
    for (const t of this.topics) { this.topicById[t.id] = t; this.byTopic[t.id] = []; }
    this.all.forEach((w, i) => {
      w.rank = i;
      w.chars = Array.from(w.w);
      w.t = topics.words[w.w] ?? 'id.matter';
      w.topic = w.t.split('.')[0];
      (this.byLevel[w.l] ??= []).push(w);
      this.byTopic[w.topic]?.push(w);
      this.byWord.set(w.w, w);
    });
    this.loaded = true;
  },
  word(s) { return this.byWord.get(s); },
  unlocked(w) { return w.chars.every(c => Progress.status(c) !== 'new'); },
  setName(code) { const [t, s] = code.split('.'); return this.topicById[t]?.sets[s] ?? ''; },
};

/// Word progress: the same review boxes as characters, saved separately.
const WordProgress = Object.assign({}, Progress, { key: 'words', items: Storage.get('words', {}) });

const Words = {
  sentencePool: [],

  ready() {
    return WordData.all.filter(w => w.l <= Settings.wordMaxLevel && WordProgress.status(w.w) === 'new' && WordData.unlocked(w));
  },
  due(list = null, now = Date.now()) {
    const due = WordProgress.dueCharacters(now).map(s => WordData.word(s)).filter(Boolean);
    if (!list) return due;
    const inList = new Set(list);
    return due.filter(w => inList.has(w));
  },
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
    add(readable.filter(x => x.t === word.t && sameLength(x)).slice(0, 3));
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
  /// Short sentences containing the word: fewest unlearned characters first, then ones that use
  /// other words from the same topic, so a food word turns up in a food sentence.
  sentencesFor(word) {
    const unknown = zh => hanziIn(zh).filter(c => Progress.status(c) === 'new').length;
    const topical = zh => (WordData.byTopic[word.topic] ?? []).filter(x => x !== word && zh.includes(x.w)).length;
    const seen = new Set();
    return shuffle(this.sentencePool)
      .filter(s => s.zh.includes(word.w) && hanziIn(s.zh).length <= 16 && !seen.has(s.zh) && seen.add(s.zh))
      .map(s => ({ ...s, unknown: unknown(s.zh), topical: topical(s.zh) }))
      .filter(s => s.unknown <= 2)
      .sort((a, b) => (a.unknown - b.unknown) || (b.topical - a.topical));
  },
};

/// Picks the next lesson from a list of words (most common first).
/// 1. Look at the next few unlearned words and start from the one needing the fewest new characters.
/// 2. Fill up from the same set, preferring words that share a character with ones already picked.
/// 3. Each word costs 1 plus its new characters; a lesson holds at most `budget` of these and 2–4 words.
const Lessons = {
  lookahead: 8, maxWords: 4,
  newChars(w, taken = new Set()) { return [...new Set(w.chars.filter(c => Progress.status(c) === 'new' && !taken.has(c)))]; },
  writable(w) { return !HanziData.strokesLoaded || w.chars.every(c => HanziData.strokeData(c)); },
  plan(list, budget = Math.max(2, Settings.wordsPerSession)) {
    const fresh = list.filter(w => w.l <= Settings.wordMaxLevel && WordProgress.status(w.w) === 'new' && this.writable(w));
    if (!fresh.length) return null;
    const look = fresh.slice(0, this.lookahead);
    const anchor = look.reduce((best, w) => (this.newChars(w).length < this.newChars(best).length ? w : best), look[0]);
    const words = [anchor];
    const chars = new Set(this.newChars(anchor));
    let used = 1 + chars.size;
    const fill = candidates => {
      while (words.length < this.maxWords) {
        const options = candidates.filter(w => !words.includes(w)).map((w, i) => {
          const extra = this.newChars(w, chars);
          const shared = w.chars.some(c => words.some(x => x.chars.includes(c)));
          return { w, extra, score: extra.length * 10 - (shared ? 15 : 0) + i };
        }).filter(o => used + 1 + o.extra.length <= budget).sort((a, b) => a.score - b.score);
        if (!options.length) return;
        const o = options[0];
        words.push(o.w);
        o.extra.forEach(c => chars.add(c));
        used += 1 + o.extra.length;
      }
    };
    fill(fresh.filter(w => w !== anchor && w.t === anchor.t).slice(0, 12));
    if (words.length < 2) fill(fresh.filter(w => w !== anchor).slice(0, this.lookahead));
    words.sort((a, b) => a.rank - b.rank);
    const order = [];
    for (const w of words) for (const c of w.chars) if (chars.has(c) && !order.includes(c)) order.push(c);
    return { words, chars: order, set: anchor.t, name: WordData.setName(anchor.t), size: used };
  },
};

function speakable() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }
/// Mandarin voices on this device (not Cantonese): mainland ones first.
function chineseVoices() {
  const all = speechSynthesis.getVoices().filter(v => /^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang));
  return all.filter(v => /CN|Hans/i.test(v.lang)).concat(all.filter(v => !/CN|Hans/i.test(v.lang)));
}
function speak(text) {
  if (!speakable()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  const voices = chineseVoices();
  const voice = voices[0];
  if (voice) { u.voice = voice; u.lang = voice.lang; }
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
function speakButton(text) {
  return speakable() ? h('button', { class: 'speak', 'aria-label': 'Play pronunciation', onclick: () => speak(text) }, Icons.sound()) : null;
}

// ---- Shared pieces ----

/// A word in hanzi with the characters you haven't learned yet picked out.
function wordHan(w, cls = '') {
  return h('span', { class: `han ${cls}` }, w.chars.map(c => (Progress.status(c) === 'new' ? h('span', { class: 'new-char' }, c) : c)));
}

/// The Learn button: "Learn 3 words", and how many new characters come with them.
function learnButton(plan, onStart, loaded) {
  if (!loaded) return primaryButton('Loading…', null, true);
  if (!plan) return primaryButton('Nothing new', null, true);
  const n = plan.words.length;
  return h('button', { class: 'btn primary two-line', onclick: onStart },
    h('span', null, `Learn ${n} word${n === 1 ? '' : 's'}`),
    plan.chars.length ? h('span', { class: 'sub' }, `+ ${plan.chars.length} new character${plan.chars.length === 1 ? '' : 's'}`) : null);
}

function startLesson(title, plan, due = []) {
  App.present(new WordSession(title, { lesson: plan, review: due.slice(0, Settings.sessionSize) }));
}
function startReview(title, due) {
  if (due.length) App.present(new WordSession(title, { review: due.slice(0, Settings.sessionSize) }));
}

// ---- Words tab ----

class WordsHome {
  constructor() { this.title = 'Words'; }

  content() {
    if (!WordData.loaded) return h('div', { class: 'card notice' }, h('p', { class: 'muted' }, 'The word list could not be loaded. Check your connection and reload the page.'));
    const due = Words.due();
    const view = Settings.wordsView === 'topic' ? 'topic' : 'hsk';
    return h('div', { class: 'stack' },
      segmented([['hsk', 'By HSK level'], ['topic', 'By topic']], view, v => { Settings.wordsView = v; saveSettings(); this.refresh(); }, 'Study by'),
      tiles([[due.length, 'Due', 'accent'], [Words.ready().length, 'Ready to learn', 'amber'], [Words.learned(), 'Known', 'jade']]),
      view === 'hsk' ? this.levels() : this.topics());
  }

  levels() {
    return section('HSK levels', h('div', { class: 'level-cards' }, HanziData.levels.map(l => {
      const words = WordData.byLevel[l] ?? [];
      const n = Words.learned(words);
      return h('button', { class: 'level-card', onclick: () => App.push(new WordGroupScreen('level', l)) },
        h('span', { class: 'group-icon' }, String(l)),
        h('span', { class: 'grow group-text' },
          h('span', { class: 'group-line' }, h('span', { class: 'strong' }, `HSK ${l}`), h('span', { class: 'muted small num' }, `${n} of ${words.length} known`)),
          h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * n) / Math.max(words.length, 1)}%` } }))),
        Icons.chevron());
    })));
  }

  topics() {
    const tile = t => {
      const words = WordData.byTopic[t.id] ?? [];
      const n = Words.learned(words);
      return h('button', { class: `topic-tile${t.everyday ? ' everyday' : ''}`, onclick: () => App.push(new WordGroupScreen('topic', t.id)) },
        h('span', { class: 'group-icon han' }, t.glyph),
        h('span', { class: 'grow group-text' },
          h('span', { class: 'topic-name' }, t.name),
          h('span', { class: 'topic-meter' }, h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * n) / Math.max(words.length, 1)}%` } })), h('span', { class: 'muted tiny num' }, `${n}/${words.length}`))));
    };
    return [
      section('Topics', h('div', { class: 'topic-grid' }, WordData.topics.filter(t => !t.everyday).map(tile))),
      section('Everyday language', h('div', { class: 'topic-grid' }, WordData.topics.filter(t => t.everyday).map(tile))),
    ];
  }
}

/// One HSK level or one topic: its next lesson, its reviews and all its words.
class WordGroupScreen {
  constructor(kind, id) {
    this.kind = kind; this.id = id; this.by = kind === 'topic' ? 'set' : 'topic'; this.open = new Set();
    this.topic = kind === 'topic' ? WordData.topicById[id] : null;
    this.title = this.topic ? this.topic.name : `HSK ${id}`;
  }
  get words() { return this.topic ? WordData.byTopic[this.id] : WordData.byLevel[this.id] ?? []; }

  content() {
    const words = this.words;
    const loaded = HanziData.strokesLoaded;
    const plan = Lessons.plan(words);
    const due = Words.due(words);
    const known = Words.learned(words);
    const next = new Set(plan?.words ?? []);
    const levels = Settings.wordMaxLevel < 6 ? `HSK 1–${Settings.wordMaxLevel} · ` : '';
    return h('div', { class: 'stack' },
      h('div', { class: 'group-head' },
        h('span', { class: `group-icon big${this.topic ? ' han' : ''}` }, this.topic ? this.topic.glyph : String(this.id)),
        h('span', { class: 'grow' }, h('span', { class: 'strong block' }, `${known} of ${words.length} known`), h('span', { class: 'muted small' }, `${levels}Most common first`))),
      plan ? this.lessonCard(plan, due, loaded) : h('div', { class: 'card notice' },
        h('p', { class: 'strong' }, 'Every word here is learned'),
        h('div', { class: 'actions' }, primaryButton(due.length ? `Review ${Math.min(due.length, Settings.sessionSize)}` : 'Nothing due', () => startReview(`${this.title}: review`, due), !loaded || !due.length))),
      known >= 4 ? button(`Quick drill: 10 known words`, () => this.drill(), !loaded, 'drill-btn') : null,
      this.topic ? segmented([['set', 'By set'], ['level', 'By HSK level']], this.by, v => { this.by = v; this.refresh(); }, 'List words') : null,
      this.sections(words, next));
  }

  lessonCard(plan, due, loaded) {
    return h('div', { class: 'lesson-card' },
      h('div', { class: 'lesson-top' }, h('span', { class: 'lesson-label' }, `Next lesson · ${plan.name}`), h('span', { class: 'muted small num' }, `${plan.size} item${plan.size === 1 ? '' : 's'}`)),
      h('div', { class: 'chips' }, plan.words.map(w => h('span', { class: 'word-chip' }, wordHan(w), h('span', { class: 'muted small' }, cap(w.m))))),
      plan.chars.length ? h('div', { class: 'muted small' }, 'New characters first: ', h('span', { class: 'han new-char lesson-chars' }, plan.chars.join(' '))) : null,
      h('div', { class: 'actions' },
        primaryButton(!loaded ? 'Loading…' : due.length ? `Review ${Math.min(due.length, Settings.sessionSize)}` : 'Nothing due', () => startReview(`${this.title}: review`, due), !loaded || !due.length),
        primaryButton(loaded ? 'Start lesson' : 'Loading…', () => startLesson(this.title, plan), !loaded)));
  }

  drill() {
    const learned = this.words.filter(w => WordProgress.status(w.w) !== 'new');
    App.present(new WordSession(`${this.title}: drill`, { review: shuffle(learned).slice(0, 10) }));
  }

  sections(words, next) {
    let groups;
    if (this.kind === 'level') {
      groups = WordData.topics.map(t => [t.name, words.filter(w => w.topic === t.id)]);
    } else if (this.by === 'set') {
      groups = Object.entries(this.topic.sets).map(([sid, name]) => [name, words.filter(w => w.t === `${this.id}.${sid}`)]);
    } else {
      groups = HanziData.levels.map(l => [`HSK ${l}`, words.filter(w => w.l === l)]);
    }
    const showLevel = !(this.kind === 'topic' && this.by === 'level') && this.kind !== 'level';
    return groups.filter(([, list]) => list.length).map(([name, list]) => {
      const key = name;
      const shown = this.open.has(key) ? list : list.slice(0, 30);
      return section(null, h('div', { class: 'list-head' }, h('h2', { class: 'group-title' }, name), h('span', { class: 'muted small num' }, `${Words.learned(list)} of ${list.length}`)),
        h('div', { class: 'card list' }, shown.map(w => this.row(w, next, showLevel)),
          shown.length < list.length ? h('button', { class: 'row link-row', onclick: () => { this.open.add(key); this.refresh(); } }, `Show all ${list.length}`) : null));
    });
  }

  row(w, next, showLevel) {
    const status = WordProgress.isDue(w.w) ? ['Due', 'due'] : WordProgress.status(w.w) !== 'new' ? ['Known', 'known'] : next.has(w) ? ['Next', 'next'] : null;
    return h('button', { class: 'row wrow', onclick: () => App.push(new WordDetail(w)) },
      wordHan(w, 'wrow-han'),
      h('span', { class: 'grow wrow-text' }, h('span', { class: 'pinyin' }, w.p), h('span', { class: 'muted small clamp1' }, cap(w.m))),
      showLevel ? h('span', { class: 'hsk-badge' }, `HSK ${w.l}`) : null,
      status ? h('span', { class: `status-chip ${status[1]}` }, status[0]) : null);
  }
}

// ---- A word's page ----

/// Example sentences for a word's page: the ones with the fewest characters you haven't learned
/// first, then the shortest.
function wordExamples(w, n = 3) {
  if (!Words.sentencePool.length && !Words.poolTried) { Words.poolTried = true; Words.buildSentencePool(); }
  const unknown = zh => hanziIn(zh).filter(c => Progress.status(c) === 'new').length;
  const seen = new Set();
  return Words.sentencePool
    .filter(x => x.zh.includes(w.w) && hanziIn(x.zh).length <= 20 && !seen.has(x.zh) && seen.add(x.zh))
    .map(x => ({ ...x, unknown: unknown(x.zh), len: hanziIn(x.zh).length }))
    .sort((a, b) => (a.unknown - b.unknown) || (a.len - b.len))
    .slice(0, n);
}

/// A word: its meaning and sound, the characters in it, examples, progress and related words.
/// `sheet`: opened over a session, so it closes with Done and further pages open as sheets too.
class WordDetail {
  constructor(w, { sheet = false } = {}) { this.w = w; this.title = w.w; this.sheet = sheet; if (sheet) this.closeLabel = 'Done'; }

  open(screen) { if (this.sheet) App.present(screen); else App.push(screen); }

  content() {
    const w = this.w, p = WordProgress.get(w.w);
    const topic = WordData.topicById[w.topic]?.name, set = WordData.setName(w.t);
    const status = WordProgress.isDue(w.w) ? 'Due' : STATUS_TITLES[WordProgress.status(w.w)];
    const chips = [`HSK ${w.l}`, topic ? (set && set !== topic ? `${topic} · ${set}` : topic) : null, status].filter(Boolean);
    const chars = [...new Set(w.chars)];
    const examples = wordExamples(w);
    const related = WordData.all.filter(x => x !== w && x.chars.some(c => w.chars.includes(c))).slice(0, 8);
    return h('div', { class: 'stack' },
      h('div', { class: 'word-hero' }, h('span', { class: `han word-big len-${Math.min(w.chars.length, 4)}` }, w.w)),
      h('div', null,
        h('p', { class: 'word-detail-meaning' }, cap(w.m)),
        h('div', { class: 'py-line' }, h('p', { class: 'pinyin big' }, w.p), speakButton(w.w))),
      h('div', { class: 'chips' }, chips.map(c => h('span', { class: 'chip' }, c))),
      section('Characters', h('div', { class: 'card list' }, chars.map(c => {
        const hz = HanziData.hanzi(c);
        return h('button', { class: 'row wrow', disabled: !hz, onclick: () => this.open(new CharacterDetail(hz, { sheet: this.sheet })) },
          h('span', { class: 'han wrow-han' }, c),
          h('span', { class: 'grow wrow-text' },
            h('span', { class: 'strong clamp1' }, hz ? cap(shortDefinition(hz).split(';')[0]) : ''),
            h('span', { class: 'muted small' }, hz?.p ?? '')),
          hz ? h('span', { class: 'hsk-badge' }, STATUS_TITLES[Progress.status(c)]) : null,
          Icons.chevron());
      }))),
      examples.length ? section('Examples', h('div', { class: 'card list' }, examples.map(x =>
        h('div', { class: 'row' },
          h('span', { class: 'grow wrow-text' }, h('span', { class: 'han example-zh' }, markWord(x.zh, w.w)), h('span', { class: 'muted small' }, x.en)),
          speakButton(x.zh))))) : null,
      p && p.practiceCount > 0 ? section('Your progress', h('div', { class: 'card' },
        h('p', null, `Practised ${p.practiceCount}× · remembered perfectly ${p.perfectCount}×`),
        p.box > 0 ? h('p', { class: p.due <= Date.now() ? 'accent' : 'muted' }, p.due <= Date.now() ? 'Due for review now' : `Next review ${relativeTime(p.due)}`) : null)) : null,
      related.length ? section('Words with the same characters', h('div', { class: 'card list' }, related.map(x =>
        h('button', { class: 'row wrow', onclick: () => this.open(new WordDetail(x, { sheet: this.sheet })) },
          wordHan(x, 'wrow-han'),
          h('span', { class: 'grow wrow-text' }, h('span', { class: 'strong clamp1' }, cap(x.m)), h('span', { class: 'muted small' }, x.p)),
          h('span', { class: 'hsk-badge' }, `HSK ${x.l}`))))) : null);
  }
}

// ---- A word session ----

const WORD_STEP_TITLES = {
  intro: 'This lesson', ctrace: 'New character: trace it', crecall: 'Now write it from memory',
  meet: 'New word', recognise: 'What does it mean?', pick: 'Which word is it?', write: 'Write it from memory', use: 'Fill the gap',
};

const WORD_STEPS = ['meet', 'recognise', 'pick', 'write', 'use'];

/// Each word's last step is where the word gets its grade.
function markLast(steps) {
  const seen = new Set();
  for (let i = steps.length - 1; i >= 0; i--) {
    if (!steps[i].item) continue;
    steps[i].last = !seen.has(steps[i].item);
    seen.add(steps[i].item);
  }
  return steps;
}

class WordSession {
  /// `lesson`: a plan from Lessons.plan (new characters, then new words). `review`: words to review.
  constructor(title, { lesson = null, review = [] }) {
    Words.buildSentencePool();
    Object.assign(this, { title, fill: true, needsStrokes: true, index: 0, results: [], requeued: new Set(), view: null });
    const steps = [];
    if (lesson) {
      steps.push({ step: 'intro', plan: lesson });
      for (const c of lesson.chars) {
        const word = lesson.words.find(w => w.chars.includes(c));
        steps.push({ step: 'ctrace', char: c, word }, { step: 'crecall', char: c, word });
      }
      steps.push(...this.lesson(lesson.words));
    }
    for (const word of review) steps.push(...this.sequence(this.plan({ word, kind: 'review' })));
    this.steps = markLast(steps);
  }

  /// New words are all met first, then each later step runs for every word in the lesson in a
  /// shuffled order, so a question can be about any of them, not just the last one seen.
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
    if (cur.item && cur.last) this.finish(cur.item);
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

  step(cur) {
    const { item, step } = cur;
    const next = () => this.next();
    switch (step) {
      case 'intro': return lessonIntro(cur.plan, next);
      case 'ctrace': case 'crecall': return charStep(cur.char, cur.word, step === 'ctrace' ? 'trace' : 'recall', next);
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

/// The lesson's first screen: its new characters, then its words.
function lessonIntro(plan, onStart) {
  const fresh = new Set(plan.chars);
  const note = w => {
    const uses = w.chars.filter(c => fresh.has(c));
    return uses.length ? `Uses ${[...new Set(uses)].join(' and ')}` : 'You know its characters';
  };
  return h('div', { class: 'word-step' },
    h('div', { class: 'intro-head' },
      h('span', { class: 'intro-title' }, plan.name),
      h('span', { class: 'muted small' }, [plan.chars.length ? `${plan.chars.length} new character${plan.chars.length === 1 ? '' : 's'}` : null,
        `${plan.words.length} word${plan.words.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '))),
    plan.chars.length ? section('First, the new characters', h('div', { class: 'intro-chars' }, plan.chars.map(c => {
      const hz = HanziData.hanzi(c);
      return h('div', { class: 'intro-char' }, h('span', { class: 'han new-char' }, c), h('span', { class: 'pinyin' }, hz ? primaryPinyin(hz) : ''),
        h('span', { class: 'muted small clamp2' }, hz ? cap(shortDefinition(hz).split(';')[0]) : ''));
    }))) : null,
    section(plan.chars.length ? 'Then the words' : 'The words', h('div', { class: 'card list' }, plan.words.map(w =>
      h('div', { class: 'row' }, h('span', { class: 'han intro-word' }, w.chars.map(c => (fresh.has(c) ? h('span', { class: 'new-char' }, c) : c))),
        h('span', { class: 'grow' }, h('span', { class: 'strong block' }, cap(w.m)), h('span', { class: 'muted small' }, note(w))))))),
    h('div', { class: 'step-end' }, primaryButton('Start', onStart)));
}

/// A new character inside a word lesson: trace it, then write it from memory.
function charStep(c, word, mode, onDone) {
  const hz = HanziData.hanzi(c), data = HanziData.strokeData(c);
  let session = null, retry = null;
  const root = h('div', { class: 'question' });
  const make = (stage = null) => { session = hz && data ? new WritingSession(hz, data, stage ?? mode, Settings.leniency) : null; retry = stage; };
  const render = () => setKids(root,
    word ? h('div', { class: 'for-word' }, h('span', { class: 'han' }, word.chars.map(x => (x === c ? h('span', { class: 'new-char' }, x) : h('span', { class: 'muted' }, x)))),
      h('span', { class: 'muted small' }, 'for ', h('span', { class: 'strong' }, cap(word.m)))) : null,
    characterPrompt(hz, (session?.mode ?? mode) !== 'recall' || session?.isChecked, true, session),
    session ? writingArea(session, {
      onWatch: () => App.present(new StrokeOrderSheet(hz)),
      onChecked: s => {
        if (!retry) Progress.record(c, s.grade, mode === 'recall');
        if (retry === 'trace' && s.allCorrect) make('recall');
        render();
      },
      result: s => resultCard(s, mode === 'trace' || retry === 'trace'
        ? [button('Trace again', () => { make('trace'); render(); }), primaryButton(mode === 'trace' ? 'Continue' : 'Now from memory', () => { if (mode === 'trace') onDone(); else { make('recall'); render(); } })]
        : [button('Retry', () => { make('trace'); render(); }), primaryButton('Continue', onDone)]),
    }) : loading('Loading strokes…'));
  make();
  render();
  return root;
}

/// The sentence with the word picked out.
function markWord(zh, word, cls = 'hl') {
  const at = zh.indexOf(word);
  if (at < 0) return zh;
  return [zh.slice(0, at), h('span', { class: cls }, word), zh.slice(at + word.length)];
}

/// A step's prompt that opens the word's page over the session. The page shows the answer, so
/// opening it before answering calls `onPeek` (that step then counts as missed).
function wordPromptLink(word, kids, answered = () => true, onPeek = null) {
  return h('button', {
    class: 'prompt-link', 'aria-label': answered() ? `Open the page for ${word.w}` : 'Look up this word',
    onclick: () => { if (!answered()) onPeek?.(); App.present(new WordDetail(word, { sheet: true })); },
  }, kids, Icons.chevron());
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
  const page = button('Word page', () => App.present(new WordDetail(w, { sheet: true })));
  page.style.display = 'none';
  function flip() {
    flipped = !flipped;
    card.classList.toggle('flipped', flipped);
    card.setAttribute('aria-pressed', String(flipped));
    card.setAttribute('aria-label', flipped ? `${cap(w.m)}, ${w.p}. Tap to show the word` : `${w.w}. Tap to show the meaning`);
    card.querySelector('.front').setAttribute('aria-hidden', String(flipped));
    card.querySelector('.back').setAttribute('aria-hidden', String(!flipped));
    next.textContent = 'Got it';
    page.style.display = '';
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
      h('div', { class: 'actions' }, page, next)));
}

/// See the word, pick its meaning.
function recogniseStep(item, onDone) {
  const w = item.word;
  const options = shuffle([w, ...item.others]);
  let picked = null, peeked = false;
  const root = h('div', { class: 'word-step' });
  const render = () => setKids(root,
    wordPromptLink(w, h('div', { class: 'word-hero' }, h('span', { class: 'han word-big' }, w.w)), () => !!picked, () => { peeked = true; }),
    h('div', { class: 'choices' }, options.map(x => {
      let cls = 'choice';
      if (picked) cls += x === w ? ' right' : x === picked ? ' wrong' : ' faded';
      return h('button', { class: cls, onclick: () => { if (!picked) { picked = x; haptic(x === w); render(); } } },
        picked && x === w ? Icons.check() : picked && x === picked ? Icons.cross() : null,
        h('span', { class: 'grow' }, cap(x.m)),
        picked && x === w ? h('span', { class: 'py' }, w.p) : null);
    })),
    picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w && !peeked))) : null);
  render();
  return root;
}

/// See the meaning, pick the word from look-alikes.
function pickStep(item, onDone) {
  const w = item.word;
  const options = shuffle([w, ...item.others]);
  let picked = null, peeked = false;
  const root = h('div', { class: 'word-step' });
  const render = () => setKids(root,
    wordPromptLink(w, h('p', { class: 'word-ask' }, cap(w.m)), () => !!picked, () => { peeked = true; }),
    h('div', { class: 'word-grid' }, options.map(x => {
      let cls = 'word-choice';
      if (picked) cls += x === w ? ' right' : x === picked ? ' wrong' : ' faded';
      return h('button', { class: cls, onclick: () => { if (!picked) { picked = x; haptic(x === w); render(); } } },
        h('span', { class: 'han' }, x.w),
        picked && x === w ? h('span', { class: 'sub' }, `${w.p} · ${cap(w.m)}`) : picked && x === picked ? h('span', { class: 'sub' }, cap(x.m)) : null);
    })),
    picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w && !peeked))) : null);
  render();
  return root;
}

/// Write each character of the word from memory, one board at a time.
function writeWordStep(item, onDone) {
  const w = item.word;
  const grades = [];
  let k = 0, session = null, retry = null, peeked = false;
  const root = h('div', { class: 'question' });
  const make = (stage = null) => {
    const c = w.chars[k];
    const info = HanziData.hanzi(c), data = HanziData.strokeData(c);
    session = info && data ? new WritingSession(info, data, stage ?? 'recall', Settings.leniency) : null;
    if (session && peeked && !stage) session.peeked = true;
    retry = stage;
  };
  // Every character written and checked: the word is no longer a secret.
  const answered = () => k + 1 >= w.chars.length && !!session?.isChecked;
  const peek = () => { peeked = true; if (session && !session.isChecked && !retry) session.peeked = true; };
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
      wordPromptLink(w, h('div', { class: 'prompt' },
        h('div', { class: 'word-prompt-meaning clamp2' }, cap(w.m)),
        h('div', { class: 'word-prompt-py' }, w.p)), answered, peek),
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
  let picked = null, peeked = false;
  const root = h('div', { class: 'word-step' });
  const render = () => {
    const at = sentence.zh.indexOf(w.w);
    const gapCls = picked ? (picked === w ? 'gap right' : 'gap wrong') : 'gap';
    setKids(root,
      wordPromptLink(w, h('p', { class: 'english' }, sentence.en), () => !!picked, () => { peeked = true; }),
      h('p', { class: 'han gap-sentence' }, sentence.zh.slice(0, at), h('span', { class: gapCls }, picked ? picked.w : ' '), sentence.zh.slice(at + w.w.length)),
      picked ? feedback(picked === w, picked === w ? null : sentence.zh) : h('div', { class: 'word-tiles' }, options.map(x =>
        h('button', { class: 'word-tile han', onclick: () => { picked = x; haptic(x === w); render(); } }, x.w))),
      picked ? h('div', { class: 'step-end' }, primaryButton('Continue', () => onDone(picked === w && !peeked))) : null);
  };
  render();
  return root;
}
