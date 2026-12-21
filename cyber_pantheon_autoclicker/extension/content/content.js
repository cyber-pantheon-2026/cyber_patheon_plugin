(() => {
  if (window.__CYBER_PANTHEON_AUTOCLICKER_LOADED__) return;
  window.__CYBER_PANTHEON_AUTOCLICKER_LOADED__ = true;

  const STORAGE_SETTINGS_KEY = 'cpac_settings_v1';

  // =========================================================================
  // Internal Engine State (Strictly Scoped to This Single Tab)
  // =========================================================================
  let mode = 'idle'; // 'idle' | 'running' | 'recording' | 'playing' | 'picking'
  let runToken = 0;
  let activeSleepTimers = new Set();
  let heartbeatInterval = null;

  let hasPointerPos = false;
  let lastMouseX = Math.round(window.innerWidth / 2);
  let lastMouseY = Math.round(window.innerHeight / 2);

  // Track held keys & mouse buttons so Stop/Loop-end never leaves stuck inputs
  const heldKeys = new Map();
  const heldButtons = new Map();

  // Cached user settings for instant in-page custom hotkey execution
  let cachedSettings = null;

  // Recording state
  let recordStartTs = 0;
  let recordedEvents = [];
  let recordOptions = { mouseMove: true, mouseClick: true, wheel: true, keyboard: true };
  let lastMoveRecordTs = 0;
  let recClickCount = 0;
  let recKeyCount = 0;
  let recTimerInterval = null;

  // Picking state
  let pickContext = null;

  // Current status detail for Popup sync
  let statusDetail = '';
  let activeRecordingId = null;
  let loopProgressText = '';

  // Track user's live pointer position passively
  const trackPointer = (e) => {
    if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
      lastMouseX = Math.round(e.clientX);
      lastMouseY = Math.round(e.clientY);
      hasPointerPos = true;
    }
  };
  window.addEventListener('pointermove', trackPointer, { capture: true, passive: true });
  window.addEventListener('mousemove', trackPointer, { capture: true, passive: true });

  // =========================================================================
  // Live Settings Sync for Custom In-Page Hotkeys
  // =========================================================================
  async function loadCachedSettings() {
    try {
      const data = await chrome.storage.local.get(STORAGE_SETTINGS_KEY);
      cachedSettings = data[STORAGE_SETTINGS_KEY] || null;
    } catch {
      cachedSettings = null;
    }
  }
  loadCachedSettings();

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STORAGE_SETTINGS_KEY]) {
        cachedSettings = changes[STORAGE_SETTINGS_KEY].newValue || null;
      }
    });
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function matchesCustomHotkey(e, hk) {
    if (!hk || (!hk.code && !hk.key)) return false;
    if (Boolean(e.ctrlKey) !== Boolean(hk.ctrl)) return false;
    if (Boolean(e.altKey) !== Boolean(hk.alt)) return false;
    if (Boolean(e.shiftKey) !== Boolean(hk.shift)) return false;
    if (Boolean(e.metaKey) !== Boolean(hk.meta)) return false;
    if (hk.code && e.code === hk.code) return true;
    if (hk.key && e.key && e.key.toLowerCase() === hk.key.toLowerCase()) return true;
    return false;
  }

  function isSingleKey(hk) {
    return Boolean(hk) && !hk.ctrl && !hk.alt && !hk.meta;
  }

  // Listen for user's custom in-page hotkeys (e.g., F6, F8, Alt+Q)
  // NOTE: While already running/playing/recording, pressing the hotkey ALWAYS STOPS
  // immediately (never blocked by hidden game <input> focus!).
  window.addEventListener(
    'keydown',
    async (e) => {
      if (!e.isTrusted || e.repeat) return;
      if (mode === 'picking') return;

      if (!cachedSettings) await loadCachedSettings();
      const s = cachedSettings;
      if (!s || !s.customHotkeys) return;

      const disableSingleWhileTyping = s.disableSingleKeyWhileTyping !== false;
      const typing = isEditableTarget(e.target) || isEditableTarget(document.activeElement);

      const hkClicker = s.customHotkeys.toggleClicker;
      const hkRecord = s.customHotkeys.toggleRecording;

      if (hkClicker && matchesCustomHotkey(e, hkClicker)) {
        const isActive = mode === 'running' || mode === 'playing';
        // Only guard against accidental START while typing; NEVER block STOP!
        if (!isActive && typing && disableSingleWhileTyping && isSingleKey(hkClicker)) return;
        e.preventDefault();
        e.stopPropagation();
        if (isActive) {
          stopAll(false);
        } else {
          const res = await startClicker(s);
          if (res && !res.ok && res.failure) {
            notifyRuntimeFailure(res.failure);
          }
        }
        return;
      }

      if (hkRecord && matchesCustomHotkey(e, hkRecord)) {
        const isRec = mode === 'recording';
        if (!isRec && typing && disableSingleWhileTyping && isSingleKey(hkRecord)) return;
        e.preventDefault();
        e.stopPropagation();
        if (isRec) {
          stopRecording(true);
        } else {
          startRecording(s.recordOptions || {});
        }
      }
    },
    true
  );

  // =========================================================================
  // Shadow DOM Overlay Host (Topmost Orange Crosshair + Emerald Ripple VFX, Picker, HUD)
  // =========================================================================
  let hostEl = null;
  let shadowRoot = null;
  let vfxLayer = null;
  let hudEl = null;
  let pickerOverlay = null;
  let virtualCursorEl = null;
  let toastEl = null;
  let toastTimer = null;

  function ensureOverlay() {
    if (hostEl && document.documentElement.contains(hostEl)) {
      // Keep host as last child of <html> so it stays above dynamically added game overlays
      if (document.documentElement.lastElementChild !== hostEl) {
        document.documentElement.appendChild(hostEl);
      }
      return;
    }

    hostEl = document.createElement('div');
    hostEl.id = 'cp-autoclicker-root';
    hostEl.style.cssText =
      'position:fixed !important;inset:0 !important;width:100vw !important;height:100vh !important;pointer-events:none !important;z-index:2147483647 !important;contain:layout style;';
    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif; }
      .vfx-layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }

      /* Original-style Click VFX: Topmost Orange Crosshair + Expanding Emerald Green Ripple */
      .cp-click-vfx {
        position: fixed;
        width: 64px;
        height: 64px;
        transform: translate(-50%, -50%);
        pointer-events: none;
        will-change: opacity, transform;
      }
      .cp-click-halo {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 58px;
        height: 58px;
        border-radius: 999px;
        transform: translate(-50%, -50%);
        background: radial-gradient(circle, rgba(245, 158, 11, 0.22) 0%, rgba(245, 158, 11, 0.14) 56%, rgba(245, 158, 11, 0) 76%);
        animation: cpCrosshairFade 520ms ease-out forwards;
        pointer-events: none;
      }
      .cp-click-crosshair {
        position: absolute;
        inset: 0;
        width: 64px;
        height: 64px;
        filter: drop-shadow(0 0 3px rgba(245, 158, 11, 0.55));
        animation: cpCrosshairFade 520ms ease-out forwards;
        pointer-events: none;
      }
      .cp-click-ripple {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 22px;
        height: 22px;
        border-radius: 999px;
        border: 3.2px solid #22c55e;
        box-shadow: 0 0 10px rgba(34, 197, 94, 0.6), inset 0 0 6px rgba(52, 211, 153, 0.35);
        transform: translate(-50%, -50%) scale(0.35);
        opacity: 0.96;
        animation: cpGreenRipple 460ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        pointer-events: none;
      }
      @keyframes cpCrosshairFade {
        0% { opacity: 0.98; transform: translate(-50%, -50%) scale(0.95); }
        55% { opacity: 0.95; transform: translate(-50%, -50%) scale(1); }
        100% { opacity: 0; transform: translate(-50%, -50%) scale(1.03); }
      }
      .cp-click-crosshair {
        animation-name: cpCrosshairSvgFade;
      }
      @keyframes cpCrosshairSvgFade {
        0% { opacity: 0.98; transform: scale(0.95); }
        55% { opacity: 0.95; transform: scale(1); }
        100% { opacity: 0; transform: scale(1.03); }
      }
      @keyframes cpGreenRipple {
        0% { transform: translate(-50%, -50%) scale(0.35); opacity: 0.98; }
        65% { opacity: 0.85; }
        100% { transform: translate(-50%, -50%) scale(2.15); opacity: 0; }
      }

      .virtual-cursor {
        position: fixed;
        width: 14px;
        height: 14px;
        border-radius: 999px;
        background: rgba(245, 158, 11, 0.88);
        border: 2px solid #ffffff;
        box-shadow: 0 0 12px rgba(245, 158, 11, 0.9);
        transform: translate(-50%, -50%);
        pointer-events: none;
        display: none;
      }
      .hud {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translateX(-50%);
        display: none;
        align-items: center;
        gap: 10px;
        padding: 7px 10px 7px 13px;
        border-radius: 999px;
        background: rgba(12, 16, 26, 0.92);
        border: 1px solid rgba(99, 132, 255, 0.38);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        color: #f1f5f9;
        font-size: 12.5px;
        font-weight: 500;
        pointer-events: auto;
        backdrop-filter: blur(8px);
        user-select: none;
        cursor: grab;
      }
      .hud.visible { display: inline-flex; }
      .hud:active { cursor: grabbing; }
      .hud-dot {
        width: 9px;
        height: 9px;
        border-radius: 999px;
        background: #2b6bff;
        box-shadow: 0 0 8px #2b6bff;
        flex-shrink: 0;
      }
      .hud-dot.recording {
        background: #ef4444;
        box-shadow: 0 0 10px #ef4444;
        animation: cpPulse 1s ease-in-out infinite;
      }
      .hud-dot.playing {
        background: #10b981;
        box-shadow: 0 0 10px #10b981;
      }
      @keyframes cpPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.45; transform: scale(0.8); }
      }
      .hud-label { white-space: nowrap; color: #e2e8f0; }
      .hud-stop {
        border: none;
        border-radius: 999px;
        padding: 4px 11px;
        font-size: 12px;
        font-weight: 700;
        color: #ffffff;
        background: #ef4444;
        cursor: pointer;
      }
      .hud-stop:hover { background: #dc2626; }
      .picker-overlay {
        position: fixed;
        inset: 0;
        display: none;
        pointer-events: auto;
        cursor: crosshair;
        background: rgba(11, 14, 20, 0.14);
      }
      .picker-overlay.visible { display: block; }
      .picker-banner {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        padding: 8px 16px;
        border-radius: 999px;
        background: rgba(12, 16, 26, 0.94);
        border: 1px solid rgba(245, 158, 11, 0.75);
        color: #f8fafc;
        font-size: 13px;
        font-weight: 600;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
        pointer-events: none;
      }
      .picker-line-x, .picker-line-y {
        position: fixed;
        pointer-events: none;
        background: rgba(245, 158, 11, 0.72);
      }
      .picker-line-x { height: 1px; left: 0; right: 0; }
      .picker-line-y { width: 1px; top: 0; bottom: 0; }
      .picker-coords {
        position: fixed;
        padding: 3px 8px;
        border-radius: 6px;
        background: rgba(12, 16, 26, 0.92);
        border: 1px solid rgba(245, 158, 11, 0.7);
        color: #fde68a;
        font-size: 11.5px;
        font-weight: 700;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        pointer-events: none;
      }
      .toast {
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        padding: 9px 15px;
        border-radius: 10px;
        background: rgba(12, 16, 26, 0.95);
        border: 1px solid rgba(16, 185, 129, 0.65);
        color: #ecfdf5;
        font-size: 12.5px;
        font-weight: 600;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        display: none;
        pointer-events: none;
        max-width: 90vw;
      }
      .toast.error {
        border-color: rgba(239, 68, 68, 0.85);
        background: rgba(35, 11, 15, 0.96);
        color: #fecaca;
      }
      .toast.visible { display: block; }
    `;
    shadowRoot.appendChild(style);

    vfxLayer = document.createElement('div');
    vfxLayer.className = 'vfx-layer';
    shadowRoot.appendChild(vfxLayer);

    virtualCursorEl = document.createElement('div');
    virtualCursorEl.className = 'virtual-cursor';
    shadowRoot.appendChild(virtualCursorEl);

    hudEl = document.createElement('div');
    hudEl.className = 'hud';
    hudEl.innerHTML = `
      <span class="hud-dot"></span>
      <span class="hud-label">Running</span>
      <button type="button" class="hud-stop">Stop</button>
    `;
    shadowRoot.appendChild(hudEl);

    // Drag support for floating HUD
    let dragging = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    hudEl.addEventListener('mousedown', (e) => {
      if (e.target && e.target.classList?.contains('hud-stop')) return;
      dragging = true;
      const rect = hudEl.getBoundingClientRect();
      dragOffsetX = e.clientX - rect.left;
      dragOffsetY = e.clientY - rect.top;
      hudEl.style.transform = 'none';
      hudEl.style.left = `${rect.left}px`;
      hudEl.style.top = `${rect.top}px`;
      e.preventDefault();
    });
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!dragging) return;
        const x = Math.max(8, Math.min(window.innerWidth - 120, e.clientX - dragOffsetX));
        const y = Math.max(8, Math.min(window.innerHeight - 48, e.clientY - dragOffsetY));
        hudEl.style.left = `${x}px`;
        hudEl.style.top = `${y}px`;
      },
      { passive: true }
    );
    window.addEventListener('mouseup', () => { dragging = false; }, { passive: true });

    const stopBtn = hudEl.querySelector('.hud-stop');
    let lastHudStopTs = 0;
    const handleHudStop = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const now = performance.now();
      if (now - lastHudStopTs < 150) return;
      lastHudStopTs = now;
      if (mode === 'recording') {
        stopRecording(true);
      } else {
        stopAll(false);
      }
    };
    stopBtn.addEventListener('mousedown', handleHudStop, true);
    stopBtn.addEventListener('click', handleHudStop, true);

    pickerOverlay = document.createElement('div');
    pickerOverlay.className = 'picker-overlay';
    pickerOverlay.innerHTML = `
      <div class="picker-banner">Click anywhere to pick coordinates · Press ESC to cancel</div>
      <div class="picker-line-x"></div>
      <div class="picker-line-y"></div>
      <div class="picker-coords">X: 0, Y: 0</div>
    `;
    shadowRoot.appendChild(pickerOverlay);

    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    shadowRoot.appendChild(toastEl);

    document.documentElement.appendChild(hostEl);
  }

  function isOwnUiEvent(e) {
    if (!hostEl) return false;
    if (e.target === hostEl) return true;
    if (typeof e.composedPath === 'function') {
      return e.composedPath().includes(hostEl);
    }
    return false;
  }

  function showToast(text, durationMs = 2200, isError = false) {
    ensureOverlay();
    toastEl.textContent = text;
    toastEl.className = `toast visible ${isError ? 'error' : ''}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl?.classList.remove('visible');
    }, durationMs);
  }

  function updateHud(visible, text = '', hudMode = 'running') {
    ensureOverlay();
    if (!visible) {
      hudEl.classList.remove('visible');
      return;
    }
    const dot = hudEl.querySelector('.hud-dot');
    const label = hudEl.querySelector('.hud-label');
    dot.className = `hud-dot ${hudMode}`;
    label.textContent = text;
    hudEl.classList.add('visible');
  }

  /**
   * Renders the topmost Orange Crosshair Reticle + Expanding Emerald Green Ripple
   * directly at (x, y) inside our pointer-events:none Shadow DOM overlay.
   */
  function showClickEffect(x, y) {
    ensureOverlay();
    const wrap = document.createElement('div');
    wrap.className = 'cp-click-vfx';
    wrap.style.left = `${Math.round(x)}px`;
    wrap.style.top = `${Math.round(y)}px`;
    wrap.innerHTML = `
      <div class="cp-click-halo"></div>
      <div class="cp-click-ripple"></div>
      <svg class="cp-click-crosshair" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
        <circle cx="32" cy="32" r="21" fill="none" stroke="#ff9900" stroke-width="2.7" />
        <line x1="32" y1="3" x2="32" y2="61" stroke="#ff9900" stroke-width="2.7" stroke-linecap="butt" />
        <line x1="3" y1="32" x2="61" y2="32" stroke="#ff9900" stroke-width="2.7" stroke-linecap="butt" />
      </svg>
    `;
    vfxLayer.appendChild(wrap);
    setTimeout(() => wrap.remove(), 560);
  }

  function setVirtualCursor(visible, x = 0, y = 0) {
    ensureOverlay();
    if (!visible) {
      virtualCursorEl.style.display = 'none';
      return;
    }
    virtualCursorEl.style.display = 'block';
    virtualCursorEl.style.left = `${x}px`;
    virtualCursorEl.style.top = `${y}px`;
  }

  // =========================================================================
  // Helpers: State Sync, Heartbeat & Drift-Compensated Sleep
  // =========================================================================
  function getStateSnapshot() {
    return {
      mode,
      detail: statusDetail,
      recordingId: activeRecordingId,
      loopProgress: loopProgressText
    };
  }

  function startHeartbeat() {
    stopHeartbeat();
    heartbeatInterval = setInterval(() => {
      if (mode === 'idle') {
        stopHeartbeat();
        return;
      }
      chrome.runtime.sendMessage({ type: 'CPAC_HEARTBEAT', mode }).catch(() => {});
    }, 2000);
  }

  function stopHeartbeat() {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
  }

  function reportState(newMode, detail = '', recordingId = null, loopProgress = '') {
    mode = newMode;
    statusDetail = detail;
    activeRecordingId = recordingId;
    loopProgressText = loopProgress;
    if (mode === 'running' || mode === 'playing' || mode === 'recording') {
      startHeartbeat();
    } else {
      stopHeartbeat();
    }
    try {
      chrome.runtime
        .sendMessage({
          type: 'CPAC_STATE_UPDATE',
          mode,
          detail,
          recordingId,
          loopProgress
        })
        .catch(() => {});
    } catch {
      // Context invalidated
    }
  }

  function notifyRuntimeFailure(failure) {
    stopAll(true);
    if (cachedSettings?.showErrorToast !== false) {
      showToast(`⚠ ${failure.title}: ${failure.message}`, 4200, true);
    }
    try {
      chrome.runtime.sendMessage({ type: 'CPAC_RUNTIME_FAILURE', failure }).catch(() => {});
    } catch {
      // ignore
    }
  }

  function cancellableSleep(ms, token) {
    const wait = Math.max(0, Math.round(Number(ms) || 0));
    if (wait === 0) return Promise.resolve(token === runToken);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        activeSleepTimers.delete(entry);
        resolve(token === runToken);
      }, wait);
      const entry = {
        timer,
        cancel: () => {
          clearTimeout(timer);
          resolve(false);
        }
      };
      activeSleepTimers.add(entry);
    });
  }

  function cancelAllSleeps() {
    for (const entry of activeSleepTimers) {
      entry.cancel();
    }
    activeSleepTimers.clear();
  }

  function computeIntervalMs(settings) {
    if (settings.intervalMode === 'fixed') {
      return Math.max(10, Math.round(Number(settings.fixedIntervalMs) || 100));
    }
    const min = Math.max(10, Math.round(Number(settings.randomMinMs) || 100));
    const max = Math.max(min, Math.round(Number(settings.randomMaxMs) || 500));
    if (min === max) return min;
    return Math.round(min + Math.random() * (max - min));
  }

  // =========================================================================
  // Pre-Flight Validation Inside Target Viewport
  // =========================================================================
  function validateBeforeStart(settings) {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;

    if (settings.positionMode === 'fixed') {
      const x = Number(settings.fixedPoint?.x);
      const y = Number(settings.fixedPoint?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= vw || y >= vh) {
        return {
          code: 'COORDS_OUT_OF_BOUNDS',
          title: 'Coordinates out of bounds / 座標超出視窗',
          message: `Fixed point (${x}, ${y}) is outside viewport (${vw}×${vh}).`,
          hint: 'Click "Pick on page" to choose a valid point inside the visible page.'
        };
      }
    }

    if (settings.positionMode === 'list') {
      const preset =
        (settings.macroPresets || []).find((p) => p.id === settings.activePresetId) ||
        (settings.macroPresets || [])[0];
      const steps = preset && Array.isArray(preset.steps) ? preset.steps : [];
      if (steps.length === 0) {
        return {
          code: 'EMPTY_MACRO',
          title: 'Macro List is empty / 巨集步驟為空',
          message: 'Add at least one Mouse, Keyboard, or Dummy step before starting.',
          hint: 'Use + Mouse, + Keyboard, + Dummy, or load the Example macro.'
        };
      }
      for (let i = 0; i < steps.length; i += 1) {
        const s = steps[i];
        if (s.type === 'keyboard' && !s.key && !s.code) {
          return {
            code: 'INVALID_KEY',
            title: `Invalid key at step #${i + 1} / 第 #${i + 1} 步按鍵無效`,
            message: 'A Keyboard step has no key bound.',
            hint: 'Click the key capture button on that step and press a key.'
          };
        }
        if (s.type === 'mouse' && s.target === 'fixed') {
          const x = Number(s.x);
          const y = Number(s.y);
          if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= vw || y >= vh) {
            return {
              code: 'COORDS_OUT_OF_BOUNDS',
              title: `Step #${i + 1} out of bounds / 第 #${i + 1} 步座標越界`,
              message: `Mouse step #${i + 1} (${x}, ${y}) is outside viewport (${vw}×${vh}).`,
              hint: 'Use the inline Pick button on that step to re-select coordinates.'
            };
          }
        }
      }
    }

    return null;
  }

  // =========================================================================
  // Isolated Synthetic Input Engine (Zero Window/Tab Focus Stealing)
  // =========================================================================
  function buttonNameToCode(button) {
    if (button === 'middle' || button === 1) return 1;
    if (button === 'right' || button === 2) return 2;
    return 0;
  }

  function buttonCodeToName(code) {
    if (code === 1) return 'middle';
    if (code === 2) return 'right';
    return 'left';
  }

  function buttonCodeToMask(code) {
    if (code === 1) return 4;
    if (code === 2) return 2;
    return 1;
  }

  function getTargetElementAt(x, y) {
    const cx = Math.max(0, Math.min(window.innerWidth - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(window.innerHeight - 1, Math.round(y)));
    if (hostEl) {
      const prevDisplay = hostEl.style.display;
      hostEl.style.display = 'none';
      const el = document.elementFromPoint(cx, cy) || document.body || document.documentElement;
      hostEl.style.display = prevDisplay;
      return el;
    }
    return document.elementFromPoint(cx, cy) || document.body || document.documentElement;
  }

  function makePointerOrMouseEvent(EventCtor, type, x, y, btnCode, buttonsMask, detail = 1) {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      button: btnCode,
      buttons: buttonsMask,
      detail
    };
    if (EventCtor === PointerEvent) {
      init.pointerId = 1;
      init.pointerType = 'mouse';
      init.isPrimary = true;
    }
    return new EventCtor(type, init);
  }

  function dispatchMouseDown(x, y, button = 'left', showEffects = true, detail = 1) {
    const btnCode = buttonNameToCode(button);
    const mask = buttonCodeToMask(btnCode);
    const el = getTargetElementAt(x, y);
    if (!el) return null;

    el.dispatchEvent(makePointerOrMouseEvent(PointerEvent, 'pointerdown', x, y, btnCode, mask, detail));
    el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'mousedown', x, y, btnCode, mask, detail));

    if (document.visibilityState === 'visible' && document.hasFocus() && typeof el.focus === 'function' && btnCode === 0) {
      try {
        el.focus({ preventScroll: true });
      } catch {
        // Ignore unfocusable elements
      }
    }

    heldButtons.set(btnCode, { x, y, button: buttonCodeToName(btnCode) });
    if (showEffects) showClickEffect(x, y);
    return el;
  }

  function dispatchMouseUp(x, y, button = 'left', showEffects = false, detail = 1, emitClick = false) {
    const btnCode = buttonNameToCode(button);
    const el = getTargetElementAt(x, y);
    heldButtons.delete(btnCode);
    if (!el) return null;

    el.dispatchEvent(makePointerOrMouseEvent(PointerEvent, 'pointerup', x, y, btnCode, 0, detail));
    el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'mouseup', x, y, btnCode, 0, detail));

    if (emitClick) {
      if (btnCode === 0) {
        const tag = (el.tagName || '').toUpperCase();
        const inputType = tag === 'INPUT' ? (el.type || '').toLowerCase() : '';
        if (tag === 'LABEL' || (tag === 'INPUT' && (inputType === 'checkbox' || inputType === 'radio'))) {
          el.click();
        } else {
          el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'click', x, y, 0, 0, detail));
        }
      } else if (btnCode === 1) {
        el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'auxclick', x, y, 1, 0, detail));
      } else if (btnCode === 2) {
        el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'auxclick', x, y, 2, 0, detail));
        el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'contextmenu', x, y, 2, 0, detail));
      }
    }

    if (showEffects && !emitClick) {
      showClickEffect(x, y);
    }
    return el;
  }

  function dispatchMouseAction(x, y, button = 'left', action = 'click', showEffects = true) {
    const btnCode = buttonNameToCode(button);
    const btnName = buttonCodeToName(btnCode);

    if (action === 'down') {
      return Boolean(dispatchMouseDown(x, y, btnName, showEffects, 1));
    }
    if (action === 'up') {
      return Boolean(dispatchMouseUp(x, y, btnName, showEffects, 1, false));
    }
    if (action === 'double') {
      const el1 = dispatchMouseDown(x, y, btnName, showEffects, 1);
      dispatchMouseUp(x, y, btnName, false, 1, true);
      dispatchMouseDown(x, y, btnName, showEffects, 2);
      const el = dispatchMouseUp(x, y, btnName, false, 2, true);
      if (el) {
        el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'dblclick', x, y, btnCode, 0, 2));
      }
      return Boolean(el1 || el);
    }

    const el = dispatchMouseDown(x, y, btnName, showEffects, 1);
    dispatchMouseUp(x, y, btnName, false, 1, true);
    return Boolean(el);
  }

  function dispatchMouseMove(x, y, showEffects = false) {
    lastMouseX = x;
    lastMouseY = y;
    hasPointerPos = true;
    const el = getTargetElementAt(x, y);
    if (el) {
      el.dispatchEvent(makePointerOrMouseEvent(PointerEvent, 'pointermove', x, y, 0, 0, 0));
      el.dispatchEvent(makePointerOrMouseEvent(MouseEvent, 'mousemove', x, y, 0, 0, 0));
    }
    if (showEffects) setVirtualCursor(true, x, y);
  }

  function dispatchWheel(x, y, deltaX = 0, deltaY = 0) {
    const el = getTargetElementAt(x, y);
    if (el) {
      el.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          composed: true,
          clientX: x,
          clientY: y,
          deltaX,
          deltaY
        })
      );
    }
    window.scrollBy({ left: deltaX, top: deltaY, behavior: 'auto' });
  }

  function createKeyEvent(type, spec) {
    const keyCode = Number(spec.keyCode) || 0;
    const ev = new KeyboardEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      key: spec.key || '',
      code: spec.code || '',
      repeat: Boolean(spec.repeat),
      ctrlKey: Boolean(spec.ctrlKey),
      altKey: Boolean(spec.altKey),
      shiftKey: Boolean(spec.shiftKey),
      metaKey: Boolean(spec.metaKey),
      keyCode,
      which: keyCode
    });
    if (ev.keyCode !== keyCode) {
      try {
        Object.defineProperty(ev, 'keyCode', { get: () => keyCode });
        Object.defineProperty(ev, 'which', { get: () => keyCode });
      } catch {
        // Ignore if engine locks property
      }
    }
    return ev;
  }

  function applyTextInputIfEditable(target, spec) {
    if (!target || spec.ctrlKey || spec.altKey || spec.metaKey) return;
    const tag = (target.tagName || '').toUpperCase();
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA';
    const isContentEditable = Boolean(target.isContentEditable);
    if (!isInput && !isContentEditable) return;

    const key = spec.key || '';
    if (isInput) {
      const start = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length;
      const end = typeof target.selectionEnd === 'number' ? target.selectionEnd : target.value.length;
      const val = target.value || '';

      if (key === 'Backspace') {
        if (start !== end) {
          target.value = val.slice(0, start) + val.slice(end);
          target.setSelectionRange?.(start, start);
        } else if (start > 0) {
          target.value = val.slice(0, start - 1) + val.slice(end);
          target.setSelectionRange?.(start - 1, start - 1);
        }
        target.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (key === 'Delete') {
        if (start !== end) {
          target.value = val.slice(0, start) + val.slice(end);
          target.setSelectionRange?.(start, start);
        } else if (start < val.length) {
          target.value = val.slice(0, start) + val.slice(start + 1);
          target.setSelectionRange?.(start, start);
        }
        target.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (key === 'Enter' && tag === 'TEXTAREA') {
        target.value = val.slice(0, start) + '\n' + val.slice(end);
        target.setSelectionRange?.(start + 1, start + 1);
        target.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (key.length === 1) {
        const ch = spec.shiftKey ? key.toUpperCase() : key;
        target.value = val.slice(0, start) + ch + val.slice(end);
        target.setSelectionRange?.(start + 1, start + 1);
        target.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      }
    } else if (isContentEditable && key.length === 1) {
      const ch = spec.shiftKey ? key.toUpperCase() : key;
      document.execCommand?.('insertText', false, ch);
    }
  }

  function getKeyboardTarget() {
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && active !== hostEl) {
      return active;
    }
    return document.body || document.documentElement || window;
  }

  // Note: No floating keyboard tooltip/badge rendered (clean game UI!)
  function dispatchKeyDown(spec) {
    const target = getKeyboardTarget();
    const downEv = createKeyEvent('keydown', spec);
    const notCanceled = target.dispatchEvent(downEv);
    if (notCanceled) {
      applyTextInputIfEditable(target, spec);
    }
    heldKeys.set(spec.code || spec.key, { ...spec, repeat: false });
  }

  function dispatchKeyUp(spec) {
    const target = getKeyboardTarget();
    const upEv = createKeyEvent('keyup', { ...spec, repeat: false });
    target.dispatchEvent(upEv);
    heldKeys.delete(spec.code || spec.key);
  }

  function releaseAllHeldInputs() {
    for (const [, spec] of heldKeys) {
      try {
        const target = getKeyboardTarget();
        target.dispatchEvent(createKeyEvent('keyup', { ...spec, repeat: false }));
      } catch {
        // ignore
      }
    }
    heldKeys.clear();

    for (const [btnCode, info] of heldButtons) {
      try {
        dispatchMouseUp(info.x, info.y, btnCode, false, 1, false);
      } catch {
        // ignore
      }
    }
    heldButtons.clear();
  }

  // =========================================================================
  // Mode 1: Auto Clicker & Macro List Runner (Drift-Compensated + Health-Checked)
  // =========================================================================
  async function startClicker(settings) {
    const failure = validateBeforeStart(settings);
    if (failure) {
      if (settings.showErrorToast !== false) {
        showToast(`⚠ ${failure.title}: ${failure.message}`, 3600, true);
      }
      return { ok: false, error: `${failure.title}: ${failure.message}`, failure };
    }

    stopAll(true);
    const token = ++runToken;
    const showEffects = settings.showEffects !== false;
    const repeatTimes = settings.repeatMode === 'times' ? Math.max(1, Number(settings.repeatTimes) || 1) : Infinity;

    if (settings.positionMode === 'list') {
      const preset =
        (settings.macroPresets || []).find((p) => p.id === settings.activePresetId) ||
        (settings.macroPresets || [])[0];
      const steps = preset.steps;

      reportState('running', `Macro: ${preset.name}`);
      const cycleDelayMs = Math.max(0, Math.round(Number(settings.macroCycleDelayMs) || 0));

      (async () => {
        let cycle = 0;
        let consecutiveErrors = 0;
        while (token === runToken && cycle < repeatTimes) {
          cycle += 1;
          const progress = Number.isFinite(repeatTimes) ? `${cycle}/${repeatTimes}` : `#${cycle}`;
          updateHud(true, `Macro "${preset.name}" · Cycle ${progress}`, 'running');
          reportState('running', `Macro: ${preset.name}`, null, progress);

          for (let i = 0; i < steps.length; i += 1) {
            if (token !== runToken) break;
            const step = steps[i];

            try {
              if (step.type === 'mouse') {
                const x = step.target === 'fixed' ? Number(step.x) || 0 : lastMouseX;
                const y = step.target === 'fixed' ? Number(step.y) || 0 : lastMouseY;
                const okDispatch = dispatchMouseAction(x, y, step.button || 'left', step.action || 'click', showEffects);
                if (!okDispatch) throw new Error(`No DOM element found at (${x}, ${y})`);
                consecutiveErrors = 0;
                if (step.delayMs > 0) {
                  const ok = await cancellableSleep(step.delayMs, token);
                  if (!ok) break;
                }
              } else if (step.type === 'keyboard') {
                const spec = {
                  key: step.key || 'y',
                  code: step.code || 'KeyY',
                  keyCode: Number(step.keyCode) || 0,
                  ctrlKey: Boolean(step.modifiers?.ctrl),
                  altKey: Boolean(step.modifiers?.alt),
                  shiftKey: Boolean(step.modifiers?.shift),
                  metaKey: Boolean(step.modifiers?.meta),
                  repeat: false
                };
                const act = step.action || 'press';
                if (act === 'down') {
                  dispatchKeyDown(spec);
                } else if (act === 'up') {
                  dispatchKeyUp(spec);
                } else {
                  dispatchKeyDown(spec);
                  const okHold = await cancellableSleep(30, token);
                  if (!okHold) break;
                  dispatchKeyUp(spec);
                }
                consecutiveErrors = 0;
                if (step.delayMs > 0) {
                  const ok = await cancellableSleep(step.delayMs, token);
                  if (!ok) break;
                }
              } else if (step.type === 'dummy') {
                const ok = await cancellableSleep(Math.max(10, Number(step.delayMs) || 100), token);
                if (!ok) break;
              }
            } catch (err) {
              consecutiveErrors += 1;
              if (consecutiveErrors >= 3) {
                notifyRuntimeFailure({
                  code: 'DISPATCH_FAILED',
                  title: 'Macro dispatch failed / 巨集派發連續失敗',
                  message: `Step #${i + 1} failed 3 times in a row: ${err?.message || 'Dispatch error'}`,
                  hint: 'Check that the target page and coordinates are still valid.'
                });
                return;
              }
            }
          }

          if (token !== runToken) break;
          if (cycle < repeatTimes && cycleDelayMs > 0) {
            const ok = await cancellableSleep(cycleDelayMs, token);
            if (!ok) break;
          }
        }

        if (token === runToken) {
          releaseAllHeldInputs();
          updateHud(false);
          reportState('idle');
        }
      })();

      return { ok: true, state: getStateSnapshot() };
    }

    // Standard Mouse or Fixed Point Clicker (timestamp drift-compensated)
    reportState('running', settings.positionMode === 'fixed' ? 'Fixed point' : 'Mouse cursor');

    (async () => {
      let count = 0;
      let consecutiveErrors = 0;
      let expectedNextTs = performance.now();

      while (token === runToken && count < repeatTimes) {
        count += 1;
        const progress = Number.isFinite(repeatTimes) ? `${count}/${repeatTimes}` : `${count} clicks`;
        updateHud(true, `Auto clicking · ${progress}`, 'running');
        reportState('running', settings.positionMode === 'fixed' ? 'Fixed point' : 'Mouse cursor', null, progress);

        try {
          const x = settings.positionMode === 'fixed' ? Number(settings.fixedPoint?.x) || 0 : lastMouseX;
          const y = settings.positionMode === 'fixed' ? Number(settings.fixedPoint?.y) || 0 : lastMouseY;
          const clickAction = settings.clickType === 'double' ? 'double' : 'click';
          const okDispatch = dispatchMouseAction(x, y, settings.clickButton || 'left', clickAction, showEffects);
          if (!okDispatch) throw new Error(`No target element at (${x}, ${y})`);
          consecutiveErrors = 0;
        } catch (err) {
          consecutiveErrors += 1;
          if (consecutiveErrors >= 3) {
            notifyRuntimeFailure({
              code: 'DISPATCH_FAILED',
              title: 'Click dispatch failed / 點擊連續失敗',
              message: `Auto clicker failed 3 times in a row: ${err?.message || 'Dispatch error'}`,
              hint: 'Re-pick coordinates or check if the page changed.'
            });
            return;
          }
        }

        if (count >= repeatTimes) break;
        const intervalMs = computeIntervalMs(settings);
        expectedNextTs += intervalMs;
        const now = performance.now();
        if (now - expectedNextTs > 2000) {
          expectedNextTs = now + intervalMs;
        }
        const sleepMs = Math.max(10, Math.round(expectedNextTs - now));
        const ok = await cancellableSleep(sleepMs, token);
        if (!ok) break;
      }

      if (token === runToken) {
        releaseAllHeldInputs();
        updateHud(false);
        reportState('idle');
      }
    })();

    return { ok: true, state: getStateSnapshot() };
  }

  // =========================================================================
  // Mode 2: On-Page Coordinate Picker
  // =========================================================================
  let pickerMoveHandler = null;
  let pickerClickHandler = null;
  let pickerKeyHandler = null;

  function stopPicker() {
    if (pickerOverlay) pickerOverlay.classList.remove('visible');
    if (pickerMoveHandler) window.removeEventListener('mousemove', pickerMoveHandler, true);
    if (pickerClickHandler) window.removeEventListener('mousedown', pickerClickHandler, true);
    if (pickerKeyHandler) window.removeEventListener('keydown', pickerKeyHandler, true);
    pickerMoveHandler = null;
    pickerClickHandler = null;
    pickerKeyHandler = null;
    pickContext = null;
  }

  function startPicker(context = {}) {
    stopAll(true);
    ensureOverlay();
    pickContext = context;
    reportState('picking', 'Pick coordinates');

    const lineX = pickerOverlay.querySelector('.picker-line-x');
    const lineY = pickerOverlay.querySelector('.picker-line-y');
    const coords = pickerOverlay.querySelector('.picker-coords');

    const updateCrosshair = (x, y) => {
      lineX.style.top = `${y}px`;
      lineY.style.left = `${x}px`;
      coords.textContent = `X: ${Math.round(x)}, Y: ${Math.round(y)}`;
      const cx = x + 14 + 110 > window.innerWidth ? x - 118 : x + 14;
      const cy = y + 14 + 32 > window.innerHeight ? y - 34 : y + 14;
      coords.style.left = `${cx}px`;
      coords.style.top = `${cy}px`;
    };

    updateCrosshair(lastMouseX, lastMouseY);
    pickerOverlay.classList.add('visible');

    pickerMoveHandler = (e) => updateCrosshair(e.clientX, e.clientY);

    pickerClickHandler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const x = Math.round(e.clientX);
      const y = Math.round(e.clientY);
      const domain = window.location.hostname || window.location.protocol.replace(':', '');
      const ctx = pickContext || {};
      stopPicker();
      showClickEffect(x, y);
      showToast(`Picked X: ${x}, Y: ${y} (${domain}) — Reopen extension to continue`, 2600);
      reportState('idle');
      chrome.runtime
        .sendMessage({
          type: 'CPAC_POINT_PICKED',
          payload: {
            x,
            y,
            domain,
            purpose: ctx.purpose || 'fixed_point',
            presetId: ctx.presetId || null,
            stepId: ctx.stepId || null
          }
        })
        .catch(() => {});
    };

    pickerKeyHandler = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        stopPicker();
        showToast('Coordinate picking cancelled', 1500);
        reportState('idle');
      }
    };

    window.addEventListener('mousemove', pickerMoveHandler, true);
    window.addEventListener('mousedown', pickerClickHandler, true);
    window.addEventListener('keydown', pickerKeyHandler, true);

    return { ok: true, state: getStateSnapshot() };
  }

  // =========================================================================
  // Mode 3: Mouse + Keyboard (Down/Up) Recorder
  // =========================================================================
  let recMouseMoveHandler = null;
  let recMouseDownHandler = null;
  let recMouseUpHandler = null;
  let recWheelHandler = null;
  let recKeyDownHandler = null;
  let recKeyUpHandler = null;

  function formatElapsed(ms) {
    const totalSec = Math.max(0, ms / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
    return `${mins}:${secs}`;
  }

  function updateRecordHud() {
    const elapsed = formatElapsed(performance.now() - recordStartTs);
    updateHud(true, `REC ${elapsed} · ${recClickCount} clicks · ${recKeyCount} keys`, 'recording');
  }

  function detachRecorderListeners() {
    if (recMouseMoveHandler) window.removeEventListener('mousemove', recMouseMoveHandler, true);
    if (recMouseDownHandler) window.removeEventListener('mousedown', recMouseDownHandler, true);
    if (recMouseUpHandler) window.removeEventListener('mouseup', recMouseUpHandler, true);
    if (recWheelHandler) window.removeEventListener('wheel', recWheelHandler, true);
    if (recKeyDownHandler) window.removeEventListener('keydown', recKeyDownHandler, true);
    if (recKeyUpHandler) window.removeEventListener('keyup', recKeyUpHandler, true);
    recMouseMoveHandler = null;
    recMouseDownHandler = null;
    recMouseUpHandler = null;
    recWheelHandler = null;
    recKeyDownHandler = null;
    recKeyUpHandler = null;
    if (recTimerInterval) {
      clearInterval(recTimerInterval);
      recTimerInterval = null;
    }
  }

  function isRecorderShortcutEvent(e) {
    if (e.altKey && e.shiftKey && (e.code === 'Digit2' || e.key === '2' || e.key === '@')) return true;
    if (cachedSettings?.customHotkeys?.toggleRecording && matchesCustomHotkey(e, cachedSettings.customHotkeys.toggleRecording)) {
      return true;
    }
    return false;
  }

  function startRecording(options = {}) {
    stopAll(true);
    ensureOverlay();
    recordOptions = {
      mouseMove: options.mouseMove !== false,
      mouseClick: options.mouseClick !== false,
      wheel: options.wheel !== false,
      keyboard: options.keyboard !== false
    };
    recordStartTs = performance.now();
    lastMoveRecordTs = 0;
    recordedEvents = [];
    recClickCount = 0;
    recKeyCount = 0;

    reportState('recording', 'Recording actions');
    updateRecordHud();

    recTimerInterval = setInterval(updateRecordHud, 120);

    recMouseMoveHandler = (e) => {
      if (!recordOptions.mouseMove || isOwnUiEvent(e)) return;
      const now = performance.now();
      if (now - lastMoveRecordTs < 25) return;
      lastMoveRecordTs = now;
      recordedEvents.push({
        type: 'mousemove',
        t: Math.round(now - recordStartTs),
        x: Math.round(e.clientX),
        y: Math.round(e.clientY)
      });
    };

    recMouseDownHandler = (e) => {
      if (!recordOptions.mouseClick || isOwnUiEvent(e)) return;
      recClickCount += 1;
      recordedEvents.push({
        type: 'mousedown',
        t: Math.round(performance.now() - recordStartTs),
        x: Math.round(e.clientX),
        y: Math.round(e.clientY),
        button: e.button
      });
      updateRecordHud();
    };

    recMouseUpHandler = (e) => {
      if (!recordOptions.mouseClick || isOwnUiEvent(e)) return;
      recordedEvents.push({
        type: 'mouseup',
        t: Math.round(performance.now() - recordStartTs),
        x: Math.round(e.clientX),
        y: Math.round(e.clientY),
        button: e.button
      });
    };

    recWheelHandler = (e) => {
      if (!recordOptions.wheel || isOwnUiEvent(e)) return;
      recordedEvents.push({
        type: 'wheel',
        t: Math.round(performance.now() - recordStartTs),
        x: Math.round(e.clientX),
        y: Math.round(e.clientY),
        deltaX: Math.round(e.deltaX),
        deltaY: Math.round(e.deltaY)
      });
    };

    recKeyDownHandler = (e) => {
      if (!recordOptions.keyboard || isRecorderShortcutEvent(e)) return;
      if (!e.repeat) recKeyCount += 1;
      recordedEvents.push({
        type: 'keydown',
        t: Math.round(performance.now() - recordStartTs),
        key: e.key,
        code: e.code,
        keyCode: e.keyCode || e.which || 0,
        repeat: Boolean(e.repeat),
        ctrlKey: Boolean(e.ctrlKey),
        altKey: Boolean(e.altKey),
        shiftKey: Boolean(e.shiftKey),
        metaKey: Boolean(e.metaKey)
      });
      updateRecordHud();
    };

    recKeyUpHandler = (e) => {
      if (!recordOptions.keyboard || isRecorderShortcutEvent(e)) return;
      recordedEvents.push({
        type: 'keyup',
        t: Math.round(performance.now() - recordStartTs),
        key: e.key,
        code: e.code,
        keyCode: e.keyCode || e.which || 0,
        repeat: false,
        ctrlKey: Boolean(e.ctrlKey),
        altKey: Boolean(e.altKey),
        shiftKey: Boolean(e.shiftKey),
        metaKey: Boolean(e.metaKey)
      });
    };

    window.addEventListener('mousemove', recMouseMoveHandler, true);
    window.addEventListener('mousedown', recMouseDownHandler, true);
    window.addEventListener('mouseup', recMouseUpHandler, true);
    window.addEventListener('wheel', recWheelHandler, { capture: true, passive: true });
    window.addEventListener('keydown', recKeyDownHandler, true);
    window.addEventListener('keyup', recKeyUpHandler, true);

    return { ok: true, state: getStateSnapshot() };
  }

  function stopRecording(save = true) {
    if (mode !== 'recording') return { ok: true, saved: false, state: getStateSnapshot() };
    detachRecorderListeners();
    updateHud(false);

    const events = recordedEvents.slice();
    recordedEvents = [];
    const domain = window.location.hostname || window.location.protocol.replace(':', '');
    reportState('idle');

    if (save && events.length > 0) {
      const baseT = events[0].t || 0;
      const normalized = events.map((ev) => ({ ...ev, t: Math.max(0, ev.t - baseT) }));
      showToast(`Saved recording (${normalized.length} events)`, 2000);
      chrome.runtime
        .sendMessage({
          type: 'CPAC_RECORDING_COMPLETE',
          payload: { domain, events: normalized }
        })
        .catch(() => {});
      return { ok: true, saved: true, count: normalized.length, state: getStateSnapshot() };
    }

    if (save) {
      showToast('No actions recorded', 1600);
    }
    return { ok: true, saved: false, count: 0, state: getStateSnapshot() };
  }

  // =========================================================================
  // Mode 4: Playback Engine with Speed & Loop Support
  // =========================================================================
  async function startPlayback(payload) {
    const recording = payload?.recording;
    if (!recording || !Array.isArray(recording.events) || recording.events.length === 0) {
      const failure = {
        code: 'EMPTY_RECORDING',
        title: 'Empty recording / 錄製內容為空',
        message: 'This recording has no playable events.',
        hint: 'Record at least one mouse or keyboard action first.'
      };
      return { ok: false, error: failure.message, failure };
    }

    stopAll(true);
    const token = ++runToken;
    const speed = Math.max(0.25, Number(payload.speed) || 1);
    const loopMode = payload.loopMode || 'once';
    const maxLoops =
      loopMode === 'infinite'
        ? Infinity
        : loopMode === 'times'
          ? Math.max(1, Number(payload.loopTimes) || 1)
          : 1;
    const loopDelayMs = Math.max(0, Math.round(Number(payload.loopDelayMs) || 0));
    const showEffects = payload.showEffects !== false;
    const events = recording.events;

    reportState('playing', recording.name, recording.id, maxLoops === 1 ? '1/1' : '1');

    (async () => {
      let loop = 0;
      while (token === runToken && loop < maxLoops) {
        loop += 1;
        const progress = Number.isFinite(maxLoops) ? `${loop}/${maxLoops}` : `#${loop}`;
        updateHud(true, `Playing "${recording.name}" · Loop ${progress} · ${speed}×`, 'playing');
        reportState('playing', recording.name, recording.id, progress);

        let prevT = 0;
        for (let i = 0; i < events.length; i += 1) {
          if (token !== runToken) break;
          const ev = events[i];
          const deltaMs = Math.max(0, ((Number(ev.t) || 0) - prevT) / speed);
          prevT = Number(ev.t) || prevT;

          if (deltaMs > 0) {
            const ok = await cancellableSleep(deltaMs, token);
            if (!ok) break;
          }
          if (token !== runToken) break;

          if (ev.type === 'mousemove') {
            dispatchMouseMove(ev.x, ev.y, showEffects);
          } else if (ev.type === 'mousedown') {
            dispatchMouseDown(ev.x, ev.y, ev.button, showEffects, 1);
          } else if (ev.type === 'mouseup') {
            dispatchMouseUp(ev.x, ev.y, ev.button, false, 1, true);
          } else if (ev.type === 'wheel') {
            dispatchWheel(ev.x, ev.y, ev.deltaX || 0, ev.deltaY || 0);
          } else if (ev.type === 'keydown') {
            dispatchKeyDown(ev);
          } else if (ev.type === 'keyup') {
            dispatchKeyUp(ev);
          }
        }

        releaseAllHeldInputs();

        if (token !== runToken) break;
        if (loop < maxLoops && loopDelayMs > 0) {
          const ok = await cancellableSleep(loopDelayMs, token);
          if (!ok) break;
        }
      }

      if (token === runToken) {
        setVirtualCursor(false);
        updateHud(false);
        reportState('idle');
      }
    })();

    return { ok: true, state: getStateSnapshot() };
  }

  // =========================================================================
  // Global Stop
  // =========================================================================
  function stopAll(silent = false) {
    runToken += 1;
    cancelAllSleeps();
    stopPicker();
    stopHeartbeat();
    if (mode === 'recording') {
      detachRecorderListeners();
      recordedEvents = [];
    }
    releaseAllHeldInputs();
    setVirtualCursor(false);
    updateHud(false);
    if (!silent) {
      reportState('idle');
    } else {
      mode = 'idle';
      statusDetail = '';
      activeRecordingId = null;
      loopProgressText = '';
    }
    return { ok: true, state: getStateSnapshot() };
  }

  // =========================================================================
  // Message Bridge (Includes Atomic Toggle Handlers — Content Script is Source of Truth!)
  // =========================================================================
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return false;

    if (msg.type === 'CPAC_PING') {
      sendResponse({ ok: true, state: getStateSnapshot() });
      return false;
    }
    if (msg.type === 'CPAC_TOGGLE_CLICKER') {
      if (mode === 'running' || mode === 'playing' || mode === 'picking') {
        sendResponse(stopAll(false));
        return false;
      }
      startClicker(msg.settings || {}).then(sendResponse);
      return true;
    }
    if (msg.type === 'CPAC_TOGGLE_RECORDING') {
      if (mode === 'recording') {
        sendResponse(stopRecording(true));
        return false;
      }
      sendResponse(startRecording(msg.options || {}));
      return false;
    }
    if (msg.type === 'CPAC_START_CLICKER') {
      startClicker(msg.settings || {}).then(sendResponse);
      return true;
    }
    if (msg.type === 'CPAC_START_PICKER') {
      sendResponse(startPicker(msg.context || {}));
      return false;
    }
    if (msg.type === 'CPAC_START_RECORDING') {
      sendResponse(startRecording(msg.options || {}));
      return false;
    }
    if (msg.type === 'CPAC_STOP_RECORDING') {
      sendResponse(stopRecording(msg.save !== false));
      return false;
    }
    if (msg.type === 'CPAC_START_PLAYBACK') {
      startPlayback(msg.payload || {}).then(sendResponse);
      return true;
    }
    if (msg.type === 'CPAC_STOP_ALL') {
      sendResponse(stopAll(false));
      return false;
    }
    if (msg.type === 'CPAC_SHOW_ERROR_TOAST') {
      showToast(`⚠ ${msg.title || 'Error'}: ${msg.message || ''}`, 4200, true);
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
