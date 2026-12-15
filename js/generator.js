// Sentence generator: builds sentences at run time from words the learner knows.
// Ported from HanziStudy/Models/SentenceGenerator.swift; keep the two in step.
'use strict';

const randInt = n => Math.floor(Math.random() * n);
const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const chars = s => Array.from(s);
const dropChars = (s, n) => chars(s).slice(n).join('');

class Sentence {
  constructor(chinese, english, alternatives = [], grammar = new Set()) {
    this.chinese = chinese; this.english = english; this.alternatives = alternatives; this.grammar = grammar;
  }
  get id() { return this.chinese; }
  get hanzi() { return hanziIn(this.chinese); }
  /// Keys used so a sentence isn't shown twice (with and without 呢 count as the same).
  get keys() { return [this.chinese, ...this.alternatives].map(s => s.replaceAll('呢', '')); }
  get answers() { return [this.chinese, ...this.alternatives].map(hanziIn); }
}

/// The lexicon cut down to words the learner knows: every character learned and, with
/// `knowsWord`, the word itself known (see KnownWords).
class Vocabulary {
  constructor(knowsCharacter, knowsWord = null) {
    const knows = word => hanziIn(word).every(knowsCharacter) && (!knowsWord || knowsWord(word));
    this.knows = knows;
    this.pronouns = Lexicon.pronouns.filter(x => knows(x.zh));
    this.roles = Lexicon.roles.filter(x => knows(x.zh));
    this.nationalities = Lexicon.nationalities.filter(x => knows(x.zh));
    const nouns = Lexicon.nouns.filter(x => knows(x.zh));
    this.nouns = nouns;
    this.verbs = Lexicon.verbs.filter(x => knows(x.zh)).map(v => ({ verb: v, nouns: nouns.filter(n => v.allows(n)) }));
    this.activities = Lexicon.activities.filter(x => knows(x.zh));
    this.places = Lexicon.places.filter(x => knows(x.zh));
    this.transports = Lexicon.transports.filter(x => knows(x.zh));
    this.adjectives = Lexicon.adjectives.filter(x => knows(x.zh));
    this.times = Lexicon.times.filter(x => knows(x.zh));
  }
  get wordCount() {
    return this.pronouns.length + this.roles.length + this.nationalities.length + this.nouns.length + this.verbs.length
      + this.activities.length + this.places.length + this.transports.length + this.adjectives.length + this.times.length;
  }
}

/// Records each random choice so a sentence can be rebuilt with one choice changed.
class Chooser {
  constructor(replay = null, mutate = null) { this.record = []; this.replay = replay; this.mutate = mutate; this.slot = 0; }
  index(count) {
    if (count <= 0) return null;
    let i;
    if (this.replay && this.slot < this.replay.length) {
      i = this.replay[this.slot] % count;
      if (this.slot === this.mutate && count > 1) i = (i + 1 + randInt(count - 1)) % count;
    } else {
      i = randInt(count);
    }
    this.slot += 1;
    this.record.push(i);
    return i;
  }
}

// Patterns and how often each is used. Indices 0–12 stay fixed: grammarOf() refers to them.
const PATTERNS = [
  [16, 'action'], [14, 'modal'], [8, 'progressive'], [7, 'whereIs'], [8, 'atPlace'], [12, 'go'], [9, 'be'],
  [10, 'have'], [12, 'adjective'], [5, 'compare'], [4, 'weather'], [6, 'possession'], [5, 'price'],
  [3, 'also'], [3, 'all'], [3, 'experience'], [3, 'manner'], [2, 'because'], [2, 'but'], [2, 'orQuestion'],
  [2, 'can'], [2, 'already'], [2, 'still'], [2, 'aBit'], [2, 'favourite'], [2, 'forSomeone'], [2, 'howItHappened'],
  [2, 'moreAndMore'], [2, 'whileDoing'], [2, 'finished'], [2, 'passive'], [3, 'compareMore'], [2, 'although'],
  [2, 'ifThen'], [2, 'firstThen'], [2, 'asSoonAs'], [2, 'asWellAs'], [2, 'anything'], [2, 'notOnly'], [2, 'notAtAll'],
];
const WEIGHTED_PATTERNS = PATTERNS.flatMap(([w], i) => Array(w).fill(i));
const MEASURE_WORDS = chars('个本张只把辆件条部封杯碗瓶块双');
const NUMBER_CHARS = chars('一两二三四五六七八九十几这那');

class SentenceGenerator {
  constructor(knowsCharacter, knowsWord = null) {
    this.vocab = new Vocabulary(knowsCharacter, knowsWord);
    this.knowsWord = knowsWord;
  }

  /// Whether every word in `zh`, split the way Explain and Read show it, is one the learner knows.
  knowsText(zh) {
    if (!this.knowsWord) return hanziIn(zh).every(c => this.vocab.knows(c));
    Explainer.loadWords();
    return hanziIn(zh).every(c => this.vocab.knows(c)) && Explainer.split(zh).every(this.knowsWord);
  }

  /// Up to `count` new sentences not in `seen`; with `grammar`, only ones practising that point.
  generate(count, seen = new Set(), attempts = 600, grammar = null) {
    const drafts = [];
    const used = new Set(seen);
    for (let a = 0; a < attempts && drafts.length < count; a++) {
      const draft = this.makeDraft();
      if (!draft || draft.sentence.keys.some(k => used.has(k))) continue;
      if (grammar && !draft.sentence.grammar.has(grammar)) continue;
      draft.sentence.keys.forEach(k => used.add(k));
      drafts.push(draft);
    }
    return drafts;
  }

  makeDraft() {
    const pattern = WEIGHTED_PATTERNS[randInt(WEIGHTED_PATTERNS.length)];
    return this.build(pattern, new Chooser());
  }

  build(pattern, chooser) {
    const b = new Builder(this.vocab, chooser);
    const s = b[PATTERNS[pattern][1]]();
    if (!s) return null;
    const hz = s.hanzi;
    if (hz.length < 2 || hz.length > 14 || !this.knowsText(s.chinese)) return null;
    const g = SentenceGenerator.grammarOf(s.chinese, pattern);
    b.tags.forEach(t => g.add(t));
    s.grammar = g;
    return { pattern, choices: b.c.record, sentence: s };
  }

