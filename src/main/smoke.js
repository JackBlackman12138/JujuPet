// 冒烟测试：JUJU_SMOKE=<输出目录> 时由 index.js 调用
// 依次截图：待机 → 打开对话框并发一句话（思考/回答气泡）→ 投喂 → 设置窗口 → 养成窗口，最后写 report.json 并退出
const fs = require('fs');
const path = require('path');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(win, file) {
  if (!win || win.isDestroyed()) return null;
  const img = await win.webContents.capturePage();
  const p = path.join(file);
  fs.writeFileSync(p, img.toPNG());
  return path.basename(p);
}

// 行为检查：模拟“在别的程序里”打字 / 点鼠标，确认她会跟着动
async function behave(p, send) {
  const dbg = () => p.webContents.executeJavaScript('window.__dbg()');
  const r = {};
  p.blur();                                   // 焦点在别的程序上（玩家平时的情况）
  for (let i = 0; i < 12; i++) { send(p, 'hook:kb', { type: 'key' }); await wait(70); }
  r.typing = (await dbg()).shown;
  await wait(2200);
  for (let i = 0; i < 4; i++) { send(p, 'hook:click', { button: 1 }); await wait(150); }
  await wait(250);
  r.click = (await dbg()).shown;
  r.ok = r.typing === 'typing' && r.click === 'click';
  return r;
}
async function walkCheck(p) {
  const ok = await p.webContents.executeJavaScript('window.__tryWalk()');
  await wait(300);
  return { started: ok, state: await p.webContents.executeJavaScript('window.__dbg()') };
}
const say = (p) => p.webContents.executeJavaScript("document.querySelector('.say-text').textContent");
async function chat(p, send, text) {
  send(p, 'pet:openChat'); await wait(700);
  await p.webContents.executeJavaScript(`(() => { const i = document.getElementById('chatInput'); i.value = ${JSON.stringify(text)}; document.getElementById('chat').requestSubmit(); })()`);
}

