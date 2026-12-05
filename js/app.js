// Screens and navigation for the Hanzi Write web app.
'use strict';

const MODES = {
  trace: { title: 'Trace', explanation: 'Write over the outline' },
  guided: { title: 'Guided', explanation: 'Start points are marked' },
  recall: { title: 'Recall', explanation: 'Write it from memory' },
};
const STATUS_TITLES = { new: 'New', learning: 'Learning', known: 'Known', mastered: 'Mastered' };

// ---- Navigation ----

const App = {
  tab: 'chars',
  stacks: null,
  modals: [],

  init(root) {
    this.stacks = {
      chars: [new CharactersScreen()], practice: [new PracticeHome()],
      sentences: [new SentencesHome()], grammar: [new GrammarHome()],
    };
    this.main = h('div', { class: 'main' });
    this.tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Sections' });
    this.modalRoot = h('div', { class: 'modal-root' });
    setKids(root, this.main, this.tabbar, this.modalRoot);
    this.renderTabs();
    this.render();
  },

  get stack() { return this.stacks[this.tab]; },
  get top() { return this.stack[this.stack.length - 1]; },

  renderTabs() {
    const tabs = [['chars', '字', 'Characters'], ['practice', '写', 'Practice'], ['sentences', '句', 'Sentences'], ['grammar', '法', 'Grammar']];
    setKids(this.tabbar, ...tabs.map(([id, glyph, label]) => h('button', {
      class: id === this.tab ? 'on' : '', 'aria-current': id === this.tab ? 'page' : null,
      onclick: () => this.selectTab(id),
    }, h('span', { class: 'tab-glyph', 'aria-hidden': 'true' }, glyph), h('span', { class: 'tab-label' }, label))));
  },

  selectTab(id) {
    this.top.saveScroll?.();
    if (id === this.tab) this.stacks[id].length = 1;
    this.tab = id;
    this.renderTabs();
    this.render();
  },

  push(screen) { this.top.saveScroll?.(); this.stack.push(screen); this.render(); },
  pop() { if (this.stack.length > 1) { this.stack.pop(); this.render(); } },

  render() {
    const screen = this.top;
    setKids(this.main, mountScreen(screen, this.stack.length > 1 ? 'back' : 'settings'));
    screen.restoreScroll?.();
  },

  present(screen) {
    const el = h('div', { class: `modal ${screen.sheet ? 'sheet' : 'full'}`, role: 'dialog', 'aria-modal': 'true' }, mountScreen(screen, 'close'));
    this.modals.push({ screen, el });
    this.modalRoot.append(el);
    document.body.classList.add('has-modal');
  },

  dismiss() {
    const m = this.modals.pop();
    if (!m) return;
    m.el.remove();
    m.screen.onClose?.();
    if (!this.modals.length) document.body.classList.remove('has-modal');
    this.top.saveScroll?.();
    this.render();
  },

  strokesReady() {
    if (!this.modals.length) { this.top.saveScroll?.(); this.render(); }
    for (const m of this.modals) if (m.screen.needsStrokes) m.screen.refresh();
  },
};

/// Builds a screen's header and scrolling body. `lead` is the left button: settings, back or close.
function mountScreen(screen, lead) {
  const title = h('h1', null, screen.title);
  let left;
  if (lead === 'close') left = h('button', { class: 'text-btn', onclick: () => App.dismiss() }, screen.closeLabel ?? 'Close');
  else if (lead === 'back') left = h('button', { class: 'icon-btn back', 'aria-label': 'Back', onclick: () => App.pop() }, Icons.back());
  else left = h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: () => App.present(new SettingsScreen()) }, Icons.gear());
  const rightBox = h('div', { class: 'bar-right' });
  const header = h('header', { class: 'topbar' }, h('div', { class: 'bar-left' }, left), title, rightBox);
  const body = h('div', { class: 'scroll' });
  // Writing screens fill the height so the board shrinks to keep its buttons on screen.
  const inner = h('div', { class: screen.fill ? 'content fill' : 'content' });
  body.append(inner);
  const fill = () => {
    title.textContent = screen.title;
    setKids(rightBox, screen.right?.() ?? '');
    setKids(inner, screen.content());
  };
  screen.refresh = () => { const y = body.scrollTop; fill(); body.scrollTop = y; };
  screen.saveScroll = () => { screen._scroll = body.scrollTop; };
  screen.restoreScroll = () => { body.scrollTop = screen._scroll ?? 0; };
  fill();
  return h('div', { class: 'screen' }, header, body);
}

function primaryButton(text, onclick, disabled = false) {
  return h('button', { class: 'btn primary', onclick, disabled }, text);
}
function button(text, onclick, disabled = false, cls = '') {
  return h('button', { class: `btn ${cls}`, onclick, disabled }, text);
}
function tiles(items) {
  return h('div', { class: 'tiles' }, items.map(([value, label, cls]) =>
    h('div', { class: 'tile' }, h('span', { class: `tile-value ${cls ?? ''}` }, String(value)), h('span', { class: 'tile-label' }, label))));
}
function loading(text) { return h('div', { class: 'loading' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), text); }

// ---- Characters tab ----

class CharactersScreen {
  constructor() { this.query = ''; this.level = 0; this.title = 'Hanzi'; }

  right() {
    return h('select', { class: 'level-select', 'aria-label': 'HSK level', onchange: e => { this.level = Number(e.target.value); this.refresh(); } },
      h('option', { value: 0, selected: this.level === 0 }, 'All levels'),
      HanziData.levels.map(l => h('option', { value: l, selected: this.level === l }, `HSK ${l}`)));
  }

  content() {
    const results = h('div');
    const input = h('input', {
      type: 'search', class: 'search', placeholder: 'Character, pinyin or meaning', value: this.query, id: 'char-search',
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search characters',
      oninput: e => { this.query = e.target.value; this.fillResults(results); },
    });
    this.fillResults(results);
    const order = segmented([['common', 'Most common first'], ['strokes', 'Fewest strokes first']], Settings.charOrder,
      v => { Settings.charOrder = v; saveSettings(); this.refresh(); }, 'Order');
    return h('div', null, h('div', { class: 'search-wrap' }, Icons.search(), input), h('div', { class: 'order-pick' }, order), results);
  }

