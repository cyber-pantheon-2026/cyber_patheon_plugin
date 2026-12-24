# 🏢 Cyber Pantheon Office — Pixel Office Simulation

> A live 2D pixel-art virtual office MCP App plugin for **Google Antigravity** (Side Pane & Full-Page Sidebar).
> Watch your AI departments & subagents type, think, and idle in real time with **Q-chibi pixel sprites**, **zero-token live refresh**, **real local token telemetry**, **swappable room themes & decor**, **press-and-hold workspace switching**, and full **English / 繁體中文 / 日本語** UI!
>
> 🔗 **GitHub Monorepo**: https://github.com/cyber-pantheon-2026/cyber_patheon_pet (under `cyber_pantheon_office/`)

---

## 📸 Preview

### Pixel Office Floorplan & Real-Time Agent Animations
<p align="center">
  <img src="assets/previews/preview-floorplan.png" alt="Cyber Pantheon Office Floorplan" width="820" />
</p>

### Animated Bottom-Sheet Telemetry Modal (Zero-Flash Smooth Lerp)
<p align="center">
  <img src="assets/previews/preview-modal.png" alt="Cyber Pantheon Office Telemetry Modal" width="820" />
</p>

### Composable Press-and-Hold Workspace Dropdown & Room Theme Showcase
| Press-and-Hold Workspace Switcher | Swappable Themes & Decor (`Cozy Wood` / `Cyber Violet` / `Midnight Neon`) |
| :---: | :---: |
| <img src="assets/previews/preview-workspace-dropdown.png" alt="Press-and-Hold Workspace Dropdown" width="420" /> | <img src="assets/previews/preview-themes.png" alt="Room Themes and Decor Customization" width="420" /> |

---

## 📦 Quick Installation

### Prerequisites
- **Node.js** 18+ (for bundling the self-contained UI)
- **uv** (`https://docs.astral.sh/uv/`) + Python 3.11+ (for the local MCP App server)

### One-Command Build & Install
```bash
git clone https://github.com/cyber-pantheon-2026/cyber_patheon_pet.git cyber_pantheon_plugin
cd cyber_pantheon_plugin
bash cyber_pantheon_office/install.sh
```

This builds the self-contained single-file MCP App bundle (`dist/app.html`, zero external CDN), syncs the isolated Python `uv` environment, and installs the plugin into:
```text
~/.gemini/config/plugins/cyber-pantheon-office/
```

Reload Antigravity (or refresh MCP servers) and click **Cyber Pantheon Office** in the Sidebar / Side Pane, or ask:
> *"Open Cyber Pantheon Office"*

---

## ✨ Key Features

### 1. 🕹️ Live Pixel-Art Office Floorplan
- **Crisp Integer-Scaled Pixel Rendering**: `image-rendering: pixelated` rooms (`224×144` base grid) with animated Q-chibi **Gemini**, **ChatGPT**, and **Claude** sprites, glowing monitors, typing sparkles, status bubbles (`WORKING` / `THINKING` / `IDLE`), and `+N` overflow plaques.
- **Zero-Token Live Refresh (`OFF` / `5S` / `10S` / `REFRESH`)**: Polls the app-only `refresh_office_state` MCP tool directly — zero AI model tokens burned.
- **Accurate Real-Time `RUNNING ↔ IDLE` Detection**: Reads Antigravity's `ConversationService` or read-only `conversation_summaries.db` plus live local `transcript.jsonl` / `steps/` write activity probes, cleanly avoiding sticky-running states on finished/unread conversations.

### 2. 📊 Zero-Flash Bottom-Sheet Modal & Real Token Telemetry
- **In-Place DOM Patching + Smooth Lerp**: Auto-refresh never flashes, jumps, or re-triggers open animations — numeric KPI counters smoothly lerp via `requestAnimationFrame` and chart bars glide seamlessly via CSS transitions.
- **100% Real Local Telemetry**: Parses real `input_tokens`, `output_tokens`, `cache_read_tokens`, and turn counts directly from local `transcript.jsonl` files (displays `—` when absent; never fabricates numbers).
- **Pixel Charts**: Seat States unit chart, 24-hour stacked-block activity histogram, √-scale Org Subagents bars, and √-scale Token Breakdown bars.

### 3. 🎨 Per-Room Themes & Toggleable Decor
- **3 Pixel Themes**: `Cozy Wood`, `Cyber Violet`, and `Midnight Neon`.
- **5 Toggleable Decor Layers**: `Plants`, `Coffee Bar`, `Cat Tree`, `Neon Sign`, and `Bookshelves` — persisted per room in `localStorage`.

### 4. 🗂️ Press-and-Hold Workspace Dropdown & Tri-Lingual i18n
- **Press-and-Hold Workspace Switcher**: Press down on the Workspace button to open, drag while holding to highlight any detected workspace (`VideoIdea`, `desktop_pet`, `worldmap`, or `All Workspaces`), and release to switch (releasing outside cancels cleanly). Composes freely with the adjacent `ALL` / `ACTIVE` toggle.
- **English-First Tri-Lingual UI**: Defaults to **English (`EN`)** with one-click switching to **Traditional Chinese (`繁中`)** and **Japanese (`日本語`)** in the top bar.

---

## 🧪 Development & Testing

```bash
# Run backend unit tests
uv run --frozen --directory cyber_pantheon_office/server pytest -q

# Rebuild UI bundle only
cd cyber_pantheon_office/ui && npm run build
```

---

## 📜 License
MIT License © [cyber-pantheon-2026](https://github.com/cyber-pantheon-2026/cyber_patheon_pet)
