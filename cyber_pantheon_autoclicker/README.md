# 🖱️ Cyber Pantheon Auto Clicker (Chrome Extension MV3)

> Single-tab isolated Chrome Manifest V3 Auto Clicker, Custom Mouse/Keyboard/Dummy Macro Builder, and Mouse + Keyboard (`Down`/`Up`) Recorder with Loop Playback — powered by a pixel-art Gemini Q-Chibi icon and 100% local zero-tracking execution.

---

## 🚀 Quick Load in Chrome (Zero Build Required!)

You can load the extension directly in Chrome without compiling anything:

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select:
   ```text
   cyber_pantheon_autoclicker/extension/
   ```
4. Pin **Cyber Pantheon Auto Clicker** to your toolbar and open any regular `http://` or `https://` webpage!

> **Chrome Web Store Submission:** Run `bash scripts/package.sh` to generate a clean, review-ready ZIP archive at `dist/cyber-pantheon-autoclicker-v1.0.0.zip`. See [`STORE_LISTING.md`](STORE_LISTING.md) and [`PRIVACY.md`](PRIVACY.md) for copy-paste Store listing copy, permission justifications, and 1280×800 screenshots in [`store_assets/`](store_assets/).

---

## ✨ Features

### 1. Auto Clicker & Custom Macro List Builder
- **Click Interval**: `Fixed` or `Random` (`min` to `max`) with instant `s` / `ms` unit toggle.
- **Click Options**: `Left` / `Middle` / `Right` button; `Single` / `Double` click.
- **Repeat**: `Until stopped` or exact `Times` count, plus optional `Cycle gap (ms)` for macro lists.
- **Three Modes**:
  - **Mouse**: Clicks at your live cursor position.
  - **Fixed point**: Enter `X`/`Y` coordinates or click **Pick on page** for a visual crosshair coordinate picker (tracks picked domain).
  - **List (Custom Macro Builder)**: Create, reorder, duplicate, and save multiple named macro presets combining:
    - **Mouse steps**: `Cursor` or `X/Y` (with inline `Pick`), `Left`/`Middle`/`Right`, `Click`/`Double`/`Down`/`Up`, plus step delay (`ms`).
    - **Keyboard steps**: Live key capture (supports modifiers like `Ctrl+Y`), `Press (↓+↑)` / `Key Down` / `Key Up`, plus step delay (`ms`).
    - **Dummy steps**: Pure wait intervals (`ms`), e.g. `Mouse 100ms → Dummy 100ms → Keyboard Y 100ms`.
- **Visual Click Effects & Draggable Floating Stop HUD**: Shadow DOM-isolated ripple VFX, key badges, and always-accessible Stop pill.

### 2. Record & Playback (with Keyboard `Down`/`Up` & Loop Support)
- **Full Action Recording**: Toggleable capture for mouse `Moves`, `Clicks`, `Scroll`, and `Keyboard ↓/↑` (records `keydown` Pressed Down and `keyup` Pressed Up separately with exact timestamps to preserve long key holds).
- **Speed & Loop Playback**: Replay at `0.5×` / `1×` / `2×` / `4×` with **`Once`**, **`Times (N×)`**, or **`Until stopped (∞)`** plus configurable **Loop gap (`ms`)**.
- **Local Library**: Rename, replay, or delete saved recordings stored locally in `chrome.storage.local`.

### 3. Strict Single-Tab Isolation, Custom Hotkeys & Failure Alerts
- **Strict Single-Tab Isolation**: Locks execution strictly to the originating `targetTabId` using synthetic DOM events — **never steals window or tab focus**, so you can switch tabs or type in another Chrome window without interruption.
- **Settings Panel (`Settings` tab / ⚙ gear)**:
  - Bind custom in-page **Start/Stop** (default `F6`) and **Record** (default `F7`) hotkeys — single keys (`F6`, `F8`) or combos (`Alt+Q`, `Ctrl+Shift+X`).
  - Automatic **"Disable single-key hotkeys while typing"** safety guard for `<input>`, `<textarea>`, and `contentEditable`.
  - Direct shortcut to Chrome's global shortcuts (`chrome://extensions/shortcuts`, default `Alt+Shift+1` & `Alt+Shift+2`).
- **Health Monitor & Failure Alerts**: Immediately notifies you via **Chrome desktop notification**, **red `!` icon badge**, **Popup alert card**, and **on-page error toast** if you try to run on a protected page (`chrome://`, Web Store, PDF), have an empty macro or out-of-bounds coordinates, or close/navigate the running target tab.

---

## 📸 Store Previews

| Auto Clicker & Macro List | Record & Loop Playback | Settings & Isolation |
| :---: | :---: | :---: |
| ![Auto Clicker Macro](store_assets/screenshot-1-autoclicker-macro.png) | ![Record & Loop](store_assets/screenshot-2-record-loop.png) | ![Settings & Isolation](store_assets/screenshot-3-settings-isolation.png) |

---

## 🧪 Testing & Packaging

```bash
cd cyber_pantheon_autoclicker

# 1. Unit tests (Node.js built-in test runner, zero deps)
npm run test:unit

# 2. Real Chrome Extension E2E tests (Playwright Chromium)
npm run test:e2e

# 3. Run full suite
npm test

# 4. Build clean Chrome Web Store .zip package
npm run package
```

---

## 🔒 Minimal Permissions & Privacy
`extension/manifest.json` declares **only 4 minimal permissions**:
- `activeTab`
- `scripting`
- `storage`
- `notifications`

No `<all_urls>`, no remote scripts, no tracking. See [`PRIVACY.md`](PRIVACY.md).