  fillResults(box) {
    const level = this.level || null;
    if (!this.query.trim()) {
      const levels = level ? [level] : HanziData.levels;
      setKids(box, ...levels.map(l => {
        // Most common first (the data's order), or simplest first.
        let chars = HanziData.byLevel[l] ?? [];
        if (Settings.charOrder === 'strokes') chars = chars.slice().sort((a, b) => (a.n - b.n) || ((a.f ?? 0) - (b.f ?? 0)));
        const learned = chars.filter(c => Progress.status(c.c) !== 'new').length;
        return h('section', { class: 'level-block' },
          h('div', { class: 'level-head' }, h('h2', null, `HSK ${l}`), h('span', { class: 'num' }, `${learned} / ${chars.length}`)),
          h('div', { class: 'char-grid' }, chars.map(c => this.cell(c))));
      }));
      return;
    }
    const found = HanziData.search(this.query, level);
    setKids(box, found.length
      ? h('div', { class: 'char-grid' }, found.slice(0, 400).map(c => this.cell(c)))
      : h('p', { class: 'empty' }, `No characters match “${this.query}”.`));
  }

  cell(c) {
    return h('button', { class: 'cell', onclick: () => App.push(new CharacterDetail(c)), 'aria-label': `${c.c}, ${c.p}, ${shortDefinition(c)}` },
      h('span', { class: 'cell-char han' }, c.c), h('span', { class: 'cell-py' }, primaryPinyin(c)),
      statusDot(Progress.status(c.c), Progress.isDue(c.c)));
  }
}

class CharacterDetail {
  constructor(hz) { this.hz = hz; this.title = hz.c; }

  content() {
    const hz = this.hz;
    const data = HanziData.strokesLoaded ? HanziData.strokeData(hz.c) : null;
    const p = Progress.get(hz.c);
    const chips = [`HSK ${hz.l}`, `${hz.n} strokes`, hz.r ? `Radical ${hz.r}` : null, STATUS_TITLES[Progress.status(hz.c)]].filter(Boolean);
    return h('div', { class: 'stack' },
      h('div', { class: 'order-wrap' }, data ? StrokeOrderView(data) : loading(HanziData.strokesLoaded ? 'No stroke data for this character' : 'Loading strokes…')),
      h('div', null, h('p', { class: 'pinyin big' }, hz.p), h('p', null, hz.d || 'No definition')),
      h('div', { class: 'chips' }, chips.map(c => h('span', { class: 'chip' }, c))),
      section('Write', h('div', { class: 'modes' }, Object.entries(MODES).map(([id, m]) =>
        h('button', { class: `mode-btn ${id}`, disabled: !data, onclick: () => App.push(new PracticeScreen(hz, id)) },
          h('span', { class: 'mode-title' }, m.title), h('span', { class: 'mode-sub' }, m.explanation))))),
      p && p.practiceCount > 0 ? section('Your progress', h('div', { class: 'card' },
        h('p', null, `Practised ${p.practiceCount}× · recalled perfectly ${p.perfectCount}×`),
        p.box > 0 ? h('p', { class: p.due <= Date.now() ? 'accent' : 'muted' }, p.due <= Date.now() ? 'Due for review now' : `Next review ${relativeTime(p.due)}`) : null)) : null,
      hz.e ? section('Origin', h('div', { class: 'card' }, h('p', null, hz.e))) : null,
      hz.w.length ? section('HSK words', h('div', { class: 'card words' }, hz.w.map(w => h('div', { class: 'word-row' },
        h('span', { class: 'han word' }, w.w),
        h('div', { class: 'grow' }, h('div', { class: 'pinyin' }, w.p), h('div', { class: 'muted small' }, w.m)),
        h('span', { class: 'muted small nowrap' }, `HSK ${w.l}`))))) : null);
  }
}

