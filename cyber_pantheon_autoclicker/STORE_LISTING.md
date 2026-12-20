# Chrome Web Store Listing & Review Submission Guide

Ready-to-paste metadata, permission justifications, and asset paths for submitting **Cyber Pantheon Auto Clicker** to the **Chrome Web Store Developer Dashboard** (`+ New item`).

---

## 1. Upload Package & Store Assets

| Asset | File Path | Spec |
| :--- | :--- | :--- |
| **Extension ZIP Package** | `dist/cyber-pantheon-autoclicker-v1.0.0.zip` (run `bash scripts/package.sh`) | Clean Manifest V3 bundle (zero `node_modules` / tests) |
| **Store Icon (128×128)** | `store_assets/icon128.png` | 128×128 RGBA Pixel Gemini Q-Chibi Logo |
| **Screenshot 1 (1280×800)** | `store_assets/screenshot-1-autoclicker-macro.png` | Auto Clicker & Custom Macro List Builder |
| **Screenshot 2 (1280×800)** | `store_assets/screenshot-2-record-loop.png` | Record Mouse & Keyboard (↓/↑) + Loop Playback |
| **Screenshot 3 (1280×800)** | `store_assets/screenshot-3-settings-isolation.png` | Single-Tab Isolation, Custom Hotkeys & Failure Alerts |
| **Privacy Policy URL** | `https://github.com/cyber-pantheon-2026/cyber_patheon_plugin/blob/main/cyber_pantheon_autoclicker/PRIVACY.md` | 100% local, zero data collection |

---

## 2. Store Listing Copy

### Extension Name (English)
`Cyber Pantheon Auto Clicker`

### Extension Name (繁體中文)
`Cyber Pantheon 自動連點器 & 巨集錄製工具`

### Short Summary (≤ 132 chars)
- **EN (128 chars):** `Single-tab isolated auto clicker, Mouse/Keyboard/Dummy macro builder, and mouse + keyboard (Down/Up) recorder with loop replay.`
- **繁中 (62 字):** `單分頁嚴格隔離的自動連點器、滑鼠／鍵盤／等待巨集清單，以及支援按住放開時間戳與無限循環重播的動作錄製工具。`

### Detailed Description (English)
```text
Cyber Pantheon Auto Clicker is a fast, privacy-first Chrome Manifest V3 extension for precision auto clicking, custom multi-step macros, and full mouse + keyboard routine recording with loop playback.

★ AUTO CLICKER & CUSTOM MACRO LIST
• Fixed or Random click intervals (switchable between seconds and milliseconds)
• Left, Middle, or Right click with Single or Double click support
• Repeat Until Stopped or for an exact number of times
• Three flexible modes:
  1. Mouse: Clicks at your live cursor position
  2. Fixed Point: Enter X/Y coordinates or use the visual on-page crosshair "Pick on page" tool
  3. List (Macro Builder): Chain reusable presets of Mouse steps (Cursor or X/Y + inline Pick, Click / Double / Down / Up), Keyboard steps (Press / Key Down / Key Up with live key capture), and Dummy pure wait delays (e.g., Mouse 100ms -> Dummy 100ms -> Keyboard Y 100ms)

★ RECORD & PLAYBACK WITH KEYBOARD DOWN/UP & LOOPING
• Records mouse movements, clicks, scrolling, and keyboard keydown (Pressed Down) + keyup (Pressed Up) events with exact hold durations
• Replay at 0.5×, 1×, 2×, or 4× speed
• Built-in Loop playback: Once, Repeat N times, or Loop Until Stopped with customizable loop gap delay
• Rename and organize saved routines locally on your device

★ STRICT SINGLE-TAB ISOLATION, CUSTOM HOTKEYS & FAILURE ALERTS
• Strictly isolated to the target tab where you start execution—never steals window or tab focus and never interrupts typing in other tabs or Chrome windows
• Settings tab lets you bind custom in-page Start/Stop and Record hotkeys (single keys like F6/F8 or combos like Alt+Q), with an automatic "Disable single-key hotkeys while typing" guard plus Chrome global shortcuts (Alt+Shift+1 / Alt+Shift+2)
• Built-in Health Monitor & Failure Alerts: immediately alerts you via desktop notification, red "!" icon badge, popup banner, and on-page toast if a page is restricted, coordinates are out of bounds, or a running target tab is closed or navigated

★ 100% LOCAL & ZERO TRACKING
• Uses minimal permissions only (activeTab, scripting, storage, notifications) — no broad <all_urls> host access
• Zero external requests, zero analytics, and zero data leaves your browser
```

