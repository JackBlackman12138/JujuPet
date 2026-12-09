// 养成系统：饱食 / 心情 / 精力 / 好感、经验与等级、橘子币、背包与商店、每日签到、成就
// 核心逻辑全是纯函数（直接修改传入的 state 并返回事件列表），方便单元测试
const store = require('./store');
const { userFile } = require('./paths');

const ITEMS = {
  orange: { price: 5, lv: 1, satiety: 15, mood: 5, energy: 3, anim: 'eat', line: 'feedOrange' },
  candy: { price: 3, lv: 1, satiety: 3, mood: 6, energy: 2, anim: 'eat', line: 'feedCandy' },
  cocoa: { price: 8, lv: 1, satiety: 8, mood: 8, energy: 8, anim: 'drink', line: 'feedCocoa' },
  noodle: { price: 12, lv: 2, satiety: 35, mood: 4, energy: 6, anim: 'slurp', line: 'feedNoodle' },
  coffee: { price: 10, lv: 3, satiety: 2, mood: 3, energy: 30, anim: 'drink', line: 'feedCoffee' },
  cake: { price: 20, lv: 4, satiety: 20, mood: 18, energy: 5, anim: 'eat', line: 'feedCake' }
};
const ITEM_ORDER = ['orange', 'candy', 'cocoa', 'noodle', 'coffee', 'cake'];

const ACHIEVEMENTS = {
  first_chat: (s) => s.stats.chats >= 1,
  chat_100: (s) => s.stats.chats >= 100,
  pat_30: (s) => s.stats.pats >= 30,
  feed_20: (s) => s.stats.feeds >= 20,
  gourmet: (s) => ITEM_ORDER.every((k) => s.stats.fedKinds[k]),
  streak_7: (s) => s.checkin.streak >= 7,
  level_5: (s) => s.level >= 5,
  level_10: (s) => s.level >= 10,
  affection_100: (s) => s.affection >= 100,
  night_owl: (s) => !!s.stats.nightOwl,
  poke_50: (s) => s.stats.pokes >= 50,
  search_10: (s) => s.stats.searches >= 10,
  reminder_5: (s) => s.stats.reminders >= 5,
  companion_10h: (s) => s.stats.minutes >= 600
};

const DEFAULT_STATE = {
  v: 1,
  affection: 50, satiety: 80, mood: 75, energy: 85,
  xp: 0, level: 1, coins: 30,
  inventory: { orange: 3, candy: 2, cocoa: 1 },
  lastTick: 0,
  coinAcc: 0,
  checkin: { last: '', streak: 0 },
  stats: { chats: 0, pats: 0, pokes: 0, feeds: 0, searches: 0, reminders: 0, minutes: 0, fedKinds: {}, nightOwl: false },
  today: { date: '', chats: 0, pats: 0, feeds: 0, minutes: 0, coinsFromTime: 0 },
  achievements: {}
};

const clamp = (v) => Math.max(0, Math.min(100, v));
const dayStr = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const xpToNext = (lv) => 40 + lv * 30;
const DAILY_TIME_COINS = 30;

function normalize(s) {
  for (const k of ['affection', 'satiety', 'mood', 'energy']) s[k] = clamp(Number(s[k]) || 0);
  s.coins = Math.max(0, Math.floor(s.coins || 0));
  s.level = Math.max(1, Math.floor(s.level || 1));
  return s;
}

function rollDay(s, now) {
  const d = dayStr(now);
  if (s.today.date !== d) s.today = { date: d, chats: 0, pats: 0, feeds: 0, minutes: 0, coinsFromTime: 0 };
}

function checkAchievements(s, now, events) {
  for (const [id, cond] of Object.entries(ACHIEVEMENTS)) {
    if (!s.achievements[id] && cond(s)) { s.achievements[id] = now; s.coins += 10; events.push({ type: 'achievement', id }); }
  }
}

function gainXP(s, n, now, events) {
  s.xp += n;
  while (s.xp >= xpToNext(s.level)) {
    s.xp -= xpToNext(s.level);
    s.level += 1;
    s.coins += 15;
    events.push({ type: 'levelUp', level: s.level });
  }
}

function finish(s, now, events) { normalize(s); checkAchievements(s, now, events); return events; }

// 随时间变化：每分钟调用一次；关机或长时间没调用时按“离线”规则温和结算
function tick(s, now, { active = false, sleeping = false } = {}) {
  const events = [];
  rollDay(s, now);
  if (!s.lastTick) { s.lastTick = now; return events; }
  let min = (now - s.lastTick) / 60000;
  s.lastTick = now;
  if (min <= 0) return events;
  if (min > 30) {
    // 离线：按 30% 速率衰减，并设下限，回来时不会饿坏；离线等于睡了一觉，精力恢复
    const hours = Math.min(min / 60, 72);
    s.satiety = Math.max(Math.min(s.satiety, 20), s.satiety - hours * 1.5);
    s.mood = Math.max(Math.min(s.mood, 30), s.mood - hours * 0.6);
    s.energy = Math.max(s.energy, 80);
    return finish(s, now, events);
  }
  s.satiety -= (5 / 60) * min;
  s.mood -= ((s.satiety < 30 ? 4 : 1.5) / 60) * min;
  s.energy += (sleeping ? 20 / 60 : -(active ? 5 : 2.5) / 60) * min;
  if (active) {
    s.stats.minutes += min;
    s.today.minutes += min;
    gainXP(s, min / 5, now, events);
    if (s.today.coinsFromTime < DAILY_TIME_COINS) {
      s.coinAcc += min / 10;
      const c = Math.min(Math.floor(s.coinAcc), DAILY_TIME_COINS - s.today.coinsFromTime);
      if (c > 0) { s.coins += c; s.today.coinsFromTime += c; s.coinAcc -= c; }
    }
  }
  return finish(s, now, events);
}