function relativeTime(ts) {
  const diff = ts - Date.now();
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `in ${Math.max(1, mins)} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/// What the learner is asked to write: reading, meaning and a word using it.
function characterPrompt(hz, showCharacter) {
  const ex = hz.w[0];
  return h('div', { class: 'prompt' },
    showCharacter ? h('span', { class: 'prompt-char han' }, hz.c) : null,
    h('div', { class: 'grow' },
      h('div', { class: 'pinyin big' }, hz.p),
      h('div', { class: 'clamp2' }, shortDefinition(hz) || '—'),
      ex ? h('div', { class: 'muted small clamp1' }, h('span', { class: 'han' }, showCharacter ? ex.w : ex.w.replaceAll(hz.c, '□')), `  ${ex.p} · ${ex.m}`) : null));
}

/// Board plus hint/undo/clear and Next, then the result once checked.
/// Board plus hint/undo/clear and Next. Next checks the character; `result` then shows how it went.
function writingArea(session, { onChecked, result, onWatch }) {
  const board = WritingBoard(session);
  const below = h('div', { class: 'below' });
  const wrap = h('div', { class: 'writing' }, h('div', { class: 'board-wrap' }, board.el), below);
  const check = () => {
    session.check();
    haptic(session.allCorrect);
    board.update();
    onChecked(session);
  };
  /// After checking: which correction is shown, with arrows to step through several.
  const mistakeNav = () => {
    const m = session.mistakeStrokes;
    if (m.length < 2) return null;    // one mistake: the board and result card already say it
    const k = Math.min(session.focus ?? 0, m.length - 1);
    const go = delta => { session.focus = (k + delta + m.length) % m.length; board.update(); fill(); };
    return h('div', { class: 'mistake-nav' },
      m.length > 1 ? h('button', { class: 'icon-btn', 'aria-label': 'Previous mistake', onclick: () => go(-1) }, Icons.back()) : null,
      h('div', { class: 'mistake-text' },
        m.length > 1 ? h('span', { class: 'muted small num' }, `Mistake ${k + 1} of ${m.length}`) : null,
        h('span', null, session.describeMistake(m[k]))),
      m.length > 1 ? h('button', { class: 'icon-btn flip', 'aria-label': 'Next mistake', onclick: () => go(1) }, Icons.back()) : null);
  };
  const fill = () => {
    if (session.isChecked) { setKids(below, mistakeNav(), result(session)); return; }
    setKids(below, 
      h('p', { class: 'status num' }, `${session.userStrokes.length} of ${session.strokeCount} strokes drawn`),
      h('div', { class: 'controls' },
        h('button', { class: 'ctl', disabled: session.nextStroke >= session.strokeCount, onclick: () => { if (session.requestHint()) { board.update(true); fill(); } } }, Icons.hint(), 'Hint'),
        h('button', { class: 'ctl', disabled: !session.userStrokes.length, onclick: () => { session.undo(); board.update(); fill(); } }, Icons.undo(), 'Undo'),
        h('button', { class: 'ctl', disabled: !session.userStrokes.length, onclick: () => { session.clear(); board.update(); fill(); } }, Icons.clear(), 'Clear'),
        onWatch ? h('button', { class: 'ctl', onclick: onWatch }, Icons.order(), 'Stroke order') : null),
      primaryButton('Next', check, !session.userStrokes.length));
  };
  board.onChange = fill;
  fill();
  return wrap;
}

function resultCard(session, actions) {
  const g = session.grade;
  const hints = session.hintsUsed;
  return h('div', { class: `result ${g}` },
    h('div', { class: 'result-title' }, g === 'again' ? Icons.undo() : Icons.check(), GRADE_TITLES[g]),
    h('p', { class: 'muted' }, session.summary + (hints ? ` · ${hints} hint${hints === 1 ? '' : 's'}` : '')),
    h('div', { class: 'actions' }, actions));
}

class StrokeOrderSheet {
  constructor(hz) { this.hz = hz; this.title = 'Stroke order'; this.closeLabel = 'Done'; this.sheet = true; }
  content() {
    const data = HanziData.strokeData(this.hz.c);
    return h('div', { class: 'stack center' }, h('div', { class: 'order-wrap' }, StrokeOrderView(data)),
      h('p', { class: 'muted' }, `${this.hz.p} · ${shortDefinition(this.hz)}`));
  }
}

/// Free practice of one character in any mode.
class PracticeScreen {
  constructor(hz, mode) { this.hz = hz; this.mode = mode; this.fill = true; this.restart(); }
  get title() { return MODES[this.mode].title; }

  restart() {
    const data = HanziData.strokeData(this.hz.c);
    this.session = data ? new WritingSession(this.hz, data, this.mode, Settings.leniency) : null;
  }

  content() {
    const s = this.session;
    const next = this.mode === 'trace' ? 'guided' : 'recall';
    return h('div', { class: 'stack tight' },
      segmented(Object.entries(MODES).map(([id, m]) => [id, m.title]), this.mode, v => { this.mode = v; this.restart(); this.refresh(); }, 'Mode'),
      h('p', { class: 'muted small center' }, MODES[this.mode].explanation),
      characterPrompt(this.hz, this.mode !== 'recall' || s?.isChecked),
      s ? writingArea(s, {
        onWatch: () => App.present(new StrokeOrderSheet(this.hz)),
        onChecked: () => { Progress.record(this.hz.c, s.grade, this.mode === 'recall'); this.refresh(); },
        result: () => resultCard(s, [
          button('Again', () => { this.restart(); this.refresh(); }),
          this.mode !== 'recall'
            ? primaryButton(`Next: ${MODES[next].title}`, () => { this.mode = next; this.restart(); this.refresh(); })
            : primaryButton('Done', () => App.pop()),
        ]),
      }) : loading('Loading strokes…'));
  }
}

// ---- Practice tab ----

class PracticeHome {
  constructor() { this.title = 'Practice'; }

  content() {
    const due = Progress.dueCharacters();
    const newPool = HanziData.all.filter(c => c.l <= Settings.newMaxLevel && Progress.status(c.c) === 'new');
    const learned = HanziData.all.filter(c => Progress.status(c.c) !== 'new').length;
    const newCount = Math.min(Settings.newPerSession, newPool.length);
    const reviewN = Math.min(due.length, Settings.sessionSize);
    const label = !due.length && !newCount ? 'Nothing to review'
      : !due.length ? `Learn ${newCount} new` : !newCount ? `Review ${reviewN}` : `Review ${reviewN} + learn ${newCount} new`;
    const ready = HanziData.strokesLoaded;
    return h('div', { class: 'stack' },
      tiles([[due.length, 'Due', 'accent'], [newPool.length, 'New left', 'amber'], [learned, 'Learned', 'jade']]),
      primaryButton(ready ? label : 'Loading strokes…', () => this.startReview(due, newPool), !ready || (!due.length && (!newPool.length || !Settings.newPerSession))),
      h('p', { class: 'footnote' }, 'New characters are traced first, then written from memory. Recall results schedule the next review.'),
      section('New characters', h('div', { class: 'card list' },
        stepper(Settings.newPerSession, 0, 20, 1, `${Settings.newPerSession} per session`, v => { Settings.newPerSession = v; saveSettings(); this.refresh(); }),
        selectRow('Introduce from', HanziData.levels.map(l => [l, l === 1 ? 'HSK 1' : `HSK 1–${l}`]), Settings.newMaxLevel,
          v => { Settings.newMaxLevel = Number(v); saveSettings(); this.refresh(); }, 'new-max-level'))),
      section('Quick drill', h('div', { class: 'card list' }, HanziData.levels.map(l => {
        const chars = HanziData.byLevel[l] ?? [];
        const n = chars.filter(c => Progress.status(c.c) !== 'new').length;
        return h('button', { class: 'row level-row', disabled: !ready, onclick: () => this.startDrill(l) },
          h('span', { class: 'level-name' }, `HSK ${l}`),
          h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * n) / Math.max(chars.length, 1)}%` } })),
          h('span', { class: 'num muted small' }, `${n}/${chars.length}`), Icons.play());
      })), h('p', { class: 'footnote' }, "Ten random characters from the level. Ones you haven't met yet are guided; the rest are from memory.")));
  }

  startReview(due, newPool) {
    const items = due.slice(0, Settings.sessionSize).map(c => ({ c, mode: 'recall', graded: true }));
    for (const hz of newPool.slice(0, Settings.newPerSession)) {
      items.push({ c: hz.c, mode: 'trace', graded: false }, { c: hz.c, mode: 'recall', graded: true });
    }
    if (items.length) App.present(new ReviewSession('Review', items));
  }

  startDrill(level) {
    const picks = shuffle(HanziData.byLevel[level] ?? []).slice(0, 10);
    const items = picks.map(hz => (Progress.status(hz.c) === 'new' ? { c: hz.c, mode: 'guided', graded: false } : { c: hz.c, mode: 'recall', graded: true }));
    if (items.length) App.present(new ReviewSession(`HSK ${level} drill`, items));
  }
}

