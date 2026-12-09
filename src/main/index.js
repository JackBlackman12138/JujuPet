// 柚柚 · AI 桌宠 — 主进程入口
const { app, BrowserWindow, ipcMain, Tray, Menu, screen, nativeImage, globalShortcut, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const paths = require('./paths');
const logger = require('./logger');
const config = require('./config');
const i18n = require('./i18n');
const providers = require('./providers');
const llm = require('./llm');
const memory = require('./memory');
const raising = require('./raising');
const reminders = require('./reminders');
const weatherMod = require('./weather');
const chatMod = require('./chat');
const hooks = require('./hooks');
const fullscreen = require('./fullscreen');
const steam = require('./steam');

const IS_MAC = process.platform === 'darwin';
const MANIFEST = JSON.parse(fs.readFileSync(path.join(paths.ASSETS, 'manifest.json'), 'utf-8'));
const CHAT_H = 60;          // 与 pet.css 的 --chatH 一致
const PET_ASPECT = 4 / 3;   // 画布高宽比，与 pet.css 一致

process.on('uncaughtException', (e) => logger.error('uncaught', e));
process.on('unhandledRejection', (e) => logger.error('unhandled', e));

// 单实例：第二次打开时只唤起已有的柚柚
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

let T = null;                 // 当前语言的翻译函数
const t = () => T;
const name = () => config.get().name || T('defaultName');

let pet = null, settingsWin = null, statusWin = null, tray = null;
let lastInput = Date.now(), petSleeping = false, hookCtl = null, fsCtl = null, hiddenByFullscreen = false;

const send = (win, ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const sendAll = (ch, data) => [pet, settingsWin, statusWin].forEach((w) => send(w, ch, data));

// ---------- 素材 ----------
function fileUrl(p) { return 'file:///' + p.replace(/\\/g, '/'); }
function assetMap() {
  const m = {};
  for (const s of Object.keys(MANIFEST.states)) {
    const entry = { ...MANIFEST.states[s] };
    for (const ext of ['mp4', 'png']) {
      const u = path.join(paths.userAssets(), `${s}.${ext}`);
      const a = path.join(paths.STATES, `${s}.${ext}`);
      if (fs.existsSync(u)) entry[ext] = fileUrl(u);
      else if (fs.existsSync(a)) entry[ext] = fileUrl(a);
    }
    m[s] = entry;
  }
  return m;
}

// ---------- 窗口 ----------
function secureWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}
function petBounds() {
  const S = config.get().size || 200;
  return { w: Math.max(400, S + 200), h: Math.round(S * PET_ASPECT) + 330 };
}
function groundY(wa, h) { return Math.round(wa.y + wa.height - h + CHAT_H + (config.get().size || 200) * 0.04 - 2); }
function defaultPos() {
  const { w, h } = petBounds();
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - w - 24, y: groundY(wa, h) };
}
function createPet() {
  const { w, h } = petBounds();
  let { x, y } = defaultPos();
  const pos = config.get().pos;
  if (pos) {
    const d = screen.getDisplayMatching({ x: pos.x, y: pos.y, width: w, height: h }).workArea;
    x = Math.min(Math.max(pos.x, d.x - w / 2), d.x + d.width - w / 2);
    y = Math.min(Math.max(pos.y, d.y - h / 2), d.y + d.height - h / 2);
  }
  pet = new BrowserWindow({
    width: w, height: h, x: Math.round(x), y: Math.round(y),
    transparent: true, frame: false, resizable: false, hasShadow: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, focusable: true, backgroundColor: '#00000000', show: false,
    // webSecurity 关闭只为让本地绿幕视频能进 WebGL 抠像；该窗口只加载本地文件，并禁止跳转与弹窗
    webPreferences: { preload: paths.PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false, webSecurity: false }
  });
  secureWindow(pet);
  pet.setAlwaysOnTop(true, IS_MAC ? 'floating' : 'screen-saver');
  if (IS_MAC) pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  pet.setIgnoreMouseEvents(true, { forward: true });
  pet.loadFile(path.join(paths.RENDERER, 'pet.html'));
  pet.once('ready-to-show', () => pet.showInactive());
  pet.on('closed', () => { pet = null; });
}
function openAux(kind) {
  const isSettings = kind === 'settings';
  let win = isSettings ? settingsWin : statusWin;
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return win; }
  win = new BrowserWindow({
    width: isSettings ? 600 : 560, height: isSettings ? 840 : 760, minWidth: 480, minHeight: 600,
    title: T(isSettings ? 'ui.settingsTitle' : 'ui.statusTitle', { name: name() }),
    autoHideMenuBar: true, backgroundColor: '#FFF8EF', show: false,
    webPreferences: { preload: paths.PRELOAD, contextIsolation: true, nodeIntegration: false }
  });
  secureWindow(win);
  win.loadFile(path.join(paths.RENDERER, isSettings ? 'settings.html' : 'status.html'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { if (isSettings) settingsWin = null; else statusWin = null; });
  if (isSettings) settingsWin = win; else statusWin = win;
  return win;
}
function resetPosition() {
  config.get().pos = null; config.save();
  if (pet) { const { w, h } = petBounds(); const p = defaultPos(); pet.setBounds({ x: p.x, y: p.y, width: w, height: h }); }
}
let dndTimer = null;
function doNotDisturb(min) {
  if (!pet) return;
  pet.hide(); clearTimeout(dndTimer);
  dndTimer = setTimeout(() => pet && pet.showInactive(), min * 60000);
}
function showPet() { if (pet) { pet.show(); pet.focus(); } }

