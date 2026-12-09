// 打包：node scripts/pack.js <win32|darwin> [--share]
//   win32 → out/JujuPet-win32-x64
//   darwin → out/JujuPet-darwin-<arch>（未签名；正式发布需要在 Mac 上用 Apple Developer 证书签名 + 公证）
//   --share → 额外做密钥扫描，并打成 out/JujuPet-share.zip
// 国内网络下载 Electron 慢可设置 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const platform = process.argv[2] || process.platform;
const share = process.argv.includes('--share');
const pkg = require('../package.json');

function hasWine() { try { execFileSync('wine', ['--version'], { stdio: 'ignore' }); return true; } catch (e) { return false; } }

(async () => {
  execFileSync(process.execPath, [path.join(__dirname, 'check.js')], { stdio: 'inherit' });
  const { packager } = require('@electron/packager');
  const canRcedit = platform === 'win32' && (process.platform === 'win32' || hasWine());
  const archs = platform === 'darwin' ? ['arm64', 'x64'] : ['x64'];
  const outs = await packager({
    dir: ROOT,
    out: path.join(ROOT, 'out'),
    name: pkg.productName,
    appVersion: pkg.version,
    platform,
    arch: archs,
    electronVersion: pkg.devDependencies.electron.replace(/[^\d.]/g, ''),
    overwrite: true,
    prune: true,
    asar: false,   // 视频要支持随机 seek，放 asar 里不稳定；原生模块 uiohook 也免得解包
    // 交叉打 Windows 包时改图标 / 版本信息需要 wine（rcedit），没有就跳过
    icon: platform === 'darwin' ? path.join(ROOT, 'assets', 'icon.icns') : canRcedit ? path.join(ROOT, 'assets', 'icon.ico') : undefined,
    appBundleId: 'com.jujupet.app',
    appCategoryType: 'public.app-category.entertainment',
    extendInfo: platform === 'darwin' ? { LSUIElement: true, NSAccessibilityUsageDescription: 'Juju reacts when you type or click (event types only — never key contents).' } : undefined,
    win32metadata: canRcedit ? { CompanyName: 'JujuPet', ProductName: 'JujuPet', FileDescription: 'Juju desktop pet' } : undefined,
    ignore: [/^\/(out|test|tools|scripts|art|build|docs\/drafts|docs\/readme|README[^/]*|\.git|\.github)(\/|$)/, /^\/node_modules\/\.bin/, /\.(log|zip|tar)$/, /(^|\/)(API_?KEY|AIGC_API)[^/]*\.txt$/i, /(^|\/)\.env$/]
  });
  console.log('packed:', outs.join(', '));
  if (!share) return;
  // 分享包：扫描所有文本文件里的密钥 / 内部地址
  const extra = (process.env.JUJU_SCAN_EXTRA || '').split(',').filter(Boolean).map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  const bad = [/sk-[A-Za-z0-9]{20,}/, /tvly-[A-Za-z0-9]{16,}/, ...extra];   // 本地私有规则用 JUJU_SCAN_EXTRA 传入
  const scan = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) scan(p);
      else if (/\.(js|json|txt|md|html)$/.test(e.name) && fs.statSync(p).size < 5e6) {
        const s = fs.readFileSync(p, 'utf8');
        for (const re of bad) if (re.test(s) && !p.includes('node_modules')) throw new Error(`secret ${re} in ${p}`);
      }
    }
  };
  for (const o of outs) scan(o);
  console.log('secret scan clean');
  // 使用说明放到包的最外层，CRLF 换行方便记事本打开
  fs.writeFileSync(path.join(outs[0], '使用说明.txt'), '\ufeff' + fs.readFileSync(path.join(ROOT, 'docs', '使用说明.txt'), 'utf8').replace(/\r?\n/g, '\r\n'));
  const zip = path.join(ROOT, 'out', `${pkg.productName}-${pkg.version}-share.zip`);
  fs.rmSync(zip, { force: true });   // zip 会往已有的压缩包里追加，必须先删
  execFileSync('zip', ['-qry9', zip, path.basename(outs[0])], { cwd: path.join(ROOT, 'out'), stdio: 'inherit' });
  console.log('zip:', zip);
})().catch((e) => { console.error(e); process.exit(1); });