/// A run of writing prompts: due reviews, new characters, or a drill.
class ReviewSession {
  constructor(title, items) {
    this.title = title; this.queue = items; this.index = 0; this.results = []; this.requeued = new Set();
    this.needsStrokes = true;
    this.fill = true;
    this.make();
  }
  get item() { return this.queue[this.index]; }

  make(retry = false) {
    const item = this.item;
    const hz = item && HanziData.hanzi(item.c);
    const data = hz && HanziData.strokeData(item.c);
    // Retry walks through the strokes (Trace, every stroke numbered) rather than another free attempt.
    this.session = data ? new WritingSession(hz, data, retry ? 'trace' : item.mode, Settings.leniency) : null;
    this.isRetry = retry;
  }

  finishCurrent() {
    const s = this.session, item = this.item;
    if (!s || this.isRetry) return;
    Progress.record(item.c, s.grade, item.graded);
    if (!item.graded) return;
    this.results.push({ c: item.c, grade: s.grade });
    if (s.grade === 'again' && !this.requeued.has(item.c)) {
      this.requeued.add(item.c);
      this.queue.push({ c: item.c, mode: 'recall', graded: true });
    }
  }

  content() {
    const item = this.item;
    if (!item) return this.summary();
    const hz = HanziData.hanzi(item.c);
    const s = this.session;
    if (!s && HanziData.strokesLoaded) this.make();
    return h('div', { class: 'stack tight' },
      h('progress', { value: this.index, max: this.queue.length }),
      h('div', { class: 'meta-row' }, h('span', null, this.isRetry ? 'Learn the strokes: trace it' : item.mode === 'recall' ? 'Write from memory' : item.mode === 'trace' ? 'New character: trace it' : 'New character: follow the start points'),
        h('span', { class: 'num' }, `${this.index + 1} / ${this.queue.length}`)),
      characterPrompt(hz, item.mode !== 'recall' || this.isRetry || s?.isChecked),
      this.session ? writingArea(this.session, {
        onWatch: () => App.present(new StrokeOrderSheet(hz)),
        onChecked: () => { this.finishCurrent(); this.refresh(); },
        result: () => resultCard(this.session, [
          button('Retry', () => { this.make(true); this.refresh(); }),
          primaryButton(this.index + 1 < this.queue.length ? 'Continue' : 'Finish', () => { this.index++; this.make(); this.refresh(); }),
        ]),
      }) : loading('Loading strokes…'));
  }

  summary() {
    const count = g => this.results.filter(r => r.grade === g).length;
    return h('div', { class: 'summary' },
      h('div', { class: 'big-mark jade' }, Icons.check()),
      h('h2', null, 'Session complete'),
      this.results.length ? [
        h('div', { class: 'tiles' }, [['Perfect', 'perfect'], ['Good', 'good'], ['Again', 'again']].map(([t, g]) =>
          h('div', { class: 'tile' }, h('span', { class: `tile-value grade-${g}` }, String(count(g))), h('span', { class: 'tile-label' }, t)))),
        h('div', { class: 'result-chars' }, this.results.map(r => h('span', { class: `han grade-bg-${r.grade}` }, r.c))),
      ] : h('p', { class: 'muted' }, 'Nothing was reviewed.'),
      primaryButton('Done', () => App.dismiss()));
  }
}

// ---- Sentences ----

class SentencesHome {
  constructor() { this.title = 'Sentences'; this.message = null; }

  content() {
    const gen = Sentences.generator();
    const canStart = Sentences.canMakeSentence(gen);
    const suggestions = Sentences.unlockSuggestions();
    const mix = new TaskMix(Settings.sentenceTaskMix);
    const ready = HanziData.strokesLoaded;
    const per = Settings.sentencesPerSession;
    return h('div', { class: 'stack' },
      tiles([[gen.vocab.wordCount, 'Words you know', 'accent'], [Sentences.seenCount, 'Sentences done', '']]),
      primaryButton(ready ? `Start ${per} tasks` : 'Loading strokes…', () => this.start(gen), !canStart || !ready || !mix.enabled.length),
      h('p', { class: 'footnote' }, 'Every sentence is new, made from words whose characters you are learning or have learned.'),
      !canStart || this.message ? h('div', { class: 'card notice' },
        h('h3', null, Sentences.seenCount === 0 ? 'Not enough words yet' : 'No new sentences left'),
        h('p', { class: 'muted' }, this.message ?? 'Practise more characters in the Practice tab or on a character’s page. Each word you can read lets the app make more sentences.')) : null,
      section('Each session mixes', h('div', { class: 'card list' }, TASK_KINDS.map(k =>
        h('label', { class: 'row', for: `mix-${k}` },
          h('span', { class: `grow ${mix.get(k) === 0 ? 'muted' : ''}` }, TASK_TITLES[k]),
          h('select', { id: `mix-${k}`, onchange: e => { mix.set(k, Number(e.target.value)); Settings.sentenceTaskMix = mix.stored; saveSettings(); this.refresh(); } },
            FREQUENCIES.map((f, i) => h('option', { value: i, selected: mix.get(k) === i }, f)))))),
      h('p', { class: 'footnote' }, mix.enabled.length ? 'Choose how often each kind of task comes up. Off leaves it out.' : 'Turn at least one kind of task on to start a session.')),
      suggestions.length ? section('Learn next for more sentences', h('div', { class: 'card list' }, suggestions.map(item => {
        const hz = HanziData.hanzi(item.character);
        if (!hz) return null;
        return h('button', { class: 'row suggest', onclick: () => App.push(new CharacterDetail(hz)) },
          h('span', { class: 'han suggest-char' }, hz.c),
          h('span', { class: 'grow' }, h('span', { class: 'pinyin' }, hz.p), h('span', { class: 'muted small clamp1' }, shortDefinition(hz))),
          h('span', { class: 'plus num' }, `+${item.count} word${item.count === 1 ? '' : 's'}`), Icons.chevron());
      })), h('p', { class: 'footnote' }, 'Each of these is the last character you need for that many sentence words.')) : null);
  }

