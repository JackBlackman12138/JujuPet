// 冒烟测试：YUYU_SMOKE=<输出目录> 时由 index.js 调用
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
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  step('done ok=' + report.ok);
  app.exit(report.ok ? 0 : 1);
}

module.exports = { run };
