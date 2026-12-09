// 简单日志：写到用户数据目录 logs/main.log（超过 1MB 轮转），方便玩家反馈问题时附上
const fs = require('fs');
const path = require('path');
const { userDir } = require('./paths');

let file = null;
function ensure() {
  if (file) return file;
  const dir = path.join(userDir(), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'main.log');
  try { if (fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, file + '.1'); } catch (e) { /* 还没有日志 */ }
  return file;
}
function write(level, args) {
  const line = `[${new Date().toISOString()}] ${level} ${args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`;
  try { fs.appendFileSync(ensure(), line); } catch (e) { /* 磁盘不可写时忽略 */ }
  if (process.env.JUJU_DEBUG) process.stdout.write(line);
}
module.exports = {
  info: (...a) => write('INFO', a),
  warn: (...a) => write('WARN', a),
  error: (...a) => write('ERROR', a),
  dir: () => path.dirname(ensure())
};