  start(gen) {
    const tasks = Sentences.makeTasks(Settings.sentencesPerSession, new TaskMix(Settings.sentenceTaskMix), gen, c => !!HanziData.strokeData(c));
    if (!tasks.length) {
      this.message = "You've seen every sentence your words can make. Learn a few more characters to unlock new ones.";
      this.refresh();
      return;
    }
    this.message = null;
    App.present(new SentenceSession(tasks));
  }
}

class SentenceSession {
  constructor(tasks, { title = 'Sentences', countsAsSeen = true, onFinish = null } = {}) {
    Object.assign(this, { tasks, title, countsAsSeen, onFinish, index: 0, results: [], current: null, fill: true });
  }

  content() {
    if (this.index >= this.tasks.length) return this.summary();
    const task = this.tasks[this.index];
    if (this.countsAsSeen) Sentences.markSeen(task.sentence);
    if (!this.current || this.current.index !== this.index) this.current = { index: this.index, el: this.question(task) };
    return h('div', { class: 'stack tight session' },
      h('progress', { value: this.index, max: this.tasks.length }),
      h('div', { class: 'meta-row' }, h('span', null, TASK_TITLES[task.kind]), h('span', { class: 'num' }, `${this.index + 1} / ${this.tasks.length}`)),
      task.kind !== 'meaning' ? h('p', { class: 'english' }, task.sentence.english) : null,
      this.current.el);
  }

  question(task) {
    const done = ok => { this.results.push(ok); this.index++; if (this.index >= this.tasks.length) this.onFinish?.(this.results); this.refresh(); };
    const explain = () => App.present(new ExplainScreen(task.sentence));
    switch (task.kind) {
      case 'build': return selectQuestion(task.sentence, task.targets, Math.min(6, Math.max(3, Math.floor(task.targets.length / 2))), done, explain);
      case 'chooseMissing': return selectQuestion(task.sentence, task.targets, 3, done, explain);
      case 'write': case 'writeMissing': return writeQuestion(task.sentence, task.targets, done, explain);
      default: return meaningQuestion(task.sentence, task.choices, done, explain);
    }
  }

  summary() {
    const correct = this.results.filter(Boolean).length;
    const all = correct === this.results.length;
    return h('div', { class: 'summary' },
      h('div', { class: `big-mark ${all ? 'jade' : 'accent'}` }, Icons.check()),
      h('h2', null, `${correct} of ${this.results.length} correct`),
      primaryButton('Done', () => App.dismiss()));
  }
}

/// The answer line: one box per hanzi, with the sentence's punctuation in place.
function sentenceSlots(sentence, entries, states, onTap) {
  // Each character keeps the punctuation after it, so a full stop never wraps onto a line of its own.
  const groups = [];
  let k = 0;
  for (const ch of Array.from(sentence.chinese)) {
    if (!isHan(ch)) {
      const p = h('span', { class: 'punct han' }, ch);
      if (groups.length) groups[groups.length - 1].append(p); else groups.push(h('span', { class: 'slot-group' }, p));
      continue;
    }
    const i = k++;
    const st = states[i] ?? 'empty';
    groups.push(h('span', { class: 'slot-group' },
      h('span', { class: `slot han ${st}`, onclick: onTap ? () => onTap(i) : null, 'aria-label': entries[i] ?? 'empty' }, entries[i] ?? '')));
  }
  // Up to 8 slots shrink to share one line; longer sentences wrap.
  const perLine = Math.min(k, 8);
  return h('div', { class: 'slots', style: { '--per-line': perLine } }, groups);
}

function feedback(correct, answer) {
  return h('div', { class: `feedback ${correct ? 'ok' : 'bad'}` },
    h('div', { class: 'feedback-title' }, correct ? Icons.check() : Icons.cross(), correct ? 'Correct!' : 'Not quite'),
    answer && !correct ? h('div', { class: 'han answer' }, answer) : null);
}

function explainButton(onExplain) { return h('button', { class: 'btn', onclick: onExplain }, Icons.explain(), 'Explain'); }