  /// Which grammar points a sentence practises, from its words and the pattern that made it.
  static grammarOf(zh, pattern) {
    const g = new Set();
    const h = w => zh.includes(w);
    const cs = chars(zh);
    if (h('是')) g.add('shi');
    if (h('很')) g.add('hen');
    if (h('吗')) g.add('ma');
    if (h('不')) g.add('bu');
    if (h('没') && !h('没有')) g.add('mei');
    if (h('的')) g.add('de');
    if (h('有')) g.add('you');
    for (let i = 0; i + 1 < cs.length; i++) if (NUMBER_CHARS.includes(cs[i]) && MEASURE_WORDS.includes(cs[i + 1])) { g.add('measure'); break; }
    if (zh.startsWith('这') || zh.startsWith('那')) g.add('zhena');
    if (h('什么时候')) g.add('shenmeshihou'); else if (h('什么')) g.add('shenme');
    if (h('哪儿')) g.add('nar');
    if (h('谁')) g.add('shui');
    if (h('几')) g.add('ji');
    if (h('多少')) g.add('duoshao');
    if (h('怎么')) g.add('zenme');
    if (h('太') && h('了')) g.add('tai'); else if (h('了')) g.add('le');
    if (h('和')) g.add('he');
    if (h('比')) g.add('bi');
    if (h('非常') || h('真')) g.add('feichang');
    if (h('两')) g.add('liang');
    if (Lexicon.times.some(t => zh.includes(t.zh))) g.add('time');
    switch (pattern) {
      case 1:
        if (h('想')) g.add('xiang');
        if (h('喜欢')) g.add('xihuan');
        if (h('会')) g.add('hui-can');
        break;
      case 2: g.add('zhengzai'); break;
      case 3: g.add('zai-place'); break;
      case 4: g.add('zai-doing'); break;
      case 5: g.add('qu'); break;
      case 7: if (h('要')) g.add('yao'); break;
      case 10: if (h('会')) g.add('hui-future'); break;
    }
    return g;
  }

  /// English sentences close to the draft's but meaning something else.
  wrongMeanings(draft, count) {
    const out = [];
    const english = new Set([draft.sentence.english]);
    const chinese = new Set([draft.sentence.chinese, ...draft.sentence.alternatives]);
    const slots = shuffle([...Array(draft.choices.length).keys()]);
    let tries = 0;
    while (out.length < count && tries < 60) {
      tries++;
      const slot = slots.length ? slots.shift() : randInt(Math.max(1, draft.choices.length));
      const v = this.build(draft.pattern, new Chooser(draft.choices, slot));
      if (!v || chinese.has(v.sentence.chinese) || english.has(v.sentence.english)) continue;
      english.add(v.sentence.english);
      out.push(v.sentence.english);
    }
    tries = 0;
    while (out.length < count && tries < 60) {
      tries++;
      const v = this.makeDraft();
      if (!v || chinese.has(v.sentence.chinese) || english.has(v.sentence.english)) continue;
      english.add(v.sentence.english);
      out.push(v.sentence.english);
    }
    return out;
  }
}

// ---- English and Chinese helpers ----

const En = {
  cap: s => s.charAt(0).toUpperCase() + s.slice(1),
  join: words => words.filter(w => w).join(' '),
  statement: (...w) => En.cap(En.join(w)) + '.',
  question: (...w) => En.cap(En.join(w)) + '?',
  article(w) {
    const lower = w.toLowerCase();
    const vowel = 'aeiou'.includes(lower.charAt(0) || 'x');
    const an = vowel && !['uni', 'use', 'usu', 'eu', 'one'].some(p => lower.startsWith(p));
    return (an ? 'an ' : 'a ') + w;
  },
  number(n) {
    const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
      'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 === 0 ? '' : '-' + ones[n % 10]);
    const head = Math.floor(n / 100) === 1 ? 'a hundred' : `${ones[Math.floor(n / 100)]} hundred`;
    return n % 100 === 0 ? head : `${head} and ${En.number(n % 100)}`;
  },
  indefinite: n => (n.mass || has(Lexicon.usuallyPlural, n.zh) ? n.many : En.article(n.one)),
  counted(n, k) {
    const unit = n.measure?.unit, units = n.measure?.units;
    if (unit && units) return k === 1 ? `a ${unit} of ${n.many}` : `${En.number(k)} ${units} of ${n.many}`;
    return k === 1 ? En.article(n.one) : `${En.number(k)} ${n.many}`;
  },
  demonstrative(n, near) {
    const d = near ? 'this' : 'that';
    if (n.measure?.unit) return `${d} ${n.measure.unit} of ${n.many}`;
    return `${d} ${n.one}`;
  },
};

const Zh = {
  digits: ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'],
  number(n, beforeMeasure = true) {
    const d = Zh.digits;
    if (n === 2) return beforeMeasure ? '两' : '二';
    if (n < 10) return d[n];
    if (n < 20) return '十' + (n === 10 ? '' : d[n - 10]);
    if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 === 0 ? '' : d[n % 10]);
    const hundreds = Math.floor(n / 100);
    const head = (hundreds === 2 && beforeMeasure ? '两' : d[hundreds]) + '百';
    const rest = n % 100;
    if (rest === 0) return head;
    if (rest < 10) return head + '零' + d[rest];
    if (rest < 20) return head + '一十' + (rest === 10 ? '' : d[rest - 10]);
    return head + Zh.number(rest, false);
  },
};

const PLACE_JOBS = Lexicon.places.flatMap(p => p.staff);
const PRICE_STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 20, 25, 30, 35, 40, 45, 50, 60, 80, 100,
  120, 150, 180, 200, 250, 300, 350, 400, 500, 600];
const needs = (o = {}) => Object.assign({
  skill: false, likeable: false, dynamic: false, places: null, nounObject: false, habitual: false,
  perfect: false, ongoing: false, noPeople: false, timed: false, plain: false,
}, o);
const none = x => x === undefined || x === null;

/// Fills in sentence patterns one random choice at a time, keeping to the lexicon's meaning rules.
class Builder {
  constructor(v, c) { this.v = v; this.c = c; this.tags = new Set(); }

  knows(word) { return this.v.knows(word); }

  pick(xs) {
    const i = this.c.index(xs.length);
    return i === null ? undefined : xs[i];
  }

  /// A yes/no choice; always false when `allowed` is false (without using a slot).
  flag(percent, allowed = true) {
    if (!allowed) return false;
    return (this.c.index(100) ?? 100) < percent;
  }

  // ---- People ----

  fits(s, who, notFor = []) {
    return s.roleTags.every(t => (who.length === 0 || !disjoint(t, who)) && disjoint(t, notFor));
  }

  worksAt(place, s) {
    if (!this.fits(s, ['adult'], ['elderly'])) return false;
    return s.roles.every(r => (place.staff.length === 0 ? !has(PLACE_JOBS, r) : has(place.staff, r)));
  }

  subject({ pronounsOnly = false, pair = false, excluding = null } = {}) {
    let kinds = Array(6).fill(0);
    const v = this.v;
    if (!pronounsOnly && v.roles.length) {
      if (v.roles.some(r => r.bare !== null)) kinds.push(1);
      kinds.push(2, 2);
      if (pair && this.knows('和')) kinds.push(3);
    }
    if (!v.pronouns.length) kinds = kinds.filter(k => k !== 0);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    let result;
    switch (kind) {
      case 0: result = this.pick(v.pronouns); break;
      case 1: { const r = this.pick(v.roles.filter(r => r.bare !== null)); result = r ? this.bareRole(r) : null; break; }
      case 2: result = this.ownedRole(); break;
      default: {
        const a = this.pick(v.pronouns.filter(p => p.person !== 'plural'));
        if (!a) return null;
        const b = this.familiar(a);
        if (!b) return null;
        result = this.both(a, b);
      }
    }
    if (result && excluding && (result.zh === excluding.zh || result.en === excluding.en)) return null;
    return result ?? null;
  }

  bareRole(r) {
    const en = r.bare ?? `the ${r.one}`;
    return new Subject({ zh: r.zh, en, obj: en, poss: `${en}'s`, possPron: `${en}'s`, person: 'third', gender: r.gender, roles: [r.zh] });
  }

