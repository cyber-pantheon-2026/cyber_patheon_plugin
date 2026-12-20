/**
 * Shared schema, defaults, sanitization, hotkey matching, URL classification,
 * and scheduling helpers for Cyber Pantheon Auto Clicker (MV3 Extension).
 * Pure ES module — safe in Popup, Service Worker, and Node.js unit tests.
 */

export const STORAGE_KEYS = {
  SETTINGS: 'cpac_settings_v1',
  RECORDINGS: 'cpac_recordings_v1',
  LAST_ALERT: 'cpac_last_alert_v1'
};

export const MIN_INTERVAL_MS = 10;
export const MAX_INTERVAL_MS = 3_600_000;
export const MIN_STEP_DELAY_MS = 0;
export const MAX_STEP_DELAY_MS = 3_600_000;
export const ALLOWED_SPEEDS = [0.5, 1, 2, 4];

/**
 * Generates a short collision-resistant ID without external deps.
 */
export function makeId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Clamp a numeric value into [min, max], returning fallback if NaN/non-finite.
 */
export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Infer legacy keyCode for broad compatibility with canvas/game listeners.
 */
export function inferKeyCode(key = '', code = '') {
  const specials = {
    Backspace: 8,
    Tab: 9,
    Enter: 13,
    Shift: 16,
    Control: 17,
    Alt: 18,
    Pause: 19,
    CapsLock: 20,
    Escape: 27,
    ' ': 32,
    Space: 32,
    PageUp: 33,
    PageDown: 34,
    End: 35,
    Home: 36,
    ArrowLeft: 37,
    ArrowUp: 38,
    ArrowRight: 39,
    ArrowDown: 40,
    Insert: 45,
    Delete: 46
  };
  if (key in specials) return specials[key];
  if (code in specials) return specials[code];
  if (/^F([1-9]|1[0-2])$/.test(key)) {
    return 111 + Number(key.slice(1));
  }
  if (/^Key([A-Z])$/.test(code)) {
    return code.charCodeAt(3);
  }
  if (/^Digit([0-9])$/.test(code)) {
    return code.charCodeAt(5);
  }
  if (key.length === 1) {
    return key.toUpperCase().charCodeAt(0);
  }
  return 0;
}

/**
 * Creates a default Macro Step for the given type ('mouse' | 'keyboard' | 'dummy').
 */
export function createMacroStep(type = 'mouse', overrides = {}) {
  const id = overrides.id || makeId('step');
  if (type === 'keyboard') {
    return {
      id,
      type: 'keyboard',
      key: typeof overrides.key === 'string' && overrides.key ? overrides.key : 'y',
      code: typeof overrides.code === 'string' && overrides.code ? overrides.code : 'KeyY',
      keyCode: clampNumber(overrides.keyCode, 0, 255, inferKeyCode(overrides.key || 'y', overrides.code || 'KeyY')),
      modifiers: {
        ctrl: Boolean(overrides.modifiers?.ctrl),
        alt: Boolean(overrides.modifiers?.alt),
        shift: Boolean(overrides.modifiers?.shift),
        meta: Boolean(overrides.modifiers?.meta)
      },
      action: ['press', 'down', 'up'].includes(overrides.action) ? overrides.action : 'press',
      delayMs: Math.round(clampNumber(overrides.delayMs, MIN_STEP_DELAY_MS, MAX_STEP_DELAY_MS, 100))
    };
  }

  if (type === 'dummy') {
    return {
      id,
      type: 'dummy',
      delayMs: Math.round(clampNumber(overrides.delayMs, MIN_INTERVAL_MS, MAX_STEP_DELAY_MS, 100))
    };
  }

  return {
    id,
    type: 'mouse',
    target: overrides.target === 'fixed' ? 'fixed' : 'cursor',
    x: Math.round(clampNumber(overrides.x, 0, 100000, 0)),
    y: Math.round(clampNumber(overrides.y, 0, 100000, 0)),
    domain: typeof overrides.domain === 'string' ? overrides.domain : '',
    button: ['left', 'middle', 'right'].includes(overrides.button) ? overrides.button : 'left',
    action: ['click', 'double', 'down', 'up'].includes(overrides.action) ? overrides.action : 'click',
    delayMs: Math.round(clampNumber(overrides.delayMs, MIN_STEP_DELAY_MS, MAX_STEP_DELAY_MS, 100))
  };
}

