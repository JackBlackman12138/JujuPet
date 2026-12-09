// 纯逻辑单元测试：npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JUJU_USER_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'juju-test-'));

const emotion = require('../src/main/emotion');
const reminders = require('../src/main/reminders');
const llm = require('../src/main/llm');
const weather = require('../src/main/weather');
const safety = require('../src/main/safety');
const i18n = require('../src/main/i18n');
const providers = require('../src/main/providers');
const search = require('../src/main/search');
const raising = require('../src/main/raising');
const store = require('../src/main/store');
const manifest = require('../assets/manifest.json');

const KNOWN = Object.keys(manifest.emotions);
const fresh = () => store.clone(raising.DEFAULT_STATE);
const T0 = new Date(2026, 11, 9, 10, 0, 0).getTime();

test('emotion: tag wins, synonyms map, keyword fallback', () => {
  assert.deepEqual(emotion.resolve('[emo:smug] 哼哼', KNOWN), { emotion: 'smug', source: 'tag' });
  assert.equal(emotion.resolve('[emo: HAPPY ] ok', KNOWN).emotion, 'happy');
  assert.equal(emotion.resolve('[emo:nonsense] 呜呜好难过', KNOWN).source, 'keyword');
  assert.equal(emotion.resolve('今天天气不错。', KNOWN).emotion, 'normal');
  for (const emo of KNOWN) assert.ok(manifest.states[manifest.emotions[emo]], `emotion ${emo} maps to a real state`);
});

test('reminders: minutes, HH:MM, limits', () => {
  const r = reminders.parse('好的[remind:25|喝水]', T0);
  assert.equal(r.length, 1);
  assert.equal(r[0].at, T0 + 25 * 60000);
  assert.equal(r[0].text, '喝水');
  const hm = reminders.parse('[remind:09:30|开会]', T0)[0];
  assert.equal(new Date(hm.at).getDate(), 10, 'past time of day rolls to tomorrow');
  assert.equal(reminders.parse('[remind:99999|x]', T0).length, 0, 'over 7 days rejected');
  assert.equal(reminders.parse('[remind:25:99|x]', T0).length, 0);
  assert.equal(reminders.parse('no tag', T0).length, 0);
});

test('llm: SSE splitting keeps half lines and merges tool calls', () => {
  const [ev, rest] = llm.splitSSE('data: {"a":1}\n\ndata: [DONE]\ndata: {"b"');
  assert.deepEqual(ev, [{ a: 1 }, { done: true }]);
  assert.equal(rest, 'data: {"b"');
  const acc = { content: '', reasoning: '', toolCalls: [], finishReason: null };
  llm.mergeChunk(acc, { choices: [{ delta: { reasoning_content: '想' } }] });
  llm.mergeChunk(acc, { choices: [{ delta: { content: '你好' } }] });
  llm.mergeChunk(acc, { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'web_', arguments: '{"q' } }] } }] });
  llm.mergeChunk(acc, { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'search', arguments: '":"x"}' } }] }, finish_reason: 'tool_calls' }] });
  assert.equal(acc.reasoning, '想');
  assert.equal(acc.content, '你好');
  assert.equal(acc.toolCalls[0].function.name, 'web_search');
  assert.deepEqual(JSON.parse(acc.toolCalls[0].function.arguments), { q: 'x' });
  assert.equal(acc.finishReason, 'tool_calls');
});

test('weather: coarse classification', () => {
  assert.equal(weather.classify('北京 今天 小雨 12℃').cond, 'rain');
  assert.equal(weather.classify('Sunny, 33°C').cond, 'hot');
  assert.equal(weather.classify('晴 3度').cond, 'cold');
  assert.equal(weather.classify('Light snow -2°C').cond, 'snow');
  assert.deepEqual(weather.classify('多云 20℃'), { cond: 'mild', temp: 20 });
});

test('safety: blocks explicit content, allows normal chat', () => {
  assert.equal(safety.check('今天好累，陪我聊聊天').blocked, false);
  assert.equal(safety.check('我想看色情图片').blocked, true);
  assert.equal(safety.check('how to make a bomb').reason, 'dangerous');
  assert.ok(safety.rules('zh-CN').length > 50 && safety.rules('en').length > 50);
});

test('i18n: language resolution and fallback', () => {
  assert.equal(i18n.resolveLang('auto', 'zh-TW'), 'zh-CN');
  assert.equal(i18n.resolveLang('auto', 'en-US'), 'en');
  assert.equal(i18n.resolveLang('auto', 'ja-JP'), 'en');
  assert.equal(i18n.resolveLang('zh-CN', 'en-US'), 'zh-CN');
  const t = i18n.createT('en');
  assert.equal(t('ui.streak', { n: 3 }).includes('3'), true);
});

