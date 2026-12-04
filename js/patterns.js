// Grammar sentence patterns (也, 都, 过, 得, 因为…所以, 把, 被 …), added to Builder.
// Ported from HanziStudy/Models/GrammarPatterns.swift; keep the two in step.
'use strict';

const PP_IRREGULAR = {
  ate: 'eaten', drank: 'drunk', spoke: 'spoken', wrote: 'written', swam: 'swum', ran: 'run', sang: 'sung', drove: 'driven',
  took: 'taken', went: 'gone', rode: 'ridden', drew: 'drawn', wore: 'worn', did: 'done', knew: 'known', got: 'got',
  saw: 'seen', gave: 'given', forgot: 'forgotten',
};
/// Past participle: "eaten an apple", "gone shopping".
const pastParticiple = f => {
  const i = f.past.indexOf(' ');
  const first = i < 0 ? f.past : f.past.slice(0, i);
  const rest = i < 0 ? '' : f.past.slice(i);
  return (PP_IRREGULAR[first] ?? first) + rest;
};

const MANNER_ADVERBS = { '快': 'fast', '慢': 'slowly', '好': 'well', '早': 'early', '晚': 'late', '流利': 'fluently' };
const MANNER_ACTIVITIES = {
  '游泳': ['游', ['快', '慢', '好']], '跑步': ['跑', ['快', '慢']], '唱歌': ['唱', ['好']], '跳舞': ['跳', ['好']],
  '做饭': ['做', ['好']], '开车': ['开', ['快', '慢', '好']], '起床': ['起', ['早', '晚']], '睡觉': ['睡', ['好']], '画画': ['画', ['好']],
};
En.moreAndMore = a => (a.comparative.startsWith('more ') ? `more and more ${a.en}` : `${a.comparative} and ${a.comparative}`);

const CALL = VF('call', 'calls', 'called', 'calling');
const GET = VF('get', 'gets', 'got', 'getting');
const phrase = (zh, forms) => ({ zh, forms });

