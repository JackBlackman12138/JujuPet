// 多语言：locales/<lang>.json，缺失的键回落到中文
const fs = require('fs');
const path = require('path');
const { LOCALES } = require('./paths');

const SUPPORTED = ['zh-CN', 'en'];
const cache = {};

function loadLocale(lang) {
  if (!cache[lang]) cache[lang] = JSON.parse(fs.readFileSync(path.join(LOCALES, `${lang}.json`), 'utf-8'));
  return cache[lang];
}

// 'auto' → 按系统语言选择
function resolveLang(setting, systemLocale = 'zh-CN') {
  if (setting && setting !== 'auto' && SUPPORTED.includes(setting)) return setting;
  return /^zh/i.test(systemLocale || '') ? 'zh-CN' : 'en';
}

function get(obj, key) {
  return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), obj);
}

function fill(str, vars = {}) {
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
}

function createT(lang) {
  const loc = loadLocale(lang), base = loadLocale('zh-CN');
  const t = (key, vars) => {
    let v = get(loc, key);
    if (v === undefined) v = get(base, key);
    if (v === undefined) return key;
    return typeof v === 'string' ? fill(v, vars) : v;
  };
  t.lang = lang;
  t.locale = loc;
  return t;
}

module.exports = { SUPPORTED, loadLocale, resolveLang, createT, fill };
