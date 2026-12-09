<div align="center">

<img src="docs/readme/banner.png" alt="小橘 Juju" width="100%">

<a href="README.md"><img src="https://img.shields.io/badge/简体中文-FF9F43?style=for-the-badge" alt="简体中文"></a>
<a href="README.en.md"><img src="https://img.shields.io/badge/English-FFB3C7?style=for-the-badge" alt="English"></a>

<img src="https://readme-typing-svg.demolab.com?font=ZCOOL+KuaiLe&size=28&duration=2600&pause=900&color=FF8A3D&center=true&vCenter=true&width=640&lines=%E4%BD%A0%E5%A5%BD%E5%91%80%EF%BC%8C%E6%88%91%E6%98%AF%E5%B0%8F%E6%A9%98%EF%BD%9E%F0%9F%8D%8A;%E4%BD%8F%E5%9C%A8%E4%BD%A0%E6%A1%8C%E9%9D%A2%E4%B8%8A%E7%9A%84+AI+%E5%B0%8F%E5%A5%B3%E5%AD%A9;%E4%BC%9A%E8%81%8A%E5%A4%A9+%C2%B7+%E4%BC%9A%E8%81%94%E7%BD%91+%C2%B7+%E4%BC%9A%E8%A2%AB%E4%BD%A0%E5%85%BB%E5%A4%A7" alt="你好呀，我是小橘～">

<p>
<img src="https://img.shields.io/badge/Electron-33-47848F?style=flat-square&logo=electron&logoColor=white">
<img src="https://img.shields.io/badge/Windows%20%7C%20macOS-支持-FF9F43?style=flat-square">
<img src="https://img.shields.io/badge/动画-45%20种%20·%2060fps-FF7AA2?style=flat-square">
<img src="https://img.shields.io/badge/AI-Kimi%20·%20GLM%20·%20DeepSeek%20·%20Qwen-8C6EFF?style=flat-square">
<img src="https://img.shields.io/badge/i18n-中文%20·%20English-5AC8FA?style=flat-square">
<img src="https://img.shields.io/badge/代码-MIT-7CC46A?style=flat-square">
</p>

<a href="docs/readme/juju_mad.mp4"><img src="docs/readme/mad.gif" alt="小橘 Juju 音MAD" width="80%"></a>

<sub>▲ 点击观看完整 30 秒宣传短片（1080p / 60fps，原创 BGM）</sub>

</div>

---

## 🍊 她是谁

**小橘**是一个住在你桌面上的 Q 版短发女孩：蜜橘色的头发、小橘子发卡，有一点点傲娇，但非常黏人。

她会看你打字、跟着你点鼠标、在屏幕底下溜达；累了就坐在小凳子上看书，下雨了会撑伞。把她接上你喜欢的大模型，她就能陪你聊天、帮你查天气、到点提醒你喝水。

<div align="center">
<img src="docs/readme/expressions.png" alt="小橘的表情图鉴" width="100%">
<br><sub>▲ 45 种动画中的一部分，全部 60fps，切换时丝滑过渡</sub>
</div>

## ✨ 特色

<table>
<tr>
<td width="50%" valign="top">

### 💬 会聊天
- 圆形云朵气泡思考，装饰气泡回答
- **表情由 AI 选择**：开心、得意、震惊、灵魂出窍……
- 记得你们聊过什么，还会主动搭话
- 一句话设提醒：“25 分钟后叫我喝水”

</td>
<td width="50%" valign="top">

### 🌐 会联网
- Kimi / 智谱 / 通义千问用自带的联网搜索
- DeepSeek 和其他服务可接 Tavily
- 会自己查你所在城市的天气：下雨撑伞、天热扇扇子、降温围围巾

</td>
</tr>
<tr>
<td valign="top">

### ⌨️ 有反应
- 你打字她也打字，打得飞快她会燃起来
- 狂按退格她会捂眼睛，Ctrl+S 她会得意
- 摸头、戳戳、拖着走、甩晕
- 久坐提醒、整点报时，全屏时自动躲起来

</td>
<td valign="top">

### 🥣 能养成
- 饱食 · 心情 · 精力 · 好感，等级与经验
- 每日签到领橘子币，商店买零食投喂
- 14 个成就（同步 Steam 成就）
- 日记页：看看她记住了你什么

</td>
</tr>
</table>

<div align="center">
<img src="docs/readme/screens.png" alt="养成面板与对话气泡" width="100%">
</div>

## 🧠 支持的 AI 服务

自带预设，填入 Key 就能用（都可以免费注册）：

| 服务 | 默认模型 | 联网搜索 |
|:--|:--|:--|
| Kimi（月之暗面） | kimi-k2.6 | ✅ 自带 |
| 智谱 GLM | glm-5.2 | ✅ 自带 |
| 通义千问 | qwen-plus | ✅ 自带 |
| DeepSeek | deepseek-flash | ➕ Tavily |
| 自定义（任何 OpenAI 兼容接口） | 自填 | ➕ Tavily |

> Key 用系统钥匙串加密保存在本机；键盘只统计“按了键”，从不记录按了什么。详见 [隐私说明](docs/PRIVACY.md)。

## 🚀 开始使用

**玩家**：下载发布包，双击 `JujuPet.exe`（macOS：先双击包里的「首次打开-First Run」）。第一次启动会弹出设置，选一家 AI、填 Key 即可。

**开发者**：

```bash
npm ci                 # 国内可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm start              # 运行
npm test               # 单元测试
npm run smoke          # 端到端测试：模拟 AI 接口 + 自动截图（Linux 无头环境用 xvfb-run -a）
npm run pack:win       # 打 Windows 包
npm run pack:mac       # 打 macOS 包（arm64 + x64）
```

<details>
<summary><b>📁 目录结构</b></summary>

```
assets/        manifest.json（状态、表情映射）、states/*.mp4|png、图标
fonts/         悠哉 / 小赖 / 站酷快乐体 / 霞鹜文楷（SIL OFL 1.1）
locales/       zh-CN.json / en.json
src/main/      主进程：窗口、托盘、对话、联网搜索、养成、提醒、天气、键鼠钩子
src/renderer/  桌宠本体（WebGL 抠像 + 状态机）、设置、养成面板
src/shared/    主进程和窗口共用的情绪标签解析
tools/         动画管线脚本
test/          单元测试
```

</details>

<details>
<summary><b>🎬 动画是怎么做的</b></summary>

1. 以一张角色设定图为参考，生成每个状态的首帧，再生成 4 秒动画（绿幕）
2. `tools/smooth60.py`：去掉原片里的重复帧、按运动量重新分配时间，再运动补偿插帧到 60fps
3. `tools/seamless_loop.py`：循环动作首尾无缝衔接；`tools/fix_translucent.py`：修正半透明特效的颜色
4. `tools/cadence_check.py`：检查成品有没有卡顿帧

运行时用 WebGL 实时抠像（带半透明反混合），表情切换在同一个着色器里交叉淡化，只在视频出新帧时重画。

</details>

## 📜 版权

- **代码**：[MIT 协议](LICENSE)，欢迎学习、修改、二次开发。
- **角色与素材**：「小橘 / Juju」的名字、形象，以及 `assets/`、`docs/readme/` 里的全部图片、动画、宣传片和配乐，© 2026 JujuPet 保留所有权利，不在 MIT 范围内。Fork 代码做自己的作品时，请换成你自己的角色和素材。

内置字体与第三方组件的授权见 [THIRD_PARTY.md](docs/THIRD_PARTY.md)。

<div align="center">
<br>
<sub>🍊 用心做的小橘，希望她能陪你度过每一个工作日 🍊</sub>
</div>
