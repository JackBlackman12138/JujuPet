// 联网搜索：Kimi / 智谱 / 千问 用各自自带的搜索；DeepSeek 与自定义服务用 Tavily
const llm = require('./llm');

const MAX_LEN = 1800;
const clip = (s, n = MAX_LEN) => (s.length > n ? s.slice(0, n) + '…' : s);

// 发给聊天模型的工具定义：让模型自己决定什么时候需要查
const TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Search the web for real-time or recent information (weather, news, today\'s date-related facts, prices, schedules, latest events). Only call it when the answer depends on current facts you are unsure about.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Specific search query, include city / date when relevant' } },
      required: ['query']
    }
  }
};

function backendFor(conn, mode, hasTavily) {
  if (mode === 'off') return null;
  if (mode === 'tavily') return hasTavily ? 'tavily' : null;
  if (conn.search === 'tavily') return hasTavily ? 'tavily' : null;
  return conn.search;   // kimi | glm | qwen
}

async function tavily(query, key, signal) {
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ query, search_depth: 'basic', max_results: 5, include_answer: true })
  });
  if (!r.ok) throw new Error(`Tavily HTTP ${r.status}`);
  const j = await r.json();
  const parts = [];
  if (j.answer) parts.push(`Summary: ${j.answer}`);
  for (const x of (j.results || []).slice(0, 5)) parts.push(`- ${x.title}: ${(x.content || '').slice(0, 260)} (${x.url})`);
  return parts.join('\n');
}

const SEARCH_SYS = 'You are a search assistant. Search the web and summarize the key facts (with dates and numbers) in the user\'s language, under 250 words. Mention the source site names.';

// Kimi：内置 $web_search，执行方式是把参数原样回传
async function kimi(query, conn, signal) {
  const messages = [{ role: 'system', content: SEARCH_SYS }, { role: 'user', content: query }];
  const tools = [{ type: 'builtin_function', function: { name: '$web_search' } }];
  for (let round = 0; round < 4; round++) {
    const j = await llm.chatOnce(conn, { model: conn.model, messages, tools, temperature: 0.3 }, { signal });
    const choice = j.choices[0];
    if (choice.finish_reason === 'tool_calls' && choice.message.tool_calls) {
      messages.push(choice.message);
      for (const tc of choice.message.tool_calls) {
        messages.push({ role: 'tool', tool_call_id: tc.id, name: tc.function.name, content: tc.function.arguments });
      }
      continue;
    }
    return choice.message.content || '';
  }
  return '';
}

// 千问：enable_search 参数
async function qwen(query, conn, signal) {
  const j = await llm.chatOnce(conn, {
    model: conn.model, temperature: 0.3, enable_search: true, search_options: { forced_search: true },
    messages: [{ role: 'system', content: SEARCH_SYS }, { role: 'user', content: query }]
  }, { signal });
  return j.choices[0].message.content || '';
}

// 智谱：独立的 Web Search API，失败时退回对话里的 web_search 工具
async function glm(query, conn, signal) {
  try {
    const r = await llm.request(conn, '/web_search', { method: 'POST', signal, timeout: 30000, body: { search_engine: 'search_std', search_query: query, count: 5 } });
    const j = await r.json();
    const list = j.search_result || [];
    if (list.length) return list.map((x) => `- ${x.title}${x.publish_date ? ' (' + x.publish_date + ')' : ''}: ${(x.content || '').slice(0, 260)} ${x.link || ''}`).join('\n');
  } catch (e) { /* 走下面的兜底 */ }
  const j = await llm.chatOnce(conn, {
    model: conn.model, temperature: 0.3, ...conn.extra,
    tools: [{ type: 'web_search', web_search: { enable: true, search_engine: 'search_std', search_result: true } }],
    messages: [{ role: 'system', content: SEARCH_SYS }, { role: 'user', content: query }]
  }, { signal });
  return j.choices[0].message.content || '';
}

async function run(query, { conn, mode, tavilyKey, signal }) {
  const backend = backendFor(conn, mode, !!tavilyKey);
  if (!backend) throw new Error('SEARCH_UNAVAILABLE');
  const searchConn = { ...conn, extra: conn.extra || {} };
  let text = '';
  if (backend === 'tavily') text = await tavily(query, tavilyKey, signal);
  else if (backend === 'kimi') text = await kimi(query, searchConn, signal);
  else if (backend === 'qwen') text = await qwen(query, searchConn, signal);
  else if (backend === 'glm') text = await glm(query, searchConn, signal);
  return clip((text || '').trim() || 'No results.');
}

module.exports = { TOOL, backendFor, run };
