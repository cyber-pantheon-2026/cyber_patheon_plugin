# Cyber Pantheon Office — Pixel Office Simulation (`v2.5.0`)

> A universal, cross-platform 2D pixel-art virtual office extension for **Antigravity IDE** & **VS Code**.
> Watch your AI conversations & subagents type, think, and idle in real time with **Q-chibi pixel sprites**, **2-layer token telemetry modals**, **direct Jump-to-Chat**, **editable room subtitles & descriptions**, **swappable room themes & decor**, **press-and-hold workspace switching**, **EN / 繁中 / 日本語** UI, and **interactive Demo Mode** — built in pure TypeScript with **zero Python** and **zero native addons**.

---

## Preview

### Live Pixel Office Floorplan & Real-Time Agent Animations
![Cyber Pantheon Office Floorplan](https://raw.githubusercontent.com/cyber-pantheon-2026/cyber_patheon_plugin/main/cyber_pantheon_office/assets/previews/preview-floorplan.png)

### 2-Layer Zero-Flash Telemetry Modals (Department → Subagent Analytics + Jump-to-Chat)
| Layer 1 — Department Modal (`Open Chat ↗` + Clickable Subagents) | Layer 2 — Stacked Subagent Detail Modal (Independent Token Charts) |
| :---: | :---: |
| ![Layer 1 Department Modal](https://raw.githubusercontent.com/cyber-pantheon-2026/cyber_patheon_plugin/main/cyber_pantheon_office/assets/previews/preview-modal.png) | ![Layer 2 Subagent Analytics Modal](https://raw.githubusercontent.com/cyber-pantheon-2026/cyber_patheon_plugin/main/cyber_pantheon_office/assets/previews/preview-subagent-modal.png) |

### Press-and-Hold Workspace Switcher & Swappable Room Themes
| Press-and-Hold Workspace Dropdown | Room Themes & Decor (`Cozy Wood` / `Cyber Violet` / `Midnight Neon`) |
| :---: | :---: |
| ![Workspace Dropdown](https://raw.githubusercontent.com/cyber-pantheon-2026/cyber_patheon_plugin/main/cyber_pantheon_office/assets/previews/preview-workspace-dropdown.png) | ![Room Themes](https://raw.githubusercontent.com/cyber-pantheon-2026/cyber_patheon_plugin/main/cyber_pantheon_office/assets/previews/preview-themes.png) |

---

## Key Features

- **Real Model Character Mapping & Gemini Hair Variants**: Every desk reflects the agent's real model (`Claude` / `Opus` / `Sonnet` / `Haiku` → Claude-chan, `GPT` / `o1` / `o3` / `o4` / `Codex` → Dragon-chan, `Gemini` → Hajimi with distinct pixel hair palettes for **Neon**, **Carbon**, **Helium**, and **Hydrogen**) plus compact desk model badges & tooltips.
- **Dynamic N-Row Office & Cozy Afternoon-Nap Idle Animation**: Rooms dynamically resize to 1, 2, 3+ rows (3 seats/row) to show 100% of active & current-batch subagents with a collapsible `+N HISTORY` toggle for large archives — and idle agents peacefully nap at their desks with floating pixel `zZz` bubbles until they wake up to work!
- **Universal Cross-Platform Telemetry (Linux, macOS, Windows)**: Reads local Antigravity `conversation_summaries.db` and `brain/` directly in TypeScript using Node 22.5+ built-in `node:sqlite` (WAL-native fast-path) with automatic pure-WASM `sql.js` fallback — no Python runtime and no native binary builds required.
- **Automatic Workspace & Conversation Discovery**: Automatically discovers active conversations and child subagents across all your workspaces, highlighting your currently open VS Code workspace folder as primary and auto-inferring sensible subtitles, zones, accents, and descriptions.
- **Real Local Token Analytics**: Parses real `input_tokens`, `output_tokens`, `cache_read_tokens`, turn counts, and active model names from local `transcript.jsonl` files with `(mtime, size)` caching and accurate `RUNNING ↔ IDLE` reconciliation.
- **Direct Jump-to-Chat**: Clicking **Open Chat ↗** discovers live Antigravity IDE conversation commands, dispatches IDE URIs when available, or opens a formatted live Markdown transcript tab directly in your editor (with one-click `conversation://` URI copy).
- **Editable Room Subtitles & Descriptions**: Click **✎ Edit** inside any room modal to customize its subtitle and description — persisted across reloads in VS Code `globalState`.
- **Interactive Demo Mode**: Brand-new users without an Antigravity database immediately experience a lively 4-room Demo Office with animated sprites, modals, charts, and theme controls; live telemetry activates automatically as soon as Antigravity creates its database.
- **Sidebar & Full-Screen Editor Tab**: Open from the **Cyber Pantheon Office** Activity Bar icon or run `Cyber Pantheon Office: Open Cyber Pantheon Office in Editor Tab` from the Command Palette.

---

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `cyberPantheonOffice.antigravityDataDir` | `""` (auto-detect `~/.gemini/antigravity`) | Optional custom path to the Antigravity data directory containing `conversation_summaries.db` and `brain/`. |

---

## Commands

- **Cyber Pantheon Office: Open Cyber Pantheon Office in Editor Tab** (`cyber-pantheon-office.openInTab`)
- **Cyber Pantheon Office: Refresh Telemetry** (`cyber-pantheon-office.refresh`)

---

## License

MIT License © 2026 [Cyber Pantheon / ZhuElly](https://github.com/cyber-pantheon-2026/cyber_patheon_plugin)
