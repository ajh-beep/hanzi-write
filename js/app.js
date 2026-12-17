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
  tab: 'today',
  stacks: null,
  modals: [],

  init(root) {
    this.stacks = {
      today: [new TodayHome()], words: [new WordsHome()],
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
    const tabs = [['today', '今', 'Today'], ['words', '词', 'Words'], ['sentences', '句', 'Sentences'], ['grammar', '法', 'Grammar']];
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
  /// The character list opens from the 字 button at the top right of each tab, keeping its search and level.
  openCharacters() { this.push(this.characters ??= new CharactersScreen()); },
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
  if (screen.onPull) pullToRefresh(body, () => screen.onPull());
  // Writing screens fill the height so the board shrinks to keep its buttons on screen.
  const inner = h('div', { class: screen.fill ? 'content fill' : 'content' });
  body.append(inner);
  const fill = () => {
    title.textContent = screen.title;
    setKids(rightBox, screen.right?.() ?? (lead === 'settings'
      ? h('button', { class: 'icon-btn han-btn', 'aria-label': 'Characters', onclick: () => App.openCharacters() }, '字') : ''));
    setKids(inner, screen.content());
  };
  screen.refresh = () => { const y = body.scrollTop; fill(); body.scrollTop = y; };
  screen.saveScroll = () => { screen._scroll = body.scrollTop; };
  screen.restoreScroll = () => { body.scrollTop = screen._scroll ?? 0; };
  fill();
  return h('div', { class: 'screen' }, header, body);
}

/// Pull down from the top of `el` to run `action`, with a spinner that follows the finger.
function pullToRefresh(el, action) {
  const spin = h('span', { class: 'pull-spin' });
  const mark = h('div', { class: 'pull', 'aria-hidden': 'true' }, spin);
  el.prepend(mark);
  const limit = 64;
  let y0 = null, dy = 0;
  const set = d => { mark.style.height = `${d}px`; mark.style.opacity = String(Math.min(1, d / limit)); spin.style.transform = `rotate(${d * 5}deg)`; };
  el.addEventListener('touchstart', e => {
    y0 = el.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    dy = 0;
    mark.classList.remove('settle');
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, (e.touches[0].clientY - y0) * 0.5);
    if (el.scrollTop > 0) { y0 = null; set(0); return; }
    set(Math.min(dy, limit * 1.3));
    mark.classList.toggle('ready', dy >= limit);
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    mark.classList.add('settle');
    if (dy < limit) { set(0); return; }
    set(44);
    spin.classList.add('spinning');
    setTimeout(() => { action(); spin.classList.remove('spinning'); mark.classList.remove('ready'); set(0); }, 450);
  });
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
    return h('div', null, h('div', { class: 'search-wrap' }, Icons.search(), input), this.reviewCard(), results);
  }

  /// Reviews the characters the memory model says are due (in the chosen level), the ones you're
  /// most likely to have forgotten first. With nothing due, it practises the weakest ten.
  reviewCard() {
    const now = Date.now(), level = this.level || null;
    const recallNow = p => (p.s ? Memory.recall(Math.max(0, (now - (p.lastReview ?? now)) / DAY), p.s) : p.due <= now ? 0.5 : 0.95);
    const learned = Object.entries(Progress.items)
      .filter(([c, p]) => p.box > 0 && (!level || HanziData.hanzi(c)?.l === level))
      .map(([c, p]) => ({ c, due: p.due <= now, r: recallNow(p) }))
      .sort((a, b) => a.r - b.r);
    const due = learned.filter(x => x.due);
    const picks = (due.length ? due.slice(0, 20) : learned.slice(0, 10)).map(x => x.c);
    const title = due.length ? `Review ${due.length} due character${due.length === 1 ? '' : 's'}` : 'Review';
    const sub = due.length ? null
      : h('span', { class: 'muted small' }, learned.length ? `Nothing due · Practise the ${Math.min(10, learned.length)} weakest` : 'Learn some characters first');
    return h('div', { class: 'card list review-card' },
      h('button', { class: 'row', disabled: !picks.length, onclick: () => App.present(new ReviewSession('Review', picks.map(c => ({ c, mode: 'recall', graded: true })))) },
        h('span', { class: 'grow' }, h('span', { class: 'strong block' }, title), sub), Icons.play()));
  }

  fillResults(box) {
    const level = this.level || null;
    if (!this.query.trim()) {
      const levels = level ? [level] : HanziData.levels;
      setKids(box, ...levels.map(l => {
        const chars = HanziData.byLevel[l] ?? [];   // most common first (the data's order)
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
    return h('button', { class: 'cell', onclick: () => App.push(new CharacterDetail(c)), 'aria-label': `${c.c}, ${c.p}, ${cap(shortDefinition(c))}` },
      h('span', { class: 'cell-char han' }, c.c), h('span', { class: 'cell-py' }, primaryPinyin(c)),
      statusDot(Progress.status(c.c), Progress.isDue(c.c)));
  }
}

class CharacterDetail {
  /// `sheet`: opened over a practice session, so it closes with Done and leaves out the Write section.
  constructor(hz, { sheet = false } = {}) { this.hz = hz; this.title = hz.c; this.sheet = sheet; this.needsStrokes = true; if (sheet) this.closeLabel = 'Done'; }

  content() {
    const hz = this.hz;
    const data = HanziData.strokesLoaded ? HanziData.strokeData(hz.c) : null;
    const p = Progress.get(hz.c);
    const chips = [`HSK ${hz.l}`, `${hz.n} strokes`, hz.r ? `Radical ${hz.r}` : null, STATUS_TITLES[Progress.status(hz.c)]].filter(Boolean);
    const usage = usageLine(hz);
    return h('div', { class: 'stack' },
      h('div', { class: 'order-wrap' }, data ? StrokeOrderView(data) : loading(HanziData.strokesLoaded ? 'No stroke data for this character' : 'Loading strokes…')),
      h('div', null, h('div', { class: 'py-line' }, h('p', { class: 'pinyin big' }, hz.p), speakButton(hz.c)), h('p', null, cap(hz.d) || 'No definition')),
      h('div', { class: 'chips' }, chips.map(c => h('span', { class: 'chip' }, c))),
      usage ? h('div', { class: 'card usage-card' }, usage) : null,
      this.radicals(data),
      this.sheet ? null : section('Write', h('div', { class: 'modes' }, Object.entries(MODES).map(([id, m]) =>
        h('button', { class: `mode-btn ${id}`, disabled: !data, onclick: () => App.push(new PracticeScreen(hz, id)) },
          h('span', { class: 'mode-title' }, m.title), h('span', { class: 'mode-sub' }, m.explanation))))),
      p && p.practiceCount > 0 ? section('Your progress', h('div', { class: 'card' },
        h('p', null, `Practised ${p.practiceCount}× · recalled perfectly ${p.perfectCount}×`),
        p.box > 0 ? h('p', { class: p.due <= Date.now() ? 'accent' : 'muted' }, p.due <= Date.now() ? 'Due for review now' : `Next review ${relativeTime(p.due)}`) : null)) : null,
      hz.w.length ? section('HSK words', h('div', { class: 'card words' }, hz.w.map(w => {
        const word = WordData.loaded ? WordData.word(w.w) : null;
        const open = () => (this.sheet ? App.present(new WordDetail(word, { sheet: true })) : App.push(new WordDetail(word)));
        return h('div', { class: 'word-row' },
          h(word ? 'button' : 'div', { class: 'word-link', onclick: word ? open : null },
            h('span', { class: 'han word' }, w.w),
            h('div', { class: 'grow' }, h('div', { class: 'pinyin' }, w.p), h('div', { class: 'muted small' }, cap(w.m))),
            h('span', { class: 'muted small nowrap' }, `HSK ${w.l}`)),
          speakButton(w.w));
      }))) : null);
  }

  /// The parts the character is built from: each one highlighted in the character, with its
  /// meaning and its job (main radical, gives the meaning, gives the sound). Parts that are
  /// characters themselves open their own page.
  radicals(data) {
    const hz = this.hz, comp = Components.of(hz.c);
    if (!comp) return Components.loaded || !this.hz.e ? null : section('Radicals', h('div', { class: 'card' }, h('p', null, hz.e)));
    // The hint explains how the parts combine; for sound-and-meaning characters it is only a
    // one-word gloss, which the Meaning/Sound tags already say better.
    const hint = comp.h && comp.t !== 'p' ? h('p', { class: 'radical-hint' }, cap(comp.h)) : null;
    const rows = (comp.k ?? []).map((part, i) => {
      const [py, meaning] = Components.parts[part] ?? ['', ''];
      const tags = [part === hz.r ? 'Main radical' : null, part === comp.s ? 'Meaning' : null, part === comp.f ? 'Sound' : null].filter(Boolean);
      const target = part !== hz.c ? HanziData.hanzi(part) : null;
      const open = () => (this.sheet ? App.present(new CharacterDetail(target, { sheet: true })) : App.push(new CharacterDetail(target)));
      const mini = data && comp.m?.length === data.paths.length
        ? s('svg', { viewBox: '0 0 1024 1024', class: 'radical-mini', 'aria-hidden': 'true' },
          data.paths.map((p, k) => glyphPath(p, comp.m[k] === i ? 'accent-fill' : 'radical-rest')))
        : null;
      return h(target ? 'button' : 'div', { class: 'radical-row', onclick: target ? open : null },
        mini,
        h('span', { class: 'han radical-part' }, part),
        h('div', { class: 'grow' },
          h('div', { class: 'radical-meaning' }, cap(meaning) || '—'),
          h('div', { class: 'muted small' }, [py, ...tags].filter(Boolean).join(' · '))),
        target ? Icons.chevron() : null);
    });
    if (!hint && !rows.length) return null;
    return section('Radicals', h('div', { class: 'card radicals' }, hint, rows));
  }
}

/// iPhone Safari clears a website's saved data after 7 days without a visit, unless the site is on
/// the Home Screen. Shown once on the GitHub Pages copy in iPhone/iPad Safari, until dismissed.
function homeScreenTip(onDismiss) {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!window.HANZI_STANDALONE || !ios || installed || Storage.get('homeTipDone', false)) return null;
  const hasProgress = Object.keys(Progress.items).length > 0 || Object.keys(WordProgress.items).length > 0;
  const done = () => { Storage.set('homeTipDone', true); onDismiss(); };
  return h('div', { class: 'card notice home-tip' },
    h('h3', null, 'Add Hanzi Write to your Home Screen'),
    h('p', { class: 'muted' }, 'Safari deletes a website’s saved progress if it goes a week without a visit. On the Home Screen it’s kept. Tap Share, then Add to Home Screen.'),
    hasProgress ? h('p', { class: 'muted' }, 'The Home Screen app starts with its own empty progress, so copy a backup code first and restore it there.') : null,
    h('div', { class: 'actions' },
      hasProgress ? button('Back up', () => App.present(new SettingsScreen())) : null,
      button('Got it', done)));
}

function timeAgo(ts) {
  const days = Math.floor((Date.now() - ts) / DAY);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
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

/// The first two senses of a definition, without notes in brackets: "I, me, my; our, us" → "I; me".
const twoSenses = d => cap(d.replace(/\s*\([^)]*\)/g, '').split(/[;,]/).map(x => x.trim()).filter(Boolean).slice(0, 2).join('; '));

/// How the character is most often met: the character itself when it's a word on its own,
/// otherwise the most common HSK word that contains it.
function usageLine(hz) {
  let word = hz.c, meaning = hz.d;
  if (hz.u !== 'w') {
    const top = WordData.loaded ? WordData.all.find(w => w.chars.includes(hz.c)) : hz.w?.[0];
    if (!top) return null;
    word = top.w; meaning = top.m;
  }
  if (!meaning) return null;
  return h('div', { class: 'usage' }, h('span', { class: 'han' }, word), h('span', { class: 'usage-dot' }, '·'), twoSenses(meaning));
}

/// The character, its pinyin and meaning above the board. With `linked`, tapping it opens the
/// character's page over the session. Opening it while writing from memory, before checking,
/// shows the answer, so that attempt (`session`) counts as a miss.
function characterPrompt(hz, showCharacter, linked = false, session = null) {
  const kids = [
    h('div', { class: 'prompt-line' },
      showCharacter ? h('span', { class: 'prompt-char han' }, hz.c) : null,
      h('span', { class: 'prompt-py' }, hz.p)),
    h('div', { class: 'prompt-meaning clamp2' }, cap(shortDefinition(hz)) || '—'),
    showCharacter ? usageLine(hz) : null];
  if (linked) {
    const open = () => {
      if (!showCharacter && session && !session.isChecked) session.peeked = true;
      App.present(new CharacterDetail(hz, { sheet: true }));
    };
    return h('button', { class: 'prompt prompt-link', 'aria-label': showCharacter ? `Open the page for ${hz.c}` : 'Look up this character', onclick: open },
      kids, Icons.chevron());
  }
  return h('div', { class: 'prompt' }, kids);
}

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
  const fill = () => {
    if (session.isChecked) { setKids(below, result(session)); return; }
    setKids(below, 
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
    h('p', { class: 'muted' }, session.summary + (hints ? ` · ${hints} hint${hints === 1 ? '' : 's'}` : '') + (session.peeked ? ' · Looked it up' : '')),
    h('div', { class: 'actions' }, actions));
}

class StrokeOrderSheet {
  constructor(hz) { this.hz = hz; this.title = 'Stroke order'; this.closeLabel = 'Done'; this.sheet = true; }
  content() {
    const data = HanziData.strokeData(this.hz.c);
    return h('div', { class: 'stack center' }, h('div', { class: 'order-wrap' }, StrokeOrderView(data)),
      h('p', { class: 'muted' }, `${this.hz.p} · ${cap(shortDefinition(this.hz))}`));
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

// ---- More practice (opened from Today) ----

/// Extra practice outside Today's plan: anything due since the plan was made, and level drills.
class PracticeHome {
  constructor() { this.title = 'More practice'; }

  content() {
    const ready = HanziData.strokesLoaded;
    const chars = Progress.leeches(), words = WordProgress.leeches();
    return h('div', { class: 'stack' },
      mixedReviewButton(ready),
      chars.length || words.length ? section('Trouble spots', h('div', { class: 'card list' },
        chars.length ? h('button', { class: 'row', disabled: !ready, onclick: () => startTroubleChars(chars) },
          h('span', { class: 'grow' }, h('span', { class: 'strong block' }, `${chars.length} character${chars.length === 1 ? '' : 's'} you keep missing`),
            h('span', { class: 'han muted' }, chars.slice(0, 10).join(' '))), Icons.play()) : null,
        words.length ? h('button', { class: 'row', onclick: () => startReview('Trouble spots', words.map(w => WordData.word(w)).filter(Boolean)) },
          h('span', { class: 'grow' }, h('span', { class: 'strong block' }, `${words.length} word${words.length === 1 ? '' : 's'} you keep missing`),
            h('span', { class: 'han muted' }, words.slice(0, 6).join(' '))), Icons.play()) : null)) : null,
      section('Reading', h('div', { class: 'card list' },
        h('button', { class: 'row', onclick: () => this.startReading() },
          h('span', { class: 'grow' }, h('span', { class: 'strong block' }, 'Short reading'), h('span', { class: 'muted small' }, 'A passage in words you know')), Icons.play()))),
      section('Quick drill', h('div', { class: 'card list' }, HanziData.levels.map(l => {
        const chars = HanziData.byLevel[l] ?? [];
        const n = chars.filter(c => Progress.status(c.c) !== 'new').length;
        return h('button', { class: 'row level-row', disabled: !ready, onclick: () => this.startDrill(l) },
          h('span', { class: 'level-name' }, `HSK ${l}`),
          h('span', { class: 'bar' }, h('span', { style: { width: `${(100 * n) / Math.max(chars.length, 1)}%` } })),
          h('span', { class: 'num muted small' }, `${n}/${chars.length}`), Icons.play());
      }))));
  }

  startReading() {
    const reading = Readings.make(Sentences.generator());
    if (!reading) { toast('Not enough new sentences for a passage yet. Learn a few more characters first.'); return; }
    App.present(new ReadingSession(reading));
  }

  startDrill(level) {
    const picks = shuffle(HanziData.byLevel[level] ?? []).slice(0, 10);
    const items = picks.map(hz => (Progress.status(hz.c) === 'new' ? { c: hz.c, mode: 'guided', graded: false } : { c: hz.c, mode: 'recall', graded: true }));
    if (items.length) App.present(new ReviewSession(`HSK ${level} drill`, items));
  }
}

/// Characters you keep forgetting: trace each one first, then write them all from memory.
function startTroubleChars(chars) {
  const list = chars.slice(0, 8);
  App.present(new ReviewSession('Trouble spots', list.map(c => ({ c, mode: 'trace', graded: false, label: 'Trace it first' }))
    .concat(shuffle(list).map(c => ({ c, mode: 'recall', graded: true })))));
}

/// On Today once everything's done: practise the items you keep missing, if there are any.
function troubleButton() {
  const chars = Progress.leeches(), words = WordProgress.leeches();
  const n = chars.length + words.length;
  if (!n) return null;
  return button(`Trouble spots (${n})`, () => {
    if (chars.length) startTroubleChars(chars);
    else startReview('Trouble spots', words.map(w => WordData.word(w)).filter(Boolean));
  });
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

  /// `stage` is null for the item's own attempt. Retry runs 'trace' (walk through the numbered
  /// strokes) and then 'recall' (the same character on a blank board). Retries aren't graded.
  make(stage = null) {
    const item = this.item;
    const hz = item && HanziData.hanzi(item.c);
    const data = hz && HanziData.strokeData(item.c);
    this.session = data ? new WritingSession(hz, data, stage ?? item.mode, Settings.leniency) : null;
    this.retryStage = stage;
    this.isRetry = stage !== null;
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
      h('div', { class: 'meta-row' }, h('span', null, this.retryStage === 'trace' ? 'Learn the strokes: trace it'
          : this.retryStage === 'recall' ? 'Now write it from memory'
            : item.label ?? (item.mode === 'recall' ? 'Write from memory' : item.mode === 'trace' ? 'New character: trace it' : 'New character: follow the start points')),
        h('span', { class: 'num' }, `${this.index + 1} / ${this.queue.length}`)),
      characterPrompt(hz, (this.session?.mode ?? item.mode) !== 'recall' || s?.isChecked, true, this.session),
      this.session ? writingArea(this.session, {
        onWatch: () => App.present(new StrokeOrderSheet(hz)),
        onChecked: done => {
          this.finishCurrent();
          // A clean walkthrough goes straight to the blank board for the same character.
          if (this.retryStage === 'trace' && done.allCorrect) this.make('recall');
          this.refresh();
        },
        result: () => resultCard(this.session, this.retryStage === 'trace'
          ? [button('Trace again', () => { this.make('trace'); this.refresh(); }),
            primaryButton('Now from memory', () => { this.make('recall'); this.refresh(); })]
          : [button('Retry', () => { this.make('trace'); this.refresh(); }),
            primaryButton(this.index + 1 < this.queue.length ? 'Continue' : 'Finish', () => { this.index++; this.make(); this.refresh(); })]),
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

// ---- Streak and history ----

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ACTIVITY_NAMES = { chars: ['character', 'characters'], words: ['word', 'words'], grammar: ['grammar point', 'grammar points'], sentences: ['sentence', 'sentences'], listening: ['listening task', 'listening tasks'], reading: ['reading', 'readings'] };

function activityLine(day) {
  const d = StudyLog.items[day] ?? {};
  return StudyLog.kinds.filter(k => d[k]).map(k => `${d[k]} ${ACTIVITY_NAMES[k][d[k] === 1 ? 0 : 1]}`).join(' · ');
}

class HistoryScreen {
  constructor() { this.title = 'History'; }

  content() {
    const now = Date.now();
    return h('div', { class: 'stack' },
      tiles([[StudyLog.streak(), 'Day streak', 'amber'], [StudyLog.best(), 'Best streak', 'accent'], [StudyLog.daysStudied(), 'Days studied', 'jade']]),
      section('Last 16 weeks', this.calendar(now)),
      section('Last 7 days', h('div', { class: 'card list' }, [0, 1, 2, 3, 4, 5, 6].map(i => {
        const t = addDays(now, -i), day = dayKey(t), dt = new Date(t);
        const name = i === 0 ? 'Today' : i === 1 ? 'Yesterday' : `${WEEKDAYS[dt.getDay()]} ${dt.getDate()} ${MONTHS[dt.getMonth()]}`;
        const line = activityLine(day);
        return h('div', { class: 'row day-row' }, h('span', { class: 'day-name' }, name), h('span', { class: `grow small ${line ? '' : 'muted'}` }, line || 'No practice'));
      }))));
  }

  /// Weeks run left to right, Monday at the top; darker squares mean more practice that day.
  calendar(now) {
    const weeks = 16;
    const today = new Date(now);
    const monday = addDays(now, -((today.getDay() + 6) % 7));
    const start = addDays(monday, -7 * (weeks - 1));
    const level = n => (n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 60 ? 3 : 4);
    const cols = [], months = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const first = new Date(addDays(start, 7 * w));
      months.push(h('span', { class: 'cal-month' }, first.getMonth() !== lastMonth ? MONTHS[first.getMonth()] : ''));
      lastMonth = first.getMonth();
      const cells = [];
      for (let d = 0; d < 7; d++) {
        const t = addDays(start, 7 * w + d), day = dayKey(t), n = StudyLog.total(day);
        const future = t > now && day !== dayKey(now);
        const dt = new Date(t);
        cells.push(h('span', {
          class: `cal-day l${level(n)}${day === dayKey(now) ? ' today' : ''}${future ? ' future' : ''}`,
          title: `${WEEKDAYS[dt.getDay()]} ${dt.getDate()} ${MONTHS[dt.getMonth()]}: ${n ? activityLine(day) : 'no practice'}`,
          'aria-label': `${dt.getDate()} ${MONTHS[dt.getMonth()]}: ${n ? activityLine(day) : 'no practice'}`,
        }));
      }
      cols.push(h('div', { class: 'cal-week' }, cells));
    }
    return h('div', { class: 'card calendar' },
      h('div', { class: 'cal-months' }, months),
      h('div', { class: 'cal-grid' }, h('div', { class: 'cal-week cal-labels' }, ['M', '', 'W', '', 'F', '', ''].map(l => h('span', { class: 'cal-label' }, l))), cols),
      h('div', { class: 'cal-legend muted tiny' }, 'Less', [0, 1, 2, 3, 4].map(l => h('span', { class: `cal-day l${l}` })), 'More'));
  }
}

// ---- Mixed review: due characters, words and grammar in one session ----

/// What's due for review by `now`.
function mixedDue(now = Date.now()) {
  const chars = Progress.dueCharacters(now).filter(c => HanziData.hanzi(c));
  const words = WordData.loaded ? Words.due(null, now) : [];
  const grammar = Grammar.due(now);
  return { chars, words, grammar };
}

function mixedReviewButton(ready) {
  const { chars, words, grammar } = mixedDue();
  const total = chars.length + words.length + grammar.length;
  if (!ready) return primaryButton('Loading…', null, true);
  if (!total) return button('Mixed review: nothing due', null, true, 'wide');
  const parts = [[chars.length, 'character', 'characters'], [words.length, 'word', 'words'], [grammar.length, 'grammar point', 'grammar points']]
    .filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return h('button', { class: 'btn two-line wide', onclick: () => App.present(new MixedReview()) },
    h('span', null, `Mixed review: ${total} due`), h('span', { class: 'sub' }, parts.join(' · ')));
}

class MixedReview {
  /// Up to one session's worth of reviews: at most 3 grammar points, then characters and words
  /// in turn. They run in small alternating parts: 4 characters, 3 words, 1 grammar point…
  constructor(dueBy = Date.now()) {
    Object.assign(this, { title: 'Mixed review', fill: true, needsStrokes: true, i: 0, sub: null, chars: [], words: [], grammar: [] });
    const due = mixedDue(dueBy);
    const grammar = due.grammar.slice(0, 3);
    const chars = [], words = [];
    let room = Math.max(Settings.sessionSize - grammar.length, 2);
    while (room > 0 && (chars.length < due.chars.length || words.length < due.words.length)) {
      if (chars.length < due.chars.length) { chars.push(due.chars[chars.length]); room--; }
      if (room > 0 && words.length < due.words.length) { words.push(due.words[words.length]); room--; }
    }
    const parts = { chars: [], words: [], grammar: [] };
    for (let k = 0; k < chars.length; k += 4) parts.chars.push({ kind: 'chars', items: chars.slice(k, k + 4) });
    for (let k = 0; k < words.length; k += 3) parts.words.push({ kind: 'words', items: words.slice(k, k + 3) });
    for (const p of grammar) {
      const tasks = this.grammarTasks(p);
      if (tasks.length) parts.grammar.push({ kind: 'grammar', point: p, tasks });
    }
    this.parts = [];
    while (parts.chars.length || parts.words.length || parts.grammar.length) {
      for (const k of ['chars', 'words', 'grammar']) if (parts[k].length) this.parts.push(parts[k].shift());
    }
    this.start();
  }

  grammarTasks(p) { return GrammarDrills.make(p, 4, Sentences.generator()); }

  start() {
    const part = this.parts[this.i];
    if (!part) { this.sub = null; return; }
    if (part.kind === 'chars') this.sub = new ReviewSession('Review', part.items.map(c => ({ c, mode: 'recall', graded: true })));
    else if (part.kind === 'words') this.sub = new WordSession('Review words', { review: part.items });
    else {
      const p = part.point;
      this.sub = new GrammarSession(p, part.tasks, {
        onFinish: results => { const n = results.filter(Boolean).length; Grammar.record(p, n, results.length); this.grammar.push({ p, n, of: results.length }); },
      });
    }
    this.sub.refresh = () => this.refresh();
  }

  /// [done, total] steps across every part; parts not started yet are estimated.
  progress() {
    let done = 0, total = 0;
    this.parts.forEach((part, k) => {
      const sub = k === this.i ? this.sub : null;
      const size = sub ? (part.kind === 'chars' ? sub.queue.length : part.kind === 'words' ? sub.steps.length : sub.tasks.length)
        : part.kind === 'chars' ? part.items.length : part.kind === 'words' ? part.items.length * 3 : part.tasks.length;
      total += size;
      if (k < this.i) done += size;
      else if (sub) done += sub.index;
    });
    return [done, total];
  }

  partDone() {
    const s = this.sub, kind = this.parts[this.i].kind;
    return kind === 'chars' ? !s.item : kind === 'words' ? !s.steps[s.index] : s.index >= s.tasks.length;
  }

  content() {
    while (this.sub && this.partDone()) {
      const kind = this.parts[this.i].kind;
      if (kind === 'chars') this.chars.push(...this.sub.results);
      if (kind === 'words') this.words.push(...this.sub.results);
      this.i++;
      this.start();
    }
    if (!this.sub) return this.summary();
    const [done, total] = this.progress();
    const part = this.parts[this.i];
    const label = part.kind === 'chars' ? 'Characters' : part.kind === 'words' ? 'Words' : `Grammar: ${part.point.title}`;
    return h('div', { class: 'stack tight mixed' },
      h('progress', { value: done, max: total }),
      h('div', { class: 'meta-row' }, h('span', { class: 'mixed-kind' }, label), h('span', { class: 'num' }, `${Math.min(done + 1, total)} / ${total}`)),
      h('div', { class: 'mixed-part' }, this.sub.content()));
  }

  summary() {
    const grade = list => list.map(r => h('span', { class: `han grade-bg-${r.grade}` }, r.c ?? r.w));
    return h('div', { class: 'summary' },
      h('div', { class: 'big-mark jade' }, Icons.check()),
      h('h2', null, 'Session complete'),
      tiles([[this.chars.length, 'Characters', 'accent'], [this.words.length, 'Words', 'amber'], [this.grammar.length, 'Grammar', 'jade']]),
      this.chars.length ? h('div', { class: 'result-chars' }, grade(this.chars)) : null,
      this.words.length ? h('div', { class: 'result-chars words' }, grade(this.words)) : null,
      this.grammar.length ? h('div', { class: 'card list mixed-grammar' }, this.grammar.map(g =>
        h('div', { class: 'row' }, h('span', { class: 'grow' }, g.p.title), h('span', { class: `num ${g.n / g.of >= 0.8 ? 'jade' : 'muted'}` }, `${g.n} of ${g.of}`)))) : null,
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
      primaryButton(!ready ? 'Loading strokes…' : mix.enabled.length ? `Start ${per} tasks` : 'Turn on a task type in Settings', () => this.start(gen), !canStart || !ready || !mix.enabled.length),
      !canStart || this.message ? h('div', { class: 'card notice' },
        h('h3', null, Sentences.seenCount === 0 ? 'Not enough words yet' : 'No new sentences left'),
        h('p', { class: 'muted' }, this.message ?? 'Learn more characters on the Today tab. Each word you can read lets the app make more sentences.')) : null,
      suggestions.length ? section('Learn next for more sentences', h('div', { class: 'card list' }, suggestions.map(item => {
        const hz = HanziData.hanzi(item.character);
        if (!hz) return null;
        return h('button', { class: 'row suggest', onclick: () => App.push(new CharacterDetail(hz)) },
          h('span', { class: 'han suggest-char' }, hz.c),
          h('span', { class: 'grow' }, h('span', { class: 'pinyin' }, hz.p), h('span', { class: 'muted small clamp1' }, cap(shortDefinition(hz)))),
          h('span', { class: 'plus num' }, `+${item.count} word${item.count === 1 ? '' : 's'}`), Icons.chevron());
      }))) : null);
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
    Object.assign(this, { tasks, title, countsAsSeen, onFinish, index: 0, results: [], current: null, fill: true, reviewed: [] });
  }

  /// A right answer counts as a review for any due word from the Words tab in the sentence.
  creditWords(sentence) {
    for (const w of Sentences.learnedWordsIn(sentence)) {
      if (!WordProgress.isDue(w) || this.reviewed.includes(w)) continue;
      WordProgress.record(w, 'good', true);
      this.reviewed.push(w);
    }
  }

  /// Writing every character of a word you've learned counts as a review of that word, graded by
  /// its worst character. `grades`: sentence character index → grade.
  creditWritten(sentence, grades) {
    const hz = sentence.hanzi, text = hz.join('');
    const rank = { again: 0, good: 1, perfect: 2 };
    for (const w of Sentences.learnedWordsIn(sentence)) {
      if (this.reviewed.includes(w)) continue;
      const len = Array.from(w).length;
      for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + 1)) {
        const gs = [...Array(len).keys()].map(i => grades[at + i]);
        if (gs.some(g => !g)) continue;
        const grade = gs.reduce((a, b) => (rank[b] < rank[a] ? b : a));
        WordProgress.record(w, grade, true);
        this.reviewed.push(w);
        break;
      }
    }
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
    const done = (ok, grades = null) => {
      this.results.push(ok);
      StudyLog.log('sentences');
      if (grades) this.creditWritten(task.sentence, grades);
      if (ok) this.creditWords(task.sentence);
      this.index++;
      if (this.index >= this.tasks.length) this.onFinish?.(this.results);
      this.refresh();
    };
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
      this.reviewed.length ? [h('p', { class: 'muted' }, `Words reviewed`), h('div', { class: 'result-chars words' }, this.reviewed.map(w => h('span', { class: 'han grade-bg-good' }, w)))] : null,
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
function selectQuestion(sentence, targets, distractors, onFinish, onExplain, { onChecked = null } = {}) {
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
          primaryButton('Check', () => { checked = true; haptic(isCorrect()); onChecked?.(isCorrect()); render(); }, chosen.length < targets.length)]));
  };
  render();
  return root;
}

/// Write the target characters on the board, in order.
function writeQuestion(sentence, targets, onFinish, onExplain) {
  const hz = sentence.hanzi;
  let step = 0, session = null;
  const results = [], grades = {};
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
        onChecked: s => { results.push(s.allCorrect); grades[targets[step]] = s.grade; Progress.record(s.hanzi.c, s.grade, true); render(); },
        result: s => h('div', { class: 'stack tight center' },
          h('p', { class: s.allCorrect ? 'jade strong' : 'cinnabar strong' }, s.allCorrect ? 'Correct' : s.summary),
          h('div', { class: 'actions' }, isLast() ? explainButton(onExplain) : null,
            primaryButton(isLast() ? 'Continue' : 'Next character', () => {
              if (isLast()) onFinish(results.every(Boolean), grades); else { step++; make(); render(); }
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
          h('span', { class: 'muted tiny clamp2' }, cap(p.meaning))))),
        h('p', { class: 'muted small strong' }, ex.structure)),
      noted.length ? section('Why each word is there', h('div', { class: 'why' }, noted.map(p => h('div', { class: `why-row role-${p.role}` },
        h('span', { class: 'han why-zh' }, p.zh),
        h('div', { class: 'grow' }, h('div', { class: 'rlabel strong' }, `${ROLE_TITLES[p.role]} · ${cap(p.meaning)}`), h('p', null, p.note)))))) : null,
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
      }))));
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
  constructor(point) { this.point = point; this.title = point.title; Grammar.open(point); }

  content() {
    const p = this.point;
    const status = Grammar.status(p);
    const prog = Grammar.items[p.id];
    let review = null;
    if (prog && prog.box > 0) {
      if (prog.due <= Date.now()) review = 'Due for review';
      else { const days = Math.ceil((prog.due - Date.now()) / DAY); review = days <= 1 ? 'Review tomorrow' : `Review in ${days} days`; }
    }
    return h('div', { class: 'stack' },
      h('div', { class: 'meta-row left' }, grammarDot(status), [`HSK ${p.level}`, STATUS_TITLES[status], review].filter(Boolean).join(' · ')),
      h('div', { class: 'pattern', 'aria-label': `Pattern: ${p.pattern}` }, p.pattern),
      h('p', null, p.explanation),
      p.note ? h('p', { class: 'note card' }, Icons.warn(), p.note) : null,
      section('Examples', p.examples.map(ex => this.example(ex))),
      primaryButton('Practise this point', () => this.practise(), !p.drill));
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
    const tasks = GrammarDrills.make(p, 6, Sentences.generator());
    if (!tasks.length) {
      if (!p.drill) { toast('This point has no practice yet.'); return; }
      const knows = KnownWords.make();
      const need = p.drill.w.filter(w => !knows(w));
      toast(need.length ? `Learn ${need.join(' and ')} first to practise this point.` : 'Learn a few more words first to practise this point.');
      return;
    }
    App.present(new GrammarSession(p, tasks, { onFinish: results => Grammar.record(p, results.filter(Boolean).length, results.length) }));
  }
}

