// Grammar practice: tasks that test how a pattern works (word order, the grammar word, which
// sentence is right, what a small change does to the meaning) by tapping, with no writing.
// The wrong versions, look-alike words and minimal pairs come from data/grammar_drills.json,
// built by tools/build_grammar_drills.py.
'use strict';

const GRAMMAR_TASK_TITLES = {
  order: 'Put the words in order', right: 'Which one is right?', gap: 'Pick the grammar word', contrast: 'Spot the difference',
};

/// Common words missing from the HSK word list, kept as one tile when ordering.
const GLUE_WORDS = new Set(['这儿', '那儿', '这里', '那里', '这样', '那样', '这么', '那么', '这些', '那些', '一些', '有些',
  '玩儿', '今年', '明年', '去年', '外面', '里面', '上面', '下面', '旅行', '出名', '有效', '美食', '特色', '快餐', '走路',
  '大人', '外国人', '人们', '喜爱', '想法', '点儿', '这次', '那次', '一次', '第二天', '出去', '起来', '下来']);

const GrammarDrills = {
  /// The point's grammar word in `zh` to blank out: the first one found (the longer one if two start together).
  gapIn(zh, words) {
    let best = null;
    for (const w of words) {
      const at = zh.indexOf(w);
      if (at >= 0 && (!best || at < best.at || (at === best.at && w.length > best.w.length))) best = { w, at };
    }
    return best;
  },

  /// Word tiles for ordering (punctuation left out), or null when the sentence is too short or
  /// long. Each grammar word is one tile of its own; other words are grouped into natural chunks
  /// (这个, 走了, 我的, 很累…) until there are at most 8.
  tiles(zh, words = []) {
    Explainer.loadWords();
    const han = hanziIn(zh).join('');
    const occ = new Map();   // character index → which grammar-word occurrence it belongs to
    let n = 0;
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      for (let at = han.indexOf(w); at >= 0; at = han.indexOf(w, at + 1)) {
        if ([...Array(w.length).keys()].some(i => occ.has(at + i))) continue;
        n++;
        for (let i = 0; i < w.length; i++) occ.set(at + i, n);
      }
    }
    const tiles = [];
    let pos = 0;
    zh.split(/[，、；：]/).forEach((clause, ci) => {
      for (const t of Explainer.split(clause)) {
        const len = Array.from(t).length;
        const ids = new Set();
        for (let i = pos; i < pos + len; i++) if (occ.has(i)) ids.add(occ.get(i));
        tiles.push({ t, ci, key: ids.size ? [...ids][0] : 0 });
        pos += len;
      }
    });
    const join = (i, key = 0) => tiles.splice(i, 2, { t: tiles[i].t + tiles[i + 1].t, ci: tiles[i].ci, key });
    // A grammar word split into pieces (可|想|而|知) goes back together.
    for (let i = 0; i + 1 < tiles.length;) {
      if (tiles[i].key && tiles[i].key === tiles[i + 1].key) join(i, tiles[i].key); else i++;
    }
    const loose = i => !tiles[i].key && !tiles[i + 1].key && tiles[i].ci === tiles[i + 1].ci;
    // Words the splitter breaks up (大|家, 马|上, 这|儿) and numbers (一|九|九|零|年) go back together.
    const isWord = w => GLUE_WORDS.has(w) || !!(WordData.loaded && WordData.word(w)) || Explainer.words.has(w);
    const digits = '零一二两三四五六七八九十百', units = MEASURE_WORDS.join('') + '点岁年月号分天次遍';
    const number = t => Array.from(t).every(c => digits.includes(c));
    for (let i = 0; i + 1 < tiles.length;) {
      const a = tiles[i].t, b = tiles[i + 1].t;
      const glue = loose(i) && ((a.length + b.length <= 3 && isWord(a + b)) || (number(a) && (number(b) || units.includes(b))));
      if (glue) join(i); else i++;
    }
    const particles = '了的过着得吧呢吗', adverbs = '很太都也还就才又再更最没不要多别', pronouns = ['我', '你', '他', '她', '它', '我们', '你们', '他们', '她们', '大家'];
    // Lower is a better pair to join: a number with its measure word, a word with the particle
    // after it, "my" (我的), an adverb with its verb; a pronoun subject stays on its own.
    const cost = i => {
      const a = tiles[i].t, b = tiles[i + 1].t;
      let c = Array.from(a + b).length;
      if (NUMBER_CHARS.includes(a) && MEASURE_WORDS.includes(b)) c -= 5;
      if (particles.includes(b) && b.length === 1) c -= 3;
      if (adverbs.includes(a) && a.length === 1) c -= 2;
      if (pronouns.includes(a)) c += b === '的' ? 1 : 4;
      if (pronouns.includes(b)) c += 2;
      return c;
    };
    for (let i = 0; i + 1 < tiles.length; i++) {
      if (loose(i) && NUMBER_CHARS.includes(tiles[i].t) && MEASURE_WORDS.includes(tiles[i + 1].t)) join(i);
    }
    while (tiles.length > 8) {
      let best = -1;
      for (let i = 0; i + 1 < tiles.length; i++) if (loose(i) && (best < 0 || cost(i) < cost(best))) best = i;
      if (best < 0) break;
      join(best);
    }
    return tiles.length >= 3 && tiles.length <= 9 ? tiles.map(x => x.t) : null;
  },

  /// Orders that also count as right: the sentence's own alternatives, and a time word moved to
  /// the front or back of the subject ("我明天去" = "明天我去").
  answers(s, tiles) {
    const ok = new Set([s.zh, ...(s.alts ?? [])].map(hanziIn).map(a => a.join('')));
    const times = new Set(Lexicon.times.map(t => t.zh).concat(['每天', '现在', '今年', '周末']));
    if (tiles.length > 2 && (times.has(tiles[0]) || times.has(tiles[1]))) {
      ok.add([tiles[1], tiles[0], ...tiles.slice(2)].join(''));
    }
    return ok;
  },

  /// Up to `count` tasks for a point. New points start with meaning and the grammar word and
  /// end with ordering; reviews mix them up.
  make(point, count = 6, gen = null) {
    const d = point.drill;
    if (!d) return [];
    // Only sentences made of words you know.
    const known = zh => !gen || gen.knowsText(zh);
    const examples = point.examples.map((ex, i) => ({ zh: ex.zh, en: ex.en, py: ex.py, bad: d.bad[i] ?? [] })).filter(ex => known(ex.zh));
    let made = [];
    try { made = point.practice && gen ? gen.generate(4, new Set(), 3000, point.practice) : []; } catch { made = []; }
    const generated = made.map(dr => ({ zh: dr.sentence.chinese, en: dr.sentence.english, alts: dr.sentence.alternatives, bad: [] }));
    const sources = shuffle(generated).concat(shuffle(examples));
    const uses = new Map();
    const fresh = list => list.slice().sort((a, b) => (uses.get(a) ?? 0) - (uses.get(b) ?? 0));
    const build = {
      gap: () => {
        for (const s of fresh(sources)) {
          const g = this.gapIn(s.zh, d.w);
          if (!g) continue;
          const others = shuffle(d.x.filter(x => x !== g.w)).slice(0, 3);
          if (others.length < 2) continue;
          return { kind: 'gap', s, word: g.w, at: g.at, options: shuffle([g.w, ...others]) };
        }
        return null;
      },
      order: () => {
        for (const s of fresh(sources)) {
          const tiles = this.tiles(s.zh, d.w);
          if (!tiles) continue;
          const answers = this.answers(s, tiles);
          let pool = tiles.map((t, id) => ({ id, t }));
          for (let k = 0; k < 8 && answers.has(pool.map(x => x.t).join('')); k++) pool = shuffle(pool);
          if (answers.has(pool.map(x => x.t).join(''))) continue;
          return { kind: 'order', s, pool, answers };
        }
        return null;
      },
      right: () => {
        for (const s of fresh(examples)) {
          if (s.bad.length < 2) continue;
          return { kind: 'right', s, options: shuffle([s.zh, ...s.bad.slice(0, 2)]) };
        }
        return null;
      },
      contrast: () => {
        if (!d.pair || d.pair.length < 2 || !d.pair.every(x => known(x.zh))) return null;
        const k = randInt(2);
        return { kind: 'contrast', s: d.pair[k], other: d.pair[1 - k], options: shuffle(d.pair.map(x => x.zh)) };
      },
    };
    const learning = count >= 6 && !(Grammar.items[point.id]?.practiceCount > 0);
    const kinds = learning ? ['contrast', 'gap', 'gap', 'right', 'order', 'order'] : shuffle(['gap', 'right', 'order', 'contrast', 'right', 'order']);
    const plan = kinds.slice(0, count);
    const tasks = [];
    let usedContrast = false;
    for (const kind of plan.concat(['gap', 'order', 'right', 'gap', 'order'])) {
      if (tasks.length >= count) break;
      if (kind === 'contrast' && usedContrast) continue;
      const t = build[kind]();
      if (!t) continue;
      if (kind === 'contrast') usedContrast = true;
      uses.set(t.s, (uses.get(t.s) ?? 0) + 1);
      tasks.push(t);
    }
    return tasks;
  },
};