  /// "my friend" (我的朋友), "his mum" (他妈妈).
  ownedRole(fixed = null, allowed = () => true) {
    const owner = fixed ?? this.pick(this.v.pronouns.filter(p => p.zh !== '你们'));
    if (!owner) return null;
    const r = this.pick(this.v.roles.filter(x => x.ownable && allowed(x)));
    if (!r) return null;
    if (!r.family && !this.knows('的')) return null;
    if (r.spouse && (owner.person === 'plural' || owner.gender === r.gender)) return null;
    if (owner.person === 'plural' && r.job && !has(['老师', '校长'], r.zh)) return null;
    const en = `${owner.poss} ${r.one}`;
    return new Subject({ zh: owner.zh + (r.family ? '' : '的') + r.zh, en, obj: en, poss: `${en}'s`, possPron: `${en}'s`,
      person: 'third', gender: r.gender, roles: [r.zh] });
  }

  /// Family or a friend: Mum, my older brother, his friend.
  familiar(s) {
    const bare = this.v.roles.filter(r => r.familiar && r.bare !== null);
    const kinds = [1, 1];
    if (bare.length) kinds.push(0);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    let r;
    if (kind === 0) { const x = this.pick(bare); r = x ? this.bareRole(x) : null; }
    else r = this.ownedRole(null, x => x.familiar);
    if (!r || r.zh === s?.zh || (s?.zh === '我' && r.zh.startsWith('我们'))) return null;
    return r;
  }

  /// "Mum and I" / 我和妈妈.
  both(a, b) {
    const [first, second] = b.zh === '我' ? [b, a] : [a, b];
    const en = first.zh === '我' ? `${second.en} and I` : `${first.en} and ${second.en}`;
    const obj = first.zh === '我' ? `${second.obj} and me` : `${first.obj} and ${second.obj}`;
    return new Subject({ zh: `${a.zh}和${b.zh}`, en, obj, poss: '', possPron: '', person: 'plural', roles: a.roles.concat(b.roles) });
  }

  personObject(s) {
    const v = this.v;
    const options = v.roles.filter(r => r.bare !== null);
    const kinds = (v.pronouns.length ? [0, 0] : []).concat(options.length ? [1] : []).concat(v.roles.length ? [2] : []);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    let o;
    if (kind === 0) o = this.pick(v.pronouns);
    else if (kind === 1) { const r = this.pick(options); o = r ? this.bareRole(r) : null; }
    else o = this.ownedRole();
    if (!o) return null;
    if (s && (s.zh === o.zh || s.en === o.en)) return null;
    if (s && sameSet([s.zh, o.zh], ['我', '我们'])) return null;
    return o;
  }

  // ---- Predicates ----

  /// A verb with its object, or an activity, that this subject would do.
  predicate(subject, n = needs()) {
    const v = this.v;
    const acts = n.nounObject ? [] : v.activities.filter(a =>
      (!n.skill || a.skill) && (!n.likeable || (a.likeable && !a.episodic))
      && (!n.habitual || !a.episodic) && (!n.perfect || a.perfect) && (!n.plain || a.plain)
      && (n.places === null ? true : !disjoint(a.places, n.places))
      && (subject ? this.fits(subject, a.who, a.notFor) : true));
    const canPeople = !n.nounObject && !n.skill && !n.noPeople && n.places === null
      && (v.pronouns.length > 0 || v.roles.some(r => r.bare !== null));
    const verbs = v.verbs.filter(e =>
      (!n.skill || e.verb.skill) && (!(n.dynamic || n.likeable) || !e.verb.stative)
      && (!(n.habitual || n.likeable) || !e.verb.episodic) && (!n.likeable || e.verb.likeable)
      && (!n.timed || e.verb.timed)
      && (!n.perfect || e.verb.perfect) && (!n.ongoing || e.verb.ongoing)
      && (n.places === null ? true : !disjoint(e.verb.places, n.places))
      && (subject ? this.fits(subject, e.verb.who) : true)
      && (this.objects(e, n, subject).length > 0
        || (e.verb.people && canPeople && (e.verb.ownRelative.length === 0 || subject?.isPronoun === true))));
    const kinds = [];
    if (acts.length) kinds.push(0, 0);
    if (verbs.length) kinds.push(1, 1, 1);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    if (kind === 0) {
      const a = this.pick(acts);
      if (!a) return null;
      return { zh: a.zh, general: a.forms, one: a.forms, stative: false, skill: a.skill, likeable: a.likeable, places: a.places,
        verb: null, objectIsNoun: false, episodic: a.episodic, perfect: a.perfect, ongoing: true, hasPerson: false, timed: true, plain: a.plain };
    }
    const e = this.pick(verbs);
    if (!e) return null;
    const peopleOK = e.verb.people && canPeople && (e.verb.ownRelative.length === 0 || subject?.isPronoun === true);
    const nouns = this.objects(e, n, subject);
    const objectKinds = (nouns.length ? [0, 0, 0] : []).concat(peopleOK ? [1] : []);
    const objectKind = this.pick(objectKinds);
    if (none(objectKind)) return null;
    if (objectKind === 0) {
      const noun = this.pick(nouns);
      if (!noun) return null;
      return { zh: e.verb.zh + noun.zh, general: e.verb.forms.with(noun.many), one: e.verb.forms.with(En.indefinite(noun)),
        stative: e.verb.stative, skill: e.verb.skill, likeable: !e.verb.stative && !e.verb.episodic, places: e.verb.places,
        verb: e.verb, objectIsNoun: true, episodic: e.verb.episodic, perfect: e.verb.perfect, ongoing: e.verb.ongoing,
        hasPerson: false, timed: e.verb.timed, plain: true };
    }
    let o;
    if (e.verb.ownRelative.length && subject) o = this.ownedRole(subject, r => has(e.verb.ownRelative, r.zh));
    else o = this.personObject(subject);
    if (!o) return null;
    return { zh: e.verb.zh + o.zh, general: e.verb.forms.with(o.obj), one: e.verb.forms.with(o.obj),
      stative: e.verb.stative, skill: false, likeable: !e.verb.stative && !e.verb.episodic, places: [],
      verb: e.verb, objectIsNoun: false, episodic: e.verb.episodic, perfect: e.verb.perfect, ongoing: e.verb.ongoing,
      hasPerson: true, timed: e.verb.timed, plain: true };
  }

  objects(e, n, subject) {
    let nouns = e.nouns;
    if (subject?.gender !== 'female') nouns = nouns.filter(x => !has(Lexicon.womensClothes, x.zh));
    if (n.timed && e.verb.zh === '写') nouns = nouns.filter(x => x.zh === '信');
    if (n.habitual && e.verb.zh === '买') nouns = nouns.filter(x => Lexicon.habitualBuy(x));
    if (n.places && sameSet(n.places, ['eat']) && e.verb.zh === '吃') nouns = nouns.filter(x => has(Lexicon.meals, x.zh));
    return nouns;
  }

  // ---- Time ----

  time(kinds, long = false) {
    return this.pick(this.v.times.filter(t => has(kinds, t.kind) && (long || !t.long))) ?? null;
  }