/**
 * Returns the classic starter example macro:
 * 1) Mouse (Cursor, Click) 100ms -> 2) Dummy 100ms -> 3) Keyboard (Y, Press) 100ms
 */
export function createExampleMacroSteps() {
  return [
    createMacroStep('mouse', { target: 'cursor', button: 'left', action: 'click', delayMs: 100 }),
    createMacroStep('dummy', { delayMs: 100 }),
    createMacroStep('keyboard', { key: 'y', code: 'KeyY', keyCode: 89, action: 'press', delayMs: 100 })
  ];
}

/**
 * Default custom in-page hotkey specification.
 */
export function createDefaultCustomHotkeys() {
  return {
    toggleClicker: {
      key: 'F6',
      code: 'F6',
      ctrl: false,
      alt: false,
      shift: false,
      meta: false
    },
    toggleRecording: {
      key: 'F7',
      code: 'F7',
      ctrl: false,
      alt: false,
      shift: false,
      meta: false
    }
  };
}

/**
 * Sanitizes a hotkey binding object (or null if disabled/cleared).
 */
export function sanitizeHotkey(raw, fallback = null) {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return fallback;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const key = typeof raw.key === 'string' ? raw.key.trim() : '';
  if (!code && !key) return null;
  return {
    key: key || code,
    code: code || key,
    ctrl: Boolean(raw.ctrl),
    alt: Boolean(raw.alt),
    shift: Boolean(raw.shift),
    meta: Boolean(raw.meta)
  };
}

/**
 * Formats a hotkey binding for display (e.g., "F6", "Alt+Q", "Ctrl+Shift+X", "Not set").
 */
export function formatHotkey(hk) {
  if (!hk || (!hk.code && !hk.key)) return 'Not set';
  const parts = [];
  if (hk.ctrl) parts.push('Ctrl');
  if (hk.alt) parts.push('Alt');
  if (hk.shift) parts.push('Shift');
  if (hk.meta) parts.push('Meta');

  let label = hk.key === ' ' ? 'Space' : (hk.key || hk.code);
  if (hk.code && /^Key([A-Z])$/.test(hk.code)) {
    label = hk.code.slice(3);
  } else if (hk.code && /^Digit([0-9])$/.test(hk.code)) {
    label = hk.code.slice(5);
  } else if (label.length === 1) {
    label = label.toUpperCase();
  }
  parts.push(label);
  return parts.join('+');
}

/**
 * Returns true if the hotkey is a bare single key with no Ctrl/Alt/Meta modifier.
 */
export function isSingleKeyHotkey(hk) {
  if (!hk) return false;
  return !hk.ctrl && !hk.alt && !hk.meta;
}

/**
 * Returns true if a KeyboardEvent-like object matches a hotkey binding.
 */
export function matchesHotkey(event, hk) {
  if (!event || !hk || (!hk.code && !hk.key)) return false;
  if (Boolean(event.ctrlKey) !== Boolean(hk.ctrl)) return false;
  if (Boolean(event.altKey) !== Boolean(hk.alt)) return false;
  if (Boolean(event.shiftKey) !== Boolean(hk.shift)) return false;
  if (Boolean(event.metaKey) !== Boolean(hk.meta)) return false;

  if (hk.code && event.code && event.code === hk.code) return true;
  if (hk.key && event.key && event.key.toLowerCase() === hk.key.toLowerCase()) return true;
  return false;
}

/**
 * Creates a fresh default settings object.
 */
