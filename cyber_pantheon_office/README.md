# 🏢 Cyber Pantheon Office — Pixel Office Simulation (`v2.5.0`)

> A live 2D pixel-art virtual office available as BOTH a **Universal Cross-Platform Open VSX Extension (`.vsix`, zero Python)** for **Antigravity IDE & VS Code** AND a native **Google Antigravity MCP App** (Side Pane & Full-Page Sidebar).
> Watch any AI workspace's departments & subagents type, think, and idle in real time with **Q-chibi pixel sprites**, **zero-token self-healing live refresh**, **auto-inferred & user-editable department subtitles/descriptions**, **2-layer Department & Subagent token analytics modals**, **direct Jump-to-Chat**, **interactive Demo Mode**, **swappable room themes & decor**, **press-and-hold workspace switching**, and full **English / 繁體中文 / 日本語** UI!
>
> 🔗 **GitHub Monorepo**: https://github.com/cyber-pantheon-2026/cyber_patheon_plugin (under `cyber_pantheon_office/`)

---

## 📸 Preview (`v2.3.0`)

### 8-Department Pixel Office Floorplan & Real-Time Agent Animations
<p align="center">
  <img src="assets/previews/preview-floorplan.png" alt="Cyber Pantheon Office v2.3.0 Floorplan" width="820" />
</p>

### 2-Layer Zero-Flash Telemetry Modals (Department → Subagent Analytics + Jump-to-Chat)
| Layer 1 — Department Modal (`Open Chat ↗` + Clickable Subagents) | Layer 2 — Stacked Subagent Detail Modal (Independent Token Charts) |
| :---: | :---: |
| <img src="assets/previews/preview-modal.png" alt="Layer 1 Department Modal" width="420" /> | <img src="assets/previews/preview-subagent-modal.png" alt="Layer 2 Subagent Analytics Modal" width="420" /> |

### Composable Press-and-Hold Workspace Dropdown & Room Theme Showcase
| Press-and-Hold Workspace Switcher | Swappable Themes & Decor (`Cozy Wood` / `Cyber Violet` / `Midnight Neon`) |
| :---: | :---: |
| <img src="assets/previews/preview-workspace-dropdown.png" alt="Press-and-Hold Workspace Dropdown" width="420" /> | <img src="assets/previews/preview-themes.png" alt="Room Themes and Decor Customization" width="420" /> |

---

## 📦 Quick Installation