// ---------- 菜单 ----------
function feed(item) {
  const s = raising.get();
  const res = raising.feed(s, item);
  raising.save();
  if (res.ok) {
    send(pet, 'pet:feed', { item, anim: res.item.anim, line: res.item.line });
    onRaisingEvents(res.events);
  } else {
    send(pet, 'pet:feedFail', { item, reason: res.reason });
  }
  broadcastRaising();
  return { ok: res.ok, reason: res.reason };
}
function buildMenu() {
  const s = raising.get();
  const items = raising.ITEM_ORDER.filter((k) => s.inventory[k]).map((k) => ({ label: `${T(`items.${k}.name`)} ×${s.inventory[k]}`, click: () => feed(k) }));
  const performs = T('menu.performs');
  return Menu.buildFromTemplate([
    { label: T('menu.affection', { a: Math.round(s.affection), lv: s.level }), enabled: false },
    { label: T('menu.chat', { name: name() }), click: () => { showPet(); send(pet, 'pet:openChat'); } },
    { label: T('menu.status'), click: () => openAux('status') },
    { label: T('menu.feed'), submenu: [...items, ...(items.length ? [{ type: 'separator' }] : []), { label: T('menu.shop'), click: () => { const w = openAux('status'); w.webContents.once('did-finish-load', () => send(w, 'status:tab', 'shop')); send(w, 'status:tab', 'shop'); } }] },
    { label: T('menu.perform'), submenu: Object.entries(performs).map(([st, label]) => ({ label, click: () => send(pet, 'pet:perform', st) })) },
    { type: 'separator' },
    { label: T('menu.dnd'), click: () => doNotDisturb(30) },
    { label: pet && pet.isVisible() ? T('menu.hide') : T('menu.show'), click: () => pet && (pet.isVisible() ? pet.hide() : pet.showInactive()) },
    { label: T('menu.reset'), click: resetPosition },
    { type: 'separator' },
    { label: T('menu.settings'), click: () => openAux('settings') },
    { label: T('menu.quit'), click: () => app.quit() }
  ]);
}
function createTray() {
  const file = IS_MAC ? 'trayTemplate.png' : 'icon.png';
  let icon = nativeImage.createFromPath(path.join(paths.ASSETS, file));
  if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(paths.ASSETS, 'icon.png'));
  // macOS：22pt 模板图（自动带 @2x），系统按深浅色菜单栏着色；Windows：16px 彩色图标
  if (IS_MAC) icon.setTemplateImage(file === 'trayTemplate.png');
  else icon = icon.resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip(T('menu.tooltip', { name: name() }));
  // Windows：左键聊天、右键菜单；macOS 习惯点击菜单栏图标弹出菜单
  if (IS_MAC) tray.on('click', () => tray.popUpContextMenu(buildMenu()));
  else tray.on('click', () => { if (!pet) return; if (pet.isVisible()) { showPet(); send(pet, 'pet:openChat'); } else pet.showInactive(); });
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));
}

// ---------- 养成 ----------
let raisingBroadcastTimer = null;
function broadcastRaising() {
  clearTimeout(raisingBroadcastTimer);
  raisingBroadcastTimer = setTimeout(() => sendAll('raising:changed', raising.publicView()), 120);
}
function onRaisingEvents(events) {
  raising.save();
  for (const ev of events || []) {
    if (ev.type === 'achievement') steam.unlock(ev.id, logger);
    send(pet, 'raising:event', ev);
    send(statusWin, 'raising:event', ev);
  }
  broadcastRaising();
}
function raisingTick() {
  const active = Date.now() - lastInput < 2 * 60000;
  onRaisingEvents(raising.tick(raising.get(), Date.now(), { active, sleeping: petSleeping }));
}

