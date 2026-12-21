/**
 * Background Service Worker for Cyber Pantheon Auto Clicker (Manifest V3).
 *
 * Key Guarantees (v1.0.1):
 * 1. Minimal permissions: activeTab + scripting + storage + notifications (NO <all_urls>!)
 * 2. MV3 Service Worker Sleep-Safe Toggle: Persists activeSession & tabStates into
 *    chrome.storage.session AND always probes the target tab's live content script
 *    state (CPAC_PING) before toggling — guaranteeing Start/Stop never gets stuck
 *    in "always start" even after a Service Worker restart.
 * 3. Strict Single-Tab Isolation: Locked to targetTabId; never steals window/tab focus.
 * 4. Health Monitor & Failure Alerts: Desktop notification + red "!" badge + Popup alert card.
 */

import {
  STORAGE_KEYS,
  classifyRestrictedUrl,
  isInjectableUrl,
  makeId,
  sanitizeSettings,
  summarizeRecordingEvents
} from './shared/schema.js';

const SESSION_KEYS = {
  ACTIVE_SESSION: 'cpac_session_active_v1',
  TAB_STATES: 'cpac_session_tab_states_v1'
};

/** In-memory mirrors hydrated from chrome.storage.session on every wake */
/** @type {Map<number, { mode: string, detail?: string, recordingId?: string|null, loopProgress?: string, domain?: string, lastHeartbeat?: number }>} */
const tabStates = new Map();
let activeSession = null; // { tabId, mode, domain, detail, recordingId, loopProgress, startedAt, lastHeartbeat }
let sessionHydrated = false;
let healthTimer = null;

const BADGE_STYLE = {
  idle: { text: '', color: '#2b6bff' },
  running: { text: 'ON', color: '#2b6bff' },
  recording: { text: 'REC', color: '#ef4444' },
  playing: { text: 'PLY', color: '#10b981' },
  picking: { text: 'PICK', color: '#f59e0b' },
  error: { text: '!', color: '#dc2626' }
};

// =========================================================================
// MV3 Service Worker Sleep-Safe Session Persistence (chrome.storage.session)
// =========================================================================
async function hydrateSessionState() {
  if (sessionHydrated) return;
  sessionHydrated = true;
  if (!chrome.storage?.session) return;
  try {
    const data = await chrome.storage.session.get([
      SESSION_KEYS.ACTIVE_SESSION,
      SESSION_KEYS.TAB_STATES
    ]);
    activeSession = data[SESSION_KEYS.ACTIVE_SESSION] || null;
    const savedMap = data[SESSION_KEYS.TAB_STATES];
    if (savedMap && typeof savedMap === 'object') {
      tabStates.clear();
      for (const [k, v] of Object.entries(savedMap)) {
        const id = Number(k);
        if (Number.isFinite(id) && v && typeof v === 'object') {
          tabStates.set(id, v);
        }
      }
    }
    if (activeSession) ensureHealthMonitor();
  } catch {
    // Fallback to in-memory only if session storage unavailable
  }
}

async function persistSessionState() {
  if (!chrome.storage?.session) return;
  try {
    const serialized = {};
    for (const [k, v] of tabStates.entries()) {
      if (v && v.mode && v.mode !== 'idle') {
        serialized[String(k)] = v;
      }
    }
    await chrome.storage.session.set({
      [SESSION_KEYS.ACTIVE_SESSION]: activeSession,
      [SESSION_KEYS.TAB_STATES]: serialized
    });
  } catch {
    // Ignore transient storage errors
  }
}

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return sanitizeSettings(data[STORAGE_KEYS.SETTINGS]);
}

async function saveSettings(settings) {
  const clean = sanitizeSettings(settings);
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: clean });
  return clean;
}

async function getRecordings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.RECORDINGS);
  return Array.isArray(data[STORAGE_KEYS.RECORDINGS]) ? data[STORAGE_KEYS.RECORDINGS] : [];
}

async function getLastAlert() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.LAST_ALERT);
  return data[STORAGE_KEYS.LAST_ALERT] || null;
}

