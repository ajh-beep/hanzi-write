// Vocabulary and meaning rules for the sentence generator.
// Ported from HanziStudy/Models/Lexicon.swift. The web app is now the main version: words added
// here since December 2026 (手表, 问题, 厨房…) are not in the Swift file.
'use strict';

// ---- small set helpers (sets are plain arrays of strings) ----
const has = (arr, x) => arr.indexOf(x) !== -1;
const disjoint = (a, b) => !a.some(x => b.indexOf(x) !== -1);
const sameSet = (a, b) => a.length === b.length && a.every(x => b.indexOf(x) !== -1);
const isHan = ch => /\p{Script=Han}/u.test(ch);
const hanziIn = text => Array.from(text).filter(isHan);

/// English forms of a verb phrase.
class VerbForms {
  constructor(base, s3, past, ing) { this.base = base; this.s3 = s3; this.past = past; this.ing = ing; }
  with(object) {
    if (!object) return this;
    return new VerbForms(`${this.base} ${object}`, `${this.s3} ${object}`, `${this.past} ${object}`, `${this.ing} ${object}`);
  }
}
const VF = (a, b, c, d) => new VerbForms(a, b, c, d);

/// A person (or thing) that can be the subject or object of a sentence.
class Subject {
  constructor(o) {
    this.zh = o.zh; this.en = o.en; this.obj = o.obj ?? ''; this.poss = o.poss ?? ''; this.possPron = o.possPron ?? '';
    this.person = o.person; this.gender = o.gender ?? 'any'; this.isPronoun = !!o.isPronoun; this.roles = o.roles ?? [];
  }
  get third() { return this.person === 'third'; }
  get canAsk() { return this.person !== 'first' && !this.zh.startsWith('我'); }
  present(f) { return this.third ? f.s3 : f.base; }
  get doAux() { return this.third ? 'does' : 'do'; }
  get dont() { return this.third ? "doesn't" : "don't"; }
  get be() { return this.person === 'first' ? 'am' : this.third ? 'is' : 'are'; }
  get notBe() { return this.person === 'first' ? 'am not' : this.third ? "isn't" : "aren't"; }
  get was() { return this.person === 'first' || this.third ? 'was' : 'were'; }
  get wasnt() { return this.person === 'first' || this.third ? "wasn't" : "weren't"; }
  get has() { return this.third ? 'has' : 'have'; }
  get roleTags() { return this.roles.map(r => Lexicon.roleTags(r)); }
  get isChild() { return this.roles.length > 0 && this.roleTags.every(t => has(t, 'child')); }
}

class Measure {
  constructor(zh, unit = null, units = null) { this.zh = zh; this.unit = unit; this.units = units; }
}
const M = {
  ge: new Measure('个'), ben: new Measure('本'), zhang: new Measure('张'), zhi: new Measure('只'), ba: new Measure('把'),
  liang: new Measure('辆'), jian: new Measure('件'), tiao: new Measure('条'), bu: new Measure('部'), feng: new Measure('封'),
  cup: new Measure('杯', 'cup', 'cups'), glass: new Measure('杯', 'glass', 'glasses'), bowl: new Measure('碗', 'bowl', 'bowls'),
  bottle: new Measure('瓶', 'bottle', 'bottles'), piece: new Measure('块', 'piece', 'pieces'),
  pair: new Measure('双', 'pair', 'pairs'), pairT: new Measure('条', 'pair', 'pairs'), kuai: new Measure('块'),
};

class Noun {
  constructor(zh, one, many, measure, tags, mass = false) {
    this.zh = zh; this.one = one; this.many = many ?? one; this.measure = measure; this.tags = tags;
    this.mass = mass || many == null;
  }
  get pairs() { return this.measure?.unit === 'pair'; }
  get plural() { return this.pairs || (this.mass && this.one.endsWith('s')); }
  get maxCount() { return Lexicon.maxCount[this.zh] ?? (has(this.tags, 'drink') || has(this.tags, 'clothes') ? 3 : 5); }
  get ownable() { return has(Lexicon.ownable, this.zh) || has(this.tags, 'relative'); }
}

class Role {
  constructor(zh, one, many, o = {}) {
    this.zh = zh; this.one = one; this.many = many; this.bare = o.bare ?? null; this.job = !!o.job; this.family = !!o.family;
    this.gender = o.gender ?? 'any'; this.ownable = o.ownable ?? true;
  }
  get spouse() { return this.zh === '丈夫' || this.zh === '妻子'; }
  get familiar() { return this.family || has(['朋友', '同学', '邻居'], this.zh); }
}

class Place {
  constructor(o) {
    this.zh = o.zh; this.at = o.at; this.to = o.to; this.name = o.name ?? null; this.tags = o.tags ?? [];
    this.go = o.go ?? '去'; this.kind = o.kind ?? 'daily'; this.staff = o.staff ?? [];
  }
  get leisure() { return this.kind === 'trip' || has(['公园', '商店', '超市', '饭馆', '图书馆'], this.zh); }
  get real() { return this.kind === 'trip'; }
}

