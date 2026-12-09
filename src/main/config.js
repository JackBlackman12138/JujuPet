// 配置：默认值、版本迁移、Key 加密（Windows DPAPI / macOS 钥匙串，经 Electron safeStorage）
const store = require('./store');
const { userFile } = require('./paths');

const CONFIG_VERSION = 5;

const DEFAULTS = {
  cfgVersion: CONFIG_VERSION,
  language: 'auto',
  // AI
  provider: 'kimi',
  baseUrl: '',
  apiKeyEnc: '',
  chatModel: '',
  showThinking: false,
  searchMode: 'auto',        // auto | tavily | off
  tavilyKeyEnc: '',
  city: '',
  weather: true,
  // 角色
  name: '',
  persona: '',
  memory: true,
  proactive: true,
  // 互动
  reactKeyboard: true,
  reactMouse: true,
  reactTouch: true,
  chime: true,
  wander: true,
  gravity: false,
  idleActions: true,
  care: true,
  hideFullscreen: true,
  autoStart: false,
  size: 200,
  font: 'yozai',
  pos: null
};

let safe = null;
try { safe = require('electron').safeStorage; } catch (e) { /* 测试环境 */ }

function encrypt(plain) {
  if (!plain) return '';
  if (safe && safe.isEncryptionAvailable()) return 'enc:' + safe.encryptString(plain).toString('base64');
  return 'raw:' + Buffer.from(plain).toString('base64');
}
function decrypt(s) {
  if (!s) return '';
  try {
    if (s.startsWith('enc:')) return safe ? safe.decryptString(Buffer.from(s.slice(4), 'base64')) : '';
    if (s.startsWith('raw:')) return Buffer.from(s.slice(4), 'base64').toString();
  } catch (e) { return ''; }
  return '';
}

// 旧版本配置 → 新版本
function migrate(c) {
  const v = c.cfgVersion || 1;
  if (v < 2) c.gravity = false;
  if (v < 3) c.font = 'yozai';
  if (v < 4) {
    // v4：引入服务预设。旧版的自定义接口地址迁移为 custom
    if (c.baseUrl) c.provider = 'custom';
    c.showThinking = !!c.showThinking && c.provider === 'custom';
  }
  if (v < 5) {
    // v5：角色改名为小橘；去掉“自己生成形象”功能，连同其中保存的地址和 Key 一起清除
    for (const k of ['genBaseUrl', 'genKeyEnc', 'imageModel', 'videoModel', 'look']) delete c[k];
    if (c.name === '柚柚' || c.name === 'Yuyu') c.name = '';   // 空 = 用当前语言的默认名（小橘 / Juju）
  }
  c.cfgVersion = CONFIG_VERSION;
  return c;
}

const FILE = () => userFile('config.json');
let config = null, firstRun = false;

function load() {
  const fs = require('fs');
  firstRun = !fs.existsSync(FILE());
  config = migrate(store.load(FILE(), DEFAULTS));
  store.save(FILE(), config);
  return config;
}
function get() { return config || load(); }
function save() { store.save(FILE(), config); }

const SECRET_FIELDS = { apiKey: 'apiKeyEnc', tavilyKey: 'tavilyKeyEnc' };

// 设置窗口提交的修改：明文 Key 只在这里出现一次，立刻加密
function applyPatch(patch) {
  const c = get();
  const p = { ...patch };
  for (const [plain, enc] of Object.entries(SECRET_FIELDS)) {
    if (plain in p) { if (p[plain]) c[enc] = encrypt(String(p[plain]).trim()); delete p[plain]; }
  }
  for (const k of Object.keys(p)) if (k in DEFAULTS && !k.endsWith('Enc')) c[k] = p[k];
  if (typeof c.size !== 'number' || c.size < 120 || c.size > 360) c.size = 200;
  save();
  return c;
}

const secret = (field) => decrypt(get()[SECRET_FIELDS[field]]);

// 给渲染进程的配置：去掉所有密文，只告诉它“有没有”
function publicView() {
  const c = get();
  const out = {};
  for (const [k, v] of Object.entries(c)) if (!k.endsWith('Enc')) out[k] = v;
  out.hasKey = !!secret('apiKey');
  out.hasTavily = !!secret('tavilyKey');
  return out;
}

module.exports = { DEFAULTS, CONFIG_VERSION, load, get, save, applyPatch, secret, publicView, migrate, encrypt, decrypt, isFirstRun: () => firstRun };