async function clearLastAlert() {
  await chrome.storage.local.remove(STORAGE_KEYS.LAST_ALERT);
  try {
    await chrome.action.setBadgeText({ text: '' });
  } catch {
    // ignore
  }
  chrome.runtime.sendMessage({ type: 'CPAC_ALERT_UPDATED', alert: null }).catch(() => {});
}

async function setTabBadge(tabId, mode) {
  const style = BADGE_STYLE[mode] || BADGE_STYLE.idle;
  try {
    if (typeof tabId === 'number') {
      await chrome.action.setBadgeText({ tabId, text: style.text });
      if (style.text) {
        await chrome.action.setBadgeBackgroundColor({ tabId, color: style.color });
        await chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
      }
    } else {
      await chrome.action.setBadgeText({ text: style.text });
      if (style.text) {
        await chrome.action.setBadgeBackgroundColor({ color: style.color });
        await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
      }
    }
  } catch {
    // Tab may have been closed
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

function extractDomain(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.hostname || parsed.protocol.replace(':', '');
  } catch {
    return '';
  }
}

/**
 * Probes live state directly from a tab's content script (source of truth!).
 * Returns null if content script is not injected or unreachable.
 */
async function probeTabLiveState(tabId) {
  if (!Number.isFinite(tabId)) return null;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'CPAC_PING' });
    if (res && res.ok && res.state) {
      return res.state;
    }
  } catch {
    // Not injected or unreachable
  }
  return null;
}

