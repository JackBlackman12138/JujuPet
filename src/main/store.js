// JSON 存档：先写临时文件再改名（断电/崩溃不会写坏），并保留一份 .bak 备份
const fs = require('fs');
const path = require('path');

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function load(file, defaults) {
  for (const f of [file, file + '.bak']) {
    try {
      const data = JSON.parse(fs.readFileSync(f, 'utf-8'));
      if (data && typeof data === 'object') return { ...clone(defaults), ...data };
    } catch (e) { /* 试下一个 */ }
  }
  return clone(defaults);
}

function save(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  try { if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak'); } catch (e) { /* 备份失败不影响保存 */ }
  fs.renameSync(tmp, file);
}

// 合并频繁写入：最多每 delay 毫秒落盘一次
function debounced(file, getData, delay = 800) {
  let timer = null;
  const flush = () => { clearTimeout(timer); timer = null; save(file, getData()); };
  return {
    save() { if (!timer) timer = setTimeout(flush, delay); },
    flush() { if (timer) flush(); }
  };
}

module.exports = { load, save, debounced, clone };