// ---------- 对话 / 提醒 / 天气 ----------
const reminderSvc = reminders.create({
  getList: () => memory.get().reminders,
  setList: (list) => { memory.get().reminders = list; memory.save(); },
  onFire: (r) => {
    if (pet) { pet.showInactive(); send(pet, 'pet:reminder', r.text); }
    onRaisingEvents(raising.interact(raising.get(), 'reminder'));
  }
});
let weather = null, chat = null;
function initServices() {
  weather = weatherMod.create({
    getConfig: config.get,
    canSearch: () => chat.canSearch(),
    search: (q) => chat.doSearch(q),
    onUpdate: (w) => sendAll('weather:changed', w)
  });
  chat = chatMod.create({ config, t, manifest: MANIFEST, memory, raising, weather, reminderSvc, onRaisingEvents, logger });
}

// ---------- 语言 ----------
function applyLanguage() {
  T = i18n.createT(i18n.resolveLang(config.get().language, app.getLocale()));
  if (tray) tray.setToolTip(T('menu.tooltip', { name: name() }));
  sendAll('i18n:changed', { lang: T.lang, locale: T.locale });
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('config:get', () => config.publicView());
  ipcMain.handle('config:save', (e, patch) => {
    const before = { ...config.get() };
    const c = config.applyPatch(patch || {});
    app.setLoginItemSettings({ openAtLogin: !!c.autoStart });
    if (pet && c.size !== before.size) {
      const b = pet.getBounds(); const { w, h } = petBounds();
      pet.setBounds({ x: b.x + Math.round((b.width - w) / 2), y: b.y + b.height - h, width: w, height: h });
    }
    if (c.language !== before.language || c.name !== before.name) applyLanguage();
    if (c.city !== before.city || c.weather !== before.weather || c.provider !== before.provider) weather.refresh(true);
    if (c.hideFullscreen !== before.hideFullscreen && !c.hideFullscreen && hiddenByFullscreen) { hiddenByFullscreen = false; pet && pet.showInactive(); }
    sendAll('config:changed', config.publicView());
    return config.publicView();
  });
  ipcMain.handle('providers:list', () => providers.publicList());
  // 测试连接：用表单里的值（还没保存也能测），不改动已保存的配置
  ipcMain.handle('gw:test', async (e, form = {}) => {
    const c = { ...config.get(), ...form };
    const key = form.apiKey || config.secret('apiKey');
    const cn = providers.connection(c, key);
    try {
      const r = await llm.listModels(cn);
      return { ok: true, ms: r.ms, models: r.models };
    } catch (err) {
      // 有些服务没有 /models：退回发一句最短的对话
      try {
        const t0 = Date.now();
        await llm.chatOnce(cn, { model: cn.model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 5, ...cn.extra }, { timeout: 30000 });
        return { ok: true, ms: Date.now() - t0, models: [] };
      } catch (err2) { return { ok: false, error: String(err2.message || err2).slice(0, 200) }; }
    }
  });
  ipcMain.handle('i18n:get', () => ({ lang: T.lang, locale: T.locale }));
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, steam: steam.enabled(), logs: logger.dir() }));
  ipcMain.handle('assets:get', () => assetMap());
  ipcMain.handle('manifest:get', () => MANIFEST);
  ipcMain.handle('screen:info', () => {
    if (!pet) return null;
    const b = pet.getBounds(); const wa = screen.getDisplayMatching(b).workArea;
    return { wa, bounds: b, groundY: groundY(wa, b.height) };
  });
  ipcMain.handle('weather:get', () => weather.get());
  ipcMain.handle('memory:get', () => ({ summary: memory.get().summary, count: memory.get().history.length }));
  ipcMain.handle('memory:clear', () => { memory.clear(); return true; });

  ipcMain.handle('raising:get', () => raising.publicView());
  ipcMain.handle('raising:feed', (e, item) => feed(item));
  ipcMain.handle('raising:buy', (e, item) => { const r = raising.buy(raising.get(), item); onRaisingEvents(r.events); return { ok: r.ok, reason: r.reason }; });
  ipcMain.handle('raising:checkin', () => {
    const r = raising.checkin(raising.get());
    if (r.ok) send(pet, 'pet:checkin', { coins: r.coins, streak: r.streak });
    onRaisingEvents(r.events);
    return { ok: r.ok, reason: r.reason, coins: r.coins, streak: r.streak };
  });
  ipcMain.on('raising:interact', (e, kind) => { if (['pat', 'poke', 'annoyed', 'play'].includes(kind)) onRaisingEvents(raising.interact(raising.get(), kind)); });
  ipcMain.on('pet:sleeping', (e, v) => { petSleeping = !!v; });

  ipcMain.on('chat:send', (e, payload) => chat.send(e.sender, payload || {}));
  ipcMain.on('chat:abort', () => chat.abort());

  ipcMain.on('win:ignore', (e, ignore) => pet && pet.setIgnoreMouseEvents(!!ignore, { forward: true }));
  // 移动窗口时保证角色本体留在屏幕内（气泡区可以超出）
  ipcMain.on('win:move', (e, p) => {
    if (!pet || !p) return;
    let { x, y } = p;
    const b = pet.getBounds(), S = config.get().size || 200;
    const petH = S * PET_ASPECT;
    const d = screen.getDisplayNearestPoint({ x: Math.round(x + b.width / 2), y: Math.round(y + b.height - CHAT_H - S / 2) }).bounds;
    const petLeft = (b.width - S) / 2, petTop = b.height - CHAT_H - petH;
    x = Math.min(Math.max(x, d.x - petLeft - S * 0.3), d.x + d.width - petLeft - S * 0.7);
    y = Math.min(Math.max(y, d.y - petTop - petH * 0.3), d.y + d.height - petTop - petH * 0.9);
    pet.setPosition(Math.round(x), Math.round(y));
  });
  ipcMain.on('win:moved', () => { if (pet) { const b = pet.getBounds(); config.get().pos = { x: b.x, y: b.y }; config.save(); } });
  ipcMain.on('win:menu', () => pet && buildMenu().popup({ window: pet }));
  ipcMain.on('win:settings', () => openAux('settings'));
  ipcMain.on('win:status', () => openAux('status'));
  ipcMain.on('open:userdata', () => shell.openPath(paths.userDir()));
  // 只允许打开白名单里的外部链接（获取 Key 的页面等）
  ipcMain.on('open:url', (e, url) => {
    const allowed = providers.publicList().map((p) => p.keyUrl).filter(Boolean).concat(['https://app.tavily.com/', 'https://tavily.com/']);
    if (allowed.includes(url)) shell.openExternal(url);
  });
  ipcMain.on('open:doc', (e, file) => {
    if (!/^[A-Za-z_-]+\.md$/.test(file || '')) return;
    const p = path.join(paths.DOCS, file);
    if (fs.existsSync(p)) shell.openPath(p);
  });

  let generating = false;
  ipcMain.handle('assets:regenerate', async (e, opts) => {
    if (generating) return { ok: false, error: 'busy' };
    generating = true;
    const sender = e.sender;
    const log = (msg) => !sender.isDestroyed() && sender.send('gen:progress', msg);
    try {
      const c = config.get();
      await require('./generate').run({
        baseUrl: providers.cleanBase(c.genBaseUrl), apiKey: config.secret('genKey'), config: c,
        manifest: MANIFEST, outDir: paths.userAssets(), only: opts && opts.only, log
      });
      send(pet, 'assets:changed', assetMap());
      return { ok: true };
    } catch (err) { log('ERROR ' + err.message); return { ok: false, error: err.message }; }
    finally { generating = false; }
  });
  ipcMain.handle('assets:reset', () => {
    try { fs.rmSync(paths.userAssets(), { recursive: true, force: true }); } catch (e) { /* 本来就没有 */ }
    send(pet, 'assets:changed', assetMap());
    return true;
  });
}

