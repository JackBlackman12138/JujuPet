// 拼系统提示词：人设 + 安全规则 + 表情/提醒标签说明 + 当前时空与状态
const safety = require('./safety');

function build({ t, config, manifest, memory, raising, weather, activity, searchEnabled }) {
  const name = config.name || t('defaultName');
  const zh = t.lang === 'zh-CN';
  const persona = (config.persona || t('persona')).split('{name}').join(name);
  const now = new Date();
  const time = now.toLocaleString(zh ? 'zh-CN' : 'en-US', { hour12: false, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const s = raising;
  const pending = (memory.reminders || []).map((r) => `${new Date(r.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: false })} ${r.text}`).join('; ');
  const L = zh ? {
    emo: `每次回复的最开头必须写一个情绪标签 [emo:xxx]，xxx 从这些里选最贴切、最有趣的一个：${manifest.emotionHints}。可以大胆用搞怪表情制造反差萌（严肃话题除外）。标签后面直接接你要说的话。`,
    remind: '如果主人请你在某个时间提醒他做某事，就答应下来，并在回复最后加提醒标签：[remind:分钟数|事项] 或 [remind:HH:MM|事项]，例如 [remind:25|喝水]。不是提醒请求时不要加。',
    search: '你可以使用 web_search 工具联网查询实时信息（天气、新闻、日期、价格、最新事件等）。遇到需要最新事实的问题时先搜索再回答，回答时用你自己的语气简短复述，不要编造。',
    noSearch: '你现在无法联网。被问到实时信息（天气、新闻等）时坦白说查不到，不要编造。',
    time: `现在是 ${time}。`,
    city: config.city ? `主人所在城市：${config.city}。` : '',
    weather: weather && weather.text ? `今天的天气：${weather.text}` : '',
    stats: `你现在的状态：饱食度 ${Math.round(s.satiety)}/100，心情 ${Math.round(s.mood)}/100，精力 ${Math.round(s.energy)}/100，对主人的好感度 ${Math.round(s.affection)}/100（越高越亲昵，越低越傲娇），等级 ${s.level}。肚子饿或很累时可以撒娇提一下，但不要每句都说。`,
    reminders: pending ? `已经答应主人的提醒：${pending}` : '',
    activity: activity ? `你观察到主人最近的状态：${activity}` : '',
    memory: config.memory && memory.summary ? `你对主人的长期记忆：${memory.summary}` : ''
  } : {
    emo: `Start every reply with an emotion tag [emo:xxx], choosing the most fitting and fun one from: ${manifest.emotionHints}. Feel free to use silly expressions for comedic contrast (except on serious topics). Put your words right after the tag.`,
    remind: 'If the user asks you to remind them of something at a time, agree and append a reminder tag at the end: [remind:minutes|task] or [remind:HH:MM|task], e.g. [remind:25|drink water]. Never add it otherwise.',
    search: 'You can use the web_search tool to look up real-time information (weather, news, dates, prices, recent events). Search before answering questions that need current facts, then retell briefly in your own voice. Never make things up.',
    noSearch: 'You cannot access the internet right now. If asked about real-time info (weather, news), honestly say you cannot check. Never make things up.',
    time: `It is now ${time}.`,
    city: config.city ? `The user lives in: ${config.city}.` : '',
    weather: weather && weather.text ? `Today's weather: ${weather.text}` : '',
    stats: `Your current state: fullness ${Math.round(s.satiety)}/100, mood ${Math.round(s.mood)}/100, energy ${Math.round(s.energy)}/100, affection for the user ${Math.round(s.affection)}/100 (higher = clingier, lower = more tsundere), level ${s.level}. You may mention being hungry or tired occasionally, not every message.`,
    reminders: pending ? `Reminders you promised: ${pending}` : '',
    activity: activity ? `What you've noticed about the user: ${activity}` : '',
    memory: config.memory && memory.summary ? `Your long-term memory of the user: ${memory.summary}` : ''
  };
  return [
    safety.rules(t.lang),
    persona,
    zh ? `你的名字是“${name}”。` : `Your name is "${name}".`,
    L.emo, L.remind, searchEnabled ? L.search : L.noSearch,
    L.time, L.city, L.weather, L.stats, L.reminders, L.activity, L.memory
  ].filter(Boolean).join('\n');
}

module.exports = { build };