### Detailed Description (繁體中文)
```text
Cyber Pantheon Auto Clicker 是一款輕量、純本地執行的 Chrome Manifest V3 自動連點與巨集錄製擴充套件，專為網頁重複操作與遊戲掛機輔助打造。

★ 自動連點器 & 自訂 Macro 巨集清單
• 支援固定（Fixed）或隨機區間（Random）點擊間隔，秒／毫秒自由切換
• 支援左鍵／中鍵／右鍵、單擊／雙擊，以及無限循環或指定次數重複
• 三大位置／執行模式：
  1. Mouse：點擊滑鼠目前所在位置
  2. Fixed point：輸入 X/Y 座標或點擊「Pick on page」十字準星視覺選點
  3. List（自訂巨集步驟）：自由組合、排序並儲存多組巨集，支援 Mouse（游標或指定點＋行內取點、點擊／雙擊／按住／放開）、Keyboard（按一下／Key Down 按住／Key Up 放開）、Dummy（純等待毫秒數）

★ 滑鼠＋鍵盤（Down/Up）錄製與循環重播
• 完整記錄滑鼠移動、點擊、滾輪與鍵盤 keydown / keyup 獨立時間戳，精準還原長按操作
• 支援 0.5× / 1× / 2× / 4× 倍速與 Once / 指定 N 次 / 無限循環重播（含每輪間隔毫秒設定）

★ 嚴格單分頁隔離、自訂快捷鍵與失靈即時通知
• 嚴格鎖定啟動當下的目標分頁，絕不搶奪視窗焦點，切換到其他分頁或視窗打字完全不受影響
• 內建 Settings 設定面板，支援自訂啟動／停止與錄製快捷鍵（支援 F6/F8 單鍵或 Alt+Q 組合鍵），並內建打字時停用單鍵熱鍵防誤觸開關
• 失靈即時通知：遇到受保護頁面、空巨集、座標越界、目標分頁被關閉或重整中斷時，立即透過系統通知、圖示紅色「!」徽章與 Popup 警示卡明確告知原因與排除方式

★ 100% 本地運行・最小權限・零追蹤
• 僅宣告 activeTab、scripting、storage、notifications 四項最小必要權限，不申請 <all_urls>，零資料外傳
```

---

## 3. Chrome Web Store Privacy & Permission Justifications

### Single Purpose Description
> Automate repetitive mouse clicks, custom Mouse/Keyboard/Dummy macro sequences, and mouse/keyboard routine record-and-playback strictly inside the user's chosen active browser tab.

### Permission Justifications (Copy directly into the CWS Privacy tab)

1. **`activeTab`**
   > Used solely to access the specific tab that the user explicitly invokes the extension on (via clicking the extension popup or triggering a keyboard shortcut), allowing coordinate picking, auto-clicking, macro execution, and recording without requesting broad `<all_urls>` host permissions.

2. **`scripting`**
   > Used together with `activeTab` to inject the bundled local `content/content.js` script on demand into the user-activated tab to dispatch synthetic DOM mouse/keyboard events, render the Shadow DOM click effects and floating Stop HUD, and capture user-initiated recordings. No remote code is ever loaded or executed.

3. **`storage`**
   > Used to persist user settings (click interval, theme, custom in-page hotkeys, macro presets, alert toggles) and user-created action recordings locally via `chrome.storage.local`. All data remains strictly on the user's device.

4. **`notifications`**
   > Used exclusively to display local desktop alerts when an active auto-clicker, macro, or playback session fails or is unexpectedly interrupted (for example, if the user attempts to start on a protected `chrome://` page, enters out-of-bounds coordinates, or closes/navigates the running target tab). Can be toggled off at any time in the Settings tab.

### Remote Code Declaration
- **Are you using remote code?** → **No, I am not using Remote code.**

### Data Usage Certification
- **Do you collect or transmit any user data?** → **No** (All checkboxes unchecked; 100% local storage only).