/// A finished answer: the sentence with its pinyin (examples have it) and English, a play button,
/// and, after a wrong answer, the pattern to remember.
function grammarAnswer(point, s, ok, highlight = null) {
  return h('div', { class: 'card g-answer' },
    h('div', { class: 'g-answer-zh' }, h('span', { class: 'han' }, highlight ? markWord(s.zh, highlight) : s.zh), speakButton(s.zh)),
    s.py ? h('span', { class: 'pinyin small' }, s.py) : null,
    h('span', { class: 'muted small' }, s.en),
    ok ? null : h('span', { class: 'g-pattern' }, point.pattern));
}

class GrammarSession {
  constructor(point, tasks, { title = 'Grammar practice', onFinish = null } = {}) {
    Object.assign(this, { point, tasks, title, onFinish, index: 0, results: [], current: null, fill: true });
  }

  content() {
    if (this.index >= this.tasks.length) return this.summary();
    const task = this.tasks[this.index];
    if (!this.current || this.current.index !== this.index) this.current = { index: this.index, el: this.question(task) };
    return h('div', { class: 'stack tight session' },
      h('progress', { value: this.index, max: this.tasks.length }),
      h('div', { class: 'meta-row' }, h('span', null, GRAMMAR_TASK_TITLES[task.kind]), h('span', { class: 'num' }, `${this.index + 1} / ${this.tasks.length}`)),
      this.current.el);
  }

