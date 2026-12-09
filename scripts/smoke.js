// 冒烟测试：启动一个模拟的 OpenAI 兼容接口 + 用临时用户目录启动应用，截图到 out/smoke/
// Linux 无头环境：xvfb-run -a npm run smoke
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'out', 'smoke');
const PORT = 18999;

const server = http.createServer((req, res) => {
  if (!req.url.endsWith('/chat/completions')) { res.setHeader('Content-Type', 'application/json'); res.end('{"data":[{"id":"fake-model"}]}'); return; }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const chunks = [
    ...['主人让我提醒喝水，', '先想想怎么回答', '……好！'].map((t) => ({ reasoning_content: t })),
    ...['[emo:', 'proud]', '交给我吧！', '25 分钟后我会准时喊你喝水～', '[remind:', '25|喝水]'].map((t) => ({ content: t }))
  ];
  let i = 0;
  const iv = setInterval(() => {
    if (i < chunks.length) res.write('data: ' + JSON.stringify({ choices: [{ delta: chunks[i++] }] }) + '\n\n');
    else { res.write('data: [DONE]\n\n'); res.end(); clearInterval(iv); }
  }, 300);
});

server.listen(PORT, () => {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'juju-smoke-'));
  fs.writeFileSync(path.join(userDir, 'config.json'), JSON.stringify({
    cfgVersion: 4, provider: 'custom', baseUrl: `http://127.0.0.1:${PORT}/v1`, chatModel: 'fake-model',
    apiKeyEnc: 'raw:' + Buffer.from('test-key').toString('base64'), searchMode: 'off', weather: false, language: 'zh-CN', proactive: false
  }));
  fs.rmSync(OUT, { recursive: true, force: true });
  const electron = require('electron');
  const args = ['.', '--no-sandbox'];
  if (process.platform === 'linux') args.push('--use-gl=swiftshader', '--enable-unsafe-swiftshader');
  const child = spawn(electron, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, JUJU_SMOKE: OUT, JUJU_USER_DIR: userDir } });
  const kill = setTimeout(() => { console.error('smoke timeout'); child.kill(); }, 90000);
  child.on('exit', (code) => {
    clearTimeout(kill); server.close();
    console.log(`smoke exit ${code}; screenshots in ${OUT}`);
    process.exit(code || 0);
  });
});
