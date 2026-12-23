// Today: one screen that says what to do next. Each day gets a plan, kept until midnight:
// review what's due, learn a few new characters, learn the words they unlock, learn one grammar
// point that works with them, then use it all in sentences. A goal sentence at the top shows
// what today's work builds up to.
'use strict';

const TodayPlan = {
  /// Today's plan, made the first time it's asked for each day.
  get() {
    let p = this.current();
    if (!p) { p = this.make(); Storage.set('today', p); }
    return p;
  },
  /// Today's plan if one has been made, without making one.
  current() {
    const p = Storage.get('today', null);
    if (!p || p.day !== dayKey() || (p.v !== 1 && p.v !== 2)) return null;
    if (!p.reviewAt) { p.reviewAt = Date.now(); this.save(p); }
    // Plans from before new characters were always included may have none: top them up once.
    if (p.v === 1 && HanziData.all.length && WordData.loaded) {
      p.v = 2;
      if (!p.chars.length) { const fresh = this.make(); p.chars = fresh.chars; }
      this.save(p);
    }
    return p;
  },
  save(p) { Storage.set('today', p); },

  /// Pull to refresh: any part of today's plan you've already done, here or on its own page, is
  /// swapped for the next characters, words or grammar point, and the review step catches up with
  /// anything that has come due. Returns the names of the parts that changed.
  refill() {
    const p = this.current();
    if (!p) return [];
    const fresh = this.make();
    const changed = [];
    if ((!p.chars.length || p.chars.some(c => Progress.status(c) !== 'new')) && fresh.chars.join() !== p.chars.join()) { p.chars = fresh.chars; changed.push('characters'); }
    if (p.words.some(w => WordProgress.status(w) !== 'new') && fresh.words.join() !== p.words.join()) { p.words = fresh.words; changed.push('words'); }
    const point = p.grammar ? Grammar.point(p.grammar) : null;
    const prog = point ? Grammar.items[point.id] : null;
    const grammarDone = !point || ((prog?.practiceCount ?? 0) > p.grammarBase && prog.lastScore >= 0.8);
    if (grammarDone && fresh.grammar && fresh.grammar !== p.grammar) {
      p.grammar = fresh.grammar; p.grammarBase = fresh.grammarBase; changed.push('grammar');
    }
    if (changed.length) p.goal = fresh.goal;
    p.reviewAt = Date.now();
    this.save(p);
    return changed;
  },
  clear() { Storage.set('today', null); },

  make() {
    // When many words are waiting to be learned from characters you already know, the day leans
    // towards words with a bigger word lesson, but always keeps some new characters.
    const backlog = KnownWords.ready().length;
    const behind = backlog >= 15, lagging = backlog >= 8;
    const newChars = behind ? Math.max(1, Math.ceil(Settings.newPerSession / 2)) : Settings.newPerSession;
    const writable = c => !HanziData.strokesLoaded || !!HanziData.strokeData(c);
    // New characters come from the chosen HSK range; once that's all learned, from the next level up.
    const unlearned = HanziData.all.filter(hz => Progress.status(hz.c) === 'new' && writable(hz.c));
    const level = Math.max(Settings.newMaxLevel, Math.min(...unlearned.map(hz => hz.l)));
    const chars = unlearned.filter(hz => hz.l <= level).slice(0, newChars).map(hz => hz.c);
    const planned = new Set(chars);
    const knows = c => Progress.status(c) !== 'new' || planned.has(c);

    // Words: first the ones today's characters unlock, then others you can already read, most common first.
    let words = [];
    if (WordData.loaded) {
      const base = Math.max(Settings.wordsPerSession, 2);
      const target = behind ? Math.min(base + 4, 10) : Math.min(base, 6);
      const fresh = WordData.all.filter(w => w.l <= Settings.wordMaxLevel && WordProgress.status(w.w) === 'new' && w.chars.every(knows) && Lessons.writable(w));
      words = fresh.filter(w => w.chars.some(c => planned.has(c))).slice(0, target);
      const least = lagging ? target : Math.min(3, target);
      if (words.length < least) words = words.concat(fresh.filter(w => !words.includes(w)).slice(0, least - words.length));
      words = words.sort((a, b) => a.rank - b.rank).map(w => w.w);
    }

    // Grammar: the next point you haven't practised whose practice can be made only from words
    // you'll know, preferring one whose sentences use today's characters and words.
    const gen = new SentenceGenerator(knows, KnownWords.make(knows, new Set(words)));
    const uses = d => hanziIn(d.sentence.chinese).filter(c => planned.has(c)).length + words.filter(w => d.sentence.chinese.includes(w)).length * 2;
    let grammar = null, drafts = [];
    const candidates = Grammar.all.filter(p => !Grammar.practised(p)).slice(0, 12);
    let best = -Infinity;
    candidates.forEach((p, i) => {
      if (GrammarDrills.make(p, 6, gen).length < 4) return;
      const made = p.practice ? gen.generate(8, new Set(), 1500, p.practice) : [];
      const score = (made.length >= 3 ? 20 : 0) + made.filter(d => uses(d) > 0).length * 3 - i * 2;
      if (score > best) { best = score; grammar = p; drafts = made; }
    });

    // The goal sentence: today's grammar with as many of today's words and characters as possible.
    let goal = null;
    const pick = list => list.filter(d => d.sentence.hanzi.length <= 12).sort((a, b) => (uses(b) - uses(a)) || (a.sentence.hanzi.length - b.sentence.hanzi.length))[0];
    const best1 = pick(drafts) ?? (grammar ? null : pick(gen.generate(20, new Set(), 2000)));
    if (best1) goal = { zh: best1.sentence.chinese, en: best1.sentence.english };
    else if (grammar) {
      const ex = grammar.examples.filter(e => gen.knowsText(e.zh)).sort((a, b) => hanziIn(a.zh).length - hanziIn(b.zh).length)[0];
      if (ex) goal = { zh: ex.zh, en: ex.en };
    }

    return {
      v: 2, day: dayKey(), round: 1, reviewAt: Date.now(), chars, words, goal,
      grammar: grammar?.id ?? null, grammarBase: grammar ? Grammar.items[grammar.id]?.practiceCount ?? 0 : 0,
      sentencesDone: false,
    };
  },
};

