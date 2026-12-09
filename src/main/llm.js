// OpenAI 兼容接口的流式调用：解析 SSE，累积正文 / 思考 / 工具调用

// 有些模型对 temperature 有硬性要求（如 Kimi 新模型只允许 1）。第一次被拒后记住规则，之后自动适配
const tempRules = new Map();          // `${baseUrl}|${model}` → 数字（固定值）或 null（不传）
function tempRuleFrom(errText) {
  const m = String(errText).match(/only\s+([\d.]+)\s+is\s+allowed/i) || String(errText).match(/temperature\D{0,40}must\s+be\s+([\d.]+)/i);
  return m ? Number(m[1]) : null;
}
function withTempRule(conn, body) {
  if (!body || body.temperature === undefined) return body;
  const k = `${conn.baseUrl}|${body.model}`;
  if (!tempRules.has(k)) return body;
  const v = tempRules.get(k), b = { ...body };
  if (v === null) delete b.temperature; else b.temperature = v;
  return b;
}

async function request(conn, pathname, opts = {}) {
  try { return await rawRequest(conn, pathname, { ...opts, body: withTempRule(conn, opts.body) }); }
  catch (e) {
    const b = opts.body;
    if (e.status === 400 && b && b.temperature !== undefined && /temperature/i.test(e.body || '')) {
      const k = `${conn.baseUrl}|${b.model}`;
      if (!tempRules.has(k)) {
        tempRules.set(k, tempRuleFrom(e.body));
        return rawRequest(conn, pathname, { ...opts, body: withTempRule(conn, b) });
      }
    }
    throw e;
  }
}

async function rawRequest(conn, pathname, { method = 'GET', body, signal, timeout = 60000 } = {}) {
  if (!conn.baseUrl) throw new Error('NO_BASE');
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error('TIMEOUT')), timeout);
  if (signal) signal.addEventListener('abort', () => ac.abort(signal.reason), { once: true });
  try {
    const r = await fetch(conn.baseUrl + pathname, {
      method,
      signal: ac.signal,
      headers: { Authorization: 'Bearer ' + conn.apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) {
      const text = (await r.text()).slice(0, 400);
      const err = new Error(`HTTP ${r.status} ${text}`);
      err.status = r.status; err.body = text;
      throw err;
    }
    return r;
  } finally { clearTimeout(timer); }
}

// 纯函数：把一段 SSE 文本拆成 data 事件，返回 [事件列表, 剩余半行]
function splitSSE(buffer) {
  const events = [];
  let i, rest = buffer;
  while ((i = rest.indexOf('\n')) >= 0) {
    const line = rest.slice(0, i).trim();
    rest = rest.slice(i + 1);
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') { events.push({ done: true }); continue; }
    try { events.push(JSON.parse(data)); } catch (e) { /* 半截 JSON，忽略 */ }
  }
  return [events, rest];
}

// 纯函数：把一个 chunk 合并进累积状态
function mergeChunk(acc, j) {
  const choice = (j.choices && j.choices[0]) || {};
  const d = choice.delta || choice.message || {};
  const out = { content: '', reasoning: '' };
  const rs = d.reasoning_content || d.reasoning;
  if (rs) { acc.reasoning += rs; out.reasoning = rs; }
  if (d.content) { acc.content += d.content; out.content = d.content; }
  if (Array.isArray(d.tool_calls)) {
    for (const tc of d.tool_calls) {
      const idx = tc.index != null ? tc.index : acc.toolCalls.length;
      const t = acc.toolCalls[idx] || (acc.toolCalls[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } });
      if (tc.id) t.id = tc.id;
      if (tc.type) t.type = tc.type;
      if (tc.function) {
        if (tc.function.name) t.function.name += tc.function.name;
        if (tc.function.arguments) t.function.arguments += tc.function.arguments;
      }
    }
  }
  if (choice.finish_reason) acc.finishReason = choice.finish_reason;
  return out;
}

async function chatStream(conn, body, { signal, onContent, onReasoning, timeout = 90000 } = {}) {
  const r = await request(conn, '/chat/completions', { method: 'POST', body: { ...body, stream: true }, signal, timeout });
  const acc = { content: '', reasoning: '', toolCalls: [], finishReason: null };
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const [events, rest] = splitSSE(buf);
    buf = rest;
    for (const ev of events) {
      if (ev.done) continue;
      const out = mergeChunk(acc, ev);
      if (out.reasoning && onReasoning) onReasoning(out.reasoning);
      if (out.content && onContent) onContent(out.content);
    }
  }
  acc.toolCalls = acc.toolCalls.filter((t) => t && t.function && t.function.name);
  return acc;
}

async function chatOnce(conn, body, { signal, timeout = 60000 } = {}) {
  const r = await request(conn, '/chat/completions', { method: 'POST', body: { ...body, stream: false }, signal, timeout });
  return r.json();
}

async function listModels(conn) {
  const t = Date.now();
  const j = await (await request(conn, '/models', { timeout: 20000 })).json();
  return { ms: Date.now() - t, models: (j.data || []).map((m) => m.id).filter(Boolean).sort() };
}

module.exports = { request, splitSSE, mergeChunk, chatStream, chatOnce, listModels, tempRuleFrom, _tempRules: tempRules };
