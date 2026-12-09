<div align="center">

<img src="docs/readme/banner.png" alt="Juju" width="100%">

<a href="README.md"><img src="https://img.shields.io/badge/简体中文-FFB3C7?style=for-the-badge" alt="简体中文"></a>
<a href="README.en.md"><img src="https://img.shields.io/badge/English-FF9F43?style=for-the-badge" alt="English"></a>

<img src="https://readme-typing-svg.demolab.com?font=ZCOOL+KuaiLe&size=28&duration=2600&pause=900&color=FF8A3D&center=true&vCenter=true&width=640&lines=Hi!+I'm+Juju+%F0%9F%8D%8A;An+AI+girl+who+lives+on+your+desktop;She+chats%2C+searches+the+web%2C+and+grows+with+you" alt="Hi! I'm Juju">

<p>
<img src="https://img.shields.io/badge/Electron-33-47848F?style=flat-square&logo=electron&logoColor=white">
<img src="https://img.shields.io/badge/Windows%20%7C%20macOS-supported-FF9F43?style=flat-square">
<img src="https://img.shields.io/badge/animations-45%20·%2060fps-FF7AA2?style=flat-square">
<img src="https://img.shields.io/badge/AI-Kimi%20·%20GLM%20·%20DeepSeek%20·%20Qwen-8C6EFF?style=flat-square">
<img src="https://img.shields.io/badge/i18n-中文%20·%20English-5AC8FA?style=flat-square">
<img src="https://img.shields.io/badge/code-MIT-7CC46A?style=flat-square">
</p>

<a href="docs/readme/juju_mad.mp4"><img src="docs/readme/mad.gif" alt="Juju MAD" width="80%"></a>

<sub>▲ Click to watch the full 30-second trailer (1080p / 60fps, original soundtrack)</sub>

</div>

---

## 🍊 Meet Juju

**Juju** (小橘, *Xiǎo Jú*, "little mandarin orange") is a chibi girl with a short honey-orange bob and a tiny orange hair clip. A little bit tsundere, a lot clingy.

She watches you type, reacts to your clicks and wanders along the bottom of your screen. When she's tired she sits on her little stool with a picture book; when it rains she opens an umbrella. Connect her to your favorite LLM and she'll chat with you, look up the weather and remind you to drink water.

<div align="center">
<img src="docs/readme/expressions.png" alt="Juju's expressions" width="100%">
<br><sub>▲ Some of her 45 animations, all at 60fps with silky transitions</sub>
</div>

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 💬 She talks
- Round cloud bubble while thinking, decorated bubble when answering
- **The AI picks her expression**: happy, smug, shocked, soul-leaving-body…
- Remembers your conversations and starts chats on her own
- Reminders in plain words: "remind me to drink water in 25 minutes"

</td>
<td width="50%" valign="top">

### 🌐 She's online
- Built-in web search with Kimi, GLM and Qwen
- Tavily search for DeepSeek and any other provider
- Checks your city's weather: umbrella in the rain, fan in the heat, scarf when it's cold

</td>
</tr>
<tr>
<td valign="top">

### ⌨️ She reacts
- Types along with you, and fires up when you type fast
- Covers her eyes when you mash Backspace, looks smug on Ctrl+S
- Head pats, pokes, drag-and-drop, and getting dizzy
- Break reminders, hourly chimes, and she hides during fullscreen apps

</td>
<td valign="top">

### 🥣 She grows
- Fullness · mood · energy · affection, levels and XP
- Daily check-in for orange coins, snacks from the shop
- 14 achievements (synced with Steam)
- A diary page showing what she remembers about you

</td>
</tr>
</table>

<div align="center">
<img src="docs/readme/screens.png" alt="Pet panel and chat bubble" width="100%">
</div>

## 🧠 Supported AI services

Presets included — just paste your key (all offer free sign-up):

| Service | Default model | Web search |
|:--|:--|:--|
| Kimi (Moonshot) | kimi-k2.6 | ✅ built-in |
| Zhipu GLM | glm-5.2 | ✅ built-in |
| Qwen | qwen-plus | ✅ built-in |
| DeepSeek | deepseek-flash | ➕ Tavily |
| Custom (any OpenAI-compatible API) | your choice | ➕ Tavily |

> Keys are encrypted with your OS keychain and never leave your computer. Keyboard reactions only count *that* a key was pressed — never *which* key. See the [privacy policy](docs/PRIVACY_EN.md).

## 🚀 Getting started

**Players**: download a release and run `JujuPet.exe` (macOS: double-click "首次打开-First Run" in the package first). Settings open on first launch — pick an AI service and paste your key.

**Developers**:

```bash
npm ci
npm start              # run
npm test               # unit tests
npm run smoke          # end-to-end test with a mock AI API + screenshots (headless Linux: xvfb-run -a)
npm run pack:win       # Windows build
npm run pack:mac       # macOS builds (arm64 + x64)
```

<details>
<summary><b>📁 Project layout</b></summary>

```
assets/        manifest.json (states, emotion mapping), states/*.mp4|png, icons
fonts/         Yozai / Xiaolai / ZCOOL KuaiLe / LXGW WenKai (SIL OFL 1.1)
locales/       zh-CN.json / en.json
src/main/      main process: windows, tray, chat, web search, pet system, reminders, weather, input hooks
src/renderer/  the pet (WebGL keying + state machine), settings, pet panel
src/shared/    emotion-tag parser shared by main and renderer
tools/         animation pipeline scripts
test/          unit tests
```

</details>

<details>
<summary><b>🎬 How the animations are made</b></summary>

1. From one character sheet, generate a first frame for every state, then a 4-second animation on green screen
2. `tools/smooth60.py`: remove duplicate frames, retime by motion, then motion-compensated interpolation to 60fps
3. `tools/seamless_loop.py`: seamless loops; `tools/fix_translucent.py`: clean up semi-transparent effects
4. `tools/cadence_check.py`: verify there are no stutter frames

At runtime she is keyed in real time with WebGL (with translucency unmixing); expression changes crossfade in a single shader, and the canvas only redraws when the video presents a new frame.

</details>

## 📜 Copyright

- **Code**: [MIT License](LICENSE) — feel free to learn from it, modify it and build on it.
- **Character & assets**: the name and likeness of "Juju / 小橘" and all images, animations, the trailer and its soundtrack in `assets/` and `docs/readme/` are © 2026 JujuPet, all rights reserved, and are not covered by the MIT License. If you fork the code, please use your own character and art.

Bundled fonts and third-party components: see [THIRD_PARTY.md](docs/THIRD_PARTY.md).

<div align="center">
<br>
<sub>🍊 Made with love — may Juju keep you company through every workday 🍊</sub>
</div>
