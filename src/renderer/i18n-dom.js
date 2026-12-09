// 设置 / 养成窗口共用：按 data-i18n / data-i18n-ph 填充文案
window.I18N = (function () {
  let L = null, name = '';
  const get = (key) => key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), L);
  const fill = (s, vars = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : k === 'name' ? name : m));
  function t(key, vars) { const v = get(key); return v === undefined ? key : typeof v === 'string' ? fill(v, vars) : v; }
  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    document.documentElement.lang = L.meta.lang;
  }
  return {
    set(locale, petName) { L = locale; name = petName || locale.defaultName; },
    setName(n) { name = n || (L && L.defaultName) || ''; },
    t, apply, fill,
    get locale() { return L; },
    get name() { return name; }
  };
})();
