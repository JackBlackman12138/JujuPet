// 天气感知：借联网搜索查所在城市天气（约每 3 小时一次），本地粗分类成 rain / snow / hot / cold / mild
const INTERVAL = 3 * 3600 * 1000;

// 纯函数：从搜索结果文本里粗略提取天气
function classify(text) {
  const t = String(text || '');
  const temps = [...t.matchAll(/(-?\d{1,2}(?:\.\d)?)\s*(?:°\s*C|°|℃|度)/g)].map((m) => parseFloat(m[1])).filter((n) => n > -40 && n < 50);
  const temp = temps.length ? Math.round(temps[0]) : null;
  let cond = 'mild';
  if (/(雪|snow|sleet)/i.test(t)) cond = 'snow';
  else if (/(雨|rain|shower|drizzle|thunder|雷)/i.test(t)) cond = 'rain';
  else if (temp !== null && temp >= 30) cond = 'hot';
  else if (temp !== null && temp <= 8) cond = 'cold';
  return { cond, temp };
}

function create({ getConfig, canSearch, search, onUpdate }) {
  let current = null, timer = null, lastCity = '';
  async function refresh(force = false) {
    const c = getConfig();
    if (!c.weather || !c.city || !canSearch()) { current = null; return null; }
    if (!force && current && lastCity === c.city && Date.now() - current.at < INTERVAL) return current;
    try {
      const zh = /[一-龥]/.test(c.city);
      const text = await search(zh ? `${c.city} 今天天气 实时气温` : `${c.city} weather today temperature`);
      const k = classify(text);
      current = { ...k, text: text.replace(/\s+/g, ' ').slice(0, 160), at: Date.now() };
      lastCity = c.city;
      onUpdate(current);
    } catch (e) { /* 查不到就算了，下次再试 */ }
    return current;
  }
  function start() { clearInterval(timer); setTimeout(() => refresh(), 15000); timer = setInterval(() => refresh(), 30 * 60 * 1000); }
  return { refresh, start, get: () => current };
}

module.exports = { classify, create };