  maybeTime(kinds, percent = 50, long = false) {
    const options = this.v.times.filter(t => has(kinds, t.kind) && (long || !t.long));
    if (!options.length || !this.flag(percent)) return null;
    return this.pick(options) ?? null;
  }

  /// Chinese sentence with an alternative that puts the time word first.
  sentence(zh, en, subject, time, question = false) {
    const end = question ? '？' : '。';
    let alternatives = [];
    if (time && zh.startsWith(subject.zh + time.zh)) {
      alternatives.push(time.zh + subject.zh + dropChars(zh, chars(subject.zh).length + chars(time.zh).length) + end);
    }
    if (subject.zh.includes('和') && subject.poss === '' && zh.startsWith(subject.zh)) {
      const parts = subject.zh.split('和');
      if (parts.length === 2) {
        const swapped = parts[1] + '和' + parts[0];
        alternatives = alternatives.concat([zh + end, ...alternatives].filter(x => x.startsWith(subject.zh))
          .map(x => swapped + dropChars(x, chars(subject.zh).length)));
      }
    }
    return new Sentence(zh + end, en, alternatives);
  }

  get likeableNouns() {
    return this.v.nouns.filter(n => !disjoint(n.tags, ['food', 'drink', 'animal', 'music', 'language', 'subject']) && n.zh !== '水');
  }

  count(max) { return this.pick([1, 1, 2, 2, 3, 4, 5].filter(k => k <= max)) ?? null; }

  fitsGender(a, b) { return a === 'any' || b === 'any' || a === b; }

  // ---- Patterns ----

  /// 我（每天/昨天/明天）（不/没）喝茶（了）（吗）
  action() {
    const s = this.subject({ pair: true });
    if (!s) return null;
    let t = this.maybeTime(['habit', 'past', 'future']);
    const habit = t === null || t.kind === 'habit';
    const p = this.predicate(s, needs({ habitual: habit, timed: t !== null, plain: true }));
    if (!p) return null;
    if (p.stative && t) return null;
    if (!t && p.verb === null) {
      t = this.time(['habit']);
      if (!t) return null;
    }
    if (t && Lexicon.timeClash[p.zh]?.includes(t.zh)) return null;
    if (t && t.zh.includes('星期') && !Lexicon.weekly(p.zh)) return null;
    const tz = t?.zh ?? '', te = t?.en ?? '';
    const ask = this.flag(25, s.canAsk && this.knows('吗'));
    switch (t?.kind) {
      case 'past':
        if (ask) return this.sentence(`${s.zh}${tz}${p.zh}了吗`, En.question('did', s.en, p.one.base, te), s, t, true);
        if (this.flag(30, this.knows('没'))) return this.sentence(`${s.zh}${tz}没${p.zh}`, En.statement(s.en, "didn't", p.one.base, te), s, t);
        if (!this.knows('了')) return null;
        return this.sentence(`${s.zh}${tz}${p.zh}了`, En.statement(s.en, p.one.past, te), s, t);
      case 'future':
        if (ask) return this.sentence(`${s.zh}${tz}${p.zh}吗`, En.question('will', s.en, p.one.base, te), s, t, true);
        if (this.flag(25, this.knows('不'))) return this.sentence(`${s.zh}${tz}不${p.zh}`, En.statement(s.en, "won't", p.one.base, te), s, t);
        return this.sentence(`${s.zh}${tz}${p.zh}`, En.statement(s.en, 'will', p.one.base, te), s, t);
      default:
        if (ask) return this.sentence(`${s.zh}${tz}${p.zh}吗`, En.question(s.doAux, s.en, p.general.base, te), s, t, true);
        if (!t && this.flag(25, this.knows('不'))) return this.sentence(`${s.zh}不${p.zh}`, En.statement(s.en, s.dont, p.general.base), s, null);
        return this.sentence(`${s.zh}${tz}${p.zh}`, En.statement(s.en, s.present(p.general), te), s, t);
    }
  }

  /// 我想/喜欢/会 + verb; 你想吃什么？
  modal() {
    const m = this.pick(['想', '喜欢', '会'].filter(w => this.knows(w)));
    if (!m) return null;
    const s = this.subject();
    if (!s) return null;
    const ask = this.flag(25, s.canAsk && this.knows('吗'));
    const not = !ask && this.flag(25, this.knows('不'));
    const q = ask ? '吗' : '', n = not ? '不' : '';
    if (m === '想') {
      if (this.flag(20, s.canAsk && this.knows('什么'))) {
        const e = this.pick(this.v.verbs.filter(x => !x.verb.stative && x.nouns.length && this.fits(s, x.verb.who)));
        if (e) return this.sentence(`${s.zh}想${e.verb.zh}什么`, En.question('what', s.doAux, s.en, 'want to', e.verb.forms.base), s, null, true);
      }
      const p = this.predicate(s, needs({ dynamic: true }));
      if (!p) return null;
      const en = ask ? En.question(s.doAux, s.en, 'want to', p.one.base)
        : not ? En.statement(s.en, s.dont, 'want to', p.one.base)
          : En.statement(s.en, s.third ? 'wants to' : 'want to', p.one.base);
      return this.sentence(`${s.zh}${n}想${p.zh}${q}`, en, s, null, ask);
    }
    if (m === '喜欢') {
      if (this.flag(35)) {
        const obj = this.pick(this.likeableNouns);
        if (obj) {
          const en = ask ? En.question(s.doAux, s.en, 'like', obj.many)
            : not ? En.statement(s.en, s.dont, 'like', obj.many)
              : En.statement(s.en, s.third ? 'likes' : 'like', obj.many);
          return this.sentence(`${s.zh}${n}喜欢${obj.zh}${q}`, en, s, null, ask);
        }
      }
      const p = this.predicate(s, needs({ likeable: true, habitual: true }));
      if (!p) return null;
      const en = ask ? En.question(s.doAux, s.en, 'like', p.general.ing)
        : not ? En.statement(s.en, s.dont, 'like', p.general.ing)
          : En.statement(s.en, s.third ? 'likes' : 'like', p.general.ing);
      return this.sentence(`${s.zh}${n}喜欢${p.zh}${q}`, en, s, null, ask);
    }
    const p = this.predicate(s, needs({ skill: true }));
    if (!p) return null;
    const en = ask ? En.question('can', s.en, p.general.base)
      : not ? En.statement(s.en, "can't", p.general.base)
        : En.statement(s.en, 'can', p.general.base);
    return this.sentence(`${s.zh}${n}会${p.zh}${q}`, en, s, null, ask);
  }

  /// 他在看书（呢）; 你在看什么？
  progressive() {
    if (!this.knows('在')) return null;
    const s = this.subject();
    if (!s) return null;
    if (this.flag(20, s.canAsk && this.knows('什么'))) {
      const e = this.pick(this.v.verbs.filter(x => !x.verb.stative && x.verb.ongoing && x.nouns.length && this.fits(s, x.verb.who)));
      if (e) return this.sentence(`${s.zh}在${e.verb.zh}什么`, En.question('what', s.be, s.en, e.verb.forms.ing), s, null, true);
    }
    const p = this.predicate(s, needs({ dynamic: true, ongoing: true }));
    if (!p) return null;
    const now = this.flag(25, this.v.times.some(t => t.kind === 'now')) ? this.v.times.find(t => t.kind === 'now') : null;
    const tz = now?.zh ?? '', te = now?.en ?? '';
    if (this.flag(25, s.canAsk && this.knows('吗'))) {
      return this.sentence(`${s.zh}${tz}在${p.zh}吗`, En.question(s.be, s.en, p.one.ing, te), s, now, true);
    }
    const ne = this.flag(50, this.knows('呢')) ? '呢' : '';
    return this.sentence(`${s.zh}${tz}在${p.zh}${ne}`, En.statement(s.en, s.be, p.one.ing, te), s, now);
  }

