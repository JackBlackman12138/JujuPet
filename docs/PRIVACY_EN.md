# Privacy

Juju is a desktop pet that runs locally. We (the developer) **run no servers and collect none of your data**.

## Data stored on your computer

Location: Settings › Open data folder.

| File | Contents |
|---|---|
| `config.json` | Your settings. API keys are encrypted with the OS keychain (Windows DPAPI / macOS Keychain) |
| `memory.json` | Recent conversation, her "memory summary" of you, reminders (memory can be turned off or cleared in Settings) |
| `raising.json` | Pet progress: level, coins, inventory, achievements |
| `logs/main.log` | Error log, with no chat content and no keys |

Deleting that folder removes everything.

## Keyboard and mouse

To react when you type or click, the app listens to global input events but **only records the event type**, such as "a key was pressed", "backspace", "Ctrl+S" or "mouse click". It **never records which key or what you typed**. Events are not stored or sent anywhere.

On macOS this requires the Accessibility permission. Chat works without it; she just won't react to typing.

## Data sent to third parties

Only after you configure an AI service:

- **Your chosen AI provider** (Kimi / GLM / DeepSeek / Qwen / custom) receives your messages, recent turns, the memory summary, the current time, the city and weather you set, and coarse activity info (e.g. "keeping you company for 30 min", "typing").
- **Tavily** (only if you enable it with your own key) receives search queries.
- **Steam** (Steam build only) receives achievement unlocks.

Each provider's own privacy policy applies to the data it receives.