### Option A: Open VSX / VS Code Universal Extension (`.vsix`, Zero Python — Linux / macOS / Windows)
Install **`cyber-pantheon-2026.cyber-pantheon-office`** from [Open VSX](https://open-vsx.org/extension/cyber-pantheon-2026/cyber-pantheon-office) or install `cyber-pantheon-office-2.5.0.vsix` from [GitHub Releases](https://github.com/cyber-pantheon-2026/cyber_patheon_plugin/releases/tag/office-v2.5.0):
- Works out of the box with **zero Python / `uv` dependencies** (pure TypeScript + `node:sqlite` / `sql.js` WASM).
- Automatically discovers any local Antigravity workspaces, conversations, and subagents — or launches an interactive **Demo Mode** if no local Antigravity database exists yet.

### Option B: Google Antigravity MCP App Plugin (From Source)
```bash
git clone https://github.com/cyber-pantheon-2026/cyber_patheon_plugin.git
cd cyber_patheon_plugin
bash cyber_pantheon_office/install.sh
```

### Option C: Google Antigravity MCP App Bundle (`.zip`)
Download `cyber-pantheon-office-v2.5.0.zip` from [GitHub Releases](https://github.com/cyber-pantheon-2026/cyber_patheon_plugin/releases/tag/office-v2.5.0), unzip into `~/.gemini/config/plugins/cyber-pantheon-office/`, and sync the isolated server environment:
```bash
unzip cyber-pantheon-office-v2.5.0.zip -d ~/.gemini/config/plugins/cyber-pantheon-office
uv sync --frozen --no-dev --project ~/.gemini/config/plugins/cyber-pantheon-office/server
```

Reload Antigravity (or refresh MCP servers) and click **Cyber Pantheon Office** in the Sidebar / Side Pane, or ask:
> *"Open Cyber Pantheon Office"*

---

## ✨ Key Features

### 1. 🕹️ Live 8-Department Pixel-Art Office Floorplan
- **8 Canonical Cyber Pantheon Departments**: `Orchestrator`, `Video Dev`, `Web Dev`, `Game Dev`, `Game Artist`, `Tech Support`, `Chat Handler`, and `Plugin Dev` (plus automatic external workspace detection).
- **Crisp Integer-Scaled Pixel Rendering**: `image-rendering: pixelated` rooms (`224×144` base grid) with animated Q-chibi **Gemini**, **ChatGPT**, and **Claude** sprites, glowing monitors, typing sparkles, status bubbles (`WORKING` / `THINKING` / `IDLE`), and `+N` overflow plaques.
- **Self-Healing Zero-Token Live Refresh (`OFF` / `5S` / `10S` / `REFRESH`)**: 3-tier automatic fallback (`refresh_office_state` dual-payload tool → `ui://cyber-pantheon-office/state.json` resource → `open_office`), watchdog timer, fast backoff recovery, and `visibilitychange` / `window.focus` immediate catch-up — zero AI model tokens burned.
- **Sub-15ms Cached `RUNNING ↔ IDLE` Reconciliation**: `mtime+size`-cached local `transcript.jsonl` tail & dormant swarm checks ensure finished conversations cleanly return to `IDLE` (`ACTIVE 0`) while active turns report `WORKING` in ~13 ms (warm SQLite).
- **Dynamic SSOT Version Badge**: Top bar displays the live version (`v2.3.0`) directly from `plugin.json`.

### 2. 📊 2-Layer Zero-Flash Telemetry Modals & Jump-to-Chat
- **Layer 1 — Department Modal**: Header **Open Chat ↗** button (`conversation://<id>` with automatic clipboard fallback), live pixel room preview, department KPIs, 4 pixel charts, and clickable subagent rows with token badges.
- **Layer 2 — Stacked Subagent Detail Modal**: Click any subagent to open a smooth stacked modal above Layer 1 (`← Back`, `Close ✕`, `Escape` closes Layer 2 only) featuring an **Open Subagent Chat ↗** button, animated pixel avatar, 4 smoothly Lerped KPIs, **Subagent Token Breakdown**, and **Department Token Share** comparison chart.
- **In-Place DOM Patching + Smooth Lerp**: 5s auto-refresh never flashes, jumps, or re-triggers open animations — numeric counters smoothly lerp via `requestAnimationFrame` and bars glide via CSS transitions.
- **100% Real Local Telemetry**: Parses real `input_tokens`, `output_tokens`, `cache_read_tokens`, and turn counts directly from local `transcript.jsonl` files (displays `—` when absent; never fabricates numbers).

### 3. 🎨 Per-Room Themes & Toggleable Decor
- **3 Pixel Themes**: `Cozy Wood`, `Cyber Violet`, and `Midnight Neon`.
- **5 Toggleable Decor Layers**: `Plants`, `Coffee Bar`, `Cat Tree`, `Neon Sign`, and `Bookshelves` — persisted per room in `localStorage`.

### 4. 🗂️ Press-and-Hold Workspace Dropdown & Tri-Lingual i18n
- **Press-and-Hold Workspace Switcher**: Press down on the Workspace button to open, drag while holding to highlight any detected workspace, and release to switch (releasing outside cancels cleanly). Composes freely with the adjacent `ALL` / `ACTIVE` toggle.
- **English-First Tri-Lingual UI**: Defaults to **English (`EN`)** with one-click switching to **Traditional Chinese (`繁中`)** and **Japanese (`日本語`)** in the top bar.

---

## 🧪 Development & Validation

```bash
# Run backend unit tests
uv run --frozen --directory cyber_pantheon_office/server pytest -q

# Rebuild UI single-file bundle & typecheck
cd cyber_pantheon_office/ui && npm run build && npx tsc --noEmit --target es2022 --module esnext --moduleResolution bundler --strict src/app.ts src/i18n.ts

# Strict Antigravity plugin manifest & tool-name validation
agy plugin validate --strict cyber_pantheon_office
```

---

## 📜 License
MIT License © [cyber-pantheon-2026](https://github.com/cyber-pantheon-2026/cyber_patheon_plugin)
