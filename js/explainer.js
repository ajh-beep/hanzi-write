// Splits a sentence into words and explains what each one does and why it sits where it does.
// Ported from HanziStudy/Models/SentenceExplainer.swift. The web app is now the main version: the 得
// explanations (repeated verb, how-it's-done adjective) are not in the Swift file.
'use strict';

const ROLE_TITLES = {
  subject: 'Subject', owner: 'Owner', time: 'When', place: 'Where', verb: 'Action', object: 'Object', description: 'Description',
  person: 'Person', number: 'Number', measure: 'Measure word', determiner: 'Which one', negation: 'Negative', question: 'Question',
  aspect: 'Particle', linker: 'Link', modal: 'Helping verb', adverb: 'Degree', connector: 'Connector', other: 'Word',
  repeat: 'Verb again', manner: 'How'
};

const fw = (py, meaning, role, note = null, isVerb = false) => ({ py, meaning, role, note, isVerb });

const FUNCTION_WORDS = {
  '吗': fw('ma', '(question)', 'question', 'Turns the statement into a yes/no question. The word order stays the same.'),
  '呢': fw('ne', '(softener)', 'aspect', 'Adds a friendly tone; after 在 + verb it stresses the action is happening right now.'),
  '吧': fw('ba', '(suggestion)', 'aspect', 'Makes a suggestion or checks a guess.'),
  '了': fw('le', '(done / changed)', 'aspect', 'Shows the action is complete, or that the situation has changed.'),
  '过': fw('guo', '(have done before)', 'aspect', 'After a verb, says this has happened at some time in the past: an experience.'),
  '着': fw('zhe', '(ongoing)', 'aspect', 'Shows a state that continues.'),
  '的': fw('de', "'s, of", 'linker', 'Links an owner or describer to the noun after it, like \'s. At the end it can mean "the one".'),
  '得': fw('de', "(how it's done)", 'linker', "Comes after a verb and introduces how well or how fast it's done."),
  '地': fw('de', '-ly', 'linker', 'Turns the describer before it into "…ly" for the verb after it.'),
  '很': fw('hěn', '(very)', 'adverb', 'Links the subject to an adjective. Here it usually just means "is", not a strong "very".'),
  '非常': fw('fēicháng', 'very', 'adverb', 'A stronger "very". It goes before the adjective.'),
  '太': fw('tài', 'too, so', 'adverb', 'With 了 at the end: "too…" or, as an exclamation, "so…".'),
  '真': fw('zhēn', 'really', 'adverb', '"Really", used like an exclamation.'),
  '有点儿': fw('yǒudiǎnr', 'a bit', 'adverb', '"A bit", usually about something unwelcome. It goes before the adjective.'),
  '一点儿': fw('yìdiǎnr', 'a bit', 'adverb', '"A bit". After an adjective it softens a comparison; with 也不/都不 it means "not at all".'),
  '最': fw('zuì', 'most', 'adverb', 'Makes the superlative: "most", "best".'),
  '更': fw('gèng', 'even more', 'adverb', '"Even more": the other thing is already so, this one more so.'),
  '多了': fw('duō le', 'much (more)', 'adverb', 'After the adjective in a 比 sentence: "much more".'),
  '越来越': fw('yuè lái yuè', 'more and more', 'adverb', 'Shows steady change. It goes before the adjective, with no 很.'),
  '不': fw('bù', 'not', 'negation', "Makes what follows negative: not, don't, won't."),
  '没': fw('méi', "didn't, haven't", 'negation', "Says something didn't happen or hasn't happened. It replaces 不 for the past and drops 了."),
  '没有': fw('méiyǒu', "don't have; not as", 'negation', 'The negative of 有. In a comparison, A 没有 B + adjective means "A isn\'t as … as B".', true),
  '是': fw('shì', 'is, am, are', 'verb', 'Links two nouns: "A is B". It isn\'t used before adjectives.', true),
  '有': fw('yǒu', 'have, there is', 'verb', '"Have", or with a place first, "there is". Its negative is always 没有.', true),
  '都': fw('dōu', 'all, both', 'adverb', '"All" or "both". It goes after the people or things it covers and before the verb.'),
  '也': fw('yě', 'also, too', 'adverb', '"Also" or, with 不, "either". It always goes before the verb, never at the end.'),
  '还': fw('hái', 'still, also', 'adverb', '"Still" or "also". Like most adverbs it goes before the verb.'),
  '已经': fw('yǐjīng', 'already', 'adverb', '"Already". It goes before the verb and usually comes with 了.'),
  '先': fw('xiān', 'first', 'adverb', '"First": marks the first of two actions.'),
  '然后': fw('ránhòu', 'then', 'connector', '"Then, afterwards": introduces the next action.'),
  '就': fw('jiù', 'then, right away', 'adverb', 'Links a condition or first event to what follows: "then", "as soon as".'),
  '想': fw('xiǎng', 'want to', 'modal', '"Want to / would like to". It goes before the main verb.'),
  '要': fw('yào', 'want, need, going to', 'modal', 'With a thing: "want". Before a verb: "want to", "need to" or "going to".', true),
  '会': fw('huì', 'can; will', 'modal', '"Can" for a learned skill, or "will" for a prediction. It goes before the main verb.'),
  '能': fw('néng', 'can, be able to', 'modal', '"Can" in the sense of being able to in this situation.'),
  '可以': fw('kěyǐ', 'may, can', 'modal', '"May, can": asks for or gives permission.'),
  '喜欢': fw('xǐhuan', 'like', 'verb', '"Like". It can be followed by a thing or by an activity ("like doing").', true),
  '把': fw('bǎ', '(takes the object)', 'linker', 'Brings the object before the verb to say what happens to it. The verb then needs a result, like 完.'),
  '被': fw('bèi', 'by (passive)', 'linker', 'Makes a passive: the thing before 被 has something done to it by the person after it.'),
  '比': fw('bǐ', 'than', 'linker', 'Compares: A 比 B + adjective = "A is more … than B". The adjective comes last, with no 很.'),
  '跟': fw('gēn', 'with, as', 'linker', '"With"; in 跟…一样 it means "as … as".'),
  '一样': fw('yíyàng', 'the same', 'description', '"The same". After 跟 + B it means "as … as B".'),
  '和': fw('hé', 'and', 'connector', '"And" between nouns or people. It doesn\'t join sentences or verbs.'),
  '给': fw('gěi', 'for, to', 'linker', '"For" or "to" a person. 给 + person goes before the verb.'),
  '在': fw('zài', 'at, in', 'linker'),
  '去': fw('qù', 'go (to)', 'verb', '"Go to": the place follows directly, with no word for "to".', true),
  '回': fw('huí', 'go back', 'verb', '"Go back": used for going home or back to your country.', true),
  '来': fw('lái', 'come', 'verb', '"Come", towards the speaker.', true),
  '到': fw('dào', 'arrive, get to', 'verb', '"Arrive at, get to".', true),
  '坐': fw('zuò', 'travel by, sit', 'verb', '"Travel by" (literally "sit"). 坐 + vehicle comes before 去 to say how you go.', true),
  '骑': fw('qí', 'ride', 'verb', '"Ride" a bike or horse. It comes before 去 to say how you go.', true),
  '完': fw('wán', 'finish', 'aspect', 'After a verb, says the action is finished.'),
  '一边': fw('yìbiān', 'while', 'connector', '一边 A 一边 B: doing A and B at the same time.'),
  '因为': fw('yīnwèi', 'because', 'connector', 'Gives the reason. Chinese usually puts the reason first.'),
  '所以': fw('suǒyǐ', 'so', 'connector', "Gives the result. Unlike English, it's normal to use 因为 and 所以 together."),
  '但是': fw('dànshì', 'but', 'connector', '"But": starts the contrasting part.'),
  '可是': fw('kěshì', 'but', 'connector', '"But", a little softer than 但是.'),
  '虽然': fw('suīrán', 'although', 'connector', '"Although". It\'s paired with 但是 in the second part.'),
  '如果': fw('rúguǒ', 'if', 'connector', '"If": sets up a condition. The result usually has 就.'),
  '除了': fw('chúle', 'apart from', 'connector', '除了…以外 with 还 means "as well as"; with 都 it means "except".'),
  '以外': fw('yǐwài', '(besides)', 'connector', 'Closes the 除了… phrase.'),
  '不仅': fw('bùjǐn', 'not only', 'connector', '"Not only"; the second part starts with 而且 ("but also").'),
  '不但': fw('búdàn', 'not only', 'connector', '"Not only"; the second part starts with 而且 ("but also").'),
  '而且': fw('érqiě', 'but also', 'connector', '"But also, and what\'s more": adds a second, often stronger point.'),
  '什么': fw('shénme', 'what', 'question', '"What". Question words stay where the answer would go, so the word order doesn\'t change.'),
  '什么时候': fw('shénme shíhou', 'when', 'question', '"When". Like other time words it comes before the verb.'),
  '哪儿': fw('nǎr', 'where', 'question', '"Where". It goes where the place would be in the answer.'),
  '谁': fw('shéi', 'who', 'question', '"Who". It goes where the person would be in the answer.'),
  '几': fw('jǐ', 'how many', 'question', '"How many" for small numbers. Like a number, it needs a measure word.'),
  '多少': fw('duōshao', 'how many, how much', 'question', '"How many / how much" for any amount; no measure word needed.'),
  '多少钱': fw('duōshao qián', 'how much (money)', 'question', '"How much does it cost?"'),
  '怎么': fw('zěnme', 'how', 'question', '"How". It goes before the verb.'),
  '这': fw('zhè', 'this', 'determiner', '"This". Before a noun it needs a measure word (这本书); 这个 on its own means "this one".'),
  '那': fw('nà', 'that', 'determiner', '"That". Before a noun it needs a measure word (那个人); 那个 on its own means "that one".'),
  '两': fw('liǎng', 'two', 'number', '"Two" before a measure word (二 is for counting and longer numbers).'),
  '块钱': fw('kuài qián', 'yuan', 'measure', "The everyday word for China's money unit (yuan)."),
};

