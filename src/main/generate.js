// 素材生成管线（高级功能）：生图模型画定稿与差分 → 视频模型（如 Seedance）做循环动作
// 需要 OpenAI 兼容的 /images/generations、/images/edits、/video/generations 接口
const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');
const { STATES } = require('./paths');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// 跳跃类动作：首帧上方补一块背景色，变成 3:4，给动作留出头顶空间（避免呆毛被裁）
function padTall(img) {
  const { width: w, height: h } = img.getSize();
  const src = img.toBitmap();                 // BGRA
  const H = Math.round(w * 4 / 3), top = H - h;
  const out = Buffer.alloc(w * H * 4);
  const bg = src.subarray(0, 4);
  for (let i = 0; i < top * w; i++) bg.copy(out, i * 4);
  src.copy(out, top * w * 4);
  return nativeImage.createFromBitmap(out, { width: w, height: H });
}

async function run({ baseUrl, apiKey, config, manifest, outDir, only = 'all', log }) {
  if (!baseUrl || !apiKey) throw new Error('missing generation endpoint or key');
  fs.mkdirSync(outDir, { recursive: true });
  const H = { Authorization: 'Bearer ' + apiKey };
  const states = Object.keys(manifest.states);

  async function req(p, opts = {}) {
    const r = await fetch(baseUrl + p, { ...opts, headers: { ...H, ...opts.headers } });
    const text = await r.text();
    if (!r.ok) throw new Error(`${p} HTTP ${r.status}: ${text.slice(0, 200)}`);
    return JSON.parse(text);
  }
  async function saveImage(j, file) {
    const it = j.data[0];
    const buf = it.b64_json ? Buffer.from(it.b64_json, 'base64') : Buffer.from(await (await fetch(it.url)).arrayBuffer());
    fs.writeFileSync(file, buf);
  }
  async function retry(fn, label, n = 3) {
    for (let a = 1; ; a++) {
      try { return await fn(); } catch (e) { if (a >= n) throw e; log(`${label} retry ${a}: ${e.message.slice(0, 80)}`); await sleep(3000 * a); }
    }
  }
  const framePath = (s) => { const u = path.join(outDir, s + '.png'); return fs.existsSync(u) ? u : path.join(STATES, s + '.png'); };

  if (only === 'all') {
    for (const f of fs.readdirSync(outDir)) if (f.endsWith('.mp4')) fs.rmSync(path.join(outDir, f), { force: true });
    log(`1/3 base image (${config.imageModel})…`);
    const basePrompt = (config.look || manifest.lookPrompt) + ' ' + manifest.background;
    await retry(async () => {
      const j = await req('/images/generations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: config.imageModel, prompt: basePrompt, size: '1024x1024', n: 1 }) });
      await saveImage(j, path.join(outDir, 'idle.png'));
    }, 'base');
    const ref = fs.readFileSync(path.join(outDir, 'idle.png'));
    const todo = states.filter((s) => !manifest.states[s].base);
    log(`2/3 ${todo.length} variants…`);
    let done = 0;
    await pool(todo, 6, async (s) => {
      await retry(async () => {
        const fd = new FormData();
        fd.append('model', config.imageModel);
        fd.append('prompt', manifest.editPrefix + manifest.states[s].still + ' No text, no speech bubbles.');
        fd.append('size', '1024x1024'); fd.append('n', '1');
        fd.append('image[]', new Blob([ref], { type: 'image/png' }), 'ref.png');
        await saveImage(await req('/images/edits', { method: 'POST', body: fd }), path.join(outDir, s + '.png'));
      }, s);
      log(`   ${++done}/${todo.length} ${s}`);
    });
  }

  log(`3/3 ${states.length} animations (${config.videoModel})…`);
  const uri = (s) => {
    let img = nativeImage.createFromPath(framePath(s));
    if (manifest.states[s].tall) img = padTall(img);
    return 'data:image/jpeg;base64,' + img.resize({ width: 1024, quality: 'best' }).toJPEG(92).toString('base64');
  };
  const tasks = await pool(states, 4, async (s) => {
    const img = uri(s);
    const prompt = manifest.motionTemplate.replace('{motion}', manifest.states[s].motion);
    const body = { model: config.videoModel, prompt, duration: 4, size: '720p', images: [img, img], metadata: { resolution: '720p', ratio: 'adaptive', watermark: false, generate_audio: false } };
    try {
      const j = await retry(() => req('/video/generations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), s);
      return { s, id: j.id || j.task_id || (j.data && j.data.task_id) };
    } catch (e) { log(`   submit failed ${s}: ${e.message.slice(0, 100)}`); return { s, id: null }; }
  });
  const pending = new Map(tasks.filter((x) => x.id).map((x) => [x.s, x.id]));
  const t0 = Date.now(); let ok = 0;
  while (pending.size && Date.now() - t0 < 40 * 60000) {
    await sleep(10000);
    for (const [s, id] of [...pending]) {
      try {
        const q = await req('/video/generations/' + id);
        const d = q.data || q;
        if (d.status === 'SUCCESS') {
          fs.writeFileSync(path.join(outDir, s + '.mp4'), Buffer.from(await (await fetch(d.result_url)).arrayBuffer()));
          pending.delete(s); log(`   ${++ok}/${tasks.length} ${s}`);
        } else if (d.status === 'FAILURE') { pending.delete(s); log(`   failed ${s}`); }
      } catch (e) { /* 网络抖动，下一轮再查 */ }
    }
  }
  if (pending.size) log(`${pending.size} animations timed out; still images will be used.`);
}

module.exports = { run, padTall };