async function run({ app, pet, openAux, raising, send, dir }) {
  fs.mkdirSync(dir, { recursive: true });
  const report = { ok: true, shots: [], console: [], steps: [] };
  const step = (s) => { report.steps.push(s); console.log('[smoke]', s); };
  const watch = (name, win) => win.webContents.on('console-message', (e, level, message, line, source) => {
    if (level >= 2) report.console.push({ win: name, level, message, source: path.basename(source || ''), line });
  });
  try {
    while (!pet() || pet().webContents.isLoading()) await wait(200);
    const p = pet();
    watch('pet', p);
    p.webContents.on('render-process-gone', (e, d) => { report.ok = false; report.console.push({ win: 'pet', crash: d.reason }); });
    await wait(3500);
    report.shots.push(await shot(p, path.join(dir, '01_idle.png'))); step('idle');
    // 帧率：2 秒内视频实际呈现的帧数 vs 画布重画次数
    report.fps = await p.webContents.executeJavaScript(`new Promise((res) => {
      const c = window.__curMedia && window.__curMedia(); const v = c && c.tagName === 'VIDEO' ? c : null;
      let frames = 0; const d0 = window.__draws || 0;
      if (v && v.requestVideoFrameCallback) { const cb = () => { frames++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
      setTimeout(() => res({ videoFps: frames / 2, drawFps: ((window.__draws || 0) - d0) / 2, playing: !!v }), 2000);
    })`).catch((e) => ({ error: String(e) }));
    step('fps ' + JSON.stringify(report.fps));
    // 过渡：120ms 内连续打断三次，逐帧记录轮廓（alpha）变化；“跳一下”会表现为某一帧占了大部分变化
    const probe = p.webContents.executeJavaScript(`new Promise((res) => {
      const c = document.getElementById('layerA'), s = document.createElement('canvas'); s.width = 48; s.height = 64;
      const x = s.getContext('2d', { willReadFrequently: true });
      let prev = null, first = null, last = null; const diffs = []; const t0 = performance.now();
      (function grab() {
        x.clearRect(0, 0, 48, 64); x.drawImage(c, 0, 0, 48, 64);
        const d = x.getImageData(0, 0, 48, 64).data;
        if (!first) first = d.slice();
        if (prev) { let v = 0; for (let i = 3; i < d.length; i += 4) v += Math.abs(d[i] - prev[i]); diffs.push(v / (d.length / 4)); }
        prev = d.slice(); last = d;
        if (performance.now() - t0 < 1800) requestAnimationFrame(grab);
        else { const sum = diffs.reduce((a, b) => a + b, 0); res({ frames: diffs.length, maxStep: Math.max(...diffs), total: sum, maxShare: Math.max(...diffs) / (sum || 1) }); }
      })();
    })`);
    await wait(150);
    send(p, 'pet:perform', 'happy'); await wait(120);
    send(p, 'pet:perform', 'angry'); await wait(120);
    send(p, 'pet:perform', 'sad');
    report.transition = await probe.catch((e) => ({ error: String(e) }));
    step('transition ' + JSON.stringify(report.transition));
    report.shots.push(await shot(p, path.join(dir, '01b_after_interrupts.png')));
    await wait(6500);
    report.behaviorFresh = await behave(p, send); step('behavior fresh ' + JSON.stringify(report.behaviorFresh));
    // 复现 1：Kimi 新模型只允许 temperature=1，应自动适配；裸标签 [tease] 应显示成 emoji
    await chat(p, send, '温度测试');
    await wait(5500);
    report.kimiTemp = { text: await say(p), state: await p.webContents.executeJavaScript('window.__dbg()') };
    step('kimi temperature ' + JSON.stringify(report.kimiTemp));
    // 复现 2：AI 报错之后，打字 / 点击反应还在
    await chat(p, send, '触发错误');
    await wait(4200);
    report.errorText = await say(p);
    report.behaviorAfterError = await behave(p, send); step('behavior after error ' + JSON.stringify(report.behaviorAfterError));
    await wait(12000);   // 对话框 10 秒没用会自动收起
    report.walkAfterChat = await walkCheck(p); step('walk after chat ' + JSON.stringify(report.walkAfterChat));

    send(p, 'pet:openChat');
    await wait(900);
    await p.webContents.executeJavaScript(`(() => { const i = document.getElementById('chatInput'); i.value = '提醒我 25 分钟后喝水'; document.getElementById('chat').requestSubmit(); })()`);
    await wait(1500);
    report.shots.push(await shot(p, path.join(dir, '02_think.png'))); step('think');
    await wait(4500);
    report.shots.push(await shot(p, path.join(dir, '03_answer.png'))); step('answer');
    await wait(4000);
    report.shots.push(await shot(p, path.join(dir, '04_after.png'))); step('after-answer');

    const s = raising.get();
    s.inventory.orange = (s.inventory.orange || 0) + 1; s.satiety = 40;
    send(p, 'pet:feed', { item: 'orange', anim: 'eat', line: 'feedOrange' });
    await wait(1800);
    report.shots.push(await shot(p, path.join(dir, '05_feed.png'))); step('feed');
    send(p, 'pet:perform', 'read');
    await wait(1800);
    report.shots.push(await shot(p, path.join(dir, '06_read_stool.png'))); step('prop-read');

    const sw = openAux('settings'); watch('settings', sw);
    await wait(2200);
    report.shots.push(await shot(sw, path.join(dir, '07_settings.png'))); step('settings');
    const st = openAux('status'); watch('status', st);
    await wait(2000);
    report.shots.push(await shot(st, path.join(dir, '08_status.png'))); step('status');
    send(st, 'status:tab', 'shop');
    await wait(800);
    report.shots.push(await shot(st, path.join(dir, '09_shop.png'))); step('shop');
    send(st, 'status:tab', 'ach');
    await wait(600);
    report.shots.push(await shot(st, path.join(dir, '10_ach.png'))); step('achievements');

    report.domErrors = await p.webContents.executeJavaScript('window.__errors || []').catch(() => []);
  } catch (e) {
    report.ok = false; report.error = String(e && e.stack || e);
  }
  if (report.console.some((c) => c.level >= 3 || c.crash)) report.ok = false;
  const kt = report.kimiTemp && report.kimiTemp.text || '';
  report.checks = {
    behaviorFresh: !!(report.behaviorFresh && report.behaviorFresh.ok),
    behaviorAfterError: !!(report.behaviorAfterError && report.behaviorAfterError.ok),
    walkAfterChat: !!(report.walkAfterChat && report.walkAfterChat.started),
    kimiTemperatureRecovered: /温度没问题/.test(kt),
    bareTagsAsEmoji: kt.includes('😜') && !/\[(tease|happy)\]/.test(kt)
  };
  if (Object.values(report.checks).some((v) => !v)) report.ok = false;
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  step('done ok=' + report.ok);
  app.exit(report.ok ? 0 : 1);
}

module.exports = { run };