// ---- Settings ----

function levelChoices() { return HanziData.levels.map(l => [l, l === 1 ? 'HSK 1' : `HSK 1–${l}`]); }

class SettingsScreen {
  constructor() { this.title = 'Settings'; this.closeLabel = 'Done'; this.sheet = true; this.confirming = false; this.restoring = false; }

  set(key, value) { Settings[key] = value; saveSettings(); this.refresh(); }

  /// How often each kind of sentence task comes up; Off leaves it out.
  taskMixSection() {
    const mix = new TaskMix(Settings.sentenceTaskMix);
    return section('Sentence tasks', h('div', { class: 'card list' }, TASK_KINDS.map(k =>
      h('label', { class: 'row', for: `mix-${k}` },
        h('span', { class: `grow ${mix.get(k) === 0 ? 'muted' : ''}` }, TASK_TITLES[k]),
        h('select', { id: `mix-${k}`, onchange: e => { mix.set(k, Number(e.target.value)); this.set('sentenceTaskMix', mix.stored); } },
          FREQUENCIES.map((f, i) => h('option', { value: i, selected: mix.get(k) === i }, f)))))));
  }

  content() {
    return h('div', { class: 'stack' },
      section('Writing', h('div', { class: 'card list' },
        h('div', { class: 'row col' }, h('span', null, 'Stroke checking'),
          segmented([[0.75, 'Strict'], [1.0, 'Normal'], [1.35, 'Lenient']], Settings.leniency, v => this.set('leniency', v), 'Stroke checking')),
        toggle('Show 米 guide grid', Settings.showGrid, v => this.set('showGrid', v), 'set-grid'),
        toggle('Vibrate on result', Settings.haptics, v => this.set('haptics', v), 'set-haptics'))),
      section('Stroke order animation', h('div', { class: 'card list' }, h('div', { class: 'row col' },
        segmented([[0.6, 'Slow'], [1.0, 'Normal'], [1.7, 'Fast']], Settings.animationSpeed, v => this.set('animationSpeed', v), 'Animation speed')))),
      section('Sessions', h('div', { class: 'card list' },
        stepper(Settings.sessionSize, 5, 100, 5, `Up to ${Settings.sessionSize} reviews per session`, v => this.set('sessionSize', v)),
        stepper(Settings.sentencesPerSession, 5, 30, 5, `${Settings.sentencesPerSession} sentence tasks per session`, v => this.set('sentencesPerSession', v)))),
      this.taskMixSection(),
      section('New characters', h('div', { class: 'card list' },
        stepper(Settings.newPerSession, 0, 20, 1, `${Settings.newPerSession} per session`, v => this.set('newPerSession', v)),
        selectRow('Introduce from', levelChoices(), Settings.newMaxLevel, v => this.set('newMaxLevel', Number(v)), 'new-max-level'))),
      section('New words', h('div', { class: 'card list' },
        stepper(Settings.wordsPerSession, 2, 12, 1, `Lesson size: ${Settings.wordsPerSession}`, v => this.set('wordsPerSession', v)),
        selectRow('Introduce from', levelChoices(), Settings.wordMaxLevel, v => this.set('wordMaxLevel', Number(v)), 'word-max-level'))),
      this.backupSection(),
      section(null, h('div', { class: 'card list' }, this.confirming
        ? h('div', { class: 'row col' },
          h('p', { class: 'strong' }, 'Reset all progress?'),
          h('p', { class: 'muted small' }, 'Review history for every character, word and grammar point, your streak and practice history, and the list of sentences you’ve seen will be deleted from this browser. This can’t be undone.'),
          h('div', { class: 'actions' }, button('Cancel', () => { this.confirming = false; this.refresh(); }),
            button('Reset', () => { TodayPlan.clear(); Progress.resetAll(); WordProgress.resetAll(); Sentences.resetSeen(); Grammar.resetAll(); StudyLog.resetAll(); this.confirming = false; this.refresh(); toast('Progress reset'); }, false, 'danger')))
        : h('button', { class: 'row danger-text', onclick: () => { this.confirming = true; this.refresh(); } }, 'Reset all progress'))),
      section('About', h('div', { class: 'card' },
        h('p', null, `${HanziData.all.length} characters (HSK 1–6), ${Grammar.all.length} grammar points.`),
        h('p', { class: 'muted small' }, 'Stroke data and definitions from the Make Me a Hanzi project (Arphic Public License and LGPL). HSK word lists from complete-hsk-vocabulary (MIT). Sentences are made on your device; nothing is sent anywhere.'))));
  }