function feed(s, itemId, now = Date.now()) {
  const item = ITEMS[itemId];
  if (!item) return { ok: false, reason: 'unknown', events: [] };
  if (!s.inventory[itemId]) return { ok: false, reason: 'noItem', events: [] };
  if (s.satiety >= 98) return { ok: false, reason: 'full', events: [] };
  const events = [];
  rollDay(s, now);
  s.inventory[itemId] -= 1;
  if (!s.inventory[itemId]) delete s.inventory[itemId];
  s.satiety += item.satiety; s.mood += item.mood; s.energy += item.energy;
  s.affection += 2;
  s.stats.feeds += 1; s.today.feeds += 1; s.stats.fedKinds[itemId] = 1;
  gainXP(s, 4, now, events);
  return { ok: true, item, events: finish(s, now, events) };
}

function buy(s, itemId, now = Date.now()) {
  const item = ITEMS[itemId];
  if (!item) return { ok: false, reason: 'unknown', events: [] };
  if (s.level < item.lv) return { ok: false, reason: 'locked', events: [] };
  if (s.coins < item.price) return { ok: false, reason: 'coins', events: [] };
  s.coins -= item.price;
  s.inventory[itemId] = (s.inventory[itemId] || 0) + 1;
  return { ok: true, events: finish(s, now, []) };
}

function checkin(s, now = Date.now()) {
  const today = dayStr(now), yesterday = dayStr(now - 86400000);
  if (s.checkin.last === today) return { ok: false, reason: 'done', events: [] };
  s.checkin.streak = s.checkin.last === yesterday ? s.checkin.streak + 1 : 1;
  s.checkin.last = today;
  const coins = Math.min(10 + (s.checkin.streak - 1) * 2, 30);
  s.coins += coins;
  const events = [];
  gainXP(s, 10, now, events);
  return { ok: true, coins, streak: s.checkin.streak, events: finish(s, now, events) };
}

// 互动带来的变化
function interact(s, kind, now = Date.now()) {
  const events = [];
  rollDay(s, now);
  if (kind === 'chat') {
    s.mood += 2; s.energy -= 0.5; s.affection += 0.5;
    s.stats.chats += 1; s.today.chats += 1;
    const h = new Date(now).getHours();
    if (h >= 1 && h < 5) s.stats.nightOwl = true;
    gainXP(s, 3, now, events);
  } else if (kind === 'pat') {
    s.mood += 3; s.affection += 1; s.stats.pats += 1; s.today.pats += 1;
    gainXP(s, 1, now, events);
  } else if (kind === 'poke') {
    s.stats.pokes += 1; s.mood -= 0.5;
  } else if (kind === 'annoyed') {
    s.affection -= 2; s.mood -= 3;
  } else if (kind === 'play') {
    s.mood += 1; gainXP(s, 0.5, now, events);
  } else if (kind === 'search') {
    s.stats.searches += 1;
  } else if (kind === 'reminder') {
    s.stats.reminders += 1; s.affection += 0.5;
  }
  return finish(s, now, events);
}

// 给行为和提示词用的状态摘要
function needs(s) {
  return { hungry: s.satiety < 30, starving: s.satiety < 10, tired: s.energy < 20, sad: s.mood < 30, happy: s.mood > 80 };
}

// ---------- 持久化 ----------
const FILE = () => userFile('raising.json');
let state = null, saver = null;

function load() {
  state = store.load(FILE(), DEFAULT_STATE);
  // 继承旧版 state.json 里的好感度
  if (!state.migratedV1) {
    const old = store.load(userFile('state.json'), {});
    if (typeof old.affection === 'number') state.affection = old.affection;
    state.migratedV1 = true;
  }
  state.inventory = state.inventory || {};
  state.stats = { ...DEFAULT_STATE.stats, ...state.stats, fedKinds: { ...(state.stats && state.stats.fedKinds) } };
  state.today = { ...DEFAULT_STATE.today, ...state.today };
  state.checkin = { ...DEFAULT_STATE.checkin, ...state.checkin };
  state.achievements = state.achievements || {};
  normalize(state);
  saver = store.debounced(FILE(), () => state, 1000);
  return state;
}
const get = () => state || load();
const save = () => { get(); saver.save(); };
const flush = () => saver && saver.flush();

function publicView() {
  const s = get();
  return { ...store.clone(s), xpToNext: xpToNext(s.level), needs: needs(s), items: ITEMS, itemOrder: ITEM_ORDER, achievementIds: Object.keys(ACHIEVEMENTS) };
}

module.exports = {
  ITEMS, ITEM_ORDER, ACHIEVEMENTS, DEFAULT_STATE, xpToNext, dayStr,
  tick, feed, buy, checkin, interact, needs,
  load, get, save, flush, publicView
};