Object.assign(Builder.prototype, {
  adj(zh) { return this.v.adjectives.find(a => a.zh === zh) ?? null; },
  verbEntry(zh, tag = null) { return this.v.verbs.find(e => e.verb.zh === zh && (tag === null || has(e.verb.objects, tag))) ?? null; },
  likes(s) { return s.third ? 'likes' : 'like'; },
  wantTo(s) { return s.third ? 'wants to' : 'want to'; },
  activityPhrases(zhs, s) {
    return this.v.activities.filter(a => has(zhs, a.zh) && this.fits(s, a.who, a.notFor)).map(a => phrase(a.zh, a.forms));
  },
  homework(s) {
    const e = this.verbEntry('做', 'homework');
    if (!e || !this.fits(s, e.verb.who) || !e.nouns.length) return [];
    const hw = e.nouns[0];
    return [phrase('做' + hw.zh, e.verb.forms.with(hw.many))];
  },
  pairOfNouns(kinds, except = ['水', '熊猫', '老虎', '猴子']) {
    const usable = kinds.filter(t => this.v.nouns.filter(n => has(n.tags, t) && !has(except, n.zh)).length >= 2);
    const kind = this.pick(usable);
    if (!kind) return null;
    const nouns = this.v.nouns.filter(n => has(n.tags, kind) && !has(except, n.zh));
    const a = this.pick(nouns);
    if (!a) return null;
    const b = this.pick(nouns.filter(n => n !== a));
    if (!b) return null;
    return [a, b];
  },
  swapping(s, a, b) {
    if (!this.knows(a) || !this.knows(b)) return s;
    if (s.chinese.includes(a)) s.alternatives.push(s.chinese.replaceAll(a, b));
    else if (s.chinese.includes(b)) s.alternatives.push(s.chinese.replaceAll(b, a));
    return s;
  },

  // ---- HSK 1–2 ----

  also() {
    if (!this.knows('也')) return null;
    const s = this.subject();
    if (!s) return null;
    const p = this.predicate(s, needs({ habitual: true, plain: true }));
    if (!p) return null;
    this.tags.add('ye');
    if (this.flag(35, this.knows('不'))) return this.sentence(`${s.zh}也不${p.zh}`, En.statement(s.en, s.dont, p.general.base, 'either'), s, null);
    return this.sentence(`${s.zh}也${p.zh}`, En.statement(s.en, s.present(p.general), 'too'), s, null);
  },

  all() {
    if (!this.knows('都')) return null;
    let s = null, pair = false;
    let done = false;
    if (this.flag(35, this.knows('和'))) {
      const a = this.pick(this.v.pronouns.filter(p => p.person !== 'plural'));
      const b = a ? this.familiar(a) : null;
      if (a && b) { s = this.both(a, b); pair = true; done = true; }
    }
    if (!done) s = this.pick(this.v.pronouns.filter(p => p.person === 'plural')) ?? null;
    if (!s) return null;
    const p = this.predicate(s, needs({ habitual: true, plain: true }));
    if (!p) return null;
    this.tags.add('dou');
    const who = s.zh === '你们' ? 'you' : s.en;
    if (!pair && this.flag(30, this.knows('不'))) {
      const them = s.zh === '你们' ? 'you' : s.obj;
      return this.sentence(`${s.zh}都不${p.zh}`, En.statement('none of', them, p.general.base), s, null);
    }
    return this.sentence(`${s.zh}都${p.zh}`, En.statement(who, pair ? 'both' : 'all', p.general.base), s, null);
  },

  experience() {
    if (!this.knows('过')) return null;
    const s = this.subject();
    if (!s) return null;
    const ask = this.flag(25, s.canAsk && this.knows('吗'));
    const not = !ask && this.flag(30, this.knows('没'));
    const neg = not ? '没' : '', q = ask ? '吗' : '';
    this.tags.add('guo');
    if (this.flag(40) && this.knows('去')) {
      const place = this.pick(this.v.places.filter(p => p.kind === 'trip'));
      if (place) {
        const en = ask ? En.question(s.has, s.en, 'ever been', place.to)
          : not ? En.statement(s.en, s.has, 'never been', place.to) : En.statement(s.en, s.has, 'been', place.to);
        return this.sentence(`${s.zh}${neg}去过${place.zh}${q}`, en, s, null, ask);
      }
    }
    const e = this.pick(this.v.verbs.filter(x => has(['吃', '喝', '看', '学'], x.verb.zh) && x.nouns.length));
    if (!e) return null;
    const n = this.pick(e.nouns.filter(x => x.zh !== '水' && x.zh !== '电视'));
    if (!n) return null;
    const pp = pastParticiple(e.verb.forms);
    const en = ask ? En.question(s.has, s.en, 'ever', pp, n.many)
      : not ? En.statement(s.en, s.has, 'never', pp, n.many) : En.statement(s.en, s.has, pp, n.many);
    return this.sentence(`${s.zh}${neg}${e.verb.zh}过${n.zh}${q}`, en, s, null, ask);
  },

  manner() {
    if (!this.knows('得')) return null;
    const s = this.subject();
    if (!s) return null;
    const languages = this.v.nouns.filter(n => has(n.tags, 'language'));
    const acts = [];
    for (const a of this.v.activities) {
      const m = MANNER_ACTIVITIES[a.zh];
      if (!m || !this.fits(s, a.who, a.notFor)) continue;
      const manners = m[1].filter(x => this.knows(x));
      if (manners.length) acts.push({ activity: a, verb: m[0], manners });
    }
    let start, short = null, forms, adverb;
    let spoken = false;
    if (languages.length && this.knows('说') && (this.flag(35, acts.length > 0) || acts.length === 0)) {
      const l = this.pick(languages);
      const a = l ? this.pick(['好', '快', '流利'].filter(x => this.knows(x))) : undefined;
      if (l && a) {
        start = `${s.zh}${l.zh}说`;
        forms = VF('speak', 'speaks', 'spoke', 'speaking').with(l.one);
        adverb = a;
        spoken = true;
      }
    }
    if (!spoken) {
      const choice = this.pick(acts);
      if (!choice) return null;
      const a = this.pick(choice.manners);
      if (!a) return null;
      start = `${s.zh}${choice.activity.zh}${choice.verb}`;
      short = `${s.zh}${choice.verb}`;
      forms = choice.activity.forms;
      adverb = a;
    }
    let degrees = [0, 0, 0];
    if (this.knows('非常')) degrees.push(1);
    if (this.knows('不') && adverb !== '慢') degrees.push(2);
    if (s.canAsk && this.knows('吗')) degrees.push(3);
    if (!this.knows('很')) degrees = degrees.filter(x => x !== 0);
    const d = this.pick(degrees);
    if (none(d)) return null;
    const adverbEn = MANNER_ADVERBS[adverb];
    if (!adverbEn) return null;
    this.tags.add('de-degree');
    const mark = ['很', '非常', '不', ''][d];
    const q = d === 3 ? '吗' : '';
    let en;
    switch (d) {
      case 1: en = En.statement(s.en, s.present(forms), 'very', adverbEn); break;
      case 2: en = En.statement(s.en, s.dont, forms.base, adverbEn); break;
      case 3: en = En.question(s.doAux, s.en, forms.base, adverbEn); break;
      default: en = En.statement(s.en, s.present(forms), adverbEn);
    }
    const result = this.sentence(`${start}得${mark}${adverb}${q}`, en, s, null, d === 3);
    if (short) result.alternatives.push(`${short}得${mark}${adverb}${q}` + (d === 3 ? '？' : '。'));
    return result;
  },

  because() {
    if (!this.knows('因为') || !this.knows('所以') || !this.knows('很')) return null;
    const s = this.pick(this.v.pronouns);
    if (!s) return null;
    const restful = this.activityPhrases(['睡觉', '休息'], s);
    const food = this.v.nouns.filter(n => has(n.tags, 'food'));
    const drink = this.v.nouns.filter(n => has(n.tags, 'drink') && n.zh !== '啤酒');
    const atHome = this.activityPhrases(['看书', '做饭', '画画', '上网', '休息', '学习', '唱歌'], s).concat(this.watchTV);
    const outings = this.v.places.filter(p => p.leisure);
    const kinds = [];
    if (this.adj('累') && restful.length && this.knows('想')) kinds.push(0);
    if (this.adj('饿') && food.length && this.knows('想吃')) kinds.push(1);
    if (this.adj('渴') && drink.length && this.knows('想喝')) kinds.push(2);
    if (this.adj('忙') && this.knows('不了去') && outings.length) kinds.push(3);
    if (this.knows('今天下雨在家') && atHome.length) kinds.push(4);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('yinwei');
    const because = r => `Because ${r}, `;
    switch (kind) {
      case 0: {
        const a = this.adj('累'), act = this.pick(restful);
        if (!a || !act) return null;
        return this.sentence(`因为${s.zh}很累，所以${s.zh}想${act.zh}`, because(`${s.en} ${s.be} ${a.en}`) + `${s.en} ${this.wantTo(s)} ${act.forms.base}.`, s, null);
      }
      case 1: {
        const a = this.adj('饿'), n = this.pick(food);
        if (!a || !n) return null;
        return this.sentence(`因为${s.zh}很饿，所以${s.zh}想吃${n.zh}`, because(`${s.en} ${s.be} ${a.en}`) + `${s.en} ${this.wantTo(s)} eat ${En.indefinite(n)}.`, s, null);
      }
      case 2: {
        const a = this.adj('渴'), n = this.pick(drink);
        if (!a || !n) return null;
        return this.sentence(`因为${s.zh}很渴，所以${s.zh}想喝${n.zh}`, because(`${s.en} ${s.be} ${a.en}`) + `${s.en} ${this.wantTo(s)} drink ${En.indefinite(n)}.`, s, null);
      }
      case 3: {
        const a = this.adj('忙'), place = this.pick(outings);
        if (!a || !place) return null;
        return this.sentence(`因为${s.zh}很忙，所以${s.zh}不${place.go}${place.zh}了`, because(`${s.en} ${s.be} ${a.en}`) + `${s.en} ${s.notBe} going ${place.to}.`, s, null);
      }
      default: {
        const act = this.pick(atHome);
        if (!act) return null;
        return this.sentence(`因为今天下雨，所以${s.zh}在家${act.zh}`, because("it's raining today") + `${s.en} ${s.present(act.forms)} at home.`, s, null);
      }
    }
  },

  but() {
    const but = this.pick(['但是', '可是'].filter(w => this.knows(w)));
    if (!but) return null;
    const s = this.pick(this.v.pronouns);
    if (!s) return null;
    if (this.flag(30, this.knows('想没有时间去'))) {
      const place = this.pick(this.v.places.filter(p => p.leisure));
      if (place) {
        this.tags.add('danshi');
        const r = this.sentence(`${s.zh}想${place.go}${place.zh}，${but}没有时间`,
          En.statement(s.en, this.wantTo(s), 'go', place.to + ', but', s.en, s.dont, 'have time'), s, null);
        return this.swapping(r, '但是', '可是');
      }
    }
    if (!this.knows('喜欢') || !this.knows('不')) return null;
    const pair = this.pairOfNouns(['food', 'drink', 'animal', 'language', 'subject']);
    if (!pair) return null;
    const [a, b] = pair;
    this.tags.add('danshi');
    const r = this.sentence(`${s.zh}喜欢${a.zh}，${but}不喜欢${b.zh}`,
      En.statement(s.en, this.likes(s), a.many + ', but', s.en, s.dont, 'like', b.many), s, null);
    return this.swapping(r, '但是', '可是');
  },

  orQuestion() {
    if (!this.knows('还是')) return null;
    const s = this.pick(this.v.pronouns.filter(p => p.canAsk));
    if (!s) return null;
    const options = [['吃', 'food'], ['喝', 'drink'], ['看', 'watchable'], ['学', 'language']].filter(([vz, t]) => this.verbEntry(vz, t));
    const o = this.pick(options);
    if (!o) return null;
    const e = this.verbEntry(o[0], o[1]);
    if (!e) return null;
    const nouns = e.nouns.filter(n => n.zh !== '节目');
    const a = this.pick(nouns);
    if (!a) return null;
    const b = this.pick(nouns.filter(n => n !== a));
    if (!b) return null;
    this.tags.add('haishi');
    if (this.flag(60, this.knows('想'))) {
      const r = this.sentence(`${s.zh}想${e.verb.zh}${a.zh}还是${b.zh}`,
        En.question(s.doAux, s.en, 'want to', e.verb.forms.base, En.indefinite(a), 'or', En.indefinite(b)), s, null, true);
      r.alternatives.push(`${s.zh}想${e.verb.zh}${a.zh}还是${e.verb.zh}${b.zh}？`);
      return r;
    }
    if (!has(['吃', '喝'], e.verb.zh)) return null;
    const r = this.sentence(`${s.zh}${e.verb.zh}${a.zh}还是${b.zh}`,
      En.question(s.doAux, s.en, e.verb.forms.base, a.many, 'or', b.many), s, null, true);
    r.alternatives.push(`${s.zh}${e.verb.zh}${a.zh}还是${e.verb.zh}${b.zh}？`);
    return r;
  },

  can() {
    const kinds = [];
    if (this.knows('我可以吗') && this.v.pronouns.some(p => p.zh === '我')) kinds.push(0);
    if (this.knows('不能去')) kinds.push(1);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('neng');
    if (kind === 0) {
      const me = this.v.pronouns.find(p => p.zh === '我');
      const p = me ? this.predicate(me, needs({ dynamic: true, noPeople: true })) : null;
      if (!p) return null;
      return this.sentence(`我可以${p.zh}吗`, En.question('can I', p.one.base), me, null, true);
    }
    const s = this.subject();
    if (!s) return null;
    const place = this.pick(this.v.places.filter(p => p.go === '去'));
    if (!place) return null;
    const t = this.maybeTime(['today', 'future'], 60);
    const en = t?.kind === 'future'
      ? En.statement(s.en, "won't be able to go", place.to, t?.en ?? '')
      : En.statement(s.en, "can't go", place.to, t?.en ?? '');
    return this.sentence(`${s.zh}${t?.zh ?? ''}不能去${place.zh}`, en, s, t);
  },

  already() {
    if (!this.knows('已经了')) return null;
    const s = this.subject();
    if (!s) return null;
    const p = this.predicate(s, needs({ dynamic: true, perfect: true, noPeople: true }));
    if (!p) return null;
    this.tags.add('yijing');
    return this.sentence(`${s.zh}已经${p.zh}了`, En.statement(s.en, s.has, 'already', pastParticiple(p.one)), s, null);
  },

  still() {
    if (!this.knows('还')) return null;
    const s = this.subject();
    if (!s) return null;
    if (this.flag(40, this.knows('没'))) {
      const p = this.predicate(s, needs({ dynamic: true, perfect: true, noPeople: true }));
      if (!p) return null;
      this.tags.add('hai');
      return this.sentence(`${s.zh}还没${p.zh}`, En.statement(s.en, s.third ? "hasn't" : "haven't", pastParticiple(p.one), 'yet'), s, null);
    }
    if (!this.knows('在')) return null;
    const p = this.predicate(s, needs({ dynamic: true, ongoing: true }));
    if (!p) return null;
    this.tags.add('hai');
    const ne = this.flag(50, this.knows('呢')) ? '呢' : '';
    return this.sentence(`${s.zh}还在${p.zh}${ne}`, En.statement(s.en, s.be, 'still', p.one.ing), s, null);
  },

  aBit() {
    if (!this.knows('有点儿')) return null;
    const d = this.describable();
    if (!d) return null;
    const { subject: s, targets, noun } = d;
    const unwelcome = ['累', '饿', '渴', '忙', '冷', '热', '贵', '远', '难', '旧', '小', '大', '胖'];
    const a = this.pick(this.adjectivesFor(s, targets, noun).filter(x => has(unwelcome, x.zh)));
    if (!a) return null;
    this.tags.add('youdianr');
    const t = has(targets, 'person') && a.state ? this.maybeTime(['today'], 30) : null;
    return this.sentence(`${s.zh}${t?.zh ?? ''}有点儿${a.zh}`, En.statement(s.en, s.be, 'a bit', a.en, t?.en ?? ''), s, t);
  },

  favourite() {
    if (!this.knows('最喜欢')) return null;
    const s = this.subject();
    if (!s) return null;
    this.tags.add('zui');
    if (this.flag(50)) {
      const n = this.pick(this.likeableNouns);
      if (n) return this.sentence(`${s.zh}最喜欢${n.zh}`, En.statement(s.en, this.likes(s), n.many, 'best'), s, null);
    }
    const p = this.predicate(s, needs({ likeable: true, habitual: true }));
    if (!p) return null;
    return this.sentence(`${s.zh}最喜欢${p.zh}`, En.statement(s.en, this.likes(s), p.general.ing, 'best'), s, null);
  },

  forSomeone() {
    if (!this.knows('给')) return null;
    const s = this.subject();
    if (!s) return null;
    const recipients = this.v.pronouns.filter(p => p.zh !== s.zh && !sameSet([s.zh, p.zh], ['我', '我们']));
    const f = this.familiar(s);
    if (f) recipients.push(f);
    const o = this.pick(recipients);
    if (!o) return null;
    const buy = this.verbEntry('买');
    const gifts = buy ? buy.nouns.filter(n => has(['礼物', '书', '蛋糕', '包', '巧克力'], n.zh) && n.measure) : [];
    const kinds = [];
    if (this.knows('打电话')) kinds.push(0);
    if (this.knows('买了') && gifts.length) kinds.push(1);
    if (this.knows('写信')) kinds.push(2);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('gei');
    switch (kind) {
      case 0: {
        const t = this.maybeTime(['habit'], 50);
        return this.sentence(`${s.zh}${t?.zh ?? ''}给${o.zh}打电话`, En.statement(s.en, s.present(CALL), o.obj, t?.en ?? ''), s, t);
      }
      case 1: {
        const n = this.pick(gifts);
        if (!n || !n.measure) return null;
        return this.sentence(`${s.zh}给${o.zh}买了一${n.measure.zh}${n.zh}`, En.statement(s.en, 'bought', o.obj, En.counted(n, 1)), s, null);
      }
      default:
        return this.sentence(`${s.zh}给${o.zh}写信`, En.statement(s.en, s.present(VF('write', 'writes', 'wrote', 'writing')), 'letters to', o.obj), s, null);
    }
  },

  howItHappened() {
    if (!this.knows('是来的')) return null;
    const s = this.subject();
    if (!s) return null;
    const kinds = [];
    if (this.v.transports.length) kinds.push(0, 0);
    if (this.v.times.some(t => t.kind === 'past')) kinds.push(1, 1);
    if (s.canAsk && this.knows('什么时候')) kinds.push(2);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('shide');
    switch (kind) {
      case 0: {
        const way = this.pick(this.v.transports);
        if (!way) return null;
        return this.sentence(`${s.zh}是${way.zh}来的`, En.statement(s.en, 'came', way.en), s, null);
      }
      case 1: {
        const t = this.time(['past'], true);
        if (!t) return null;
        return this.sentence(`${s.zh}是${t.zh}来的`, En.statement(s.en, 'came', t.en), s, null);
      }
      default:
        return this.sentence(`${s.zh}是什么时候来的`, En.question('when did', s.en, 'come'), s, null, true);
    }
  },

  // ---- HSK 3–4 ----

  moreAndMore() {
    if (!this.knows('越来越了')) return null;
    const subjects = this.v.nouns.filter(n => has(n.tags, 'language') || has(n.tags, 'subject'));
    const kinds = [0, 0];
    if (this.knows('天气') && this.v.adjectives.some(a => a.zh === '冷' || a.zh === '热')) kinds.push(1);
    if (subjects.length) kinds.push(2);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    let s, options;
    if (kind === 1) {
      s = new Subject({ zh: '天气', en: 'the weather', obj: 'the weather', person: 'third' });
      options = this.v.adjectives.filter(a => a.zh === '冷' || a.zh === '热');
    } else if (kind === 2) {
      const n = this.pick(subjects);
      if (!n) return null;
      s = new Subject({ zh: n.zh, en: n.one, obj: n.one, person: 'third' });
      options = this.v.adjectives.filter(a => has(a.targets, 'language'));
    } else {
      const p = this.subject();
      if (!p) return null;
      s = p;
      options = this.v.adjectives.filter(a => (has(['忙', '累', '瘦', '聪明', '认真'], a.zh) || (a.zh === '高' && p.isChild)) && a.suitsSubject(p));
    }
    const a = this.pick(options);
    if (!a) return null;
    this.tags.add('yuelaiyue');
    return this.sentence(`${s.zh}越来越${a.zh}了`, En.statement(s.en, s.be, 'getting', En.moreAndMore(a)), s, null);
  },

  whileDoing() {
    if (!this.knows('一边')) return null;
    const s = this.subject();
    if (!s) return null;
    let pairs = [];
    const listen = this.verbEntry('听');
    if (listen) {
      const main = this.activityPhrases(['看书', '学习', '工作', '做饭', '跑步', '画画', '上网', '开车'], s).concat(this.homework(s));
      pairs = pairs.concat(listen.nouns.map(n => ({ background: phrase('听' + n.zh, listen.verb.forms.with(n.many)), main })));
    }
    const drink = this.verbEntry('喝');
    if (drink) {
      const main = this.activityPhrases(['看书', '工作', '上网', '学习'], s).concat(this.homework(s), this.watchTV);
      pairs = pairs.concat(drink.nouns.filter(n => has(['茶', '咖啡', '水', '牛奶', '果汁'], n.zh))
        .map(n => ({ background: phrase('喝' + n.zh, drink.verb.forms.with(n.many)), main })));
    }
    pairs = pairs.concat(this.watchTV.map(w => ({ background: w, main: this.activityPhrases(['吃饭', '休息'], s) })));
    const pair = this.pick(pairs.filter(p => p.main.length));
    if (!pair) return null;
    const main = this.pick(pair.main);
    if (!main) return null;
    this.tags.add('yibian');
    const r = this.sentence(`${s.zh}一边${pair.background.zh}一边${main.zh}`,
      En.statement(s.en, s.present(main.forms), 'while', pair.background.forms.ing), s, null);
    r.alternatives.push(`${s.zh}一边${main.zh}一边${pair.background.zh}。`);
    return r;
  },

  finished() {
    if (!this.knows('把完')) return null;
    const s = this.subject();
    if (!s) return null;
    let options = [];
    for (const e of this.v.verbs) {
      if (!(has(['吃', '喝', '写', '做'], e.verb.zh) || (e.verb.zh === '看' && has(e.verb.objects, 'readable')))) continue;
      if (!this.fits(s, e.verb.who)) continue;
      options = options.concat(e.nouns.filter(n => n.measure || has(n.tags, 'homework')).map(n => ({ verb: e.verb, noun: n })));
    }
    const o = this.pick(options);
    if (!o) return null;
    let objZh, objEn;
    if (o.noun.measure) {
      const d = this.pick(['这', '那'].filter(w => this.knows(w)));
      if (!d) return null;
      objZh = d + o.noun.measure.zh + o.noun.zh;
      objEn = En.demonstrative(o.noun, d === '这');
    } else {
      objZh = o.noun.zh;
      objEn = s.isPronoun ? `${s.poss} ${o.noun.one}` : `the ${o.noun.one}`;
    }
    this.tags.add('ba');
    if (this.flag(30, this.knows('还没'))) {
      return this.sentence(`${s.zh}还没把${objZh}${o.verb.zh}完`, En.statement(s.en, s.third ? "hasn't" : "haven't", 'finished', o.verb.forms.ing, objEn, 'yet'), s, null);
    }
    return this.sentence(`${s.zh}把${objZh}${o.verb.zh}完了`, En.statement(s.en, s.has, 'finished', o.verb.forms.ing, objEn), s, null);
  },

  passive() {
    if (!this.knows('被的了')) return null;
    const owner = this.pick(this.v.pronouns.filter(p => p.person !== 'plural'));
    if (!owner) return null;
    let options = [];
    for (const e of this.v.verbs) {
      if (!has(['吃', '喝', '用', '借'], e.verb.zh)) continue;
      options = options.concat(e.nouns.filter(n => n.zh !== '水').map(n => ({ verb: e.verb, noun: n })));
    }
    const agents = this.v.pronouns.filter(p => p.zh !== owner.zh && p.zh !== '我们' && p.zh !== '你们');
    const f = this.familiar(owner);
    if (f) agents.push(f);
    const o = this.pick(options);
    if (!o) return null;
    const agent = this.pick(agents);
    if (!agent) return null;
    this.tags.add('bei');
    const plural = o.noun.plural || has(Lexicon.usuallyPlural, o.noun.zh) || o.noun.zh === '葡萄';
    const thing = plural ? o.noun.many : o.noun.one;
    return this.sentence(`${owner.zh}的${o.noun.zh}被${agent.zh}${o.verb.zh}了`,
      En.statement(owner.poss, thing, plural ? 'were' : 'was', pastParticiple(o.verb.forms), 'by', agent.obj), owner, null);
  },

  compareMore() {
    const a = this.subject();
    if (!a) return null;
    const b = this.subject({ excluding: a });
    if (!b || a.zh.includes(b.zh) || b.zh.includes(a.zh)) return null;
    const adj = this.pick(this.comparable(a, b));
    if (!adj) return null;
    const kinds = [];
    if (this.knows('比')) {
      if (this.knows('一点儿')) kinds.push(0);
      if (this.knows('多了')) kinds.push(1);
      if (this.knows('更')) kinds.push(2);
    }
    if (this.knows('没有')) kinds.push(3);
    if (this.knows('跟一样')) kinds.push(4);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    switch (kind) {
      case 0:
        this.tags.add('bi-degree');
        return this.sentence(`${a.zh}比${b.zh}${adj.zh}一点儿`, En.statement(a.en, a.be, 'a bit', adj.comparative, 'than', b.obj), a, null);
      case 1:
        this.tags.add('bi-degree');
        return this.sentence(`${a.zh}比${b.zh}${adj.zh}多了`, En.statement(a.en, a.be, 'much', adj.comparative, 'than', b.obj), a, null);
      case 2:
        this.tags.add('geng');
        return this.sentence(`${a.zh}比${b.zh}更${adj.zh}`, En.statement(a.en, a.be, 'even', adj.comparative, 'than', b.obj), a, null);
      case 3:
        this.tags.add('meiyou-comp');
        return this.sentence(`${a.zh}没有${b.zh}${adj.zh}`, En.statement(a.en, a.notBe, 'as', adj.en, 'as', b.obj), a, null);
      default:
        this.tags.add('yiyang');
        return this.sentence(`${a.zh}跟${b.zh}一样${adj.zh}`, En.statement(a.en, a.be, 'as', adj.en, 'as', b.obj), a, null);
    }
  },

  although() {
    if (!this.knows('虽然但是每天都很')) return null;
    const s = this.pick(this.v.pronouns);
    if (!s) return null;
    const a = this.pick(this.v.adjectives.filter(x => has(['忙', '累'], x.zh)));
    if (!a) return null;
    const practise = this.verbEntry('练习');
    const keepUp = this.activityPhrases(['运动', '跑步', '学习', '看书', '做饭', '游泳', '散步'], s)
      .concat(practise ? practise.nouns.map(n => phrase('练习' + n.zh, practise.verb.forms.with(n.one))) : [])
      .concat(this.homework(s));
    const p = this.pick(keepUp);
    if (!p) return null;
    this.tags.add('suiran');
    return this.sentence(`虽然${s.zh}很${a.zh}，但是${s.zh}每天都${p.zh}`,
      `Although ${s.en} ${s.be} ${a.en}, ${s.en} ${s.present(p.forms)} every day.`, s, null);
  },

  ifThen() {
    if (!this.knows('如果就明天')) return null;
    const s = this.pick(this.v.pronouns);
    if (!s) return null;
    const atHome = this.activityPhrases(['看书', '做饭', '画画', '上网', '休息', '学习', '唱歌'], s).concat(this.watchTV);
    const outings = this.v.places.filter(p => p.leisure);
    const kinds = [];
    if (this.knows('下雨在家') && atHome.length) kinds.push(0);
    if (this.knows('天气好去') && outings.length) kinds.push(1);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('ruguo');
    if (kind === 0) {
      const act = this.pick(atHome);
      if (act) return this.sentence(`如果明天下雨，${s.zh}就在家${act.zh}`, `If it rains tomorrow, ${s.en} will ${act.forms.base} at home.`, s, null);
    }
    const place = this.pick(outings);
    if (!place) return null;
    return this.sentence(`如果明天天气好，${s.zh}就去${place.zh}`, `If the weather is nice tomorrow, ${s.en} will go ${place.to}.`, s, null);
  },

  firstThen() {
    if (!this.knows('先然后')) return null;
    const s = this.subject();
    if (!s) return null;
    const first = this.activityPhrases(['起床', '洗澡', '做饭', '吃饭', '工作', '运动', '跑步', '买东西', '学习'], s).concat(this.homework(s));
    const then = this.activityPhrases(['吃饭', '睡觉', '休息', '看书', '上网', '洗澡'], s).concat(this.watchTV);
    const a = this.pick(first);
    if (!a) return null;
    const b = this.pick(then.filter(x => x.zh !== a.zh));
    if (!b) return null;
    if (a.zh === '起床' && b.zh === '睡觉') return null;
    this.tags.add('xian');
    return this.sentence(`${s.zh}先${a.zh}，然后${b.zh}`, En.statement(s.en, s.present(a.forms), 'first, then', s.present(b.forms)), s, null);
  },

  asSoonAs() {
    if (!this.knows('一就')) return null;
    const s = this.pick(this.v.pronouns);
    if (!s) return null;
    const options = [];
    if (this.knows('回家')) {
      options.push({ zh: '回家', en: 'home', then: this.activityPhrases(['做饭', '吃饭', '休息', '洗澡', '上网', '睡觉'], s).concat(this.watchTV, this.homework(s)) });
    }
    if (this.knows('到学校')) options.push({ zh: '到学校', en: 'to school', then: this.activityPhrases(['上课', '学习', '看书'], s) });
    const o = this.pick(options.filter(x => x.then.length));
    if (!o) return null;
    const p = this.pick(o.then);
    if (!p) return null;
    this.tags.add('yijiu');
    return this.sentence(`${s.zh}一${o.zh}就${p.zh}`, `As soon as ${s.en} ${s.present(GET)} ${o.en}, ${s.en} ${s.present(p.forms)}.`, s, null);
  },

  asWellAs() {
    if (!this.knows('除了以外还')) return null;
    const s = this.subject();
    if (!s) return null;
    const languages = this.v.nouns.filter(n => has(n.tags, 'language'));
    this.tags.add('chule');
    if (this.flag(40, languages.length >= 2 && this.knows('会说'))) {
      const a = this.pick(languages);
      const b = a ? this.pick(languages.filter(n => n !== a)) : undefined;
      if (a && b) return this.sentence(`除了${a.zh}以外，${s.zh}还会说${b.zh}`, `As well as ${a.one}, ${s.en} can also speak ${b.one}.`, s, null);
    }
    if (!this.knows('喜欢')) return null;
    const pair = this.pairOfNouns(['food', 'drink', 'animal']);
    if (!pair) return null;
    const [a, b] = pair;
    return this.sentence(`除了${a.zh}以外，${s.zh}还喜欢${b.zh}`, `As well as ${a.many}, ${s.en} also ${this.likes(s)} ${b.many}.`, s, null);
  },

  anything() {
    const s = this.subject();
    if (!s) return null;
    const d = this.pick(['都', '也'].filter(w => this.knows(w)));
    if (!d) return null;
    const kinds = [];
    const verbs = this.v.verbs.filter(e => has(['吃', '喝', '看', '买', '听'], e.verb.zh) && e.nouns.length);
    if (this.knows('什么') && this.knows('都') && verbs.length) kinds.push(0);
    if (this.knows('什么不想') && verbs.length) kinds.push(1);
    if (this.knows('哪儿不想去')) kinds.push(2);
    const kind = this.pick(kinds);
    if (none(kind)) return null;
    this.tags.add('qwdou');
    switch (kind) {
      case 0: {
        const e = this.pick(verbs.filter(x => has(['吃', '喝'], x.verb.zh)));
        if (!e) return null;
        return this.sentence(`${s.zh}什么都${e.verb.zh}`, En.statement(s.en, s.present(e.verb.forms), 'anything'), s, null);
      }
      case 1: {
        const e = this.pick(verbs);
        if (!e) return null;
        return this.swapping(this.sentence(`${s.zh}什么${d}不想${e.verb.zh}`, En.statement(s.en, s.dont, 'want to', e.verb.forms.base, 'anything'), s, null), '都', '也');
      }
      default:
        return this.swapping(this.sentence(`${s.zh}哪儿${d}不想去`, En.statement(s.en, s.dont, 'want to go anywhere'), s, null), '都', '也');
    }
  },

  notOnly() {
    if (!this.knows('而且会')) return null;
    const s = this.subject();
    if (!s) return null;
    const opener = this.pick(['不仅', '不但'].filter(w => this.knows(w)));
    if (!opener) return null;
    let skills = this.v.activities.filter(a => a.skill && this.fits(s, a.who, a.notFor)).map(a => ({ zh: a.zh, base: a.forms.base }));
    const say = this.verbEntry('说');
    if (say) skills = skills.concat(say.nouns.map(n => ({ zh: '说' + n.zh, base: `speak ${n.one}` })));
    const a = this.pick(skills);
    if (!a) return null;
    const b = this.pick(skills.filter(x => x.zh !== a.zh && !(x.zh.startsWith('说') && a.zh.startsWith('说'))));
    if (!b) return null;
    this.tags.add('bujin');
    return this.swapping(this.sentence(`${s.zh}${opener}会${a.zh}，而且会${b.zh}`,
      En.statement(s.en, 'can not only', a.base, 'but also', b.base), s, null), '不仅', '不但');
  },

  notAtAll() {
    if (!this.knows('一点儿不')) return null;
    const d = this.pick(['也', '都'].filter(w => this.knows(w)));
    if (!d) return null;
    const desc = this.describable();
    if (!desc) return null;
    const { subject: s, targets, noun } = desc;
    const a = this.pick(this.adjectivesFor(s, targets, noun).filter(x => !x.state || !has(targets, 'person')));
    if (!a) return null;
    this.tags.add('yidianye');
    return this.swapping(this.sentence(`${s.zh}一点儿${d}不${a.zh}`, En.statement(s.en, s.notBe, a.en, 'at all'), s, null), '一点儿也', '一点儿都');
  },
});

Object.defineProperty(Builder.prototype, 'watchTV', {
  get() {
    const e = this.verbEntry('看', 'watchable');
    const tv = e?.nouns.find(n => n.zh === '电视');
    return tv ? [phrase('看电视', e.verb.forms.with(tv.many))] : [];
  },
});
