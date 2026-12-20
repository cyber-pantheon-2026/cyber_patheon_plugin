# Privacy Policy — Cyber Pantheon Auto Clicker

**Effective Date:** December 20, 2026  
**Developer:** Cyber Pantheon (`cyber-pantheon-2026`)  
**Repository:** https://github.com/cyber-pantheon-2026/cyber_patheon_plugin

## 1. Zero Data Collection & 100% Local Execution
**Cyber Pantheon Auto Clicker** runs **100% locally inside your browser**. We do **not** collect, transmit, store remotely, sell, or share any personal data, browsing history, keystrokes, mouse coordinates, recordings, or analytics.

- **No remote servers or external APIs:** The extension makes zero network requests.
- **No remote code:** All JavaScript, CSS, HTML, and image assets are bundled directly inside the extension package.
- **No tracking or telemetry:** There are no analytics SDKs, cookies, or third-party trackers.

## 2. Local Storage Only (`chrome.storage.local`)
All user preferences (click intervals, theme choice, custom hotkeys, Macro List presets, saved mouse/keyboard recordings, and the latest local error alert) are stored exclusively on your own device via Chrome's `chrome.storage.local` API. You can delete individual recordings, reset all settings in the Settings tab, or uninstall the extension at any time to permanently erase all stored data.

## 3. Strict Single-Tab Isolation & Minimal Permissions
- The extension only injects its local content script into the specific tab you explicitly activate (via clicking the toolbar icon or pressing your shortcut), using Chrome's `activeTab` and `scripting` permissions.
- It never requests broad `<all_urls>` or `host_permissions` access to tabs you have not activated.
- Recorded keyboard and mouse events are captured **only while you explicitly start recording** on the active tab, and are saved strictly in local browser storage for your own replay.

## 4. Contact
For questions or privacy inquiries, please open an issue on our GitHub repository:  
https://github.com/cyber-pantheon-2026/cyber_patheon_plugin/issues
