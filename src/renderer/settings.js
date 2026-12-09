(async function () {
  const api = window.yuyu;
  const $ = (id) => document.getElementById(id);
  const { t } = I18N;
  let cfg = await api.getConfig();
  const providers = await api.providers();
  const info = await api.appInfo();
  I18N.set((await api.i18n()).locale, cfg.name);

  const TEXT = ['baseUrl', 'chatModel', 'city', 'name', 'persona', 'genBaseUrl', 'imageModel', 'videoModel', 'look'];
  const SELECT = ['provider', 'searchMode', 'language', 'font'];
  const CHECK = ['showThinking', 'weather', 'memory', 'proactive', 'reactKeyboard', 'reactMouse', 'reactTouch', 'wander', 'gravity', 'idleActions', 'care', 'chime', 'hideFullscreen', 'autoStart'];
  const SECRET = { apiKey: 'hasKey', tavilyKey: 'hasTavily', genKey: 'hasGenKey' };

  const prov = (id) => providers.find((p) => p.id === id) || providers[providers.length - 1];
  $('provider').innerHTML = '';
  for (const p of providers) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.label; $('provider').appendChild(o); }

  function applyTexts() {
    I18N.apply();
    $('title').textContent = t('ui.settingsTitle');
    document.title = t('ui.settingsTitle');
    $('version').textContent = `${info.version} · ${info.platform}${info.steam ? ' · Steam' : ''}`;
    $('name').placeholder = I18N.locale.defaultName;
    $('persona').placeholder = I18N.fill(I18N.locale.persona);
    $('look').placeholder = 'Full-body character sheet illustration of an ORIGINAL chibi anime girl…';
    $('welcome').textContent = t('ui.welcome');
    updateProviderHints();
    updateSecretHints();
  }
  function updateProviderHints() {
    const p = prov($('provider').value);
    $('baseUrl').placeholder = p.baseUrl || 'https://…/v1';
    $('chatModel').placeholder = p.model || 'model-name';
    $('getKey').hidden = !p.keyUrl;
    const needsTavily = $('searchMode').value === 'tavily' || ($('searchMode').value === 'auto' && p.search === 'tavily');
    $('tavilyField').hidden = $('searchMode').value === 'off';
    $('tavilyHint').textContent = needsTavily ? t('ui.searchHint') : '';
  }
  function updateSecretHints() {
    $('keyHint').textContent = cfg.hasKey ? t('ui.keySaved') : t('ui.keyNone');
    $('apiKey').placeholder = cfg.hasKey ? t('ui.keyKeep') : t('ui.keyPaste');
    $('tavilyKey').placeholder = cfg.hasTavily ? t('ui.keyKeep') : 'tvly-…';
    $('genKeyHint').textContent = cfg.hasGenKey ? t('ui.keySaved') : t('ui.keyNone');
    $('welcome').hidden = !!cfg.hasKey;
  }
  function fill() {
    TEXT.forEach((k) => ($(k).value = cfg[k] || ''));
    SELECT.forEach((k) => ($(k).value = cfg[k] || $(k).options[0].value));
    CHECK.forEach((k) => ($(k).checked = !!cfg[k]));
    $('size').value = cfg.size; $('sizeVal').textContent = cfg.size + 'px';
    Object.keys(SECRET).forEach((k) => ($(k).value = ''));
    applyTexts();
  }
  fill();

  document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('section').forEach((s) => (s.hidden = s.dataset.panel !== b.dataset.tab));
  }));
  // 切换服务：如果地址 / 模型还是上一家的默认值，就换成新一家的默认值
  let lastProvider = $('provider').value;
  $('provider').addEventListener('change', () => {
    const old = prov(lastProvider), p = prov($('provider').value);
    if (!$('baseUrl').value || $('baseUrl').value === old.baseUrl) $('baseUrl').value = '';
    if (!$('chatModel').value || $('chatModel').value === old.model) $('chatModel').value = '';
    $('modelList').innerHTML = '';
    lastProvider = p.id;
    updateProviderHints();
  });
  $('searchMode').addEventListener('change', updateProviderHints);
  $('getKey').addEventListener('click', () => api.openUrl(prov($('provider').value).keyUrl));
  $('getTavily').addEventListener('click', () => api.openUrl('https://app.tavily.com/'));
  $('size').addEventListener('input', () => ($('sizeVal').textContent = $('size').value + 'px'));
  $('toggleKey').addEventListener('click', () => {
    const k = $('apiKey'); k.type = k.type === 'password' ? 'text' : 'password';
    $('toggleKey').textContent = k.type === 'password' ? t('ui.show') : t('ui.hide');
  });
  $('personaReset').addEventListener('click', () => ($('persona').value = ''));

  function collect() {
    const p = {};
    TEXT.forEach((k) => (p[k] = $(k).value.trim()));
    SELECT.forEach((k) => (p[k] = $(k).value));
    CHECK.forEach((k) => (p[k] = $(k).checked));
    p.size = Number($('size').value);
    Object.keys(SECRET).forEach((k) => { if ($(k).value.trim()) p[k] = $(k).value.trim(); });
    return p;
  }
  async function save() {
    cfg = await api.saveConfig(collect());
    I18N.setName(cfg.name);
    fill();
    $('saved').hidden = false; setTimeout(() => ($('saved').hidden = true), 1800);
  }
  $('saveBtn').addEventListener('click', save);
  $('openData').addEventListener('click', () => api.openUserData());
  $('openPrivacy').addEventListener('click', () => api.openDoc(I18N.locale.meta.lang === 'zh-CN' ? 'PRIVACY.md' : 'PRIVACY_EN.md'));
  $('openLicenses').addEventListener('click', () => api.openDoc('THIRD_PARTY.md'));

  $('testBtn').addEventListener('click', async () => {
    const r = $('testResult');
    r.hidden = false; r.className = 'status'; r.textContent = t('ui.testing');
    $('testBtn').disabled = true;
    const form = { provider: $('provider').value, baseUrl: $('baseUrl').value.trim(), chatModel: $('chatModel').value.trim(), apiKey: $('apiKey').value.trim() };
    const res = await api.testConnection(form);
    $('testBtn').disabled = false;
    if (res.ok) {
      r.className = 'status ok';
      r.textContent = res.models.length ? t('ui.testOk', { n: res.models.length, ms: res.ms }) : t('ui.testOkNoList', { ms: res.ms });
      $('modelList').innerHTML = '';
      res.models.forEach((m) => { const o = document.createElement('option'); o.value = m; $('modelList').appendChild(o); });
    } else { r.className = 'status bad'; r.textContent = t('ui.testFail', { msg: res.error }); }
  });

  $('clearMem').addEventListener('click', async () => {
    await api.clearMemory();
    $('clearMem').textContent = t('ui.cleared');
    setTimeout(() => ($('clearMem').textContent = t('ui.clearMemory')), 1500);
  });

  const log = $('genLog');
  api.onGenProgress((m) => { log.hidden = false; log.textContent += m + '\n'; log.scrollTop = log.scrollHeight; });
  const genBtns = ['genAll', 'genVideos', 'resetAssets'];
  async function gen(only) {
    await save();
    genBtns.forEach((id) => ($(id).disabled = true));
    log.hidden = false; log.textContent = '';
    const r = await api.regenerate({ only });
    log.textContent += (r.ok ? t('ui.genDone') : t('ui.genFail', { msg: r.error })) + '\n';
    genBtns.forEach((id) => ($(id).disabled = false));
  }
  $('genAll').addEventListener('click', () => gen('all'));
  $('genVideos').addEventListener('click', () => gen('videos'));
  $('resetAssets').addEventListener('click', async () => { await api.resetAssets(); log.hidden = false; log.textContent = t('ui.resetDone') + '\n'; });

  api.onI18n(({ locale }) => { I18N.set(locale, cfg.name); applyTexts(); });
})();
