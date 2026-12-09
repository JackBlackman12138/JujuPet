// Steamworks 接入（可选）：成就同步。只有在 Steam 环境里（有 App ID）才会启用，其他情况静默跳过
// App ID 来源：环境变量 STEAM_APP_ID，或程序目录下的 steam_appid.txt（Steam 启动时会提供）
const fs = require('fs');
const path = require('path');

let client = null;

function appId() {
  if (process.env.STEAM_APP_ID) return Number(process.env.STEAM_APP_ID);
  for (const dir of [path.dirname(process.execPath), process.cwd()]) {
    try { const id = Number(fs.readFileSync(path.join(dir, 'steam_appid.txt'), 'utf-8').trim()); if (id) return id; } catch (e) { /* 没有就算了 */ }
  }
  return 0;
}

function init(logger) {
  const id = appId();
  if (!id) return false;
  try {
    const steamworks = require('steamworks.js');
    client = steamworks.init(id);
    logger.info('steam ready', id);
    return true;
  } catch (e) {
    logger.warn('steam init failed', e.message);
    client = null;
    return false;
  }
}

// 我们的成就 id 直接作为 Steam 后台的 API 名称（需在 Steamworks 后台按同名创建）
function unlock(id, logger) {
  if (!client) return;
  try { if (!client.achievement.isActivated(id)) client.achievement.activate(id); }
  catch (e) { logger && logger.warn('steam achievement failed', id, e.message); }
}

module.exports = { init, unlock, appId, enabled: () => !!client };