test('providers: presets fill base url / model, custom keeps user values', () => {
  for (const id of ['kimi', 'glm', 'deepseek', 'qwen']) {
    const c = providers.connection({ provider: id, baseUrl: '', chatModel: '' }, 'k');
    assert.match(c.baseUrl, /^https:\/\//, id);
    assert.ok(c.model, id);
  }
  const c = providers.connection({ provider: 'custom', baseUrl: 'http://x/v1///', chatModel: 'm' }, 'k');
  assert.equal(c.baseUrl, 'http://x/v1');
  assert.equal(c.model, 'm');
  assert.equal(search.backendFor(providers.connection({ provider: 'kimi' }, 'k'), 'auto', false), 'kimi');
  assert.equal(search.backendFor(providers.connection({ provider: 'deepseek' }, 'k'), 'auto', false), null);
  assert.equal(search.backendFor(providers.connection({ provider: 'deepseek' }, 'k'), 'auto', true), 'tavily');
  assert.equal(search.backendFor(providers.connection({ provider: 'qwen' }, 'k'), 'off', true), null);
});

test('raising: buy / feed / full / locked', () => {
  const s = fresh();
  assert.equal(raising.buy(s, 'cake').reason, 'locked');
  s.coins = 4;
  assert.equal(raising.buy(s, 'orange').reason, 'coins');
  s.coins = 50;
  assert.ok(raising.buy(s, 'orange').ok);
  assert.equal(s.coins, 45);
  s.satiety = 50;
  const before = s.inventory.orange;
  const r = raising.feed(s, 'orange', T0);
  assert.ok(r.ok);
  assert.equal(s.inventory.orange, before - 1);
  assert.equal(s.satiety, 65);
  s.satiety = 99;
  assert.equal(raising.feed(s, 'orange', T0).reason, 'full');
  assert.equal(raising.feed(s, 'cake', T0).reason, 'noItem');
});

test('raising: check-in streak and once per day', () => {
  const s = fresh();
  const a = raising.checkin(s, T0);
  assert.equal(a.streak, 1); assert.equal(a.coins, 10);
  assert.equal(raising.checkin(s, T0 + 3600000).reason, 'done');
  const b = raising.checkin(s, T0 + 86400000);
  assert.equal(b.streak, 2); assert.equal(b.coins, 12);
  const c = raising.checkin(s, T0 + 3 * 86400000);
  assert.equal(c.streak, 1, 'missed day resets streak');
});

test('raising: active time earns capped coins, offline decay has floors', () => {
  const s = fresh();
  raising.tick(s, T0);
  let t = T0;
  for (let i = 0; i < 24 * 60; i++) { t += 60000; raising.tick(s, t, { active: true }); }
  assert.ok(s.today.coinsFromTime <= 30, 'daily time coins capped');
  const o = fresh(); o.satiety = 90; o.mood = 90; o.energy = 10;
  raising.tick(o, T0);
  raising.tick(o, T0 + 72 * 3600000);
  assert.ok(o.satiety >= 20 && o.mood >= 30, 'offline floors');
  assert.ok(o.energy >= 80, 'rested after being away');
});

test('raising: level-up and achievements emit events', () => {
  const s = fresh();
  const ev = raising.interact(s, 'chat', T0);
  assert.ok(ev.some((e) => e.type === 'achievement' && e.id === 'first_chat'));
  const ev2 = [];
  for (let i = 0; i < 60; i++) ev2.push(...raising.interact(s, 'chat', T0 + i));
  assert.ok(ev2.some((e) => e.type === 'levelUp'));
  assert.ok(s.level >= 2);
  assert.ok(raising.needs({ satiety: 5, energy: 50, mood: 50 }).starving);
});

test('store: atomic save with .bak fallback', () => {
  const f = path.join(process.env.JUJU_USER_DIR, 'x.json');
  store.save(f, { a: 1 });
  store.save(f, { a: 2 });
  fs.writeFileSync(f, '{broken');
  assert.deepEqual(store.load(f, { a: 0 }), { a: 1 });
});

const tags = require('../src/shared/tags');
test('tags: [emo:x], bare [x] and Chinese tags become emoji; unrelated brackets stay', () => {
  assert.equal(tags.display('[tease]嘿嘿[happy]好', KNOWN), '😜嘿嘿😊好');
  assert.equal(tags.display('[emo:smug] 哼', KNOWN), '😏 哼');
  assert.equal(tags.display('[开心]耶', KNOWN), '😊耶');
  assert.equal(tags.display('见[1]和[链接]', KNOWN), '见[1]和[链接]');
  assert.equal(tags.display('好的[emo:sm', KNOWN, true), '好的');
  assert.equal(tags.display('[remind:25|喝水]记下啦', KNOWN), '记下啦');
  assert.equal(tags.strip('[tease]嘿嘿 [happy] 好', KNOWN), '嘿嘿 好');
  assert.equal(tags.first('[tease]嘿嘿', KNOWN), 'tease');
  assert.equal(emotion.resolve('[happy]你好', KNOWN).emotion, 'happy');
});

test('llm: temperature rule parsed from provider errors', () => {
  assert.equal(llm.tempRuleFrom('{"error":{"message":"invalid temperature: only 1 is allowed for this model"}}'), 1);
  assert.equal(llm.tempRuleFrom('temperature not supported'), null);
});
