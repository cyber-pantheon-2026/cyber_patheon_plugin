# 🌟 Cyber Pantheon Plugins Monorepo

> Official plugins & extensions monorepo for **Cyber Pantheon** — built for **Google Antigravity** and **VS Code**.
>
> 🔗 **GitHub Repository**: https://github.com/cyber-pantheon-2026/cyber_patheon_plugin

---

## 📦 Plugins Catalog

| Plugin | Directory | Description | Quick Install |
| :--- | :--- | :--- | :--- |
| **🐱 Cyber Pantheon Pet** | [`cyber_pantheon_pet/`](cyber_pantheon_pet/) | Interactive AI anime desktop pet (Hajimi / Claude-chan / Dragon-chan), tri-lingual voice reader (EN / 繁中 / 日本語), global persona rules, and Cosmic theme for Antigravity IDE & VS Code. | `bash cyber_pantheon_pet/install.sh` |
| **🏢 Cyber Pantheon Office** | [`cyber_pantheon_office/`](cyber_pantheon_office/) | Live 2D pixel-art virtual office (`v2.5.0`) shipping as BOTH a **Universal Open VSX `.vsix` VS Code Extension** (zero Python, Linux/macOS/Windows, Demo Mode) and a **Google Antigravity MCP App** — featuring strict real-model character mapping (`Gemini` with Neon/Carbon/Helium/Hydrogen hair variants, `Claude`, `ChatGPT`), dynamic N-row auto-sizing rooms with collapsible history, cozy afternoon-nap `zZz` idle animations, 2-layer token analytics modals, direct Jump-to-Chat, editable room descriptions, and EN / 繁中 / 日本語 UI. | `.vsix` / `bash cyber_pantheon_office/install.sh` |
| **🖱️ Cyber Pantheon Auto Clicker** | [`cyber_pantheon_autoclicker/`](cyber_pantheon_autoclicker/) | Chrome Manifest V3 Extension (`v1.0.1`) — strict single-tab isolated auto clicker, custom Mouse/Keyboard (`Down`/`Up`/`Press`)/Dummy macro builder, Mouse + Keyboard (`Down`/`Up`) routine recorder with `0.5×–4×` loop playback, sleep-safe Start/Stop toggle, topmost orange crosshair + emerald ripple click VFX, custom in-page hotkeys with typing guard, Health Monitor failure alerts, and pixel-art Gemini Q-Chibi branding (100% local, minimal permissions). | Load unpacked `cyber_pantheon_autoclicker/extension/` |

---

## 📸 Highlights

### 🏢 Cyber Pantheon Office — Pixel Office Simulation
<p align="center">
  <img src="cyber_pantheon_office/assets/previews/preview-floorplan.png" alt="Cyber Pantheon Office Floorplan" width="760" />
</p>

### 🐱 Cyber Pantheon Pet — AI Anime Companion
| 🇺🇸 English — Hajimi | 🇹🇼 繁體中文 — Claude-chan | 🇯🇵 日本語 — Dragon-chan |
| :---: | :---: | :---: |
| <img src="cyber_pantheon_pet/media/previews/preview-en.png" alt="Pet English Preview" width="240" /> | <img src="cyber_pantheon_pet/media/previews/preview-zh.png" alt="Pet ZH-TW Preview" width="240" /> | <img src="cyber_pantheon_pet/media/previews/preview-ja.png" alt="Pet JA Preview" width="240" /> |

---

## 🗂️ Repository Structure

Each plugin lives in its own top-level directory following the `root/<plugin_name>/` convention:

```text
cyber_patheon_plugin/
├── cyber_pantheon_pet/         # AI anime desktop pet, voice reader & Cosmic theme (Antigravity / VS Code)
├── cyber_pantheon_office/      # Pixel Office Simulation v2.5.0 (Open VSX Universal .vsix + Antigravity MCP App)
├── cyber_pantheon_autoclicker/ # Chrome MV3 Auto Clicker, Macro Builder & Keyboard (Down/Up) Loop Recorder
└── README.md
```

### Quick Start
```bash
git clone https://github.com/cyber-pantheon-2026/cyber_patheon_plugin.git
cd cyber_patheon_plugin

# Install Cyber Pantheon Office (MCP App UI)
bash cyber_pantheon_office/install.sh

# Install Cyber Pantheon Pet (Extension + Global Persona Rules)
bash cyber_pantheon_pet/install.sh
```

---

## 🧩 Conventions for Adding Future Plugins

1. Create a dedicated directory `<plugin_name>/` at the repository root (e.g. `cyber_pantheon_<feature>/`).
2. Keep each plugin self-contained with its own `plugin.json`, `install.sh`, English-first `README.md`, preview screenshots, tests, and build tooling.
3. Never commit `node_modules/`, `.venv/`, `__pycache__/`, auto-generated build artifacts, or secrets.
4. Register the new plugin in the **Plugins Catalog** table above.

---

## 📜 License
MIT License © [cyber-pantheon-2026](https://github.com/cyber-pantheon-2026/cyber_patheon_plugin)
