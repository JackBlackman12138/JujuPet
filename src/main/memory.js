// 对话记忆：最近若干轮原文 + 更早对话的摘要（只保存在本机）
const store = require('./store');
const { userFile } = require('./paths');

const FILE = () => userFile('memory.json');
const DEFAULTS = { summary: '', history: [], reminders: [] };
const KEEP = 40, SUMMARIZE_N = 24;

let data = null, saver = null, summarizing = false;

function load() {
  data = store.load(FILE(), DEFAULTS);
  if (!Array.isArray(data.history)) data.history = [];
  if (!Array.isArray(data.reminders)) data.reminders = [];
  saver = store.debounced(FILE(), () => data, 500);
  return data;
}
const get = () => data || load();
const save = () => { get(); saver.save(); };
const flush = () => saver && saver.flush();

function recent(n = 16) { return get().history.slice(-n); }

function push(userText, assistantText) {
  const d = get();
  if (userText) d.history.push({ role: 'user', content: userText });
  if (assistantText) d.history.push({ role: 'assistant', content: assistantText });
  save();
}

// summarizeFn(oldSummary, messages) → 新摘要；同一时间只跑一个
async function maybeSummarize(summarizeFn) {
  const d = get();
  if (summarizing || d.history.length <= KEEP) return false;
  summarizing = true;
  try {
    const old = d.history.slice(0, SUMMARIZE_N);
    const summary = await summarizeFn(d.summary, old);
    if (summary) {
      d.summary = summary.slice(0, 1200);
      d.history = d.history.slice(old.length);
      save();
    }
    return true;
  } finally { summarizing = false; }
}

function clear() { const d = get(); d.summary = ''; d.history = []; save(); }

module.exports = { load, get, save, flush, recent, push, maybeSummarize, clear };