// ---------- 启动 ----------
if (gotLock) {
  app.on('second-instance', () => pet && pet.showInactive());
  app.whenReady().then(() => {
    config.load(); memory.load(); raising.load();
    applyLanguage();
    if (process.platform === 'win32') app.setAppUserModelId('com.yuyu.desktoppet');
    if (IS_MAC && app.dock) app.dock.hide();
    initServices();
    registerIpc();
    createPet();
    createTray();
    steam.init(logger);
    reminderSvc.restore();
    raisingTick();
    setInterval(raisingTick, 60000);
    weather.start();

    hookCtl = hooks.start({
      getConfig: config.get, logger,
      send: (ch, d) => { lastInput = Date.now(); send(pet, ch, d); }
    });
    fsCtl = fullscreen.start({
      logger,
      onChange: (isFs) => {
        if (!pet || !config.get().hideFullscreen) return;
        if (isFs && pet.isVisible()) { hiddenByFullscreen = true; pet.hide(); }
        else if (!isFs && hiddenByFullscreen) { hiddenByFullscreen = false; pet.showInactive(); send(pet, 'pet:back'); }
      }
    });

    if (process.env.YUYU_SMOKE) require('./smoke').run({ app, pet: () => pet, openAux, config, memory, raising, send, dir: process.env.YUYU_SMOKE });
    else if (config.isFirstRun() || !config.secret('apiKey')) setTimeout(() => openAux('settings'), 2500);

    const toggle = () => { showPet(); send(pet, 'pet:openChat'); };
    const keys = IS_MAC ? ['Command+Shift+Space'] : ['Alt+Space', 'Control+Alt+Space'];
    for (const k of keys) { try { if (globalShortcut.register(k, toggle)) break; } catch (e) { /* 被占用 */ } }
    logger.info('started', app.getVersion(), process.platform, T.lang);
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    hookCtl && hookCtl.stop();
    fsCtl && fsCtl.stop();
    memory.flush(); raising.flush();
  });
  app.on('window-all-closed', (e) => e.preventDefault());
}
