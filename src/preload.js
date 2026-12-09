// 渲染进程能调用的全部能力（contextIsolation 下的白名单）
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (cb) => {
  const h = (e, d) => cb(d);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};
const invoke = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const fire = (ch) => (...a) => ipcRenderer.send(ch, ...a);

contextBridge.exposeInMainWorld('yuyu', {
  // 配置 / 语言 / 应用
  getConfig: invoke('config:get'),
  saveConfig: invoke('config:save'),
  providers: invoke('providers:list'),
  testConnection: invoke('gw:test'),
  i18n: invoke('i18n:get'),
  appInfo: invoke('app:info'),
  onConfig: on('config:changed'),
  onI18n: on('i18n:changed'),
  // 素材 / 屏幕 / 天气
  getAssets: invoke('assets:get'),
  getManifest: invoke('manifest:get'),
  screenInfo: invoke('screen:info'),
  weather: invoke('weather:get'),
  onWeather: on('weather:changed'),
  onAssets: on('assets:changed'),
  regenerate: invoke('assets:regenerate'),
  resetAssets: invoke('assets:reset'),
  onGenProgress: on('gen:progress'),
  // 记忆
  getMemory: invoke('memory:get'),
  clearMemory: invoke('memory:clear'),
  // 养成
  raising: invoke('raising:get'),
  feed: invoke('raising:feed'),
  buy: invoke('raising:buy'),
  checkin: invoke('raising:checkin'),
  interact: fire('raising:interact'),
  setSleeping: fire('pet:sleeping'),
  onRaising: on('raising:changed'),
  onRaisingEvent: on('raising:event'),
  // 对话
  chat: fire('chat:send'),
  abortChat: fire('chat:abort'),
  onChat: on('chat:event'),
  // 窗口
  setIgnore: fire('win:ignore'),
  moveWindow: (x, y) => ipcRenderer.send('win:move', { x, y }),
  moved: fire('win:moved'),
  showMenu: fire('win:menu'),
  openSettings: fire('win:settings'),
  openStatus: fire('win:status'),
  openUserData: fire('open:userdata'),
  openUrl: fire('open:url'),
  openDoc: fire('open:doc'),
  // 来自主进程的事件
  onKb: on('hook:kb'),
  onMouse: on('hook:mouse'),
  onClick: on('hook:click'),
  onActivity: on('hook:activity'),
  onOpenChat: on('pet:openChat'),
  onFeed: on('pet:feed'),
  onFeedFail: on('pet:feedFail'),
  onPerform: on('pet:perform'),
  onReminder: on('pet:reminder'),
  onCheckin: on('pet:checkin'),
  onBack: on('pet:back'),
  onStatusTab: on('status:tab')
});