const sameArray = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/// Fill the target slots by tapping character tiles in order.
function selectQuestion(sentence, targets, distractors, onFinish, onExplain) {
  const hz = sentence.hanzi;
  const needed = targets.map(i => hz[i]);
  const avoid = new Set(hz);
  const known = HanziData.all.map(c => c.c).filter(c => Progress.status(c) !== 'new' && !avoid.has(c));
  let extra = shuffle(known).slice(0, distractors);
  if (extra.length < distractors) {
    extra = extra.concat(shuffle((HanziData.byLevel[1] ?? []).map(c => c.c).filter(c => !avoid.has(c) && !extra.includes(c))).slice(0, distractors - extra.length));
  }
  const tilesList = shuffle(needed.concat(extra)).map((ch, id) => ({ id, ch }));
  let chosen = [], checked = false;
  const root = h('div', { class: 'question' });

  const attempt = () => hz.map((c, i) => { const k = targets.indexOf(i); return k < 0 ? c : k < chosen.length ? tilesList[chosen[k]].ch : ''; });
  const isCorrect = () => sentence.answers.some(a => sameArray(a, attempt()));
  const closest = () => {
    const at = attempt();
    let best = hz, bestN = -1;
    for (const a of sentence.answers) { const n = a.filter((x, i) => x === at[i]).length; if (n > bestN) { best = a; bestN = n; } }
    return best;
  };

  const render = () => {
    const at = attempt();
    const cl = checked ? closest() : null;
    const states = hz.map((_, i) => {
      const k = targets.indexOf(i);
      if (k < 0) return 'given';
      if (checked) return at[i] === cl[i] ? 'correct' : 'wrong';
      if (k < chosen.length) return 'filled';
      return k === chosen.length ? 'current' : 'empty';
    });
    setKids(root, 
      sentenceSlots(sentence, at.map(x => x || null), states, i => {
        const k = targets.indexOf(i);
        if (checked || k < 0 || k >= chosen.length) return;
        chosen.splice(k, 1); render();
      }),
      checked ? feedback(isCorrect(), sentence.chinese) : null,
      !checked ? h('div', { class: 'tile-pool' }, tilesList.map(t => h('button', {
        class: 'char-tile han', disabled: chosen.includes(t.id),
        onclick: () => { if (chosen.length < targets.length) { chosen.push(t.id); render(); } },
      }, t.ch))) : null,
      h('div', { class: 'actions' }, checked
        ? [explainButton(onExplain), primaryButton('Continue', () => onFinish(isCorrect()))]
        : [button('Clear', () => { chosen = []; render(); }, !chosen.length),
          primaryButton('Check', () => { checked = true; haptic(isCorrect()); render(); }, chosen.length < targets.length)]));
  };
  render();
  return root;
}

/// Write the target characters on the board, in order.
function writeQuestion(sentence, targets, onFinish, onExplain) {
  const hz = sentence.hanzi;
  let step = 0, session = null;
  const results = [];
  const root = h('div', { class: 'question' });
  const make = () => {
    const c = hz[targets[step]];
    const info = HanziData.hanzi(c), data = HanziData.strokeData(c);
    session = info && data ? new WritingSession(info, data, 'recall', Settings.leniency) : null;
  };
  const isLast = () => step + 1 >= targets.length;
  const render = () => {
    const entries = hz.map((c, i) => { const k = targets.indexOf(i); return k < 0 ? c : k < results.length ? c : null; });
    const states = hz.map((_, i) => {
      const k = targets.indexOf(i);
      if (k < 0) return 'given';
      if (k < results.length) return results[k] ? 'correct' : 'wrong';
      return k === step ? 'current' : 'empty';
    });
    setKids(root, sentenceSlots(sentence, entries, states),
      session ? writingArea(session, {
        onChecked: s => { results.push(s.allCorrect); Progress.record(s.hanzi.c, s.grade, true); render(); },
        result: s => h('div', { class: 'stack tight center' },
          h('p', { class: s.allCorrect ? 'jade strong' : 'cinnabar strong' }, s.allCorrect ? 'Correct' : s.summary),
          h('div', { class: 'actions' }, isLast() ? explainButton(onExplain) : null,
            primaryButton(isLast() ? 'Continue' : 'Next character', () => {
              if (isLast()) onFinish(results.every(Boolean)); else { step++; make(); render(); }
            }))),
      }) : loading('Loading strokes…'));
  };
  make();
  render();
  return root;
}

/// Read the Chinese sentence and pick its English meaning.
function meaningQuestion(sentence, choices, onFinish, onExplain) {
  let picked = null;
  const root = h('div', { class: 'question' });
  const render = () => {
    const ok = picked === sentence.english;
    setKids(root, 
      h('p', { class: 'han read-zh' }, sentence.chinese),
      h('div', { class: 'choices' }, choices.map(c => {
        let cls = 'choice';
        if (picked) cls += c === sentence.english ? ' right' : c === picked ? ' wrong' : ' faded';
        return h('button', { class: cls, onclick: () => { if (!picked) { picked = c; haptic(c === sentence.english); render(); } } },
          h('span', { class: 'grow' }, c),
          picked && c === sentence.english ? Icons.check() : picked && c === picked ? Icons.cross() : null);
      })),
      picked ? [feedback(ok, null), h('div', { class: 'actions' }, explainButton(onExplain), primaryButton('Continue', () => onFinish(ok)))] : null);
  };
  render();
  return root;
}

// ---- Explain ----

class ExplainScreen {
  constructor(sentence) { this.sentence = sentence; this.title = 'Explanation'; this.closeLabel = 'Done'; this.sheet = true; }

  content() {
    const ex = Explainer.explain(this.sentence);
    const noted = ex.parts.filter(p => p.note);
    return h('div', { class: 'stack' },
      h('div', null, h('p', { class: 'han read-zh left' }, this.sentence.chinese), h('p', { class: 'muted' }, this.sentence.english)),
      section('Word by word',
        h('div', { class: 'word-cards' }, ex.parts.map(p => h('div', { class: `word-card role-${p.role}` },
          h('span', { class: 'rlabel' }, ROLE_TITLES[p.role]),
          h('span', { class: 'han wc-zh' }, p.zh),
          h('span', { class: 'pinyin small' }, p.pinyin),
          h('span', { class: 'muted tiny clamp2' }, p.meaning)))),
        h('p', { class: 'muted small strong' }, ex.structure)),
      noted.length ? section('Why each word is there', h('div', { class: 'why' }, noted.map(p => h('div', { class: `why-row role-${p.role}` },
        h('span', { class: 'han why-zh' }, p.zh),
        h('div', { class: 'grow' }, h('div', { class: 'rlabel strong' }, `${ROLE_TITLES[p.role]} · ${p.meaning}`), h('p', null, p.note)))))) : null,
      ex.grammar.length ? section('Grammar in this sentence', ex.grammar.map(g => h('details', { class: 'card grammar-sum' },
        h('summary', null, h('span', { class: 'strong' }, g.title), h('span', { class: 'muted small' }, `HSK ${g.level} · ${g.pattern}`)),
        h('p', null, g.explanation),
        g.note ? h('p', { class: 'note' }, Icons.warn(), g.note) : null))) : null);
  }
}