export function createDefaultSettings() {
  const defaultPresetId = 'preset_default';
  return {
    theme: 'dark',
    activeTab: 'clicker',
    intervalMode: 'random',
    intervalUnit: 's',
    fixedIntervalMs: 100,
    randomMinMs: 100,
    randomMaxMs: 500,
    clickButton: 'left',
    clickType: 'single',
    repeatMode: 'until_stopped',
    repeatTimes: 10,
    positionMode: 'mouse',
    fixedPoint: {
      x: 0,
      y: 0,
      domain: ''
    },
    showEffects: true,
    macroCycleDelayMs: 0,
    activePresetId: defaultPresetId,
    macroPresets: [
      {
        id: defaultPresetId,
        name: 'Default Macro',
        steps: createExampleMacroSteps()
      }
    ],
    recordOptions: {
      mouseMove: true,
      mouseClick: true,
      wheel: true,
      keyboard: true
    },
    playbackSpeed: 1,
    playbackLoopMode: 'once',
    playbackLoopTimes: 3,
    playbackLoopDelayMs: 200,
    // Settings Panel & Health Monitor options
    customHotkeys: createDefaultCustomHotkeys(),
    disableSingleKeyWhileTyping: true,
    notifyOnFailure: true,
    showErrorToast: true,
    strictSingleTabIsolation: true
  };
}

/**
 * Merges and validates any raw settings loaded from chrome.storage.local.
 */
export function sanitizeSettings(raw) {
  const base = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return base;

  const minMs = Math.round(clampNumber(raw.randomMinMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, base.randomMinMs));
  const maxMsRaw = Math.round(clampNumber(raw.randomMaxMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, base.randomMaxMs));
  const maxMs = Math.max(minMs, maxMsRaw);

  let macroPresets = Array.isArray(raw.macroPresets) && raw.macroPresets.length > 0
    ? raw.macroPresets
        .filter((p) => p && typeof p === 'object')
        .map((p, idx) => ({
          id: typeof p.id === 'string' && p.id ? p.id : makeId(`preset${idx}`),
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : `Macro ${idx + 1}`,
          steps: Array.isArray(p.steps) ? p.steps.map((s) => createMacroStep(s?.type, s || {})) : []
        }))
    : base.macroPresets;

  if (macroPresets.length === 0) {
    macroPresets = base.macroPresets;
  }

  const activePresetId = macroPresets.some((p) => p.id === raw.activePresetId)
    ? raw.activePresetId
    : macroPresets[0].id;

  const speed = ALLOWED_SPEEDS.includes(Number(raw.playbackSpeed))
    ? Number(raw.playbackSpeed)
    : base.playbackSpeed;

  const defaultHotkeys = createDefaultCustomHotkeys();

  return {
    theme: raw.theme === 'light' ? 'light' : 'dark',
    activeTab: raw.activeTab === 'recorder' ? 'recorder' : 'clicker',
    intervalMode: raw.intervalMode === 'fixed' ? 'fixed' : 'random',
    intervalUnit: raw.intervalUnit === 'ms' ? 'ms' : 's',
    fixedIntervalMs: Math.round(clampNumber(raw.fixedIntervalMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, base.fixedIntervalMs)),
    randomMinMs: minMs,
    randomMaxMs: maxMs,
    clickButton: ['left', 'middle', 'right'].includes(raw.clickButton) ? raw.clickButton : base.clickButton,
    clickType: raw.clickType === 'double' ? 'double' : 'single',
    repeatMode: raw.repeatMode === 'times' ? 'times' : 'until_stopped',
    repeatTimes: Math.round(clampNumber(raw.repeatTimes, 1, 1_000_000, base.repeatTimes)),
    positionMode: ['mouse', 'fixed', 'list'].includes(raw.positionMode) ? raw.positionMode : base.positionMode,
    fixedPoint: {
      x: Math.round(clampNumber(raw.fixedPoint?.x, 0, 100000, 0)),
      y: Math.round(clampNumber(raw.fixedPoint?.y, 0, 100000, 0)),
      domain: typeof raw.fixedPoint?.domain === 'string' ? raw.fixedPoint.domain : ''
    },
    showEffects: typeof raw.showEffects === 'boolean' ? raw.showEffects : base.showEffects,
    macroCycleDelayMs: Math.round(clampNumber(raw.macroCycleDelayMs, 0, MAX_STEP_DELAY_MS, 0)),
    activePresetId,
    macroPresets,
    recordOptions: {
      mouseMove: raw.recordOptions?.mouseMove !== false,
      mouseClick: raw.recordOptions?.mouseClick !== false,
      wheel: raw.recordOptions?.wheel !== false,
      keyboard: raw.recordOptions?.keyboard !== false
    },
    playbackSpeed: speed,
    playbackLoopMode: ['once', 'times', 'infinite'].includes(raw.playbackLoopMode)
      ? raw.playbackLoopMode
      : base.playbackLoopMode,
    playbackLoopTimes: Math.round(clampNumber(raw.playbackLoopTimes, 1, 100_000, base.playbackLoopTimes)),
    playbackLoopDelayMs: Math.round(clampNumber(raw.playbackLoopDelayMs, 0, MAX_STEP_DELAY_MS, base.playbackLoopDelayMs)),
    customHotkeys: {
      toggleClicker: raw.customHotkeys && 'toggleClicker' in raw.customHotkeys
        ? sanitizeHotkey(raw.customHotkeys.toggleClicker, null)
        : defaultHotkeys.toggleClicker,
      toggleRecording: raw.customHotkeys && 'toggleRecording' in raw.customHotkeys
        ? sanitizeHotkey(raw.customHotkeys.toggleRecording, null)
        : defaultHotkeys.toggleRecording
    },
    disableSingleKeyWhileTyping: raw.disableSingleKeyWhileTyping !== false,
    notifyOnFailure: raw.notifyOnFailure !== false,
    showErrorToast: raw.showErrorToast !== false,
    strictSingleTabIsolation: raw.strictSingleTabIsolation !== false
  };
}