class TodayHome {
  constructor() { this.title = 'Today'; }

  onPull() {
    const changed = TodayPlan.refill();
    this.refresh();
    if (changed.length) toast(`Next ${changed.join(' and ').replace(/ and (?=.* and )/, ', ')} added`);
  }

  mark(key, value) { const p = TodayPlan.get(); p[key] = value; TodayPlan.save(p); }

  /// The day's steps with what each needs and whether it's done.
  steps(plan) {
    const steps = [];
    // Only what was due when the plan was made: anything that comes due later waits for the next plan.
    const due = mixedDue(plan.reviewAt);
    const dueTotal = due.chars.length + due.words.length + due.grammar.length;
    steps.push({ id: 'review', title: 'Review', done: dueTotal === 0, due, dueTotal });
    if (plan.chars.length) {
      const left = plan.chars.filter(c => Progress.status(c) === 'new' && HanziData.hanzi(c));
      steps.push({ id: 'chars', title: 'New characters', done: !left.length, left });
    }
    const words = plan.words.map(w => WordData.word(w)).filter(Boolean);
    if (words.length) {
      const left = words.filter(w => WordProgress.status(w.w) === 'new');
      steps.push({ id: 'words', title: 'New words', done: !left.length, words, left });
    }
    const point = plan.grammar ? Grammar.point(plan.grammar) : null;
    if (point) {
      const prog = Grammar.items[point.id];
      const tried = (prog?.practiceCount ?? 0) > plan.grammarBase;
      steps.push({ id: 'grammar', title: 'Grammar', done: tried && prog.lastScore >= 0.8, retry: tried && prog.lastScore < 0.8, score: prog?.lastScore, point });
    }
    if (plan.sentencesDone || Sentences.canMakeSentence(Sentences.generator())) {
      steps.push({ id: 'sentences', title: 'Put it together', done: plan.sentencesDone });
      steps.push({ id: 'reading', title: 'Read', done: !!plan.readingDone, score: plan.readingScore });
    }
    return steps;
  }

  content() {
    const plan = TodayPlan.current();
    if (!plan) {
      // Making a plan takes a moment, so show the screen first and fill it in just after.
      if (!this.planning) {
        this.planning = true;
        setTimeout(() => { TodayPlan.get(); this.planning = false; this.refresh(); }, 60);
      }
      return h('div', { class: 'stack today' }, loading('Planning today…'));
    }
    const steps = this.steps(plan);
    const doneCount = steps.filter(s => s.done).length;
    const current = steps.find(s => !s.done);
    return h('div', { class: 'stack today' },
      homeScreenTip(() => this.refresh()),
      this.backupReminder(),
      h('div', { class: 'today-top' },
        this.streak(),
        h('span', { class: 'muted small num' }, `${doneCount} of ${steps.length} done`)),
      h('div', { class: 'today-bar', style: { gridTemplateColumns: `repeat(${steps.length}, 1fr)` } },
        steps.map(s => h('span', { class: s.done ? 'done' : s === current ? 'now' : '' }))),
      this.goalCard(plan, !current),
      h('ol', { class: 'today-steps' }, steps.map((s, i) => s === current ? this.currentStep(s, i, plan) : this.stepRow(s, i, plan))),
      current ? null : h('div', { class: 'card today-done' },
        h('span', { class: 'big-mark jade' }, Icons.check()),
        h('h2', null, 'All done for today'),
        h('div', { class: 'actions' }, troubleButton(), button('Another round', () => { TodayPlan.clear(); this.refresh(); }))),
      h('div', { class: 'actions' },
        button('More practice', () => App.push(new PracticeHome())),
        button('History', () => App.push(new HistoryScreen()))));
  }

