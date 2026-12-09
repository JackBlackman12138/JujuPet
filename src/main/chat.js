// 对话编排：安全检查 → 拼提示词 → 流式请求（可自动联网搜索）→ 表情 / 提醒 / 记忆 / 养成
const llm = require('./llm');
const search = require('./search');
const emotion = require('./emotion');
const safety = require('./safety');
const prompt = require('./prompt');
const providers = require('./providers');
const reminders = require('./reminders');


function create(deps) {
  const { config, t, manifest, memory, raising, weather, reminderSvc, onRaisingEvents, logger } = deps;
  const knownEmotions = Object.keys(manifest.emotions);
  // 旧记忆整理：去标签；没自定义名字时，把旧名“柚柚 / Yuyu”换成现在的默认名
  try {
    const c0 = config.get(), T0 = t();
    memory.tidy((x) => emotion.strip(x, knownEmotions), c0.name ? [] : ['柚柚', 'Yuyu'], c0.name ? '' : T0('defaultName'));
  } catch (e) { logger.warn('memory tidy failed', e.message); }
  let current = null;

  function conn() { return providers.connection(config.get(), config.secret('apiKey')); }
  function searchMode() { return config.get().searchMode; }
  function canSearch() { return !!search.backendFor(conn(), searchMode(), !!config.secret('tavilyKey')) && !!config.secret('apiKey'); }
  async function doSearch(query, signal) {
    return search.run(query, { conn: conn(), mode: searchMode(), tavilyKey: config.secret('tavilyKey'), signal });
  }

  async function summarize(oldSummary, messages) {
    const T = t(), zh = T.lang === 'zh-CN';
    const sys = zh
      ? '把下面的对话提炼成关于“主人”的长期记忆（喜好、习惯、正在做的事、重要的日子等），与已有记忆合并去重，输出 200 字以内的中文要点，不要客套。'
      : 'Condense the conversation into long-term memory about the user (likes, habits, ongoing projects, important dates), merged and de-duplicated with the existing memory. Output concise bullet points under 150 words.';
    const name = config.get().name || T('defaultName');
    const j = await llm.chatOnce(conn(), {
      model: conn().model, temperature: 0.3, ...conn().extra,
      messages: [{ role: 'system', content: sys }, { role: 'user', content: `${zh ? '已有记忆' : 'Existing memory'}: ${oldSummary || '-'}\n\n` + messages.map((m) => `${m.role === 'user' ? 'User' : name}: ${m.content}`).join('\n') }]
    });
    return (j.choices[0].message.content || '').trim();
  }

  async function send(sender, { text, kind = 'user', activity }) {
    if (current) current.abort();
    const ac = new AbortController();
    current = ac;
    const id = Date.now();
    const emit = (d) => { if (!sender.isDestroyed()) sender.send('chat:event', { ...d, id }); };
    emit({ type: 'start' });          // 先发 start：之后任何错误都能被窗口认出来，不会卡在“思考中”
    const T = t();
    const c = config.get();
    const name = c.name || T('defaultName');

    // 1) 输入安全检查：明显违规的话不发给模型
    if (kind === 'user') {
      const chk = safety.check(text);
      if (chk.blocked) {
        emit({ type: 'emotion', emotion: 'speechless' });
        emit({ type: 'delta', text: T('errors.unsafe', { name }) });
        emit({ type: 'done', text: '' });
        logger.info('blocked input', chk.reason);
        current = null;
        return;
      }
    }
    const cn = conn();
    if (!cn.apiKey || !cn.baseUrl || !cn.model) { emit({ type: 'error', message: T('errors.noKey') }); current = null; return; }

    const searchOn = canSearch();
    const userMsg = kind === 'proactive'
      ? (T.lang === 'zh-CN'
        ? `（这是系统给你的观察，不是主人说的话：${text}。请主动、自然地对主人说一句简短的话，不要提到“系统”。）`
        : `(System observation, not the user's words: ${text}. Proactively say one short, natural line to the user; don't mention the system.)`)
      : text;
    const messages = [
      { role: 'system', content: prompt.build({ t: T, config: c, manifest, memory: memory.get(), raising: raising.get(), weather: weather.get(), activity, searchEnabled: searchOn }) },
      ...(c.memory ? memory.recent(16) : []),
      { role: 'user', content: userMsg }
    ];

    let finalText = '', emoSent = false, useTools = searchOn;
    try {
      for (let round = 0; round < 3; round++) {
        let roundText = '', blocked = false;
        const body = { model: cn.model, messages, temperature: 0.85, ...cn.extra };
        if (useTools) { body.tools = [search.TOOL]; body.tool_choice = 'auto'; }
        let res;
        try {
          res = await llm.chatStream(cn, body, {
            signal: ac.signal,
            onReasoning: (r) => { if (c.showThinking || cn.providerId === 'custom') emit({ type: 'reasoning', text: r }); },
            onContent: (piece) => {
              if (blocked) return;
              roundText += piece;
              // 2) 输出安全检查：一旦命中立刻停下并替换
              if (safety.check(roundText).blocked) { blocked = true; ac.abort(new Error('UNSAFE')); return; }
              // 3) 表情：标签收齐（或开头已经有足够文字）就先告诉前端
              if (!emoSent) {
                const lead = roundText.replace(/^\s+/, '');
                const e = lead.startsWith('[') && lead.includes(']') ? emotion.first(lead.slice(0, lead.indexOf(']') + 1), knownEmotions) : null;
                if (e) { emoSent = true; emit({ type: 'emotion', emotion: e, source: 'tag' }); }
                else if (!lead.startsWith('[') || lead.length > 24) emoSent = 'pending';
              }
              emit({ type: 'delta', text: piece });
            }
          });
        } catch (err) {
          if (blocked) {
            emit({ type: 'replace', text: T('errors.unsafe', { name }) });
            emit({ type: 'emotion', emotion: 'speechless' });
            emit({ type: 'done', text: '' });
            logger.info('blocked output');
            return;
          }
          // 少数服务 / 模型不支持 tools：去掉工具重试一次
          if (useTools && round === 0 && err.status === 400 && /tool|function/i.test(err.body || '')) { useTools = false; round--; continue; }
          throw err;
        }

        if (res.toolCalls.length && round < 2) {
          const assistant = { role: 'assistant', content: res.content || null, tool_calls: res.toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: tc.function })) };
          if (cn.providerId === 'deepseek' && res.reasoning) assistant.reasoning_content = res.reasoning;
          messages.push(assistant);
          for (const tc of res.toolCalls) {
            let args = {};
            try { args = JSON.parse(tc.function.arguments || '{}'); } catch (e) { /* 参数不是 JSON */ }
            const q = String(args.query || text).slice(0, 200);
            emit({ type: 'searching', query: q });
            emoSent = false;
            let result;
            try { result = await doSearch(q, ac.signal); onRaisingEvents(raising.interact(raising.get(), 'search')); }
            catch (e) { result = `Search failed: ${e.message}`; logger.warn('search failed', e.message); }
            messages.push({ role: 'tool', tool_call_id: tc.id, name: tc.function.name, content: result });
          }
          continue;
        }
        finalText = res.content || roundText;
        break;
      }

      // 没有标签时按内容粗映射表情
      const resolved = emotion.resolve(finalText, knownEmotions);
      if (emoSent !== true) emit({ type: 'emotion', emotion: resolved.emotion, source: resolved.source });
      emit({ type: 'done', text: finalText });

      const items = reminders.parse(finalText);
      if (items.length) { reminderSvc.add(items); emit({ type: 'reminders', items: items.map((r) => ({ text: r.text, at: r.at })) }); }
      const clean = emotion.strip(finalText, knownEmotions);
      if (c.memory && clean) {
        memory.push(kind === 'user' ? text : null, clean);
        memory.maybeSummarize(summarize).catch((e) => logger.warn('summarize failed', e.message));
      }
      if (kind === 'user') onRaisingEvents(raising.interact(raising.get(), 'chat'));
    } catch (e) {
      if (ac.signal.aborted && current !== ac) return;      // 被新消息打断
      const msg = e.message === 'TIMEOUT' ? 'timeout' : String(e.message || e).slice(0, 140);
      logger.warn('chat failed', msg);
      emit({ type: 'error', message: T('errors.net', { msg }) });
    } finally {
      if (current === ac) current = null;
    }
  }

  return { send, abort: () => current && current.abort(), canSearch, doSearch, summarize };
}

module.exports = { create };