  backupSection() {
    const box = h('textarea', { class: 'backup', id: 'backup-text', rows: 4, placeholder: 'Paste a backup code here', 'aria-label': 'Backup code' });
    return section('Your progress', h('div', { class: 'card list' },
      h('p', { class: 'row muted small' }, 'Progress is saved in this browser only. Copy a backup code to move it to another phone or browser.'),
      h('button', { class: 'row link-row split', onclick: () => this.copyBackup() }, h('span', null, 'Copy backup code'),
        h('span', { class: 'muted small' }, Storage.get('lastBackup', null) ? `Last backup ${timeAgo(Storage.get('lastBackup'))}` : 'Never backed up')),
      this.shownCode ? h('div', { class: 'row col' }, h('p', { class: 'small' }, 'Copy this code and keep it somewhere safe:'),
        h('textarea', { class: 'backup', id: 'backup-code', rows: 4, readonly: true, onfocus: e => e.target.select() }, this.shownCode)) : null,
      this.restoring
        ? h('div', { class: 'row col' }, box, h('div', { class: 'actions' },
          button('Cancel', () => { this.restoring = false; this.refresh(); }),
          primaryButton('Restore', () => this.restore(box.value))))
        : h('button', { class: 'row link-row', onclick: () => { this.restoring = true; this.refresh(); } }, 'Restore from a backup code…')));
  }