  question(task) {
    const p = this.point;
    const root = h('div', { class: 'question g-question' });
    const finish = ok => {
      this.results.push(ok);
      this.index++;
      if (this.index >= this.tasks.length) this.onFinish?.(this.results);
      this.refresh();
    };
    const explain = s => App.present(new ExplainScreen(new Sentence(s.zh, s.en, [], new Set([p.id]))));
    const after = (ok, s) => h('div', { class: 'step-end' },
      h('div', { class: 'actions' }, explainButton(() => explain(s)), primaryButton('Continue', () => finish(ok))));
    const prompt = h('p', { class: 'english' }, task.s.en);

    if (task.kind === 'gap') {
      let picked = null;
      const render = () => {
        const ok = picked === task.word;
        const gapCls = picked ? (ok ? 'gap right' : 'gap wrong') : 'gap';
        const zh = task.s.zh;
        setKids(root, prompt,
          h('p', { class: 'han gap-sentence' }, zh.slice(0, task.at), h('span', { class: gapCls }, picked ?? ' '), zh.slice(task.at + task.word.length)),
          picked ? [feedback(ok, null), grammarAnswer(p, task.s, ok, task.word), after(ok, task.s)]
            : h('div', { class: 'word-tiles' }, task.options.map(o => h('button', { class: 'word-tile han', onclick: () => { picked = o; haptic(o === task.word); render(); } }, o))));
      };
      render();
      return root;
    }

    if (task.kind === 'right' || task.kind === 'contrast') {
      let picked = null;
      const render = () => {
        const ok = picked === task.s.zh;
        setKids(root,
          task.kind === 'contrast' ? h('p', { class: 'muted small center' }, 'Which one means…') : null,
          prompt,
          h('div', { class: 'choices' }, task.options.map(o => {
            let cls = 'choice g-choice';
            if (picked) cls += o === task.s.zh ? ' right' : o === picked ? ' wrong' : ' faded';
            return h('button', { class: cls, onclick: () => { if (!picked) { picked = o; haptic(o === task.s.zh); render(); } } },
              picked && o === task.s.zh ? Icons.check() : picked && o === picked ? Icons.cross() : null,
              h('span', { class: 'grow han' }, o));
          })),
          picked ? [
            feedback(ok, null),
            task.kind === 'contrast'
              ? h('div', { class: 'card list g-pair' }, [task.s, task.other].map(x => h('div', { class: 'row' },
                h('span', { class: 'grow wrow-text' }, h('span', { class: 'han g-pair-zh' }, x.zh), h('span', { class: 'muted small' }, x.en)), speakButton(x.zh))))
              : grammarAnswer(p, task.s, ok),
            after(ok, task.s)] : null);
      };
      render();
      return root;
    }

    // Put the words in order: tap tiles to place them, tap a placed one to take it back.
    let placed = [], checked = false;
    const attempt = () => placed.map(id => task.pool.find(x => x.id === id).t).join('');
    const render = () => {
      const ok = checked && task.answers.has(attempt());
      setKids(root, prompt,
        h('div', { class: `order-line${checked ? (ok ? ' right' : ' wrong') : ''}` },
          placed.length ? placed.map(id => h('button', {
            class: 'order-tile han', disabled: checked,
            onclick: () => { placed = placed.filter(x => x !== id); render(); },
          }, task.pool.find(x => x.id === id).t)) : h('span', { class: 'muted small' }, 'Tap the words in order')),
        checked ? [feedback(ok, null), grammarAnswer(p, task.s, ok), after(ok, task.s)] : [
          h('div', { class: 'order-pool' }, task.pool.map(x => h('button', {
            class: 'order-tile han', disabled: placed.includes(x.id),
            onclick: () => { placed.push(x.id); render(); },
          }, x.t))),
          h('div', { class: 'step-end' }, h('div', { class: 'actions' },
            button('Clear', () => { placed = []; render(); }, !placed.length),
            primaryButton('Check', () => { checked = true; haptic(task.answers.has(attempt())); render(); }, placed.length < task.pool.length)))]);
    };
    render();
    return root;
  }

  summary() {
    const n = this.results.filter(Boolean).length, of = this.results.length;
    const passed = of > 0 && n / of >= 0.8;
    return h('div', { class: 'summary' },
      h('div', { class: `big-mark ${passed ? 'jade' : 'amber'}` }, passed ? Icons.check() : Icons.undo()),
      h('h2', null, `${n} of ${of} right`),
      h('p', { class: 'muted' }, this.point.title),
      h('div', { class: 'pattern' }, this.point.pattern),
      primaryButton('Done', () => App.dismiss()));
  }
}
