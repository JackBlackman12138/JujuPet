// 提醒：从 AI 回复里的 [remind:分钟数|事项] 或 [remind:HH:MM|事项] 解析出提醒并定时触发

const MAX_TIMER = 2 ** 31 - 1;

// 纯函数，便于测试。now 可注入
function parse(text, now = Date.now()) {
  const re = /\[remind:\s*([^|\]]+)\|([^\]]+)\]/gi;
  const out = [];
  let m;
  while ((m = re.exec(String(text || '')))) {
    const when = m[1].trim(), what = m[2].trim().slice(0, 60);
    let at = null;
    const hm = when.match(/^(\d{1,2})[:：](\d{2})$/);
    if (hm && +hm[1] < 24 && +hm[2] < 60) {
      const d = new Date(now); d.setHours(+hm[1], +hm[2], 0, 0);
      if (d.getTime() <= now) d.setDate(d.getDate() + 1);
      at = d.getTime();
    } else if (/^\d+(\.\d+)?$/.test(when)) {
      const min = parseFloat(when);
      if (min > 0 && min <= 60 * 24 * 7) at = now + min * 60000;
    }
    if (at && what) out.push({ id: `${now}-${out.length}`, at, text: what });
  }
  return out;
}

function create({ getList, setList, onFire }) {
  const timers = new Map();
  function schedule(r) {
    const ms = Math.max(1000, r.at - Date.now());
    if (ms > MAX_TIMER) return;
    clearTimeout(timers.get(r.id));
    timers.set(r.id, setTimeout(() => {
      timers.delete(r.id);
      setList(getList().filter((x) => x.id !== r.id));
      onFire(r);
    }, ms));
  }
  function add(items) { if (!items.length) return; setList([...getList(), ...items]); items.forEach(schedule); }
  function restore() {
    const keep = getList().filter((r) => r.at > Date.now() - 3600000);   // 关机期间错过 1 小时内的仍然提醒
    setList(keep);
    keep.forEach(schedule);
  }
  function clearAll() { timers.forEach(clearTimeout); timers.clear(); }
  return { add, restore, clearAll, schedule };
}

module.exports = { parse, create };