  copyBackup() {
    const code = JSON.stringify({ v: 1, progress: Progress.items, words: WordProgress.items, grammar: Grammar.items, seen: Sentences.saved, activity: StudyLog.items, settings: Settings });
    Storage.set('lastBackup', Date.now());
    const show = () => { this.shownCode = code; this.restoring = false; this.refresh(); document.getElementById('backup-code')?.select(); };
    try { navigator.clipboard.writeText(code).then(() => { toast('Backup code copied'); this.refresh(); }, show); } catch { show(); }
  }

  restore(text) {
    try {
      const d = JSON.parse(text.trim());
      if (!d || d.v !== 1) throw new Error('bad');
      Progress.items = d.progress ?? {}; Storage.set('progress', Progress.items);
      WordProgress.items = d.words ?? {}; Storage.set('words', WordProgress.items);
      Grammar.items = d.grammar ?? {}; Storage.set('grammar', Grammar.items);
      Sentences.saved = d.seen ?? { count: 0, keys: [] }; Sentences._keys = null; Storage.set('seen', Sentences.saved);
      StudyLog.items = d.activity ?? null; Storage.set('activity', StudyLog.items); StudyLog.seed();   // older codes: rebuild from dates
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
    await Promise.all([HanziData.load(''), Grammar.load(''), WordData.load('').catch(() => null)]);
  } catch (e) {
    setKids(root, h('div', { class: 'splash' }, h('p', null, 'The character list could not be loaded. Check your connection and reload the page.')));
    return;
  }
  App.init(root);
  HanziData.loadStrokes('').then(() => App.strokesReady()).catch(() => toast('Stroke data could not be loaded. Reload to try again.'));
  Components.load('').then(() => App.strokesReady()).catch(() => { /* the character page leaves out the Radicals section */ });
  // Ask the browser not to clear saved progress when storage runs low or the site goes unused.
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not supported */ }
  if ('serviceWorker' in navigator && window.HANZI_STANDALONE) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
  }
}

boot();
