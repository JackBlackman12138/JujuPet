// 统一管理路径：开发时与打包后都以仓库根目录为基准
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

let electronApp = null;
try { electronApp = require('electron').app; } catch (e) { /* 单元测试环境没有 electron */ }

function userDir() {
  if (process.env.YUYU_USER_DIR) return process.env.YUYU_USER_DIR;
  return electronApp ? electronApp.getPath('userData') : path.join(require('os').tmpdir(), 'yuyu-test');
}

module.exports = {
  ROOT,
  ASSETS: path.join(ROOT, 'assets'),
  STATES: path.join(ROOT, 'assets', 'states'),
  LOCALES: path.join(ROOT, 'locales'),
  RENDERER: path.join(ROOT, 'src', 'renderer'),
  PRELOAD: path.join(ROOT, 'src', 'preload.js'),
  DOCS: path.join(ROOT, 'docs'),
  userDir,
  userFile: (name) => path.join(userDir(), name),
  userAssets: () => path.join(userDir(), 'assets')
};