// ---- Grammar ----

function grammarDot(status) { return h('span', { class: `gdot ${status}`, 'aria-label': STATUS_TITLES[status] }); }

function grammarRow(point) {
  return h('button', { class: 'row grammar-row', onclick: () => App.push(new GrammarPointScreen(point)) },
    grammarDot(Grammar.status(point)),
    h('span', { class: 'grow' }, h('span', { class: 'g-title' }, point.title), h('span', { class: 'muted small clamp1' }, point.pattern)),
    Icons.chevron());
}

class GrammarHome {
  constructor() { this.title = 'Grammar'; }
  content() {
    const due = Grammar.due();
    return h('div', { class: 'stack' },
      due.length ? section('Due for review', h('div', { class: 'card list' }, due.map(grammarRow))) : null,
      section(null, h('div', { class: 'card list' }, Grammar.levels.map(level => {
        const total = Grammar.byLevel[level]?.length ?? 0;
        const learned = Grammar.learnedCount(level), practised = Grammar.practisedCount(level);
        return h('button', { class: 'row level-card', onclick: () => App.push(new GrammarLevelScreen(level)) },
          h('span', { class: 'grow' },
            h('span', { class: 'level-line' }, h('span', { class: 'strong' }, `HSK ${level}`), h('span', { class: 'muted small num' }, `${learned} of ${total} learned`)),
            h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * learned) / Math.max(total, 1)}%` } })),
            practised > learned ? h('span', { class: 'muted tiny' }, `${practised - learned} more in progress`) : null),
          Icons.chevron());
      })), h('p', { class: 'footnote' }, 'Each point has an explanation, examples and practice. Score 80% or more in practice to move a point towards learned; it comes back for review later.')));
  }
}

class GrammarLevelScreen {
  constructor(level) { this.level = level; this.title = `HSK ${level} grammar`; }
  content() {
    return h('div', { class: 'stack' },
      h('div', { class: 'card list' }, (Grammar.byLevel[this.level] ?? []).map(grammarRow)),
      h('div', { class: 'legend' }, ['learning', 'known', 'mastered'].map(st => h('span', null, grammarDot(st), STATUS_TITLES[st]))));
  }
}

class GrammarPointScreen {
  constructor(point) { this.point = point; this.title = point.title; }

  content() {
    const p = this.point;
    const status = Grammar.status(p);
    const prog = Grammar.items[p.id];
    let review = null;
    if (prog && prog.box > 0) {
      if (prog.due <= Date.now()) review = 'Due for review';
      else { const days = Math.ceil((prog.due - Date.now()) / DAY); review = days <= 1 ? 'Review tomorrow' : `Review in ${days} days`; }
    }
    const unknown = p.examples.some(ex => hanziIn(ex.zh).some(c => Progress.status(c) === 'new'));
    return h('div', { class: 'stack' },
      h('div', { class: 'meta-row left' }, grammarDot(status), [`HSK ${p.level}`, STATUS_TITLES[status], review].filter(Boolean).join(' · ')),
      h('div', { class: 'pattern', 'aria-label': `Pattern: ${p.pattern}` }, p.pattern),
      h('p', null, p.explanation),
      p.note ? h('p', { class: 'note card' }, Icons.warn(), p.note) : null,
      section('Examples', p.examples.map(ex => this.example(ex)),
        unknown ? h('p', { class: 'footnote' }, 'Characters with a dotted line are ones you haven’t learned yet. Tap any character to open it.') : null),
      primaryButton(HanziData.strokesLoaded ? 'Practise this point' : 'Loading strokes…', () => this.practise(), !HanziData.strokesLoaded),
      h('p', { class: 'footnote center' }, p.practice
        ? 'Practice uses new sentences made from characters you know, or the examples above if you don’t know enough yet.'
        : 'Practice uses the examples above.'));
  }

  example(ex) {
    const focus = this.point.focus;
    return h('div', { class: 'card example' },
      h('div', { class: 'ex-zh' }, Array.from(ex.zh).map(c => {
        const hz = HanziData.hanzi(c);
        const cls = `han ex-char${focus.includes(c) ? ' focus' : ''}${hz && Progress.status(c) === 'new' ? ' unknown' : ''}`;
        return hz ? h('button', { class: cls, onclick: () => App.push(new CharacterDetail(hz)) }, c) : h('span', { class: cls }, c);
      })),
      h('p', { class: 'pinyin' }, ex.py),
      h('div', { class: 'ex-foot' }, h('span', { class: 'muted grow' }, ex.en),
        h('button', { class: 'link-btn', onclick: () => App.present(new ExplainScreen(new Sentence(ex.zh, ex.en, [], new Set([this.point.id])))) }, Icons.explain(), 'Explain')));
  }

  practise() {
    const p = this.point;
    const others = (Grammar.byLevel[p.level] ?? []).filter(x => x.id !== p.id).flatMap(x => x.examples.map(e => e.en));
    const result = Sentences.grammarTasks(p, new TaskMix(Settings.sentenceTaskMix), Sentences.generator(), others, c => !!HanziData.strokeData(c));
    if (!result.tasks.length) return;
    App.present(new SentenceSession(result.tasks, {
      title: 'Grammar practice', countsAsSeen: result.generated,
      onFinish: results => Grammar.record(p, results.filter(Boolean).length, results.length),
    }));
  }
}

// ---- Settings ----

class SettingsScreen {
  constructor() { this.title = 'Settings'; this.closeLabel = 'Done'; this.sheet = true; this.confirming = false; this.restoring = false; }

  set(key, value) { Settings[key] = value; saveSettings(); this.refresh(); }

  content() {
    return h('div', { class: 'stack' },
      section('Writing', h('div', { class: 'card list' },
        h('div', { class: 'row col' }, h('span', null, 'Stroke checking'),
          segmented([[0.75, 'Strict'], [1.0, 'Normal'], [1.35, 'Lenient']], Settings.leniency, v => this.set('leniency', v), 'Stroke checking')),
        toggle('Show 米 guide grid', Settings.showGrid, v => this.set('showGrid', v), 'set-grid'),
        toggle('Vibrate on result', Settings.haptics, v => this.set('haptics', v), 'set-haptics')),
        h('p', { class: 'footnote' }, 'Your strokes are checked when you tap Next. Strict needs accurate position and shape; Lenient accepts rougher strokes. Stroke order and direction are always checked.')),
      section('Stroke order animation', h('div', { class: 'card list' }, h('div', { class: 'row col' },
        segmented([[0.6, 'Slow'], [1.0, 'Normal'], [1.7, 'Fast']], Settings.animationSpeed, v => this.set('animationSpeed', v), 'Animation speed')))),
      section('Sessions', h('div', { class: 'card list' },
        stepper(Settings.sessionSize, 5, 100, 5, `Up to ${Settings.sessionSize} reviews per session`, v => this.set('sessionSize', v)),
        stepper(Settings.sentencesPerSession, 5, 30, 5, `${Settings.sentencesPerSession} sentence tasks per session`, v => this.set('sentencesPerSession', v)))),
      this.backupSection(),
      section(null, h('div', { class: 'card list' }, this.confirming
        ? h('div', { class: 'row col' },
          h('p', { class: 'strong' }, 'Reset all progress?'),
          h('p', { class: 'muted small' }, 'Review history for every character and grammar point, and the list of sentences you’ve seen, will be deleted from this browser. This can’t be undone.'),
          h('div', { class: 'actions' }, button('Cancel', () => { this.confirming = false; this.refresh(); }),
            button('Reset', () => { Progress.resetAll(); Sentences.resetSeen(); Grammar.resetAll(); this.confirming = false; this.refresh(); toast('Progress reset'); }, false, 'danger')))
        : h('button', { class: 'row danger-text', onclick: () => { this.confirming = true; this.refresh(); } }, 'Reset all progress')),
        h('p', { class: 'footnote' }, `${Object.keys(Progress.items).length} characters practised and ${Sentences.seenCount} sentences seen.`)),
      section('About', h('div', { class: 'card' },
        h('p', null, `${HanziData.all.length} characters (HSK 1–6), ${Grammar.all.length} grammar points.`),
        h('p', { class: 'muted small' }, 'Stroke data and definitions from the Make Me a Hanzi project (Arphic Public License and LGPL). HSK word lists from complete-hsk-vocabulary (MIT). Sentences are made on your device; nothing is sent anywhere.'))));
  }

  backupSection() {
    const box = h('textarea', { class: 'backup', id: 'backup-text', rows: 4, placeholder: 'Paste a backup code here', 'aria-label': 'Backup code' });
    return section('Your progress', h('div', { class: 'card list' },
      h('p', { class: 'row muted small' }, 'Progress is saved in this browser only. Copy a backup code to move it to another phone or browser.'),
      h('button', { class: 'row link-row', onclick: () => this.copyBackup() }, 'Copy backup code'),
      this.shownCode ? h('div', { class: 'row col' }, h('p', { class: 'small' }, 'Copy this code and keep it somewhere safe:'),
        h('textarea', { class: 'backup', id: 'backup-code', rows: 4, readonly: true, onfocus: e => e.target.select() }, this.shownCode)) : null,
      this.restoring
        ? h('div', { class: 'row col' }, box, h('div', { class: 'actions' },
          button('Cancel', () => { this.restoring = false; this.refresh(); }),
          primaryButton('Restore', () => this.restore(box.value))))
        : h('button', { class: 'row link-row', onclick: () => { this.restoring = true; this.refresh(); } }, 'Restore from a backup code…')));
  }

  copyBackup() {
    const code = JSON.stringify({ v: 1, progress: Progress.items, grammar: Grammar.items, seen: Sentences.saved, settings: Settings });
    const show = () => { this.shownCode = code; this.restoring = false; this.refresh(); document.getElementById('backup-code')?.select(); };
    try { navigator.clipboard.writeText(code).then(() => toast('Backup code copied'), show); } catch { show(); }
  }

  restore(text) {
    try {
      const d = JSON.parse(text.trim());
      if (!d || d.v !== 1) throw new Error('bad');
      Progress.items = d.progress ?? {}; Storage.set('progress', Progress.items);
      Grammar.items = d.grammar ?? {}; Storage.set('grammar', Grammar.items);
      Sentences.saved = d.seen ?? { count: 0, keys: [] }; Sentences._keys = null; Storage.set('seen', Sentences.saved);
      Object.assign(Settings, d.settings ?? {}); saveSettings();
      this.restoring = false; this.refresh(); toast('Progress restored');
    } catch {
      toast('That code didn’t work. Copy the whole code and try again.');
    }
  }
}

// ---- Start ----

async function boot() {
  const root = document.getElementById('app');
  setKids(root, h('div', { class: 'splash' }, h('span', { class: 'han splash-mark' }, '写'), loading('Loading characters…')));
  try {
    await Promise.all([HanziData.load(''), Grammar.load('')]);
  } catch (e) {
    setKids(root, h('div', { class: 'splash' }, h('p', null, 'The character list could not be loaded. Check your connection and reload the page.')));
    return;
  }
  App.init(root);
  HanziData.loadStrokes('').then(() => App.strokesReady()).catch(() => toast('Stroke data could not be loaded. Reload to try again.'));
  if ('serviceWorker' in navigator && window.HANZI_STANDALONE) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
  }
}

boot();
