# 小橘 Juju · AI 桌宠（JujuPet）

一个会聊天、会联网、会被你养大的 Q 版桌面宠物。Electron 实现，支持 Windows / macOS。

- 🍊 45 种动作：打字、点击会跟着动；摸头、戳、拖拽、甩晕都有反应；坐凳子、看书、浇花、打游戏，下雨会撑伞
- 💬 气泡对话：思考时用圆形云朵气泡，回答用装饰气泡；回答的表情由 AI 选择
- 🌐 实时联网：Kimi、智谱、通义千问用各自自带的联网搜索，DeepSeek 和自定义服务可接 Tavily；会主动查所在城市的天气
- 🥣 养成：饱食 / 心情 / 精力 / 好感、等级、橘子币、商店、背包、签到、14 个成就（同步 Steam 成就）
- ⏰ 提醒、整点报时、久坐关怀、记忆摘要、主动搭话
- 🌏 简体中文 / English

## 开发

```bash
npm ci                 # 国内可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm start              # 运行
npm run check          # 语法 / 语言包 / 素材 / 密钥扫描
npm test               # 单元测试（node:test）
npm run smoke          # 端到端冒烟：模拟 AI 接口 + 自动截图到 out/smoke（Linux 无头环境用 xvfb-run -a）
npm run pack:win       # 打 Windows 包
npm run pack:share     # 打分享包（额外做密钥扫描 + zip）
```

## 目录

```
assets/           manifest.json（状态、表情映射）、states/*.mp4|png、图标
fonts/            4 款 OFL 字体（附授权）
locales/          zh-CN.json / en.json：界面文案、台词、道具、成就
src/main/         主进程
  index.js          窗口 / 托盘 / IPC / 启动
  config.js         配置（Key 用 safeStorage 加密）与版本迁移
  providers.js      Kimi / GLM / DeepSeek / Qwen 等服务预设
  llm.js            OpenAI 兼容流式客户端（SSE 解析、tool_calls 合并）
  chat.js           对话流程：安全检查 → 提示词 → 流式输出 → 搜索工具 → 表情 → 提醒 → 记忆
  search.js         联网搜索后端（kimi $web_search / glm / qwen enable_search / tavily）
  emotion.js        [emo:x] 标签解析 + 关键词兜底
  safety.js         全年龄内容护栏
  raising.js        养成系统（纯函数，见 test/）
  memory.js / reminders.js / weather.js / hooks.js / fullscreen.js / steam.js
src/renderer/     pet（桌宠本体）、settings（设置）、status（养成面板）
tools/            素材生产脚本（生图 / Seedance / 补帧 / 去静止帧），需设置 JUJU_GEN_BASE、JUJU_GEN_KEY
docs/             合规、隐私、第三方授权、Steam 上架流程
```

## 素材管线

1. `tools/gen_image.py`：以 base.png 为参考图生成每个状态的首帧
2. `tools/seedance.py`：首帧 + 动作提示词生成 4 秒视频（绿幕）
3. `tools/smooth60.py`：去掉 Seedance 原片里的重复帧，并按运动量重新分配时间，再运动补偿插帧到 60fps（直接插帧会一顿一顿的）
4. `tools/trim_static.py`：去掉首尾的静止帧；循环动作再用 `tools/seamless_loop.py` 做无缝循环（片尾淡入片头）
5. `tools/cadence_check.py`：检查成品有没有卡顿帧
6. 放入 `assets/states/<状态>.mp4|png`，在 `assets/manifest.json` 中登记

运行时：
- 用 WebGL 抠绿幕；只在视频真正出新帧时重画，任何刷新率的显示器上都按视频本身的 60fps 播放
- 表情切换在同一个 shader 里做预乘 alpha 交叉淡化（240ms，smootherstep 缓动），不会闪白
- 过渡途中被打断时，先把屏幕上的混合画面存成快照，再从快照继续过渡，不会“跳一下”
- 反应动作切换时带一点 Q 弹形变；走路有起步加速和到点减速
