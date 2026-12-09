// AI 服务预设：都走 OpenAI 兼容的 /chat/completions
// search：该服务的联网搜索方式（kimi / glm / qwen 自带；其他走 Tavily）
// extra / thinkingExtra：关闭 / 开启思考模式时附加到请求体的参数
const PROVIDERS = {
  kimi: {
    label: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k2.6',
    search: 'kimi', keyUrl: 'https://platform.moonshot.cn/console/api-keys'
  },
  kimi_intl: {
    label: 'Kimi (International)', baseUrl: 'https://api.moonshot.ai/v1', model: 'kimi-k2.6',
    search: 'kimi', keyUrl: 'https://platform.moonshot.ai/console/api-keys'
  },
  glm: {
    label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.2',
    search: 'glm', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    extra: { thinking: { type: 'disabled' } }, thinkingExtra: { thinking: { type: 'enabled' } }
  },
  glm_intl: {
    label: 'Z.ai GLM (International)', baseUrl: 'https://api.z.ai/api/paas/v4', model: 'glm-5.2',
    search: 'glm', keyUrl: 'https://z.ai/manage-apikey/apikey-list',
    extra: { thinking: { type: 'disabled' } }, thinkingExtra: { thinking: { type: 'enabled' } }
  },
  deepseek: {
    label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
    search: 'tavily', keyUrl: 'https://platform.deepseek.com/api_keys',
    thinkingExtra: { thinking: { type: 'enabled' } }
  },
  qwen: {
    label: '通义千问（阿里云百炼）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus',
    search: 'qwen', keyUrl: 'https://bailian.console.aliyun.com/',
    extra: { enable_thinking: false }, thinkingExtra: { enable_thinking: true }
  },
  qwen_intl: {
    label: 'Qwen (Alibaba Cloud International)', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus',
    search: 'qwen', keyUrl: 'https://modelstudio.console.alibabacloud.com/',
    extra: { enable_thinking: false }, thinkingExtra: { enable_thinking: true }
  },
  custom: {
    label: '自定义（OpenAI 兼容）', baseUrl: '', model: '', search: 'tavily', keyUrl: ''
  }
};

const ORDER = ['kimi', 'glm', 'deepseek', 'qwen', 'kimi_intl', 'glm_intl', 'qwen_intl', 'custom'];

function preset(id) { return PROVIDERS[id] || PROVIDERS.custom; }

function cleanBase(url) { return String(url || '').trim().replace(/\/+$/, ''); }

// 组装一次对话请求的连接参数
function connection(config, apiKey) {
  const p = preset(config.provider);
  return {
    providerId: PROVIDERS[config.provider] ? config.provider : 'custom',
    baseUrl: cleanBase(config.baseUrl || p.baseUrl),
    apiKey,
    model: config.chatModel || p.model,
    extra: (config.showThinking ? p.thinkingExtra : p.extra) || {},
    search: p.search
  };
}

// 前端下拉框用的公开列表（不含函数）
function publicList() {
  return ORDER.map((id) => ({ id, label: PROVIDERS[id].label, baseUrl: PROVIDERS[id].baseUrl, model: PROVIDERS[id].model, keyUrl: PROVIDERS[id].keyUrl, search: PROVIDERS[id].search }));
}

module.exports = { PROVIDERS, ORDER, preset, connection, publicList, cleanBase };