  /// 他（现在/昨天）（不）在家（吗）; 你在哪儿？
  whereIs() {
    if (!this.knows('在')) return null;
    const s = this.subject();
    if (!s) return null;
    if (this.flag(20, s.canAsk && this.knows('哪儿'))) {
      return this.sentence(`${s.zh}在哪儿`, En.question('where', s.be, s.en), s, null, true);
    }
    const place = this.pick(this.v.places);
    if (!place) return null;
    const t = this.maybeTime(['now', 'today', 'past', 'future'], 40);
    const tz = t?.zh ?? '', te = t?.en ?? '';
    const ask = this.flag(20, s.canAsk && this.knows('吗'));
    const not = !ask && this.flag(25, this.knows('不'));
    const zh = `${s.zh}${tz}${not ? '不' : ''}在${place.zh}${ask ? '吗' : ''}`;
    let en;
    switch (t?.kind) {
      case 'past': en = ask ? En.question(s.was, s.en, place.at, te) : En.statement(s.en, not ? s.wasnt : s.was, place.at, te); break;
      case 'future': en = ask ? En.question('will', s.en, 'be', place.at, te) : En.statement(s.en, not ? "won't be" : 'will be', place.at, te); break;
      default: en = ask ? En.question(s.be, s.en, place.at, te) : En.statement(s.en, not ? s.notBe : s.be, place.at, te);
    }
    return this.sentence(zh, en, s, t, ask);
  }

  /// 我（每天）在图书馆看书; 你在哪儿吃饭？
  atPlace() {
    if (!this.knows('在')) return null;
    const s = this.subject({ pair: true });
    if (!s) return null;
    const place = this.pick(this.v.places.filter(p => p.tags.length));
    if (!place) return null;
    const p = this.predicate(s, needs({ dynamic: true, places: place.tags, habitual: true }));
    if (!p) return null;
    if (has(place.tags, 'work') && p.zh !== '工作') return null;
    if (has(place.tags, 'school') && !this.fits(s, ['student', 'teacher'])) return null;
    if (p.zh === '工作' && !this.worksAt(place, s)) return null;
    if (this.flag(15, s.canAsk && this.knows('哪儿'))) {
      return this.sentence(`${s.zh}在哪儿${p.zh}`, En.question('where', s.doAux, s.en, p.general.base), s, null, true);
    }
    if (this.flag(20, s.canAsk && this.knows('吗'))) {
      return this.sentence(`${s.zh}在${place.zh}${p.zh}吗`, En.question(s.doAux, s.en, p.general.base, place.at), s, null, true);
    }
    if (this.flag(20, this.knows('不'))) {
      return this.sentence(`${s.zh}不在${place.zh}${p.zh}`, En.statement(s.en, s.dont, p.general.base, place.at), s, null);
    }
    const t = this.maybeTime(['habit'], 35);
    if (place.zh === '饭馆' && t?.zh === '早上') return null;
    return this.sentence(`${s.zh}${t?.zh ?? ''}在${place.zh}${p.zh}`, En.statement(s.en, s.present(p.general), place.at, t?.en ?? ''), s, t);
  }

  /// 我明天去北京; 他坐飞机去上海; 你去哪儿？
  go() {
    if (!this.knows('去')) return null;
    const s = this.subject({ pair: true });
    if (!s) return null;
    const v = this.v;
    if (this.flag(12, s.canAsk && this.knows('哪儿'))) {
      return this.sentence(`${s.zh}去哪儿`, En.question('where', s.be, s.en, 'going'), s, null, true);
    }
    if (this.flag(10, s.canAsk && this.knows('什么时候'))) {
      const place = this.pick(v.places.filter(p => p.kind !== 'daily'));
      if (place) return this.sentence(`${s.zh}什么时候${place.go}${place.zh}`, En.question('when', s.be, s.en, 'going', place.to), s, null, true);
    }
    if (this.flag(10, s.canAsk && this.knows('怎么'))) {
      const place = this.pick(v.places);
      if (place) return this.sentence(`${s.zh}怎么${place.go}${place.zh}`, En.question('how', s.doAux, s.en, 'get', place.to), s, null, true);
    }
    const t = this.maybeTime(['habit', 'past', 'future', 'today'], 60, true);
    const habit = t === null || t.kind === 'habit';
    const places = v.places.filter(p => {
      if (habit) return p.kind === 'daily';
      if (t?.long === true) return p.kind === 'trip';
      if (p.kind === 'trip' && t?.zh.includes('晚上')) return false;
      return true;
    });
    const place = this.pick(places);
    if (!place) return null;
    const tz = t?.zh ?? '', te = t?.en ?? '';
    const past = t?.kind === 'past';
    const soon = t?.kind === 'future' || t?.kind === 'today';
    const le = past ? '了' : '';
    if (past && !this.knows('了')) return null;
    const goForms = VF('go', 'goes', 'went', 'going');

    const ways = has(Lexicon.rooms, place.zh) ? [] : v.transports.filter(w => has(w.kinds, place.kind));
    if (ways.length && this.flag(25)) {
      const way = this.pick(ways);
      if (way) {
        this.tags.add('transport');
        const en = past ? En.statement(s.en, 'went', place.to, way.en, te)
          : soon ? En.statement(s.en, s.be, 'going', place.to, way.en, te)
            : En.statement(s.en, s.present(goForms), place.to, way.en, te);
        return this.sentence(`${s.zh}${tz}${way.zh}${place.go}${place.zh}${le}`, en, s, t);
      }
    }
    if (place.tags.length && this.flag(30)) {
      const p = this.predicate(s, needs({ dynamic: true, places: place.tags, habitual: habit }));
      if (p && (p.zh !== '工作' || this.worksAt(place, s)) && (!has(place.tags, 'work') || p.zh === '工作')
        && (!has(Lexicon.rooms, place.zh) || has(['上课', '考试', '学习', '工作'], p.zh))) {
        this.tags.add('purpose');
        const en = past ? En.statement(s.en, 'went', place.to, 'to', p.one.base, te)
          : soon ? En.statement(s.en, s.be, 'going', place.to, 'to', p.one.base, te)
            : En.statement(s.en, s.present(goForms), place.to, 'to', p.general.base, te);
        return this.sentence(`${s.zh}${tz}${place.go}${place.zh}${p.zh}${le}`, en, s, t);
      }
    }
    const ask = this.flag(20, s.canAsk && this.knows('吗'));
    const not = !ask && this.flag(20, this.knows(past ? '没' : '不'));
    if (past) {
      if (ask) return this.sentence(`${s.zh}${tz}${place.go}${place.zh}了吗`, En.question('did', s.en, 'go', place.to, te), s, t, true);
      if (not) return this.sentence(`${s.zh}${tz}没${place.go}${place.zh}`, En.statement(s.en, "didn't go", place.to, te), s, t);
      return this.sentence(`${s.zh}${tz}${place.go}${place.zh}了`, En.statement(s.en, 'went', place.to, te), s, t);
    }
    if (soon) {
      if (ask) return this.sentence(`${s.zh}${tz}${place.go}${place.zh}吗`, En.question(s.be, s.en, 'going', place.to, te), s, t, true);
      return this.sentence(`${s.zh}${tz}${not ? '不' : ''}${place.go}${place.zh}`, En.statement(s.en, not ? s.notBe : s.be, 'going', place.to, te), s, t);
    }
    if (ask) return this.sentence(`${s.zh}${tz}${place.go}${place.zh}吗`, En.question(s.doAux, s.en, 'go', place.to, te), s, t, true);
    if (not && !t) return this.sentence(`${s.zh}不${place.go}${place.zh}`, En.statement(s.en, s.dont, 'go', place.to), s, null);
    return this.sentence(`${s.zh}${tz}${place.go}${place.zh}`, En.statement(s.en, s.present(goForms), place.to, te), s, t);
  }