/**
 * Returns the currently selected Macro Preset from settings.
 */
export function getActivePreset(settings) {
  return (
    settings.macroPresets.find((p) => p.id === settings.activePresetId) ||
    settings.macroPresets[0]
  );
}

/**
 * Computes next click interval in ms based on fixed or random mode.
 */
export function computeNextIntervalMs(settings, rng = Math.random) {
  if (settings.intervalMode === 'fixed') {
    return Math.round(clampNumber(settings.fixedIntervalMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, 100));
  }
  const min = Math.round(clampNumber(settings.randomMinMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, 100));
  const max = Math.max(min, Math.round(clampNumber(settings.randomMaxMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS, 500)));
  if (min === max) return min;
  const r = Math.min(0.999999, Math.max(0, Number(rng())));
  return Math.round(min + r * (max - min));
}

/**
 * Computes summary stats for an array of recorded events.
 */
export function summarizeRecordingEvents(events = []) {
  let clicks = 0;
  let keys = 0;
  let keyDowns = 0;
  let keyUps = 0;
  let moves = 0;
  let scrolls = 0;
  let durationMs = 0;

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    if (Number.isFinite(ev.t) && ev.t > durationMs) {
      durationMs = Math.round(ev.t);
    }
    if (ev.type === 'mousedown') clicks += 1;
    else if (ev.type === 'keydown') {
      keys += 1;
      keyDowns += 1;
    } else if (ev.type === 'keyup') {
      keyUps += 1;
    } else if (ev.type === 'mousemove') moves += 1;
    else if (ev.type === 'wheel') scrolls += 1;
  }

  return { durationMs, clicks, keys, keyDowns, keyUps, moves, scrolls };
}

/**
 * Formats milliseconds into compact human-readable duration.
 */
