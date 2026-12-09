// 静态检查：JS 语法、语言包键一致、素材齐全、仓库里没有密钥
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let failed = 0;
const fail = (m) => { failed++; console.error('✗ ' + m); };
const ok = (m) => console.log('✓ ' + m);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'out'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const files = walk(ROOT);

// 1. 语法
const js = files.filter((f) => f.endsWith('.js'));
for (const f of js) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { fail(`syntax ${path.relative(ROOT, f)}: ${e.stderr}`); }
}
ok(`syntax: ${js.length} files`);

// 2. 语言包
const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]));
const zh = require('../locales/zh-CN.json'), en = require('../locales/en.json');
const kz = new Set(keys(zh)), ke = new Set(keys(en));
const onlyZh = [...kz].filter((k) => !ke.has(k)), onlyEn = [...ke].filter((k) => !kz.has(k));
if (onlyZh.length || onlyEn.length) fail(`locale mismatch zh-only=${onlyZh} en-only=${onlyEn}`); else ok(`locales: ${kz.size} keys match`);
// 代码里引用的 ui.* 键都要存在
const used = new Set();
for (const f of files.filter((f) => /src[\\/]renderer[\\/].*\.(html|js)$/.test(f))) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:data-i18n(?:-ph)?="|t\(')(ui\.[\w.]+)/g)) used.add(m[1]);
}
const missingUi = [...used].filter((k) => !kz.has(k));
if (missingUi.length) fail('ui keys used but missing: ' + missingUi.join(', ')); else ok(`ui keys referenced: ${used.size}`);

// 3. 素材
const M = require('../assets/manifest.json');
const miss = [];
for (const k of Object.keys(M.states)) for (const ext of ['mp4', 'png']) if (!fs.existsSync(path.join(ROOT, 'assets/states', `${k}.${ext}`))) miss.push(`${k}.${ext}`);
for (const [emo, st] of Object.entries(M.emotions)) if (!M.states[st]) miss.push(`emotion ${emo}→${st}`);
if (miss.length) fail('assets missing: ' + miss.join(', ')); else ok(`assets: ${Object.keys(M.states).length} states complete`);
const lineKeys = new Set(Object.keys(zh.lines));
const usedLines = new Set();
for (const f of [path.join(ROOT, 'src/renderer/pet.js'), path.join(ROOT, 'src/main/raising.js')]) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/line\('(\w+)'/g)) usedLines.add(m[1]);
  for (const m of s.matchAll(/line: '(\w+)'/g)) usedLines.add(m[1]);
}
const missLines = [...usedLines].filter((k) => !lineKeys.has(k));
if (missLines.length) fail('lines missing: ' + missLines.join(', ')); else ok(`lines referenced: ${usedLines.size}`);

// 4. 密钥 / 内部地址
// 额外的本地私有规则（不进仓库）：JUJU_SCAN_EXTRA="词1,词2"
const EXTRA = (process.env.JUJU_SCAN_EXTRA || '').split(',').filter(Boolean).map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
const SECRET = [/sk-[A-Za-z0-9]{20,}/, /tvly-[A-Za-z0-9]{16,}/, /AKIA[0-9A-Z]{16}/, ...EXTRA];
const BAD_NAMES = /(^|[\\/])(API_?KEY|AIGC_API)[^\\/]*\.txt$|(^|[\\/])\.env$/i;
for (const f of files) {
  if (BAD_NAMES.test(f)) fail('secret-looking file: ' + path.relative(ROOT, f));
  if (!/\.(js|json|md|txt|html|css|sh|py|yml)$/.test(f) || f.endsWith('check.js')) continue;
  const s = fs.readFileSync(f, 'utf8');
  for (const re of SECRET) if (re.test(s)) fail(`secret pattern ${re} in ${path.relative(ROOT, f)}`);
}
ok('secret scan');

if (failed) { console.error(`\n${failed} problem(s)`); process.exit(1); }
console.log('\nall checks passed');
