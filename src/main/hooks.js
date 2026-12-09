// 全局键鼠：只把“事件类型”交给渲染进程（按了一个键 / 退格 / 某个快捷键），从不传递按键内容
const { screen, systemPreferences } = require('electron');

const IS_MAC = process.platform === 'darwin';

// macOS 需要“辅助功能”权限才能监听全局键鼠；prompt=true 时弹出系统授权引导
function macTrusted(prompt) {
  if (!IS_MAC) return true;
  try { return systemPreferences.isTrustedAccessibilityClient(!!prompt); } catch (e) { return false; }
}

function start({ send, getConfig, logger }) {
  let uIOhook, K;
  try { ({ uIOhook, UiohookKey: K } = require('uiohook-napi')); }
  catch (e) { logger.warn('uiohook unavailable', e.message); return { stop() {}, ok: false }; }
  if (IS_MAC && !macTrusted(true)) { logger.warn('mac accessibility not granted'); return { stop() {}, ok: false, needsPermission: true }; }

  const MODS = new Set([K.Ctrl, K.CtrlRight, K.Alt, K.AltRight, K.Shift, K.ShiftRight, K.Meta, K.MetaRight]);
  uIOhook.on('keydown', (e) => {
    if (!getConfig().reactKeyboard) return;
    const cmd = IS_MAC ? e.metaKey : e.ctrlKey;    // Mac 上用 ⌘，Windows 上用 Ctrl
    const k = e.keycode;
    let combo = null;
    if (cmd && k === K.S) combo = 'save';
    else if (cmd && k === K.C) combo = 'copy';
    else if (cmd && k === K.V) combo = 'paste';
    else if (cmd && k === K.Z) combo = 'undo';
    else if (IS_MAC ? (e.metaKey && e.shiftKey && (k === K['4'] || k === K['3'])) : (e.metaKey && e.shiftKey && k === K.S)) combo = 'screenshot';
    else if ((IS_MAC ? e.metaKey : e.altKey) && k === K.Tab) combo = 'alttab';
    if (combo) return send('hook:kb', { type: 'combo', name: combo });
    if (k === K.Backspace) return send('hook:kb', { type: 'backspace' });
    if (MODS.has(k)) return;
    send('hook:kb', { type: 'key' });
  });
  let last = 0;
  uIOhook.on('mousemove', (e) => {
    const now = Date.now();
    if (now - last < 33) return;
    last = now;
    // Windows 上 uiohook 给物理像素，换成 DIP；macOS 本来就是逻辑坐标
    const p = !IS_MAC && screen.screenToDipPoint ? screen.screenToDipPoint({ x: e.x, y: e.y }) : { x: e.x, y: e.y };
    send('hook:mouse', { x: p.x, y: p.y });
  });
  uIOhook.on('mousedown', (e) => send('hook:click', { button: e.button }));
  uIOhook.on('wheel', () => send('hook:activity', {}));
  try { uIOhook.start(); } catch (e) { logger.warn('uiohook start failed', e.message); return { stop() {}, ok: false }; }
  return { ok: true, stop() { try { uIOhook.stop(); } catch (e) { /* 已停止 */ } } };
}

module.exports = { start, macTrusted, IS_MAC };