export function formatDuration(ms) {
  const n = Math.max(0, Number(ms) || 0);
  if (n < 1000) return `${Math.round(n)} ms`;
  if (n < 60_000) return `${(n / 1000).toFixed(1)} s`;
  const mins = Math.floor(n / 60_000);
  const secs = Math.round((n % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

/**
 * Formats a human-readable key label for a Keyboard Macro step.
 */
export function formatKeyCombo(step) {
  const parts = [];
  if (step.modifiers?.ctrl) parts.push('Ctrl');
  if (step.modifiers?.alt) parts.push('Alt');
  if (step.modifiers?.shift) parts.push('Shift');
  if (step.modifiers?.meta) parts.push('Meta');

  let keyLabel = step.key === ' ' ? 'Space' : (step.key || step.code || 'Key');
  if (keyLabel.length === 1) keyLabel = keyLabel.toUpperCase();
  parts.push(keyLabel);
  return parts.join('+');
}

/**
 * Classifies restricted URLs that Chrome blocks content scripts from accessing.
 * Returns null if injectable, or a structured reason object if restricted.
 */
export function classifyRestrictedUrl(url) {
  if (!url || typeof url !== 'string') {
    return {
      code: 'RESTRICTED_PAGE',
      title: 'Unsupported page / 無法於此頁執行',
      message: 'This tab has no accessible webpage URL.',
      hint: 'Switch to a standard http:// or https:// webpage and try again.'
    };
  }
  if (/^(chrome|edge|brave|opera|vivaldi|about|devtools|chrome-extension):/i.test(url)) {
    return {
      code: 'RESTRICTED_PAGE',
      title: 'Protected Chrome page / 受保護的系統頁面',
      message: 'Chrome blocks extensions from running on browser system pages (chrome://, extensions, settings).',
      hint: 'Switch to a regular website tab (https://...) first.'
    };
  }
  if (/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i.test(url)) {
    return {
      code: 'RESTRICTED_PAGE',
      title: 'Chrome Web Store protected / 商店頁面受保護',
      message: 'Chrome does not allow content scripts on the Chrome Web Store.',
      hint: 'Open a normal webpage tab to use the auto clicker.'
    };
  }
  if (/\.pdf(?:[?#].*)?$/i.test(url)) {
    return {
      code: 'RESTRICTED_PAGE',
      title: 'Built-in PDF Viewer / 內建 PDF 頁面不支援',
      message: 'Chrome built-in PDF viewer tabs restrict script injection.',
      hint: 'Switch to a regular HTML webpage tab.'
    };
  }
  if (!/^(https?|file):\/\//i.test(url)) {
    return {
      code: 'RESTRICTED_PAGE',
      title: 'Unsupported protocol / 不支援的頁面協議',
      message: 'Auto Clicker can only run on http://, https://, or enabled file:// pages.',
      hint: 'Switch to a regular webpage tab.'
    };
  }
  return null;
}

/**
 * Returns true if the given tab URL can be injected with a content script.
 */
export function isInjectableUrl(url) {
  return classifyRestrictedUrl(url) === null;
}

/**
 * Pre-flight validation for starting clicker / macro inside a viewport.
 * Returns null if valid, or a structured failure object.
 */
export function validateStartConfig(settings, viewport = null) {
  if (!settings || typeof settings !== 'object') {
    return {
      code: 'INVALID_CONFIG',
      title: 'Invalid configuration / 設定無效',
      message: 'Clicker settings could not be loaded.',
      hint: 'Open Settings and click Reset Defaults if this persists.'
    };
  }

  if (settings.positionMode === 'fixed' && viewport) {
    const x = Number(settings.fixedPoint?.x);
    const y = Number(settings.fixedPoint?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) {
      return {
        code: 'COORDS_OUT_OF_BOUNDS',
        title: 'Coordinates out of bounds / 座標超出視窗範圍',
        message: `Fixed point (${x}, ${y}) is outside the current viewport (${viewport.width}×${viewport.height}).`,
        hint: 'Click "Pick on page" to choose a point inside the visible page.'
      };
    }
  }

  if (settings.positionMode === 'list') {
    const preset = getActivePreset(settings);
    const steps = preset?.steps || [];
    if (steps.length === 0) {
      return {
        code: 'EMPTY_MACRO',
        title: 'Macro List is empty / 巨集步驟為空',
        message: 'Add at least one Mouse, Keyboard, or Dummy step before starting.',
        hint: 'Click + Mouse, + Keyboard, + Dummy, or load the Example macro.'
      };
    }
    for (let i = 0; i < steps.length; i += 1) {
      const s = steps[i];
      if (s.type === 'keyboard' && !s.key && !s.code) {
        return {
          code: 'INVALID_KEY',
          title: `Invalid key at step #${i + 1} / 第 #${i + 1} 步按鍵無效`,
          message: 'A Keyboard step has no key assigned.',
          hint: 'Click the key capture button on that step and press a valid key.'
        };
      }
      if (s.type === 'mouse' && s.target === 'fixed' && viewport) {
        const x = Number(s.x);
        const y = Number(s.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) {
          return {
            code: 'COORDS_OUT_OF_BOUNDS',
            title: `Step #${i + 1} coordinates out of bounds / 第 #${i + 1} 步座標越界`,
            message: `Mouse step #${i + 1} (${x}, ${y}) is outside the viewport (${viewport.width}×${viewport.height}).`,
            hint: 'Use the inline Pick button on that step to re-select coordinates.'
          };
        }
      }
    }
  }

  return null;
}