class Verb {
  constructor(zh, forms, objects, o = {}) {
    Object.assign(this, {
      zh, forms, objects, people: false, stative: false, places: [], counted: false, skill: false, episodic: false,
      perfect: true, ongoing: true, who: [], only: [], except: [], ownRelative: [], likeable: true, timed: true,
    }, o);
  }
  allows(n) {
    return !disjoint(n.tags, this.objects) && (this.only.length === 0 || has(this.only, n.zh)) && !has(this.except, n.zh);
  }
}

class Activity {
  constructor(zh, forms, o = {}) {
    Object.assign(this, {
      zh, forms, skill: false, likeable: true, places: [], who: [], notFor: [], perfect: true, episodic: false, plain: true,
    }, o);
  }
}

class Adjective {
  constructor(zh, en, comparative, targets, o = {}) {
    Object.assign(this, { zh, en, comparative, targets, people: 'any', state: false, only: [], except: [] }, o);
  }
  suitsNoun(n) { return (this.only.length === 0 || has(this.only, n.zh)) && !has(this.except, n.zh); }
  suitsSubject(s) {
    switch (this.people) {
      case 'female': return s.gender !== 'male';
      case 'child': return s.isChild;
      case 'notChild': return !s.isChild;
      default: return true;
    }
  }
}

class TimeWord {
  constructor(zh, en, kind) { this.zh = zh; this.en = en; this.kind = kind; }
  get long() { return this.zh.includes('年'); }
}

const clothesSet = ['衣服', '裙子', '衬衫', '帽子', '鞋', '裤子', '袜子'];
const sizeable = clothesSet.concat(['包', '行李箱', '杯子', '碗', '盘子', '桌子', '冰箱', '车', '电脑', '手机',
  '猫', '狗', '鸟', '熊猫', '老虎', '猴子']);
const P = o => new Place(o);
const S = o => new Subject(o);