  /// A nudge to back up once there's progress worth keeping and the last backup is a week old.
  backupReminder() {
    const learned = Object.keys(Progress.items).length + Object.keys(WordProgress.items).length;
    const last = Storage.get('lastBackup', null), snooze = Storage.get('backupSnooze', 0);
    if (learned < 10 || (last && Date.now() - last < 7 * DAY) || Date.now() < snooze) return null;
    return h('div', { class: 'card notice backup-tip' },
      h('span', { class: 'grow' }, h('span', { class: 'strong block' }, 'Back up your progress'),
        h('span', { class: 'muted small' }, last ? `Last backup ${timeAgo(last)}` : 'Never backed up')),
      h('div', { class: 'actions' },
        button('Later', () => { Storage.set('backupSnooze', Date.now() + 3 * DAY); this.refresh(); }),
        button('Back up', () => App.present(new SettingsScreen()), false, 'primary')));
  }

  streak() {
    const streak = StudyLog.streak(), today = StudyLog.total(dayKey());
    return h('button', { class: `today-streak${today ? ' lit' : ''}`, onclick: () => App.push(new HistoryScreen()) },
      Icons.flame(), streak ? `${streak}-day streak` : 'No streak yet');
  }

  goalCard(plan, reached) {
    if (!plan.goal) return null;
    return h('div', { class: `card today-goal${reached ? ' reached' : ''}` },
      h('span', { class: 'today-label' }, reached ? 'Goal reached' : 'Today’s goal'),
      h('div', { class: 'goal-line' }, h('span', { class: 'han goal-zh' }, plan.goal.zh), speakButton(plan.goal.zh)),
      h('span', { class: 'goal-en' }, plan.goal.en));
  }

  /// A finished or upcoming step: one line. Upcoming steps can be started early.
  stepRow(s, i, plan) {
    const mark = s.done ? h('span', { class: 'step-mark done' }, Icons.check()) : h('span', { class: 'step-mark' }, String(i + 1));
    return h('li', null, h('button', { class: `today-step${s.done ? ' done' : ' later'}`, onclick: () => this.start(s, plan) },
      mark, h('span', { class: 'grow' }, h('span', { class: 'strong block' }, this.heading(s)), h('span', { class: 'muted small' }, this.summary(s, plan)))));
  }

  heading(s) {
    if (s.id === 'grammar') return `Grammar: ${s.point.title}`;
    return s.title;
  }

  summary(s, plan) {
    switch (s.id) {
      case 'review': return s.done ? 'All caught up' : this.dueLine(s);
      case 'chars': return h('span', null, s.done ? 'Learned ' : '', h('span', { class: 'han today-hz' }, plan.chars.join(' ')));
      case 'words': return h('span', null, s.done ? 'Learned ' : '', h('span', { class: 'han today-hz' }, s.words.map(w => w.w).join(' ')));
      case 'grammar': return s.done ? `Scored ${Math.round(s.score * 100)}%` : s.point.pattern;
      case 'reading': return s.done ? (s.score ? `${s.score[0]} of ${s.score[1]} correct` : 'Done') : 'A short passage in words you know';
      default: return s.done ? 'Done' : `${Settings.sentencesPerSession} sentences with today’s words`;
    }
  }

  dueLine(s) {
    const { chars, words, grammar } = s.due;
    return [[chars.length, 'character', 'characters'], [words.length, 'word', 'words'], [grammar.length, 'grammar point', 'grammar points']]
      .filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(' · ');
  }