  /// 他是老师; 她是我的朋友; 我是中国人; 这是书; 他是谁？
  be() {
    if (!this.knows('是')) return null;
    const v = this.v;
    const kinds = [0, 0, 1, 1];
    if (v.nationalities.length) kinds.push(2);
    if (this.knows('这') || this.knows('那')) kinds.push(3);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    const ask = this.flag(20, this.knows('吗'));
    const not = !ask && this.flag(20, this.knows('不'));
    const shi = (not ? '不' : '') + '是';
    const q = ask ? '吗' : '';
    switch (kind) {
      case 0: {
        const s = this.subject({ pronounsOnly: true });
        if (!s) return null;
        if (this.flag(15, s.canAsk && this.knows('谁'))) return this.sentence(`${s.zh}是谁`, En.question('who', s.be, s.en), s, null, true);
        const r = this.pick(v.roles.filter(x => x.job && this.fitsGender(x.gender, s.gender)));
        if (!r) return null;
        if (ask && !s.canAsk) return null;
        const what = s.person === 'plural' ? r.many : En.article(r.one);
        const en = ask ? En.question(s.be, s.en, what) : En.statement(s.en, not ? s.notBe : s.be, what);
        return this.sentence(`${s.zh}${shi}${r.zh}${q}`, en, s, null, ask);
      }
      case 1: {
        const s = this.subject({ pronounsOnly: true });
        if (!s || s.person === 'plural') return null;
        const owned = this.ownedRole(null, x => x.familiar || has(['老师', '医生', '学生'], x.zh));
        if (!owned || !this.fitsGender(owned.gender, s.gender) || owned.zh.startsWith(s.zh) || (s.zh === '我' && owned.zh.startsWith('我'))) return null;
        if (owned.roles.some(r => Lexicon.roles.find(x => x.zh === r)?.family === true) && s.zh !== '他' && s.zh !== '她') return null;
        if (this.flag(15, this.knows('谁'))) return this.sentence(`${owned.zh}是谁`, En.question('who', 'is', owned.en), owned, null, true);
        if (ask && !s.canAsk) return null;
        const en = ask ? En.question(s.be, s.en, owned.en) : En.statement(s.en, not ? s.notBe : s.be, owned.en);
        return this.sentence(`${s.zh}${shi}${owned.zh}${q}`, en, s, null, ask);
      }
      case 2: {
        const s = this.subject({ pronounsOnly: true });
        if (!s) return null;
        const n = this.pick(v.nationalities);
        if (!n) return null;
        if (ask && !s.canAsk) return null;
        const en = ask ? En.question(s.be, s.en, n.en) : En.statement(s.en, not ? s.notBe : s.be, n.en);
        return this.sentence(`${s.zh}${shi}${n.zh}${q}`, en, s, null, ask);
      }
      default: {
        const near = this.pick(['这', '那'].filter(w => this.knows(w))) === '这';
        const d = near ? '这' : '那';
        const thisS = new Subject({ zh: d, en: near ? 'this' : 'that', person: 'third' });
        if (this.flag(15, this.knows('什么'))) return this.sentence(`${d}是什么`, En.question('what is', thisS.en), thisS, null, true);
        const concrete = ['thing', 'device', 'clothes', 'readable', 'food', 'drink', 'animal'];
        const n = this.pick(v.nouns.filter(x => !x.plural && !disjoint(x.tags, concrete) && disjoint(x.tags, ['relative', 'watchable', 'music', 'writing'])));
        if (!n) return null;
        const what = En.indefinite(n);
        const en = ask ? En.question('is', thisS.en, what) : En.statement(thisS.en, not ? "isn't" : 'is', what);
        return this.sentence(`${d}${shi}${n.zh}${q}`, en, thisS, null, ask);
      }
    }
  }

  /// 我有两只猫; 他没有车; 你有几个孩子？; 我昨天买了三本书; 我要一杯茶
  have() {
    const s = this.subject();
    if (!s) return null;
    const v = this.v;
    const kinds = [];
    if (this.knows('有')) kinds.push(0, 0, 0, 1);
    if (this.knows('了')) kinds.push(2, 2);
    if (this.knows('要')) kinds.push(3);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    switch (kind) {
      case 0: {
        const n = this.pick(v.nouns.filter(x => x.measure && x.ownable && (s.gender === 'female' || !has(Lexicon.womensClothes, x.zh))));
        if (!n) return null;
        const m = n.measure;
        const k = this.count(n.maxCount);
        if (k === null) return null;
        if (this.flag(20, s.canAsk && this.knows('几') && n.maxCount > 1)) {
          const what = m.unit ? `${m.units ?? m.unit} of ${n.many}` : n.many;
          return this.sentence(`${s.zh}有几${m.zh}${n.zh}`, En.question('how many', what, s.doAux, s.en, 'have'), s, null, true);
        }
        if (this.flag(20, s.canAsk && this.knows('吗'))) {
          const what = has(n.tags, 'relative') ? `any ${n.many}` : En.indefinite(n);
          return this.sentence(`${s.zh}有${n.zh}吗`, En.question(s.doAux, s.en, 'have', what), s, null, true);
        }
        return this.sentence(`${s.zh}有${Zh.number(k)}${m.zh}${n.zh}`, En.statement(s.en, s.has, En.counted(n, k)), s, null);
      }
      case 1: {
        if (!this.knows('没')) return null;
        const n = this.pick(v.nouns.filter(x => x.ownable));
        if (!n) return null;
        const what = n.maxCount === 1 ? En.indefinite(n) : `any ${n.many}`;
        return this.sentence(`${s.zh}没有${n.zh}`, En.statement(s.en, s.dont, 'have', what), s, null);
      }
      case 2: {
        const e = this.pick(v.verbs.filter(x => x.verb.counted && this.fits(s, x.verb.who)));
        if (!e) return null;
        const n = this.pick(e.nouns.filter(x => x.measure));
        if (!n) return null;
        const m = n.measure;
        const k = this.count(n.maxCount);
        if (k === null) return null;
        let t = this.maybeTime(['past'], 60);
        if (t && t.zh.includes('星期') && !Lexicon.weekly(e.verb.zh + n.zh)) t = null;
        return this.sentence(`${s.zh}${t?.zh ?? ''}${e.verb.zh}了${Zh.number(k)}${m.zh}${n.zh}`,
          En.statement(s.en, e.verb.forms.past, En.counted(n, k), t?.en ?? ''), s, t);
      }
      default: {
        const n = this.pick(v.nouns.filter(x => x.measure && !disjoint(x.tags, ['food', 'drink'])));
        if (!n) return null;
        const m = n.measure;
        const k = this.count(Math.min(n.maxCount, 3));
        if (k === null) return null;
        return this.sentence(`${s.zh}要${Zh.number(k)}${m.zh}${n.zh}`, En.statement(s.en, s.third ? 'wants' : 'want', En.counted(n, k)), s, null);
      }
    }
  }