const Lexicon = {
  pronouns: [
    S({ zh: '我', en: 'I', obj: 'me', poss: 'my', possPron: 'mine', person: 'first', isPronoun: true }),
    S({ zh: '你', en: 'you', obj: 'you', poss: 'your', possPron: 'yours', person: 'second', isPronoun: true }),
    S({ zh: '他', en: 'he', obj: 'him', poss: 'his', possPron: 'his', person: 'third', gender: 'male', isPronoun: true }),
    S({ zh: '她', en: 'she', obj: 'her', poss: 'her', possPron: 'hers', person: 'third', gender: 'female', isPronoun: true }),
    S({ zh: '我们', en: 'we', obj: 'us', poss: 'our', possPron: 'ours', person: 'plural', isPronoun: true }),
    S({ zh: '你们', en: 'you all', obj: 'you all', poss: 'your', possPron: 'yours', person: 'plural', isPronoun: true }),
    S({ zh: '他们', en: 'they', obj: 'them', poss: 'their', possPron: 'theirs', person: 'plural', isPronoun: true }),
  ],

  roles: [
    new Role('老师', 'teacher', 'teachers', { bare: 'the teacher', job: true }),
    new Role('学生', 'student', 'students', { bare: 'the student', job: true }),
    new Role('医生', 'doctor', 'doctors', { bare: 'the doctor', job: true }),
    new Role('服务员', 'waiter', 'waiters', { bare: 'the waiter', job: true, ownable: false }),
    new Role('司机', 'driver', 'drivers', { bare: 'the driver', job: true, ownable: false }),
    new Role('经理', 'manager', 'managers', { bare: 'the manager', job: true }),
    new Role('校长', 'head teacher', 'head teachers', { bare: 'the head teacher', job: true }),
    new Role('护士', 'nurse', 'nurses', { bare: 'the nurse', job: true, ownable: false }),
    new Role('律师', 'lawyer', 'lawyers', { bare: 'the lawyer', job: true }),
    new Role('警察', 'police officer', 'police officers', { bare: 'the police officer', job: true, ownable: false }),
    new Role('记者', 'journalist', 'journalists', { bare: 'the journalist', job: true, ownable: false }),
    new Role('演员', 'actor', 'actors', { bare: 'the actor', job: true, ownable: false }),
    new Role('作家', 'writer', 'writers', { bare: 'the writer', job: true, ownable: false }),
    new Role('教授', 'professor', 'professors', { bare: 'the professor', job: true }),
    new Role('科学家', 'scientist', 'scientists', { bare: 'the scientist', job: true, ownable: false }),
    new Role('朋友', 'friend', 'friends'),
    new Role('同学', 'classmate', 'classmates'),
    new Role('同事', 'colleague', 'colleagues'),
    new Role('邻居', 'neighbour', 'neighbours'),
    new Role('客人', 'guest', 'guests', { bare: 'the guest', ownable: false }),
    new Role('爸爸', 'dad', 'dads', { bare: 'Dad', family: true, gender: 'male' }),
    new Role('妈妈', 'mum', 'mums', { bare: 'Mum', family: true, gender: 'female' }),
    new Role('哥哥', 'older brother', 'older brothers', { family: true, gender: 'male' }),
    new Role('姐姐', 'older sister', 'older sisters', { family: true, gender: 'female' }),
    new Role('弟弟', 'younger brother', 'younger brothers', { family: true, gender: 'male' }),
    new Role('妹妹', 'younger sister', 'younger sisters', { family: true, gender: 'female' }),
    new Role('儿子', 'son', 'sons', { family: true, gender: 'male' }),
    new Role('女儿', 'daughter', 'daughters', { family: true, gender: 'female' }),
    new Role('丈夫', 'husband', 'husbands', { family: true, gender: 'male' }),
    new Role('妻子', 'wife', 'wives', { family: true, gender: 'female' }),
    new Role('孩子', 'child', 'children', { family: true }),
    new Role('爷爷', 'grandpa', 'grandpas', { bare: 'Grandpa', family: true, gender: 'male' }),
    new Role('奶奶', 'grandma', 'grandmas', { bare: 'Grandma', family: true, gender: 'female' }),
    new Role('叔叔', 'uncle', 'uncles', { family: true, gender: 'male' }),
    new Role('阿姨', 'aunt', 'aunts', { family: true, gender: 'female' }),
  ],

  roleTags(zh) {
    switch (zh) {
      case '学生': case '同学': return ['student'];
      case '孩子': case '儿子': case '女儿': case '弟弟': case '妹妹': return ['student', 'child'];
      case '哥哥': case '姐姐': return ['student', 'adult'];
      case '老师': case '校长': case '教授': return ['teacher', 'adult'];
      case '爷爷': case '奶奶': return ['adult', 'elderly'];
      default: return ['adult'];
    }
  },

  nationalities: [
    { zh: '中国人', en: 'Chinese' }, { zh: '美国人', en: 'American' }, { zh: '英国人', en: 'British' },
    { zh: '日本人', en: 'Japanese' }, { zh: '法国人', en: 'French' }, { zh: '德国人', en: 'German' },
  ],

  nouns: [
    // Food
    new Noun('苹果', 'apple', 'apples', M.ge, ['food']),
    new Noun('米饭', 'rice', null, M.bowl, ['food']),
    new Noun('面条', 'noodles', null, M.bowl, ['food']),
    new Noun('鸡蛋', 'egg', 'eggs', M.ge, ['food']),
    new Noun('西瓜', 'watermelon', 'watermelons', M.ge, ['food']),
    new Noun('水果', 'fruit', null, null, ['food']),
    new Noun('羊肉', 'lamb', null, null, ['food']),
    new Noun('牛肉', 'beef', null, null, ['food']),
    new Noun('鸡肉', 'chicken', null, null, ['food']),
    new Noun('鱼', 'fish', null, null, ['food']),
    new Noun('面包', 'bread', null, null, ['food']),
    new Noun('蛋糕', 'cake', null, M.piece, ['food']),
    new Noun('香蕉', 'banana', 'bananas', M.ge, ['food']),
    new Noun('饺子', 'dumpling', 'dumplings', M.ge, ['food']),
    new Noun('包子', 'steamed bun', 'steamed buns', M.ge, ['food']),
    new Noun('巧克力', 'chocolate', null, M.piece, ['food']),
    new Noun('饼干', 'biscuit', 'biscuits', M.ge, ['food']),
    new Noun('葡萄', 'grapes', null, null, ['food']),
    // Drink
    new Noun('茶', 'tea', null, M.cup, ['drink']),
    new Noun('水', 'water', null, M.glass, ['drink']),
    new Noun('咖啡', 'coffee', null, M.cup, ['drink']),
    new Noun('牛奶', 'milk', null, M.glass, ['drink']),
    new Noun('果汁', 'juice', null, M.glass, ['drink']),
    new Noun('啤酒', 'beer', null, M.bottle, ['drink']),
    new Noun('可乐', 'cola', null, M.bottle, ['drink']),
    // Reading and watching
    new Noun('书', 'book', 'books', M.ben, ['readable', 'thing', 'portable']),
    new Noun('报纸', 'newspaper', 'newspapers', M.zhang, ['readable', 'thing', 'portable']),
    new Noun('杂志', 'magazine', 'magazines', M.ben, ['readable', 'thing', 'portable']),
    new Noun('小说', 'novel', 'novels', M.ben, ['readable', 'thing', 'portable']),
    new Noun('词典', 'dictionary', 'dictionaries', M.ben, ['thing', 'portable']),
    new Noun('字典', 'character dictionary', 'character dictionaries', M.ben, ['thing', 'portable']),
    new Noun('电影', 'film', 'films', M.bu, ['watchable']),
    new Noun('电视', 'TV', null, null, ['watchable']),
    new Noun('节目', 'programme', 'programmes', M.ge, ['watchable']),
    new Noun('比赛', 'match', 'matches', M.ge, ['watchable', 'event']),
    new Noun('会议', 'meeting', 'meetings', M.ge, ['event']),
    new Noun('音乐', 'music', null, null, ['music', 'subject']),
    new Noun('歌', 'song', 'songs', null, ['music']),
    // Languages and school
    new Noun('汉语', 'Chinese', null, null, ['language']),
    new Noun('英语', 'English', null, null, ['language']),
    new Noun('法语', 'French', null, null, ['language']),
    new Noun('日语', 'Japanese', null, null, ['language']),
    new Noun('数学', 'maths', null, null, ['subject']),
    new Noun('历史', 'history', null, null, ['subject']),
    new Noun('汉字', 'Chinese characters', null, null, ['writing']),
    new Noun('信', 'letter', 'letters', M.feng, ['writing']),
    new Noun('句子', 'sentence', 'sentences', M.ge, ['writing']),
    new Noun('问题', 'question', 'questions', M.ge, ['question']),
    new Noun('作业', 'homework', null, null, ['homework']),
    // Things
    new Noun('电脑', 'computer', 'computers', M.ge, ['device', 'thing', 'portable']),
    new Noun('手机', 'phone', 'phones', M.ge, ['device', 'thing', 'portable']),
    new Noun('照相机', 'camera', 'cameras', M.ge, ['device', 'thing', 'portable']),
    new Noun('杯子', 'cup', 'cups', M.ge, ['thing', 'portable']),
    new Noun('桌子', 'table', 'tables', M.zhang, ['thing', 'furniture']),
    new Noun('椅子', 'chair', 'chairs', M.ba, ['thing', 'furniture']),
    new Noun('冰箱', 'fridge', 'fridges', M.ge, ['thing', 'furniture']),
    new Noun('雨伞', 'umbrella', 'umbrellas', M.ba, ['thing', 'portable']),
    new Noun('钱包', 'wallet', 'wallets', M.ge, ['thing', 'portable']),
    new Noun('手表', 'watch', 'watches', M.kuai, ['thing', 'portable']),
    new Noun('礼物', 'present', 'presents', M.ge, ['thing', 'portable']),
    new Noun('地图', 'map', 'maps', M.zhang, ['thing', 'portable']),
    new Noun('护照', 'passport', 'passports', M.ben, ['thing', 'portable']),
    new Noun('铅笔', 'pencil', 'pencils', M.ge, ['thing', 'portable']),
    new Noun('钥匙', 'key', 'keys', M.ba, ['thing', 'portable']),
    new Noun('票', 'ticket', 'tickets', M.zhang, ['thing', 'portable']),
    new Noun('包', 'bag', 'bags', M.ge, ['thing', 'portable']),
    new Noun('行李箱', 'suitcase', 'suitcases', M.ge, ['thing', 'portable']),
    new Noun('筷子', 'chopsticks', null, M.pair, ['thing', 'portable']),
    new Noun('碗', 'bowl', 'bowls', M.ge, ['thing']),
    new Noun('盘子', 'plate', 'plates', M.ge, ['thing']),
    new Noun('花', 'flowers', null, null, ['thing']),
    new Noun('自行车', 'bike', 'bikes', M.liang, ['thing']),
    new Noun('车', 'car', 'cars', M.liang, ['thing']),
    // Clothes
    new Noun('衣服', 'clothes', null, null, ['clothes']),
    new Noun('裤子', 'trousers', null, M.pairT, ['clothes']),
    new Noun('鞋', 'shoes', null, M.pair, ['clothes']),
    new Noun('袜子', 'socks', null, M.pair, ['clothes']),
    new Noun('帽子', 'hat', 'hats', M.ge, ['clothes']),
    new Noun('裙子', 'skirt', 'skirts', M.tiao, ['clothes']),
    new Noun('衬衫', 'shirt', 'shirts', M.jian, ['clothes']),
    // Animals
    new Noun('猫', 'cat', 'cats', M.zhi, ['animal']),
    new Noun('狗', 'dog', 'dogs', M.zhi, ['animal']),
    new Noun('鸟', 'bird', 'birds', M.zhi, ['animal']),
    new Noun('熊猫', 'panda', 'pandas', M.zhi, ['animal']),
    new Noun('老虎', 'tiger', 'tigers', M.zhi, ['animal']),
    new Noun('猴子', 'monkey', 'monkeys', M.zhi, ['animal']),
    new Noun('马', 'horse', 'horses', null, ['animal']),
    new Noun('动物', 'animal', 'animals', M.zhi, ['animal']),
    // People you can have
    new Noun('孩子', 'child', 'children', M.ge, ['relative']),
    new Noun('朋友', 'friend', 'friends', M.ge, ['relative']),
    new Noun('哥哥', 'older brother', 'older brothers', M.ge, ['relative']),
    new Noun('姐姐', 'older sister', 'older sisters', M.ge, ['relative']),
    new Noun('弟弟', 'younger brother', 'younger brothers', M.ge, ['relative']),
    new Noun('妹妹', 'younger sister', 'younger sisters', M.ge, ['relative']),
    new Noun('儿子', 'son', 'sons', M.ge, ['relative']),
    new Noun('女儿', 'daughter', 'daughters', M.ge, ['relative']),
  ],

  ownable: ['猫', '狗', '鸟', '电脑', '手机', '照相机', '雨伞', '钱包', '护照', '词典', '包', '行李箱',
    '自行车', '车', '地图', '票', '书', '小说', '铅笔', '帽子', '裙子', '衬衫', '钥匙', '手表', '字典'],

  maxCount: {
    '电脑': 2, '手机': 2, '照相机': 1, '冰箱': 1, '车': 2, '自行车': 2, '护照': 1, '钱包': 1,
    '行李箱': 2, '桌子': 2, '手表': 2, '字典': 2, '会议': 2, '书': 3, '小说': 2, '杂志': 3, '报纸': 3, '词典': 2, '包': 3, '雨伞': 3, '西瓜': 2, '蛋糕': 2,
    '猫': 3, '狗': 3, '鸟': 3, '孩子': 3, '哥哥': 3, '姐姐': 3, '弟弟': 3, '妹妹': 3, '儿子': 3, '女儿': 3,
  },

  prices: {
    '苹果': [2, 8], '米饭': [2, 5], '面条': [10, 30], '鸡蛋': [1, 3], '西瓜': [10, 40], '蛋糕': [15, 40],
    '香蕉': [2, 6], '饺子': [1, 3], '包子': [2, 5], '巧克力': [5, 20], '饼干': [1, 5],
    '茶': [5, 40], '水': [2, 5], '咖啡': [15, 40], '牛奶': [5, 15], '果汁': [10, 25], '啤酒': [5, 20], '可乐': [3, 6],
    '书': [20, 80], '报纸': [1, 3], '杂志': [10, 30], '小说': [20, 60], '词典': [30, 100], '字典': [20, 80], '手表': [100, 900],
    '杯子': [10, 50], '雨伞': [30, 100], '地图': [5, 20], '铅笔': [1, 5], '票': [10, 100], '包': [100, 500],
    '筷子': [5, 20], '碗': [10, 30], '盘子': [10, 40],
    '裤子': [100, 300], '鞋': [150, 600], '袜子': [10, 30], '帽子': [30, 100], '裙子': [100, 300], '衬衫': [80, 300],
  },

  verbs: [
    new Verb('吃', VF('eat', 'eats', 'ate', 'eating'), ['food'], { places: ['eat', 'home'], counted: true }),
    new Verb('喝', VF('drink', 'drinks', 'drank', 'drinking'), ['drink'], { places: ['eat', 'home'], counted: true }),
    new Verb('买', VF('buy', 'buys', 'bought', 'buying'), ['food', 'drink', 'thing', 'device', 'readable', 'clothes'],
      { places: ['shop'], counted: true, except: ['护照', '钥匙', '碗', '盘子', '米饭'] }),
    new Verb('看', VF('read', 'reads', 'read', 'reading'), ['readable'], { places: ['study', 'home'], counted: true }),
    new Verb('看', VF('watch', 'watches', 'watched', 'watching'), ['watchable'], { places: ['home'] }),
    new Verb('听', VF('listen to', 'listens to', 'listened to', 'listening to'), ['music'], { places: ['home'], perfect: false }),
    new Verb('学习', VF('study', 'studies', 'studied', 'studying'), ['language', 'subject'], { places: ['study', 'home', 'school'], perfect: false }),
    new Verb('学', VF('learn', 'learns', 'learned', 'learning'), ['language', 'subject'], { perfect: false }),
    new Verb('复习', VF('revise', 'revises', 'revised', 'revising'), ['language', 'subject'],
      { places: ['study', 'home', 'school'], who: ['student'], except: ['音乐'] }),
    new Verb('练习', VF('practise', 'practises', 'practised', 'practising'), ['language'], { perfect: false, timed: false }),
    new Verb('教', VF('teach', 'teaches', 'taught', 'teaching'), ['language', 'subject'], { places: ['school'], perfect: false, who: ['teacher'] }),
    new Verb('说', VF('speak', 'speaks', 'spoke', 'speaking'), ['language'], { skill: true, perfect: false, timed: false }),
    new Verb('写', VF('write', 'writes', 'wrote', 'writing'), ['writing'], { places: ['study', 'home'], skill: true }),
    new Verb('做', VF('do', 'does', 'did', 'doing'), ['homework'], { places: ['study', 'home', 'school'], who: ['student'] }),
    new Verb('找', VF('look for', 'looks for', 'looked for', 'looking for'), ['thing', 'device', 'readable', 'animal', 'clothes'],
      { people: true, episodic: true, perfect: false, except: ['桌子', '冰箱', '花', '熊猫', '老虎', '猴子'] }),
    new Verb('借', VF('borrow', 'borrows', 'borrowed', 'borrowing'), ['readable', 'device'], { places: ['study'], counted: true, episodic: true, except: ['报纸'] }),
    new Verb('带', VF('bring', 'brings', 'brought', 'bringing'), ['portable'], { episodic: true, ongoing: false, except: ['筷子', '铅笔'] }),
    new Verb('用', VF('use', 'uses', 'used', 'using'), ['device'], { places: ['study', 'home'], perfect: false, likeable: false }),
    new Verb('穿', VF('wear', 'wears', 'wore', 'wearing'), ['clothes'], { perfect: false, except: ['帽子', '衣服'], likeable: false, timed: false }),
    new Verb('洗', VF('wash', 'washes', 'washed', 'washing'), ['clothes'], { places: ['home'], only: ['衣服', '袜子', '裤子', '衬衫', '裙子'], likeable: false }),
    new Verb('画', VF('draw', 'draws', 'drew', 'drawing'), ['animal'], { places: ['home', 'study'], perfect: false }),
    new Verb('修', VF('fix', 'fixes', 'fixed', 'fixing'), ['device'], { places: ['home', 'work'], episodic: true, who: ['adult'] }),
    new Verb('回答', VF('answer', 'answers', 'answered', 'answering'), ['question'], { places: ['school'], counted: true, episodic: true }),
    new Verb('问', VF('ask', 'asks', 'asked', 'asking'), ['question'], { counted: true, episodic: true }),
    new Verb('参加', VF('take part in', 'takes part in', 'took part in', 'taking part in'), ['event'], { episodic: true, ongoing: false }),
    new Verb('认识', VF('know', 'knows', 'knew', 'knowing'), [], { people: true, stative: true }),
    new Verb('爱', VF('love', 'loves', 'loved', 'loving'), [], { people: true, stative: true,
      ownRelative: ['妈妈', '爸爸', '孩子', '儿子', '女儿', '爷爷', '奶奶', '妹妹', '弟弟', '哥哥', '姐姐'] }),
    new Verb('等', VF('wait for', 'waits for', 'waited for', 'waiting for'), [], { people: true, episodic: true, perfect: false }),
    new Verb('帮助', VF('help', 'helps', 'helped', 'helping'), [], { people: true, perfect: false }),
    new Verb('照顾', VF('look after', 'looks after', 'looked after', 'looking after'), [], { people: true, perfect: false,
      who: ['adult', 'student'], ownRelative: ['孩子', '儿子', '女儿', '弟弟', '妹妹', '爷爷', '奶奶'] }),
  ],

  activities: [
    new Activity('游泳', VF('swim', 'swims', 'swam', 'swimming'), { skill: true, perfect: false }),
    new Activity('跑步', VF('run', 'runs', 'ran', 'running'), { places: ['exercise'], perfect: false }),
    new Activity('唱歌', VF('sing', 'sings', 'sang', 'singing'), { skill: true, places: ['home'], perfect: false }),
    new Activity('跳舞', VF('dance', 'dances', 'danced', 'dancing'), { skill: true, perfect: false }),
    new Activity('睡觉', VF('sleep', 'sleeps', 'slept', 'sleeping'), { places: ['home'], perfect: false, plain: false }),
    new Activity('工作', VF('work', 'works', 'worked', 'working'), { likeable: true, places: ['work'], who: ['adult'], notFor: ['elderly'], perfect: false }),
    new Activity('学习', VF('study', 'studies', 'studied', 'studying'), { places: ['study', 'home', 'school'], perfect: false }),
    new Activity('看书', VF('read', 'reads', 'read', 'reading'), { places: ['study', 'home'], perfect: false }),
    new Activity('做饭', VF('cook', 'cooks', 'cooked', 'cooking'), { skill: true, places: ['home', 'kitchen'] }),
    new Activity('锻炼', VF('work out', 'works out', 'worked out', 'working out'), { places: ['exercise'], perfect: false }),
    new Activity('打扫', VF('clean up', 'cleans up', 'cleaned up', 'cleaning up'), { likeable: false, places: ['home', 'kitchen'] }),
    new Activity('玩游戏', VF('play games', 'plays games', 'played games', 'playing games'), { places: ['home'], perfect: false }),
    new Activity('吃饭', VF('eat', 'eats', 'ate', 'eating'), { places: ['eat', 'home'], plain: false }),
    new Activity('开车', VF('drive', 'drives', 'drove', 'driving'), { skill: true, who: ['adult'], perfect: false }),
    new Activity('休息', VF('rest', 'rests', 'rested', 'resting'), { likeable: false, places: ['home'], perfect: false }),
    new Activity('运动', VF('exercise', 'exercises', 'exercised', 'exercising'), { places: ['exercise'], perfect: false }),
    new Activity('踢足球', VF('play football', 'plays football', 'played football', 'playing football'),
      { skill: true, places: ['sport'], notFor: ['elderly'], perfect: false }),
    new Activity('打篮球', VF('play basketball', 'plays basketball', 'played basketball', 'playing basketball'),
      { skill: true, places: ['sport'], notFor: ['elderly'], perfect: false }),
    new Activity('旅游', VF('travel', 'travels', 'travelled', 'travelling'), { perfect: false }),
    new Activity('上网', VF('go online', 'goes online', 'went online', 'going online'), { places: ['home'], perfect: false }),
    new Activity('买东西', VF('go shopping', 'goes shopping', 'went shopping', 'going shopping'), { places: ['shop'] }),
    new Activity('打电话', VF('make a phone call', 'makes a phone call', 'made a phone call', 'making a phone call'), { likeable: false, episodic: true }),
    new Activity('洗澡', VF('have a shower', 'has a shower', 'had a shower', 'having a shower'), { likeable: false, places: ['home'], plain: false }),
    new Activity('起床', VF('get up', 'gets up', 'got up', 'getting up'), { likeable: false, plain: false }),
    new Activity('画画', VF('draw', 'draws', 'drew', 'drawing'), { skill: true, places: ['home'], perfect: false }),
    new Activity('爬山', VF('go hiking', 'goes hiking', 'went hiking', 'going hiking'), { perfect: false }),
    new Activity('骑自行车', VF('ride a bike', 'rides a bike', 'rode a bike', 'riding a bike'), { skill: true, places: ['exercise'], perfect: false }),
    new Activity('散步', VF('go for a walk', 'goes for a walk', 'went for a walk', 'going for a walk'), { places: ['exercise'], perfect: false }),
    new Activity('上班', VF('go to work', 'goes to work', 'went to work', 'going to work'), { likeable: false, who: ['adult'], notFor: ['elderly'] }),
    new Activity('上课', VF('have class', 'has class', 'had class', 'having class'), { likeable: false, places: ['school'], who: ['student', 'teacher'], perfect: false }),
    new Activity('考试', VF('take an exam', 'takes an exam', 'took an exam', 'taking an exam'), { likeable: false, places: ['school'], who: ['student'], perfect: false }),
  ],

  places: [
    P({ zh: '家', at: 'at home', to: 'home', name: null, tags: ['home', 'eat'], go: '回' }),
    P({ zh: '学校', at: 'at school', to: 'to school', name: 'the school', tags: ['school', 'sport'], staff: ['老师', '校长'] }),
    P({ zh: '商店', at: 'at the shop', to: 'to the shop', name: 'the shop', tags: ['shop'] }),
    P({ zh: '饭馆', at: 'at the restaurant', to: 'to the restaurant', name: 'the restaurant', tags: ['eat'], staff: ['服务员', '经理'] }),
    P({ zh: '医院', at: 'at the hospital', to: 'to the hospital', name: 'the hospital', tags: ['work'], kind: 'errand', staff: ['医生', '护士'] }),
    P({ zh: '公司', at: 'at the company', to: 'to the company', name: 'the company', tags: ['work'] }),
    P({ zh: '北京', at: 'in Beijing', to: 'to Beijing', name: 'Beijing', kind: 'trip' }),
    P({ zh: '上海', at: 'in Shanghai', to: 'to Shanghai', name: 'Shanghai', kind: 'trip' }),
    P({ zh: '中国', at: 'in China', to: 'to China', name: 'China', kind: 'trip' }),
    P({ zh: '美国', at: 'in America', to: 'to America', name: 'America', kind: 'trip' }),
    P({ zh: '英国', at: 'in the UK', to: 'to the UK', name: 'the UK', kind: 'trip' }),
    P({ zh: '日本', at: 'in Japan', to: 'to Japan', name: 'Japan', kind: 'trip' }),
    P({ zh: '法国', at: 'in France', to: 'to France', name: 'France', kind: 'trip' }),
    P({ zh: '德国', at: 'in Germany', to: 'to Germany', name: 'Germany', kind: 'trip' }),
    P({ zh: '机场', at: 'at the airport', to: 'to the airport', name: 'the airport', kind: 'errand' }),
    P({ zh: '火车站', at: 'at the train station', to: 'to the train station', name: 'the train station', kind: 'errand' }),
    P({ zh: '宾馆', at: 'at the hotel', to: 'to the hotel', name: 'the hotel', kind: 'errand' }),
    P({ zh: '教室', at: 'in the classroom', to: 'to the classroom', name: 'the classroom', tags: ['school'], staff: ['老师'] }),
    P({ zh: '图书馆', at: 'at the library', to: 'to the library', name: 'the library', tags: ['study'] }),
    P({ zh: '超市', at: 'at the supermarket', to: 'to the supermarket', name: 'the supermarket', tags: ['shop'] }),
    P({ zh: '银行', at: 'at the bank', to: 'to the bank', name: 'the bank', tags: ['work'], kind: 'errand' }),
    P({ zh: '公园', at: 'in the park', to: 'to the park', name: 'the park', tags: ['exercise', 'sport'] }),
    P({ zh: '办公室', at: 'in the office', to: 'to the office', name: 'the office', tags: ['work'] }),
    P({ zh: '厨房', at: 'in the kitchen', to: 'to the kitchen', name: 'the kitchen', tags: ['kitchen'] }),
    P({ zh: '花园', at: 'in the garden', to: 'to the garden', name: 'the garden', tags: ['exercise'] }),
  ],

  transports: [
    { zh: '坐出租车', en: 'by taxi', kinds: ['daily', 'errand'] },
    { zh: '坐公共汽车', en: 'by bus', kinds: ['daily'] },
    { zh: '坐飞机', en: 'by plane', kinds: ['trip'] },
    { zh: '坐火车', en: 'by train', kinds: ['trip'] },
    { zh: '坐地铁', en: 'by underground', kinds: ['daily', 'errand'] },
    { zh: '骑自行车', en: 'by bike', kinds: ['daily'] },
    { zh: '开车', en: 'by car', kinds: ['daily', 'errand'] },
  ],

  adjectives: [
    new Adjective('高', 'tall', 'taller', ['person']),
    new Adjective('忙', 'busy', 'busier', ['person'], { people: 'notChild', state: true }),
    new Adjective('累', 'tired', 'more tired', ['person'], { state: true }),
    new Adjective('高兴', 'happy', 'happier', ['person'], { state: true }),
    new Adjective('饿', 'hungry', 'hungrier', ['person'], { state: true }),
    new Adjective('渴', 'thirsty', 'thirstier', ['person'], { state: true }),
    new Adjective('年轻', 'young', 'younger', ['person'], { people: 'notChild' }),
    new Adjective('认真', 'hard-working', 'more hard-working', ['person']),
    new Adjective('热情', 'friendly', 'friendlier', ['person']),
    new Adjective('聪明', 'clever', 'cleverer', ['person', 'animal']),
    new Adjective('可爱', 'cute', 'cuter', ['person', 'animal'], { people: 'child', only: ['猫', '狗', '鸟', '熊猫', '猴子'] }),
    new Adjective('瘦', 'thin', 'thinner', ['person', 'animal']),
    new Adjective('胖', 'fat', 'fatter', ['animal']),
    new Adjective('漂亮', 'beautiful', 'more beautiful', ['person', 'thing', 'place'], { people: 'female', only: clothesSet.concat(['花', '包', '杯子']) }),
    new Adjective('安静', 'quiet', 'quieter', ['person', 'place']),
    new Adjective('好吃', 'delicious', 'tastier', ['food']),
    new Adjective('好喝', 'nice', 'nicer', ['drink'], { except: ['水'] }),
    new Adjective('甜', 'sweet', 'sweeter', ['food', 'drink'], { only: ['苹果', '西瓜', '蛋糕', '香蕉', '葡萄', '巧克力', '饼干', '水果', '果汁', '可乐'] }),
    new Adjective('贵', 'expensive', 'more expensive', ['food', 'drink', 'thing'], { except: ['报纸', '铅笔', '钥匙'] }),
    new Adjective('便宜', 'cheap', 'cheaper', ['food', 'drink', 'thing']),
    new Adjective('大', 'big', 'bigger', ['thing', 'place', 'animal'], { only: sizeable }),
    new Adjective('小', 'small', 'smaller', ['thing', 'place', 'animal'], { only: sizeable }),
    new Adjective('新', 'new', 'newer', ['thing'], { except: ['票', '花', '地图', '报纸'] }),
    new Adjective('旧', 'old', 'older', ['thing'], { except: ['票', '花', '地图', '报纸'] }),
    new Adjective('好看', 'nice', 'nicer', ['thing'], { only: clothesSet.concat(['包', '花']) }),
    new Adjective('舒服', 'comfortable', 'more comfortable', ['thing'], { only: ['椅子', '鞋', '衣服', '裤子', '衬衫', '裙子', '袜子', '车'] }),
    new Adjective('干净', 'clean', 'cleaner', ['thing', 'place'], { only: clothesSet.concat(['杯子', '碗', '盘子', '桌子', '车']) }),
    new Adjective('远', 'far away', 'further away', ['place']),
    new Adjective('近', 'close', 'closer', ['place']),
    new Adjective('冷', 'cold', 'colder', ['weather', 'person', 'drink', 'place'], { state: true }),
    new Adjective('热', 'hot', 'hotter', ['weather', 'person', 'drink', 'place'], { state: true, except: ['啤酒', '可乐', '果汁'] }),
    new Adjective('难', 'difficult', 'more difficult', ['language']),
    new Adjective('容易', 'easy', 'easier', ['language']),
    new Adjective('有意思', 'interesting', 'more interesting', ['language', 'story']),
    new Adjective('简单', 'simple', 'simpler', ['language']),
    new Adjective('新鲜', 'fresh', 'fresher', ['food'], { only: ['苹果', '西瓜', '香蕉', '葡萄', '水果', '鸡蛋', '鱼'] }),
    new Adjective('生气', 'angry', 'angrier', ['person'], { state: true }),
    new Adjective('难过', 'sad', 'sadder', ['person'], { state: true }),
    new Adjective('着急', 'worried', 'more worried', ['person'], { state: true }),
    new Adjective('健康', 'healthy', 'healthier', ['person', 'animal']),
  ],

  times: [
    new TimeWord('每天', 'every day', 'habit'),
    new TimeWord('早上', 'in the morning', 'habit'),
    new TimeWord('中午', 'at noon', 'habit'),
    new TimeWord('下午', 'in the afternoon', 'habit'),
    new TimeWord('晚上', 'in the evening', 'habit'),
    new TimeWord('周末', 'at the weekend', 'habit'),
    new TimeWord('昨天', 'yesterday', 'past'),
    new TimeWord('昨天晚上', 'last night', 'past'),
    new TimeWord('上个星期', 'last week', 'past'),
    new TimeWord('去年', 'last year', 'past'),
    new TimeWord('明天', 'tomorrow', 'future'),
    new TimeWord('下个星期', 'next week', 'future'),
    new TimeWord('明年', 'next year', 'future'),
    new TimeWord('今天', 'today', 'today'),
    new TimeWord('现在', 'now', 'now'),
  ],

  meals: ['米饭', '面条', '饺子', '包子', '鱼', '羊肉', '牛肉', '鸡肉'],

  habitualBuy(n) { return !disjoint(n.tags, ['food', 'drink', 'readable', 'clothes']) || n.zh === '花'; },

  timeClash: { '爬山': ['晚上', '昨天晚上'], '睡觉': ['早上', '下午'], '跑步': ['昨天晚上'], '游泳': ['昨天晚上'] },

  womensClothes: ['裙子'],
  usuallyPlural: ['饺子'],

  weekly(zh) {
    return ['旅游', '爬山', '考试', '买东西', '买', '看电影', '看比赛', '看小说', '借', '修', '帮助', '等', '写信'].some(p => zh.startsWith(p));
  },

  rooms: ['教室', '办公室'],

  weatherEvents: [
    { zh: '下雨', base: 'rain', past: 'rained' },
    { zh: '下雪', base: 'snow', past: 'snowed' },
  ],

  grammarWords: ['吗', '呢', '了', '的', '很', '不', '没', '在', '是', '有', '想', '喜欢', '会', '去', '这', '那',
    '比', '什么', '哪儿', '谁', '几', '怎么', '什么时候', '多少钱', '块', '和', '非常', '太', '真', '要', '天气'],
};