const EXPLAIN_MEASURES = {
  '个': ['(general)', 'the general measure word'], '本': ['(books)', 'for books'],
  '张': ['(flat things)', 'for flat things like tables and tickets'], '只': ['(animals)', 'for animals'],
  '杯': ['cup, glass', '"a cup / glass of"'], '件': ['(clothes)', 'for clothes and matters'],
  '块': ['piece', '"a piece of"'], '辆': ['(vehicles)', 'for vehicles'],
  '条': ['(long things)', 'for long things like trousers and fish'], '碗': ['bowl', '"a bowl of"'],
  '瓶': ['bottle', '"a bottle of"'], '双': ['pair', '"a pair of"'],
  '把': ['(with handles)', 'for things with handles'], '部': ['(films)', 'for films'], '封': ['(letters)', 'for letters'],
};
const EXPLAIN_NUMBERS = {
  '一': 'one', '二': 'two', '三': 'three', '四': 'four', '五': 'five', '六': 'six', '七': 'seven', '八': 'eight', '九': 'nine', '十': 'ten', '百': 'hundred',
};

const CONTENT = (() => {
  const c = {};
  const add = (zh, meaning, kind) => {
    const old = c[zh];
    if (old) { if (!old.meaning.includes(meaning)) old.meaning = `${old.meaning} / ${meaning}`; }
    else c[zh] = { meaning, kind };
  };
  for (const p of Lexicon.pronouns) add(p.zh, p.zh === '你们' ? 'you (plural)' : p.obj === p.en ? p.en : `${p.en} / ${p.obj}`, 'person');
  for (const r of Lexicon.roles) add(r.zh, r.one, 'person');
  for (const n of Lexicon.nationalities) add(n.zh, `${n.en} (person)`, 'nationality');
  for (const n of Lexicon.nouns) add(n.zh, n.one, 'noun');
  for (const v of Lexicon.verbs) add(v.zh, v.forms.base, 'verb');
  for (const a of Lexicon.activities) add(a.zh, a.forms.base, 'verb');
  for (const p of Lexicon.places) add(p.zh, p.name ? p.name.replaceAll('the ', '') : 'home', 'place');
  for (const t of Lexicon.times) add(t.zh, t.en, 'time');
  for (const a of Lexicon.adjectives) add(a.zh, a.en, 'adjective');
  for (const w of Lexicon.weatherEvents) add(w.zh, w.base, 'weather');
  for (const t of Lexicon.transports) add(dropChars(t.zh, 1), t.en.replaceAll('by ', ''), 'vehicle');
  add('天气', 'weather', 'noun');
  add('时间', 'time', 'noun');
  add('东西', 'things', 'noun');
  return c;
})();