  /// The step to do now, opened up with what it covers and a button to start it.
  currentStep(s, i, plan) {
    const ready = HanziData.strokesLoaded;
    let body = null, label;
    switch (s.id) {
      case 'review':
        body = h('p', { class: 'muted small' }, this.dueLine(s));
        label = `Review ${Math.min(s.dueTotal, Settings.sessionSize)}`;
        break;
      case 'chars':
        body = h('div', { class: 'today-chips' }, s.left.map(c => {
          const hz = HanziData.hanzi(c);
          return h('button', { class: 'today-chip', onclick: () => App.push(new CharacterDetail(hz)) },
            h('span', { class: 'han chip-hz' }, c), h('span', { class: 'chip-m' }, cap(shortDefinition(hz).split(';')[0])), h('span', { class: 'chip-py' }, primaryPinyin(hz)));
        }));
        label = `Learn ${s.left.length} character${s.left.length === 1 ? '' : 's'}`;
        break;
      case 'words':
        body = h('div', { class: 'today-chips' }, s.left.map(w => h('div', { class: 'today-chip' },
          wordHan(w, 'chip-hz'), h('span', { class: 'chip-m' }, cap(w.m.split(';')[0])), h('span', { class: 'chip-py' }, w.p))));
        label = `Learn ${s.left.length} word${s.left.length === 1 ? '' : 's'}`;
        break;
      case 'grammar':
        body = [h('div', { class: 'pattern small-pattern' }, s.point.pattern),
          s.retry ? h('p', { class: 'muted small' }, `You scored ${Math.round(s.score * 100)}%. Practise again to reach 80%.`) : null];
        label = s.retry ? 'Practise again' : 'Learn this point';
        break;
      case 'reading':
        body = h('p', { class: 'muted small' }, 'A few connected sentences in words you know. Tap any word for its meaning.');
        label = 'Start reading';
        break;
      default:
        body = h('p', { class: 'muted small' }, 'Sentences that use today’s characters, words and grammar.');
        label = `Start ${Settings.sentencesPerSession} sentences`;
    }
    const needsStrokes = !['grammar', 'reading'].includes(s.id);
    return h('li', null, h('div', { class: 'card today-now' },
      h('div', { class: 'now-head' }, h('span', { class: 'step-mark now' }, String(i + 1)),
        h('span', { class: 'grow' }, h('span', { class: 'now-title block' }, this.heading(s)),
          s.id === 'words' && plan.chars.length && s.left.some(w => w.chars.some(c => plan.chars.includes(c))) ? h('span', { class: 'muted small' }, 'Unlocked by today’s characters') : null)),
      body,
      primaryButton(needsStrokes && !ready ? 'Loading…' : label, () => this.start(s, plan), needsStrokes && !ready)));
  }

  start(s, plan) {
    const canWrite = c => !!HanziData.strokeData(c);
    switch (s.id) {
      case 'review':
        if (s.dueTotal) App.present(new MixedReview(plan.reviewAt));
        return;
      case 'chars': {
        const left = plan.chars.filter(c => Progress.status(c) === 'new');
        if (s.done || !left.length) { App.push(new CharacterDetail(HanziData.hanzi(plan.chars[0]))); return; }
        const items = [];
        for (const c of left) items.push({ c, mode: 'trace', graded: false }, { c, mode: 'recall', graded: true });
        App.present(new ReviewSession('Learn', items));
        return;
      }
      case 'words': {
        const left = s.words.filter(w => WordProgress.status(w.w) === 'new');
        if (!left.length) { App.push(new WordGroupScreen('level', s.words[0].l)); return; }
        const chars = [];
        for (const w of left) for (const c of w.chars) if (Progress.status(c) === 'new' && !chars.includes(c)) chars.push(c);
        startLesson('Learn words', { words: left, chars, set: null, name: 'Today’s words', size: left.length + chars.length });
        return;
      }
      case 'grammar':
        if (s.retry) new GrammarPointScreen(s.point).practise();
        else App.push(new GrammarPointScreen(s.point));
        return;
      case 'reading': {
        const reading = Readings.make(Sentences.generator(), plan.words.concat(plan.chars));
        if (!reading) { this.mark('readingDone', true); toast('Not enough new sentences for a passage yet, so reading is skipped today.'); this.refresh(); return; }
        App.present(new ReadingSession(reading, { onFinish: (n, of) => { this.mark('readingDone', true); this.mark('readingScore', [n, of]); } }));
        return;
      }
      default: {
        const favour = plan.words.concat(plan.chars);
        const practice = plan.grammar ? Grammar.point(plan.grammar)?.practice ?? null : null;
        const tasks = Sentences.makeTasks(Settings.sentencesPerSession, new TaskMix(Settings.sentenceTaskMix), Sentences.generator(), canWrite, favour, practice);
        if (!tasks.length) { toast('No new sentences yet. Learn a few more characters first.'); return; }
        App.present(new SentenceSession(tasks, { onFinish: () => { const p = TodayPlan.get(); p.sentencesDone = true; TodayPlan.save(p); } }));
      }
    }
  }
}
