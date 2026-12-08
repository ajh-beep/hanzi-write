// Short readings: a few connected sentences made only from words you can read, about "I" and
// the people around me, with at most one time of day so the story hangs together. Tap any word
// for its pinyin and meaning, listen to a line or the whole passage, then answer a few
// "did it say this?" questions.
'use strict';

const Readings = {
  /// A passage of up to `size` sentences, using `favour` (today's words and characters) where it can.
  make(gen, favour = [], size = 5) {
    const drafts = gen.generate(200, Sentences.keys, 5000).filter(d => d.sentence.chinese.endsWith('。'));
    const times = Lexicon.times.map(t => t.zh);
    const timeOf = d => times.find(t => d.sentence.chinese.includes(t)) ?? null;
    const uses = d => favour.filter(x => d.sentence.chinese.includes(x)).length;
    const plain = zh => zh.replace(/[不没]/g, '');
    const pickFrom = list => {
      const out = [];
      let time = null;
      for (const d of shuffle(list).sort((a, b) => uses(b) - uses(a))) {
        if (out.length >= size) break;
        const t = timeOf(d);
        if (t && time && t !== time) continue;
        // No two lines that say the same thing, or one and its opposite.
        if (out.some(o => plain(o.sentence.chinese) === plain(d.sentence.chinese))) continue;
        if (out.reduce((n, o) => n + o.sentence.hanzi.length, 0) + d.sentence.hanzi.length > 70) continue;
        out.push(d);
        if (t) time = t;
      }
      // A line with the time of day goes first, to set the scene.
      return out.sort((a, b) => (timeOf(b) ? 1 : 0) - (timeOf(a) ? 1 : 0));
    };
    // Prefer a passage all about "I", then "I" and "we", then anyone.
    const tiers = [d => d.sentence.chinese.startsWith('我') && !d.sentence.chinese.startsWith('我们'), d => d.sentence.chinese.startsWith('我'), () => true];
    let lines = [];
    for (const keep of tiers) { lines = pickFrom(drafts.filter(keep)); if (lines.length >= 4) break; }
    if (lines.length < 3) return null;
    return { lines, questions: this.questions(lines, gen) };
  },

  /// Four statements: some say what the passage said, others change one detail.
  questions(lines, gen) {
    const said = new Set(lines.map(d => d.sentence.english));
    const falses = [], changed = [];
    for (const d of shuffle(lines)) {
      if (falses.length >= 2) break;
      const wrong = gen.wrongMeanings(d, 3).filter(e => !said.has(e) && !falses.some(f => f.text === e));
      if (wrong.length) { falses.push({ text: wrong[0], said: false }); changed.push(d); }
    }
    // True statements come from other lines, so a true and a false one never sit side by side.
    const rest = shuffle(lines.filter(d => !changed.includes(d))).concat(shuffle(changed));
    const trues = rest.slice(0, 4 - falses.length).map(d => ({ text: d.sentence.english, said: true }));
    return shuffle(falses.concat(trues));
  },
};

class ReadingSession {
  constructor(reading, { title = 'Read', onFinish = null } = {}) {
    Object.assign(this, { reading, title, onFinish, stage: 'read', q: 0, answers: [], gloss: null, fill: true });
    this.parts = reading.lines.map(d => Explainer.explain(d.sentence).parts);
    reading.lines.forEach(d => Sentences.markSeen(d.sentence));
  }

  /// The passage, one sentence per line, each word tappable.
  passage(showEnglish = false) {
    const lines = this.reading.lines.map((d, n) => {
      const zh = d.sentence.chinese, parts = this.parts[n];
      const out = [];
      let k = 0, skip = 0;
      for (const ch of Array.from(zh)) {
        if (skip > 0) { skip--; continue; }
        if (!isHan(ch)) { out.push(h('span', { class: 'read-punct' }, ch)); continue; }
        const p = parts[k++];
        if (!p) { out.push(ch); continue; }
        skip = Array.from(p.zh).length - 1;
        const active = this.gloss && this.gloss.n === n && this.gloss.p === p;
        out.push(h('button', { class: `read-word${active ? ' active' : ''}`, onclick: () => { this.gloss = active ? null : { n, p }; this.refresh(); } }, p.zh));
      }
      return h('div', { class: 'read-line' },
        h('p', { class: 'han read-text' }, out),
        speakable() ? h('button', { class: 'speak', 'aria-label': 'Play this line', onclick: () => speak(zh) }, Icons.sound()) : null,
        showEnglish ? h('p', { class: 'muted small read-en' }, d.sentence.english) : null);
    });
    return h('div', { class: 'card reading' }, lines);
  }

  glossBar() {
    if (!this.gloss) return null;
    const p = this.gloss.p;
    return h('div', { class: 'card gloss' },
      h('span', { class: 'han gloss-zh' }, p.zh),
      h('span', { class: 'grow' }, h('span', { class: 'strong block' }, cap(p.meaning) || '—'), h('span', { class: 'pinyin' }, p.pinyin)),
      speakButton(p.zh));
  }

  playAll() { speak(this.reading.lines.map(d => d.sentence.chinese).join('')); }

  content() {
    if (this.stage === 'read') {
      return h('div', { class: 'stack tight' },
        speakable() ? h('div', { class: 'listen-bar' }, h('button', { class: 'btn', onclick: () => this.playAll() }, Icons.sound(), 'Listen to it all')) : null,
        this.passage(), this.glossBar(),
        primaryButton('Questions', () => { this.stage = 'quiz'; this.gloss = null; this.refresh(); }));
    }
    if (this.stage === 'quiz') return this.quiz();
    return this.summary();
  }

  quiz() {
    const qs = this.reading.questions, item = qs[this.q];
    const answered = this.answers.length > this.q;
    const ok = answered && this.answers[this.q] === item.said;
    const answer = said => {
      if (answered) return;
      this.answers.push(said);
      haptic(said === item.said);
      this.refresh();
    };
    return h('div', { class: 'stack tight' },
      h('progress', { value: this.q, max: qs.length }),
      this.passage(), this.glossBar(),
      h('div', { class: 'card statement' },
        h('span', { class: 'muted small' }, `Did it say this? ${this.q + 1} / ${qs.length}`),
        h('p', { class: 'strong statement-text' }, item.text)),
      answered ? [feedback(ok, null), h('div', { class: 'actions' }, primaryButton('Continue', () => {
        this.q++;
        this.gloss = null;
        if (this.q >= qs.length) {
          this.stage = 'done';
          StudyLog.log('reading');
          this.onFinish?.(this.answers.filter((a, i) => a === qs[i].said).length, qs.length);
        }
        this.refresh();
      }))]
        : h('div', { class: 'actions' }, button('Yes', () => answer(true)), button('No', () => answer(false))));
  }

  summary() {
    const qs = this.reading.questions;
    const right = this.answers.filter((a, i) => a === qs[i].said).length;
    return h('div', { class: 'stack' },
      h('div', { class: 'summary' },
        h('div', { class: `big-mark ${right === qs.length ? 'jade' : 'accent'}` }, Icons.check()),
        h('h2', null, `${right} of ${qs.length} correct`)),
      this.passage(true), this.glossBar(),
      primaryButton('Done', () => App.dismiss()));
  }
}