const Explainer = {
  words: null,

  loadWords() {
    if (this.words) return;
    this.words = new Map();
    for (const h of HanziData.all) for (const w of h.w) if (!this.words.has(w.w)) this.words.set(w.w, { py: w.p, meaning: w.m });
  },

  explain(sentence) {
    this.loadWords();
    const tokens = this.split(sentence.chinese);
    const parts = [];
    let verbSeen = false, subjectSeen = false;
    const noted = new Set();
    tokens.forEach((w, k) => {
      const prev = k > 0 ? tokens[k - 1] : null;
      const next = k + 1 < tokens.length ? tokens[k + 1] : null;
      let role, meaning, note = null, py = this.pinyin(w);
      const fn = this.mannerPart(w, k, tokens) ?? this.functionWord(w, prev, next, tokens, k);
      if (fn) {
        role = fn.role; meaning = fn.meaning; note = fn.note;
        if (fn.py) py = fn.py;
        if (fn.isVerb) verbSeen = true;
      } else if (CONTENT[w]) {
        const c = CONTENT[w];
        meaning = c.meaning;
        if (c.kind === 'person' && next && (next === '的' || CONTENT[next]?.kind === 'person')) {
          role = 'owner';
          note = next === '的'
            ? `The owner: ${w}的 means "${this.possessive(w)}".`
            : `The owner: before family members and close relations 的 is usually dropped, so ${w}${next} means "${this.possessive(w)} ${CONTENT[next]?.meaning ?? ''}".`;
        } else {
          [role, note] = this.contentRole(c.kind, prev, verbSeen, subjectSeen, tokens);
        }
        if (role === 'subject') subjectSeen = true;
        if (c.kind === 'verb' || c.kind === 'weather') verbSeen = true;
      } else if (this.words.has(w)) {
        const word = this.words.get(w);
        meaning = this.shorten(word.meaning); py = word.py; role = 'other';
      } else {
        const h = HanziData.hanzi(w);
        meaning = h ? this.shorten(shortDefinition(h)) : '';
        role = 'other';
      }
      if (note) {
        const key = `${role}|${note}`;
        if (noted.has(key)) note = null; else noted.add(key);
      }
      parts.push({ id: k, zh: w, pinyin: py, meaning, role, note });
    });
    const tags = new Set(sentence.grammar);
    SentenceGenerator.grammarOf(sentence.chinese, -1).forEach(t => tags.add(t));
    const grammar = Grammar.all.filter(p => tags.has(p.id) || (p.practice && tags.has(p.practice)));
    const roles = [];
    for (const p of parts) if (roles[roles.length - 1] !== p.role) roles.push(p.role);
    return { parts, grammar, structure: roles.map(r => ROLE_TITLES[r]).join(' + ') };
  },

  split(text) {
    const cs = Array.from(text).filter(isHan);
    const known = w => FUNCTION_WORDS[w] || CONTENT[w];
    const tokens = [];
    let i = 0;
    while (i < cs.length) {
      const first = cs[i];
      let best = first;
      for (let len = Math.min(5, cs.length - i); len >= 2; len--) {
        const w = cs.slice(i, i + len).join('');
        if (known(w)) { best = w; break; }
      }
      if (best === first && !known(first)) {
        for (let len = Math.min(4, cs.length - i); len >= 2; len--) {
          const w = cs.slice(i, i + len).join('');
          if (this.words.has(w)) { best = w; break; }
        }
      }
      tokens.push(best);
      i += Array.from(best).length;
    }
    return tokens;
  },

  pinyin(w) {
    if (this.words.has(w)) return this.words.get(w).py;
    return Array.from(w).map(c => { const h = HanziData.hanzi(c); return h ? primaryPinyin(h) : ''; }).join('');
  },

  possessive(w) {
    const p = Lexicon.pronouns.find(x => x.zh === w);
    if (p) return p.poss;
    return `the ${CONTENT[w]?.meaning ?? w}'s`;
  },

  shorten(meaning) {
    const first = meaning.split(';')[0];
    return first.length > 28 ? first.slice(0, 26) + '…' : first;
  },

  /// The parts of a 得 sentence that need their own explanation: 睡觉睡得很好 repeats the verb,
  /// and the adjective after 得 says how the action is done.
  mannerPart(w, k, tokens) {
    const de = tokens.indexOf('得');
    if (de < 0) return null;
    const prev = tokens[k - 1], next = tokens[k + 1];
    if (k === de - 1 && prev) {
      const m = MANNER_ACTIVITIES[prev];
      if (m && m[0] === w) {
        const object = Array.from(prev).slice(Array.from(w).length).join('');
        return { py: this.pinyin(w), meaning: CONTENT[prev]?.meaning ?? '', role: 'repeat',
          note: `${prev} is a verb plus its object (${w} + ${object}). The object can't come right before 得, so the verb ${w} is said again: ${prev}${w}得… You can also leave the object out: ${w}得…` };
      }
      if (w === '说' && Lexicon.nouns.some(n => n.zh === prev && has(n.tags, 'language'))) {
        return { py: 'shuō', meaning: 'speak', role: 'verb',
          note: `The object ${prev} comes before the verb, then 得 and how well. You can also say the verb twice: 说${prev}说得…` };
      }
    }
    if (k > de && MANNER_ADVERBS[w]) {
      return { py: this.pinyin(w), meaning: MANNER_ADVERBS[w], role: 'manner',
        note: `How it's done. After 得, the adjective ${w} describes the action rather than a person or thing: here it means "${MANNER_ADVERBS[w]}".` };
    }
    if (k > de && w === '很' && MANNER_ADVERBS[next]) {
      return { py: 'hěn', meaning: '(very)', role: 'adverb',
        note: `Usually goes before the adjective after 得, and it's mild here: 很${next} just means "${MANNER_ADVERBS[next]}", not "very ${MANNER_ADVERBS[next]}".` };
    }
    return null;
  },

  functionWord(w, prev, next, tokens, index) {
    const after = tokens.slice(index + 1);
    const measure = EXPLAIN_MEASURES[w];
    if (measure && prev && (EXPLAIN_NUMBERS[prev] || ['这', '那', '几', '两'].includes(prev))) {
      return fw(w === '个' ? 'ge' : '', measure[0], 'measure',
        `A measure word: Chinese can't put a number, 这/那 or 几 straight before a noun. This one is ${measure[1]}.`);
    }
    const n = EXPLAIN_NUMBERS[w];
    if (n) {
      if (w === '一' && after.includes('就')) return fw('yī', 'as soon as', 'connector', '一 + verb … 就 + verb: "as soon as …, …".');
      return fw('', n, 'number', 'A number. Before a noun it needs a measure word.');
    }
    switch (w) {
      case '在':
        if (next && CONTENT[next]?.kind === 'place') {
          return fw('zài', 'at, in', 'linker', "在 + place says where. When there's an action, 在 + place comes before the verb, unlike English.", true);
        }
        if (next === '哪儿') return fw('zài', 'be at', 'verb', '在 + place says where someone or something is.', true);
        return fw('zài', '(in the middle of)', 'aspect', 'Before a verb, 在 shows the action is in progress: "is …ing".');
      case '了':
        if (tokens.includes('太')) return fw('le', '(closes 太…了)', 'aspect', 'Closes the 太…了 pattern: "too…" or "so…".');
        if (prev === '越来越' || tokens.includes('越来越')) return fw('le', '(change)', 'aspect', 'Shows the situation is changing.');
        break;
      case '会':
        if (tokens.some(t => CONTENT[t]?.kind === 'weather') || tokens.includes('天气')) return fw('huì', 'will', 'modal', '"Will": a prediction about the future.');
        return fw('huì', 'can', 'modal', '"Can" for a skill you\'ve learned. It goes before the main verb.');
      case '都': case '也':
        if (prev && ['什么', '哪儿', '谁'].includes(prev)) {
          return fw(w === '都' ? 'dōu' : 'yě', '(any / no …)', 'adverb',
            `After a question word, ${w} turns it into "any-" or, with 不, "no-": 什么都 = anything, 哪儿也不 = nowhere.`);
        }
        break;
      case '还':
        if (tokens.includes('除了')) return fw('hái', 'also', 'adverb', '"Also": with 除了…以外 it means "as well as".');
        break;
      case '没有':
        if (tokens.some(t => CONTENT[t]?.kind === 'adjective') && !tokens.includes('比')) {
          return fw('méiyǒu', 'not as … as', 'negation', 'In a comparison, A 没有 B + adjective means "A isn\'t as … as B".');
        }
        break;
      case '多':
        if (next === '少') return null;
        break;
    }
    return FUNCTION_WORDS[w] ?? null;
  },

  contentRole(kind, prev, verbSeen, subjectSeen, sentence) {
    switch (kind) {
      case 'time':
        return ['time', "When: time words go before the verb, after the subject or at the very start. Chinese verbs don't change for tense, so the time word helps show it."];
      case 'verb':
        return ['verb', 'The action. Chinese verbs never change form: time words, 了 and 过 show when it happens.'];
      case 'weather':
        return ['verb', 'Weather is a verb phrase: 下雨 is literally "fall rain".'];
      case 'adjective':
        if (sentence.includes('比') || sentence.includes('一样') || sentence.includes('没有')) return ['description', 'The quality being compared. In comparisons it comes last.'];
        return ['description', 'Describes the subject. Chinese adjectives work like verbs, so there\'s no 是 ("is").'];
      case 'nationality':
        return ['object', 'Nationalities are country + 人 (person).'];
      case 'vehicle':
        return ['object', 'The vehicle. How you travel comes before 去, unlike English "by bus" at the end.'];
      case 'place':
        if (prev === '在') return ['place', 'Where: 在 + place comes before the verb, unlike English where "at home" goes at the end.'];
        if (prev && (['去', '回', '到', '过'].includes(prev) || prev.endsWith('去'))) return ['place', "Where to: the place follows the verb directly; Chinese doesn't need \"to\"."];
        if (!subjectSeen && !verbSeen) return ['subject', 'What the sentence is about. It comes first, as in English.'];
        return ['place', null];
      default: // person, noun
        if (prev && !subjectSeen && !verbSeen && (prev === '的' || (kind === 'person' && CONTENT[prev]?.kind === 'person'))) {
          return ['subject', 'The subject, owned by the word before it. The subject comes first, as in English.'];
        }
        if (prev) {
          if (prev === '的') return [kind === 'person' ? 'person' : 'object', 'The thing that belongs to the word before 的.'];
          if (EXPLAIN_MEASURES[prev]) return ['object', 'The thing being counted. Number + measure word go before it.'];
          if (prev === '比') return ['person', "What it's compared with: it comes right after 比, and the adjective comes last."];
          if (prev === '跟' || prev === '没有') return ['person', "What it's compared with."];
          if (prev === '被') return ['person', 'Who did it: the doer comes after 被.'];
          if (prev === '把') return ['object', 'The object, brought in front of the verb by 把.'];
          if (prev === '给') return ['person', "Who it's for or to: 给 + person comes before the verb."];
          if (prev === '和') return [subjectSeen && !verbSeen ? 'subject' : 'object', 'Joined to the word before it by 和.'];
          if (prev === '除了') return ['object', 'The thing 除了…以外 sets aside.'];
        }
        if (!subjectSeen && !verbSeen) {
          return ['subject', kind === 'person' ? 'Who the sentence is about. The subject comes first, as in English.' : 'What the sentence is about. It comes first, as in English.'];
        }
        if (verbSeen) return ['object', 'What the action is done to. The object follows the verb, as in English.'];
        return [kind === 'person' ? 'person' : 'object', null];
    }
  },
};