  /// Something to describe, what it can be described as, and the noun if it's a thing.
  describable() {
    const v = this.v;
    const kinds = [0, 0, 0];
    if (this.knows('这') || this.knows('那')) kinds.push(1, 1, 1);
    if (this.knows('的')) kinds.push(2, 2);
    const places = v.places.filter(p => p.name !== null && !p.real);
    if (places.length) kinds.push(3);
    if (v.nouns.some(n => has(n.tags, 'language') || has(n.tags, 'subject'))) kinds.push(4);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    switch (kind) {
      case 0: {
        const s = this.subject();
        if (!s) return null;
        return { subject: s, targets: ['person'], noun: null };
      }
      case 1: {
        const n = this.pick(v.nouns.filter(x => x.measure && !has(x.tags, 'relative')));
        if (!n) return null;
        const m = n.measure;
        const near = this.pick(['这', '那'].filter(w => this.knows(w))) === '这';
        const s = new Subject({ zh: (near ? '这' : '那') + m.zh + n.zh, en: En.demonstrative(n, near), person: 'third' });
        return { subject: s, targets: this.targetsFor(n), noun: n };
      }
      case 2: {
        const owner = this.pick(v.pronouns.filter(p => p.person !== 'plural'));
        if (!owner) return null;
        const n = this.pick(v.nouns.filter(x => (x.ownable && !has(x.tags, 'relative')) || has(x.tags, 'clothes')));
        if (!n) return null;
        const s = new Subject({ zh: `${owner.zh}的${n.zh}`, en: `${owner.poss} ${n.plural ? n.many : n.one}`, person: n.plural ? 'plural' : 'third' });
        return { subject: s, targets: this.targetsFor(n), noun: n };
      }
      case 3: {
        const p = this.pick(places);
        if (!p || !p.name) return null;
        return { subject: new Subject({ zh: p.zh, en: p.name, obj: p.name, person: 'third' }), targets: ['place'], noun: null };
      }
      default: {
        const n = this.pick(v.nouns.filter(x => has(x.tags, 'language') || has(x.tags, 'subject')));
        if (!n) return null;
        return { subject: new Subject({ zh: n.zh, en: n.one, obj: n.one, person: 'third' }), targets: ['language'], noun: n };
      }
    }
  }

  targetsFor(n) {
    const t = [];
    if (has(n.tags, 'food')) t.push('food');
    if (has(n.tags, 'drink')) t.push('drink');
    if (has(n.tags, 'animal')) t.push('animal');
    if (!disjoint(n.tags, ['thing', 'device', 'clothes', 'furniture'])) t.push('thing');
    if (!disjoint(n.tags, ['readable', 'watchable'])) t.push('story');
    return t;
  }

  adjectivesFor(s, targets, noun) {
    return this.v.adjectives.filter(a => !disjoint(a.targets, targets)
      && (noun ? a.suitsNoun(noun) : true)
      && (!has(targets, 'person') || (has(a.targets, 'person') && a.suitsSubject(s)))
      && !(has(targets, 'place') && !has(a.targets, 'place')));
  }

  /// 这本书很贵; 我今天很忙; 汉语太难了; 公园大吗？
  adjective() {
    const d0 = this.describable();
    if (!d0) return null;
    const { subject: s, targets, noun } = d0;
    const a = this.pick(this.adjectivesFor(s, targets, noun));
    if (!a) return null;
    const t = has(targets, 'person') && a.state ? this.maybeTime(['today', 'past'], 30) : null;
    const tz = t?.zh ?? '', te = t?.en ?? '';
    const past = t?.kind === 'past';
    const be = past ? s.was : s.be;
    const hotCold = has(targets, 'person') && has(['冷', '热'], a.zh);
    let degrees = [0, 0, 0];
    if (this.knows('非常') && !hotCold) degrees.push(1);
    if (this.knows('太') && this.knows('了') && !past) degrees.push(2);
    if (this.knows('真') && !hotCold) degrees.push(3);
    if (this.knows('不')) degrees.push(4);
    if (this.knows('吗') && s.canAsk && !past) degrees.push(5);
    if (!this.knows('很')) degrees = degrees.filter(x => x !== 0);
    const d = this.pick(degrees);
    if (none(d)) return null;
    switch (d) {
      case 1: return this.sentence(`${s.zh}${tz}非常${a.zh}`, En.statement(s.en, be, 'very', a.en, te), s, t);
      case 2: {
        const unwelcome = ['累', '饿', '渴', '忙', '冷', '热', '贵', '远', '难', '旧', '小', '大', '胖', '瘦'];
        return this.sentence(`${s.zh}${tz}太${a.zh}了`, En.statement(s.en, be, has(unwelcome, a.zh) ? 'too' : 'so', a.en, te), s, t);
      }
      case 3: return this.sentence(`${s.zh}${tz}真${a.zh}`, En.statement(s.en, be, 'really', a.en, te), s, t);
      case 4: return this.sentence(`${s.zh}${tz}不${a.zh}`, En.statement(s.en, past ? s.wasnt : s.notBe, a.en, te), s, t);
      case 5: return this.sentence(`${s.zh}${tz}${a.zh}吗`, En.question(s.be, s.en, a.en, te), s, t, true);
      default: return this.sentence(`${s.zh}${tz}很${a.zh}`, En.statement(s.en, be, a.en, te), s, t);
    }
  }

  comparable(a, b) {
    return this.v.adjectives.filter(x => has(x.targets, 'person') && !has(['冷', '热', '饿', '渴'], x.zh) && x.suitsSubject(a) && x.suitsSubject(b));
  }