// =========================================================================
// Unified Failure Alert System (Notification + Red "!" Badge + Popup + Toast)
// =========================================================================
async function raiseFailureAlert({ code, title, message, hint = '', tabId = null }) {
  const settings = await getSettings();
  const alertObj = {
    id: makeId('alert'),
    code: code || 'RUNTIME_ERROR',
    title: title || 'Auto Clicker interrupted / 執行異常中斷',
    message: message || 'Execution stopped unexpectedly.',
    hint: hint || '',
    tabId,
    timestamp: Date.now()
  };

  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_ALERT]: alertObj });

  await setTabBadge(null, 'error');
  if (typeof tabId === 'number') {
    await setTabBadge(tabId, 'error');
  }

  if (settings.notifyOnFailure && chrome.notifications?.create) {
    try {
      const body = hint ? `${message}\n${hint}` : message;
      await chrome.notifications.create(`cpac_err_${Date.now()}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `Cyber Pantheon Auto Clicker — ${alertObj.title}`,
        message: body,
        priority: 2
      });
    } catch {
      // OS notifications may be muted
    }
  }

  if (settings.showErrorToast && typeof tabId === 'number') {
    chrome.tabs
      .sendMessage(tabId, {
        type: 'CPAC_SHOW_ERROR_TOAST',
        title: alertObj.title,
        message: alertObj.message
      })
      .catch(() => {});
  }

  chrome.runtime.sendMessage({ type: 'CPAC_ALERT_UPDATED', alert: alertObj }).catch(() => {});
  return alertObj;
}

// =========================================================================
// Health Monitor for Active Isolated Session
// =========================================================================
function ensureHealthMonitor() {
  if (healthTimer) return;
  healthTimer = setInterval(async () => {
    await hydrateSessionState();
    if (!activeSession) {
      clearInterval(healthTimer);
      healthTimer = null;
      return;
    }

    const session = activeSession;
    const elapsedSinceBeat = Date.now() - (session.lastHeartbeat || session.startedAt);
    if (elapsedSinceBeat < 6000) return;

    const live = await probeTabLiveState(session.tabId);
    if (live && live.mode !== 'idle') {
      session.lastHeartbeat = Date.now();
      await persistSessionState();
      return;
    }

    if (live && live.mode === 'idle') {
      activeSession = null;
      tabStates.set(session.tabId, { mode: 'idle' });
      await setTabBadge(session.tabId, 'idle');
      await persistSessionState();
      return;
    }

    // Content script became unresponsive or disconnected
    activeSession = null;
    tabStates.delete(session.tabId);
    await persistSessionState();
    await raiseFailureAlert({
      code: 'SCRIPT_DISCONNECTED',
      title: 'Connection lost / 目標分頁斷線',
      message: `Lost connection to target tab (${session.domain || 'page'}). Execution was stopped safely.`,
      hint: 'Reopen the tab or reload the page, then start again.',
      tabId: session.tabId
    });
  }, 3000);
}

async function syncActiveSession(tabId, state, domain = '') {
  if (state.mode === 'running' || state.mode === 'playing' || state.mode === 'recording') {
    activeSession = {
      tabId,
      mode: state.mode,
      domain: domain || activeSession?.domain || state.domain || '',
      detail: state.detail || '',
      recordingId: state.recordingId || null,
      loopProgress: state.loopProgress || '',
      startedAt: activeSession?.tabId === tabId ? activeSession.startedAt : Date.now(),
      lastHeartbeat: Date.now()
    };
    ensureHealthMonitor();
  } else if (activeSession && activeSession.tabId === tabId) {
    activeSession = null;
  }
  await persistSessionState();
}

/**
 * Ensures content/content.js is loaded in targetTabId and delivers a message.
 * NEVER steals focus or switches tabs/windows.
 */
async function sendToTab(tabId, message, tabUrl, options = { notifyOnError: true }) {
  if (tabUrl) {
    const restriction = classifyRestrictedUrl(tabUrl);
    if (restriction) {
      if (options.notifyOnError) {
        await raiseFailureAlert({ ...restriction, tabId });
      }
      return { ok: false, code: restriction.code, error: `${restriction.title}: ${restriction.message}` };
    }
  }

  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/content.js']
      });
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
      const rawMsg = err?.message || 'Permission unavailable';
      const isFileUrl = typeof tabUrl === 'string' && /^file:\/\//i.test(tabUrl);
      const failure = isFileUrl
        ? {
            code: 'FILE_ACCESS_DISABLED',
            title: 'Local file access disabled / 本地檔案權限未開啟',
            message: 'Chrome blocks extensions on file:// pages until you enable file URL access.',
            hint: 'Open chrome://extensions -> Details -> enable "Allow access to file URLs".'
          }
        : {
            code: 'RESTRICTED_PAGE',
            title: 'Cannot access this page / 無法於此頁面注入',
            message: /Cannot access|extensions gallery|chrome:\/\//i.test(rawMsg)
              ? 'Chrome blocks extensions from running on protected browser pages.'
              : `Could not connect to this page: ${rawMsg}`,
            hint: 'Switch to a standard http:// or https:// webpage and try again.'
          };
      if (options.notifyOnError) {
        await raiseFailureAlert({ ...failure, tabId });
      }
      return { ok: false, code: failure.code, error: `${failure.title}: ${failure.message}` };
    }
  }
}

/**
 * Authoritative Toggle for Auto Clicker / Macro / Playback (Sleep-Safe!).
 * Always checks live content.js state AND persisted chrome.storage.session first:
 * if ANYTHING is running or playing, unconditionally STOPS first!
 */
async function handleToggleClicker(tab, settingsOverride = null) {
  await hydrateSessionState();
  if (!tab?.id) return { ok: false, error: 'No active browser tab found.' };

  const settings = settingsOverride ? sanitizeSettings(settingsOverride) : await getSettings();

  // 1. Live-probe the current tab's content script (source of truth!)
  const liveCurrent = await probeTabLiveState(tab.id);
  const cachedCurrent = tabStates.get(tab.id);
  const currentMode = liveCurrent?.mode || cachedCurrent?.mode || 'idle';

  if (currentMode === 'running' || currentMode === 'playing' || currentMode === 'picking') {
    const res = await sendToTab(tab.id, { type: 'CPAC_STOP_ALL' }, null, { notifyOnError: false });
    tabStates.set(tab.id, { mode: 'idle' });
    if (activeSession?.tabId === tab.id) activeSession = null;
    await setTabBadge(tab.id, 'idle');
    await persistSessionState();
    return res || { ok: true, state: { mode: 'idle' } };
  }

  // 2. Also check if another isolated tab is actively running in session storage
  if (activeSession && activeSession.tabId !== tab.id && (activeSession.mode === 'running' || activeSession.mode === 'playing')) {
    const bgLive = await probeTabLiveState(activeSession.tabId);
    if (bgLive && (bgLive.mode === 'running' || bgLive.mode === 'playing')) {
      await sendToTab(activeSession.tabId, { type: 'CPAC_STOP_ALL' }, null, { notifyOnError: false });
      tabStates.set(activeSession.tabId, { mode: 'idle' });
      await setTabBadge(activeSession.tabId, 'idle');
      activeSession = null;
      await persistSessionState();
      return { ok: true, stoppedBackground: true, state: { mode: 'idle' } };
    }
    // Stale background session -> clear it before starting on active tab
    activeSession = null;
    await persistSessionState();
  }

  // 3. Not running anywhere -> delegate atomic toggle to content script
  await clearLastAlert();
  const res = await sendToTab(
    tab.id,
    { type: 'CPAC_TOGGLE_CLICKER', settings, targetTabId: tab.id },
    tab.url,
    { notifyOnError: true }
  );
  if (res && !res.ok && res.failure) {
    const alertObj = await raiseFailureAlert({ ...res.failure, tabId: tab.id });
    return { ...res, alert: alertObj };
  }
  return res || { ok: false, error: 'No response from page.' };
}

/**
 * Authoritative Toggle for Recording (Sleep-Safe!).
 * Always checks live content.js state AND persisted session first.
 */
async function handleToggleRecording(tab, optionsOverride = null) {
  await hydrateSessionState();
  if (!tab?.id) return { ok: false, error: 'No active browser tab found.' };

  const settings = await getSettings();
  const recOpts = optionsOverride || settings.recordOptions;

  const liveCurrent = await probeTabLiveState(tab.id);
  const cachedCurrent = tabStates.get(tab.id);
  const currentMode = liveCurrent?.mode || cachedCurrent?.mode || 'idle';

  if (currentMode === 'recording') {
    const res = await sendToTab(tab.id, { type: 'CPAC_STOP_RECORDING', save: true }, null, { notifyOnError: false });
    tabStates.set(tab.id, { mode: 'idle' });
    if (activeSession?.tabId === tab.id) activeSession = null;
    await setTabBadge(tab.id, 'idle');
    await persistSessionState();
    return res || { ok: true, state: { mode: 'idle' } };
  }

  if (activeSession && activeSession.tabId !== tab.id && activeSession.mode === 'recording') {
    await sendToTab(activeSession.tabId, { type: 'CPAC_STOP_RECORDING', save: true }, null, { notifyOnError: false });
    tabStates.set(activeSession.tabId, { mode: 'idle' });
    await setTabBadge(activeSession.tabId, 'idle');
    activeSession = null;
    await persistSessionState();
    return { ok: true, stoppedBackground: true, state: { mode: 'idle' } };
  }

  await clearLastAlert();
  const res = await sendToTab(
    tab.id,
    { type: 'CPAC_TOGGLE_RECORDING', options: recOpts, targetTabId: tab.id },
    tab.url,
    { notifyOnError: true }
  );
  return res || { ok: false, error: 'No response from page.' };
}

async function appendRecording(payload) {
  const events = Array.isArray(payload.events) ? payload.events : [];
  if (events.length === 0) return null;

  const recordings = await getRecordings();
  const stats = summarizeRecordingEvents(events);
  const nextIndex = recordings.length + 1;

  const rec = {
    id: makeId('rec'),
    name: `Recording ${nextIndex}`,
    domain: typeof payload.domain === 'string' && payload.domain ? payload.domain : 'page',
    createdAt: Date.now(),
    durationMs: stats.durationMs,
    stats: {
      clicks: stats.clicks,
      keys: stats.keys,
      keyDowns: stats.keyDowns,
      keyUps: stats.keyUps,
      moves: stats.moves,
      scrolls: stats.scrolls
    },
    events
  };

  recordings.unshift(rec);
  await chrome.storage.local.set({ [STORAGE_KEYS.RECORDINGS]: recordings });
  return rec;
}

async function applyPickedPoint(payload) {
  const settings = await getSettings();
  const x = Math.round(Number(payload.x) || 0);
  const y = Math.round(Number(payload.y) || 0);
  const domain = typeof payload.domain === 'string' ? payload.domain : '';

  if (payload.purpose === 'macro_step' && payload.stepId) {
    const preset = settings.macroPresets.find((p) => p.id === (payload.presetId || settings.activePresetId));
    if (preset) {
      const step = preset.steps.find((s) => s.id === payload.stepId && s.type === 'mouse');
      if (step) {
        step.target = 'fixed';
        step.x = x;
        step.y = y;
        step.domain = domain;
      }
    }
  } else {
    settings.positionMode = 'fixed';
    settings.fixedPoint = { x, y, domain };
  }

  await saveSettings(settings);
  return settings;
}

// =========================================================================
// Global Chrome Shortcuts (Alt+Shift+1, Alt+Shift+2)
// =========================================================================
chrome.commands.onCommand.addListener(async (command) => {
  await hydrateSessionState();
  const tab = await getActiveTab();
  if (!tab?.id) return;

  if (command === 'toggle-autoclicker') {
    await handleToggleClicker(tab);
  } else if (command === 'toggle-recording') {
    await handleToggleRecording(tab);
  }
});

// =========================================================================
// Tab Lifecycle Monitoring (Detect Closed / Navigated Running Tabs!)
// =========================================================================
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await hydrateSessionState();
  const prev = tabStates.get(tabId);
  tabStates.delete(tabId);
  if (activeSession && activeSession.tabId === tabId) {
    const domain = activeSession.domain || prev?.domain || 'target tab';
    activeSession = null;
    await persistSessionState();
    await raiseFailureAlert({
      code: 'TAB_CLOSED',
      title: 'Target tab closed / 目標分頁已關閉',
      message: `The active tab (${domain}) was closed, so execution stopped automatically.`,
      hint: 'Open a new tab and start again when ready.',
      tabId: null
    });
  } else {
    await persistSessionState();
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    await hydrateSessionState();
    const prev = tabStates.get(tabId);
    const wasActive =
      (activeSession && activeSession.tabId === tabId) ||
      (prev && (prev.mode === 'running' || prev.mode === 'playing' || prev.mode === 'recording'));
    tabStates.set(tabId, { mode: 'idle' });
    if (wasActive) {
      const domain = activeSession?.domain || prev?.domain || 'page';
      if (activeSession?.tabId === tabId) activeSession = null;
      await persistSessionState();
      await raiseFailureAlert({
        code: 'TAB_NAVIGATED',
        title: 'Target tab navigated / 目標分頁已跳轉或重整',
        message: `Execution on ${domain} was interrupted because the page reloaded or navigated.`,
        hint: 'Wait for the page to finish loading, then start again.',
        tabId
      });
    } else {
      await setTabBadge(tabId, 'idle');
      await persistSessionState();
    }
  }
});

// =========================================================================
// Unified Message Router (Content Script <-> Background <-> Popup)
// =========================================================================
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  (async () => {
    await hydrateSessionState();

    // 1. State updates pushed from Content Script
    if (msg.type === 'CPAC_STATE_UPDATE' && sender.tab?.id) {
      const tabId = sender.tab.id;
      const domain = extractDomain(sender.tab.url);
      const state = {
        mode: msg.mode || 'idle',
        detail: msg.detail || '',
        recordingId: msg.recordingId || null,
        loopProgress: msg.loopProgress || '',
        domain,
        lastHeartbeat: Date.now()
      };
      tabStates.set(tabId, state);
      await syncActiveSession(tabId, state, domain);
      await setTabBadge(tabId, state.mode);
      if (state.mode !== 'idle') {
        await chrome.action.setBadgeText({ text: '' }).catch(() => {});
      }
      chrome.runtime
        .sendMessage({
          type: 'CPAC_POPUP_STATE_BROADCAST',
          tabId,
          state,
          activeSession
        })
        .catch(() => {});
      sendResponse({ ok: true });
      return;
    }

    // 2. Heartbeat ping from running Content Script
    if (msg.type === 'CPAC_HEARTBEAT' && sender.tab?.id) {
      if (activeSession && activeSession.tabId === sender.tab.id) {
        activeSession.lastHeartbeat = Date.now();
      }
      const st = tabStates.get(sender.tab.id);
      if (st) st.lastHeartbeat = Date.now();
      await persistSessionState();
      sendResponse({ ok: true });
      return;
    }

    // 3. Runtime failure reported by Content Script
    if (msg.type === 'CPAC_RUNTIME_FAILURE') {
      const tabId = sender.tab?.id ?? null;
      if (tabId !== null) {
        tabStates.set(tabId, { mode: 'idle' });
        if (activeSession && activeSession.tabId === tabId) activeSession = null;
        await persistSessionState();
      }
      const alertObj = await raiseFailureAlert({
        code: msg.failure?.code || 'DISPATCH_FAILED',
        title: msg.failure?.title || 'Execution failed / 執行失敗',
        message: msg.failure?.message || 'An unexpected error interrupted execution.',
        hint: msg.failure?.hint || '',
        tabId
      });
      sendResponse({ ok: true, alert: alertObj });
      return;
    }

    // 4. Picked coordinate from Content Script
    if (msg.type === 'CPAC_POINT_PICKED') {
      const updated = await applyPickedPoint(msg.payload || {});
      if (sender.tab?.id) {
        tabStates.set(sender.tab.id, { mode: 'idle' });
        await setTabBadge(sender.tab.id, 'idle');
        await persistSessionState();
      }
      chrome.runtime.sendMessage({ type: 'CPAC_SETTINGS_UPDATED', settings: updated }).catch(() => {});
      sendResponse({ ok: true });
      return;
    }

    // 5. Finished recording pushed from Content Script
    if (msg.type === 'CPAC_RECORDING_COMPLETE') {
      const rec = await appendRecording(msg.payload || {});
      if (sender.tab?.id) {
        tabStates.set(sender.tab.id, { mode: 'idle' });
        if (activeSession && activeSession.tabId === sender.tab.id) activeSession = null;
        await setTabBadge(sender.tab.id, 'idle');
        await persistSessionState();
      }
      chrome.runtime.sendMessage({ type: 'CPAC_RECORDINGS_UPDATED', recording: rec }).catch(() => {});
      sendResponse({ ok: true, recording: rec });
      return;
    }

    // 6. Popup queries active tab live state + background session + lastAlert
    if (msg.type === 'CPAC_POPUP_GET_STATUS') {
      const tab = await getActiveTab();
      const lastAlert = await getLastAlert();
      if (!tab?.id) {
        sendResponse({
          ok: true,
          tabId: null,
          url: '',
          domain: '',
          injectable: false,
          state: { mode: 'idle' },
          activeSession,
          lastAlert
        });
        return;
      }

      const domain = extractDomain(tab.url);
      const injectable = isInjectableUrl(tab.url);
      let state = tabStates.get(tab.id) || { mode: 'idle' };

      if (injectable) {
        const live = await probeTabLiveState(tab.id);
        if (live) {
          state = live;
          tabStates.set(tab.id, state);
          await syncActiveSession(tab.id, state, domain);
        } else {
          // Arm content script lazily on popup open so custom in-page hotkeys work immediately
          try {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['content/content.js']
            });
          } catch {
            // Surface cleanly when user starts
          }
          state = { mode: 'idle' };
          tabStates.set(tab.id, state);
          if (activeSession?.tabId === tab.id) {
            activeSession = null;
            await persistSessionState();
          }
        }
      }

      // Verify background session is still genuinely alive if on a different tab
      if (activeSession && activeSession.tabId !== tab.id) {
        const bgLive = await probeTabLiveState(activeSession.tabId);
        if (!bgLive || bgLive.mode === 'idle') {
          activeSession = null;
          await persistSessionState();
        }
      }

      sendResponse({
        ok: true,
        tabId: tab.id,
        url: tab.url || '',
        domain,
        injectable,
        state,
        activeSession,
        lastAlert
      });
      return;
    }

    // 7. Authoritative toggle actions triggered from Popup CTA or tests
    if (msg.type === 'CPAC_POPUP_TOGGLE_CLICKER') {
      const tab = await getActiveTab();
      const res = await handleToggleClicker(tab, msg.settings || null);
      sendResponse(res);
      return;
    }

    if (msg.type === 'CPAC_POPUP_TOGGLE_RECORDING') {
      const tab = await getActiveTab();
      const res = await handleToggleRecording(tab, msg.options || null);
      sendResponse(res);
      return;
    }

    // 8. Popup dismisses error alert card & clears red "!" badge
    if (msg.type === 'CPAC_DISMISS_ALERT') {
      await clearLastAlert();
      const tab = await getActiveTab();
      if (tab?.id) {
        const mode = tabStates.get(tab.id)?.mode || 'idle';
        await setTabBadge(tab.id, mode);
      }
      sendResponse({ ok: true });
      return;
    }

    // 9. Popup stops a background isolated session running on another tab
    if (msg.type === 'CPAC_STOP_TARGET_TAB') {
      const targetTabId = Number(msg.tabId || activeSession?.tabId);
      if (!Number.isFinite(targetTabId)) {
        sendResponse({ ok: true });
        return;
      }
      await sendToTab(targetTabId, { type: 'CPAC_STOP_ALL' }, null, { notifyOnError: false });
      tabStates.set(targetTabId, { mode: 'idle' });
      if (activeSession?.tabId === targetTabId) activeSession = null;
      await setTabBadge(targetTabId, 'idle');
      await persistSessionState();
      sendResponse({ ok: true, activeSession: null });
      return;
    }

    // 10. Direct forward to active tab
    if (msg.type === 'CPAC_POPUP_FORWARD') {
      const tab = await getActiveTab();
      if (!tab?.id) {
        const alertObj = await raiseFailureAlert({
          code: 'NO_ACTIVE_TAB',
          title: 'No active tab / 找不到作用中分頁',
          message: 'No active browser tab was found.',
          hint: 'Click on a browser tab first and try again.'
        });
        sendResponse({ ok: false, error: alertObj.message, alert: alertObj });
        return;
      }

      const isStartCmd =
        msg.payload?.type === 'CPAC_START_CLICKER' ||
        msg.payload?.type === 'CPAC_START_PLAYBACK' ||
        msg.payload?.type === 'CPAC_START_RECORDING';

      if (isStartCmd) {
        await clearLastAlert();
        if (activeSession && activeSession.tabId !== tab.id) {
          await sendToTab(activeSession.tabId, { type: 'CPAC_STOP_ALL' }, null, { notifyOnError: false });
          tabStates.set(activeSession.tabId, { mode: 'idle' });
          await setTabBadge(activeSession.tabId, 'idle');
          activeSession = null;
          await persistSessionState();
        }
      }

      const payloadWithTarget = { ...(msg.payload || {}), targetTabId: tab.id };
      const res = await sendToTab(tab.id, payloadWithTarget, tab.url, {
        notifyOnError: isStartCmd || msg.payload?.type === 'CPAC_START_PICKER'
      });

      if (res && !res.ok && res.failure) {
        const alertObj = await raiseFailureAlert({ ...res.failure, tabId: tab.id });
        sendResponse({ ...res, alert: alertObj });
        return;
      }

      sendResponse(res || { ok: false, error: 'No response from page.' });
      return;
    }

    // 11. Test hook: clear in-memory caches to simulate MV3 Service Worker sleep/wake
    if (msg.type === 'CPAC_TEST_SIMULATE_SW_SLEEP') {
      tabStates.clear();
      activeSession = null;
      sessionHydrated = false;
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false, error: `Unknown message type: ${msg.type}` });
  })();

  return true;
});