  /// 我比他高; 这本书比那本书贵; 学校比公园大
  compare() {
    if (!this.knows('比')) return null;
    const v = this.v;
    const places = v.places.filter(p => p.name !== null && !p.real);
    const kinds = [0, 0];
    if (this.knows('这') && this.knows('那')) kinds.push(1, 1);
    if (places.length > 1) kinds.push(2);
    if (v.nouns.filter(n => has(n.tags, 'language') || has(n.tags, 'subject')).length > 1) kinds.push(3);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    switch (kind) {
      case 0: {
        const a = this.subject();
        if (!a) return null;
        const b = this.subject({ excluding: a });
        if (!b || a.zh.includes(b.zh) || b.zh.includes(a.zh)) return null;
        const adj = this.pick(this.comparable(a, b));
        if (!adj) return null;
        return this.sentence(`${a.zh}比${b.zh}${adj.zh}`, En.statement(a.en, a.be, adj.comparative, 'than', b.obj), a, null);
      }
      case 1: {
        const n = this.pick(v.nouns.filter(x => x.measure && !has(x.tags, 'relative')));
        if (!n) return null;
        const m = n.measure;
        const adj = this.pick(v.adjectives.filter(x => !disjoint(x.targets, this.targetsFor(n)) && x.suitsNoun(n)));
        if (!adj) return null;
        const s = new Subject({ zh: `这${m.zh}${n.zh}`, en: En.demonstrative(n, true), person: 'third' });
        return this.sentence(`这${m.zh}${n.zh}比那${m.zh}${n.zh}${adj.zh}`, En.statement(s.en, 'is', adj.comparative, 'than that one'), s, null);
      }
      case 2: {
        const a = this.pick(places);
        if (!a) return null;
        const b = this.pick(places.filter(p => p !== a));
        if (!b || !a.name || !b.name) return null;
        const adj = this.pick(v.adjectives.filter(x => has(x.targets, 'place') && !has(['远', '近', '冷', '热'], x.zh)));
        if (!adj) return null;
        const s = new Subject({ zh: a.zh, en: a.name, obj: a.name, person: 'third' });
        return this.sentence(`${a.zh}比${b.zh}${adj.zh}`, En.statement(a.name, 'is', adj.comparative, 'than', b.name), s, null);
      }
      default: {
        const subjects = v.nouns.filter(n => has(n.tags, 'language') || has(n.tags, 'subject'));
        const a = this.pick(subjects);
        if (!a) return null;
        const b = this.pick(subjects.filter(n => n !== a && sameSet(n.tags, a.tags)));
        if (!b) return null;
        const adj = this.pick(v.adjectives.filter(x => has(x.targets, 'language')));
        if (!adj) return null;
        const s = new Subject({ zh: a.zh, en: a.one, obj: a.one, person: 'third' });
        return this.sentence(`${a.zh}比${b.zh}${adj.zh}`, En.statement(a.one, 'is', adj.comparative, 'than', b.one), s, null);
      }
    }
  }

  /// 今天很冷; 昨天天气很好; 明天会下雨
  weather() {
    const t = this.time(['today', 'past', 'future']);
    if (!t) return null;
    const it = new Subject({ zh: t.zh, en: 'it', obj: 'it', person: 'third' });
    const past = t.kind === 'past', future = t.kind === 'future';
    if (future && !this.knows('会')) return null;
    const hui = future ? '会' : '';
    if (this.flag(30)) {
      const w = this.pick(Lexicon.weatherEvents.filter(x => this.knows(x.zh)));
      if (!w) return null;
      if (past) {
        if (this.flag(30, this.knows('没'))) return this.sentence(`${t.zh}没${w.zh}`, En.statement("it didn't", w.base, t.en), it, null);
        if (!this.knows('了')) return null;
        return this.sentence(`${t.zh}${w.zh}了`, En.statement('it', w.past, t.en), it, null);
      }
      if (future) {
        if (this.flag(30, this.knows('不'))) return this.sentence(`${t.zh}不会${w.zh}`, En.statement("it won't", w.base, t.en), it, null);
        return this.sentence(`${t.zh}会${w.zh}`, En.statement('it will', w.base, t.en), it, null);
      }
      if (!this.knows('了')) return null;
      return this.sentence(`${t.zh}${w.zh}了`, En.statement('it is', w.base === 'rain' ? 'raining' : 'snowing', t.en), it, null);
    }
    if (!this.knows('很')) return null;
    const useWeather = this.knows('天气') && this.flag(40);
    const adjectives = this.v.adjectives.filter(a => has(a.targets, 'weather')).map(a => ({ zh: a.zh, en: a.en }));
    if (useWeather && this.knows('好')) adjectives.push({ zh: '好', en: 'nice' });
    const a = this.pick(adjectives);
    if (!a) return null;
    const who = useWeather ? 'the weather' : 'it';
    const be = past ? 'was' : future ? 'will be' : 'is';
    return this.sentence(`${t.zh}${useWeather ? '天气' : ''}${hui}很${a.zh}`, En.statement(who, be, a.en, t.en), it, null);
  }

  /// 这是我的书; 这本书是我的; 这是谁的手机？
  possession() {
    if (!this.knows('是') || !this.knows('的')) return null;
    const d = this.pick(['这', '那'].filter(w => this.knows(w)));
    if (!d) return null;
    const near = d === '这';
    const owned = this.v.nouns.filter(n => !n.plural && ((n.ownable && !has(n.tags, 'relative')) || has(n.tags, 'clothes')));
    const n = this.pick(owned);
    if (!n) return null;
    const thisS = new Subject({ zh: d, en: near ? 'this' : 'that', person: 'third' });
    if (this.flag(20, this.knows('谁'))) {
      return this.sentence(`${d}是谁的${n.zh}`, En.question('whose', n.one, 'is', thisS.en), thisS, null, true);
    }
    let owners = this.v.pronouns.filter(p => p.zh !== '你们' && p.person !== 'plural');
    const r = this.pick(this.v.roles.filter(x => x.bare !== null));
    if (r && this.flag(25)) owners = [this.bareRole(r)];
    const o = this.pick(owners);
    if (!o) return null;
    if (n.measure && this.flag(50)) {
      const m = n.measure;
      const s = new Subject({ zh: d + m.zh + n.zh, en: En.demonstrative(n, near), person: 'third' });
      const not = this.flag(20, this.knows('不'));
      return this.sentence(`${s.zh}${not ? '不' : ''}是${o.zh}的`, En.statement(s.en, not ? "isn't" : 'is', o.possPron), s, null);
    }
    const not = this.flag(20, this.knows('不'));
    return this.sentence(`${d}${not ? '不' : ''}是${o.zh}的${n.zh}`, En.statement(thisS.en, not ? "isn't" : 'is', o.poss, n.one), thisS, null);
  }

  /// 这本书多少钱？; 这杯咖啡二十块钱
  price() {
    const d = this.pick(['这', '那'].filter(w => this.knows(w)));
    if (!d) return null;
    const n = this.pick(this.v.nouns.filter(x => x.measure && Lexicon.prices[x.zh]));
    if (!n) return null;
    const m = n.measure, range = Lexicon.prices[n.zh];
    const s = new Subject({ zh: d + m.zh + n.zh, en: En.demonstrative(n, d === '这'), person: 'third' });
    if (this.flag(45, this.knows('多少钱'))) return this.sentence(`${s.zh}多少钱`, En.question('how much is', s.en), s, null, true);
    if (!this.knows('块钱')) return null;
    const k = this.pick(PRICE_STEPS.filter(x => x >= range[0] && x <= range[1]));
    if (none(k)) return null;
    if (k >= 100 && !this.knows('百')) return null;
    if (k % 100 !== 0 && k > 100 && k % 100 < 10 && !this.knows('零')) return null;
    return this.sentence(`${s.zh}${Zh.number(k)}块钱`, En.statement(s.en, 'costs', En.number(k), 'yuan'), s, null);
  }
}
