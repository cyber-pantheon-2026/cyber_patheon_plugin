/**
 * Background Service Worker for Cyber Pantheon Auto Clicker (Manifest V3).
 *
 * Key Guarantees:
 * 1. Minimal permissions: activeTab + scripting + storage + notifications (NO <all_urls>!)
 * 2. Strict Single-Tab Isolation: Every running/playing/recording session is locked to its
 *    exact targetTabId; NEVER calls windows.update or tabs.update to steal user focus.
 * 3. Health Monitor & Failure Alerts: Detects restricted pages, closed/navigated target tabs,
 *    disconnected content scripts, empty macros, out-of-bounds coordinates, and consecutive
 *    dispatch errors — immediately raising Chrome system notifications + red "!" badge +
 *    persistent Popup alert card + on-page error toast (if tab still alive).
 */

import {
  STORAGE_KEYS,
  classifyRestrictedUrl,
  isInjectableUrl,
  makeId,
  sanitizeSettings,
  summarizeRecordingEvents
} from './shared/schema.js';

/** @type {Map<number, { mode: string, detail?: string, recordingId?: string|null, loopProgress?: string, domain?: string, lastHeartbeat?: number }>} */
const tabStates = new Map();

/** Tracks the active locked tab session for strict single-tab isolation */
let activeSession = null; // { tabId, mode, domain, detail, startedAt, lastHeartbeat }

let healthTimer = null;

const BADGE_STYLE = {
  idle: { text: '', color: '#2b6bff' },
  running: { text: 'ON', color: '#2b6bff' },
  recording: { text: 'REC', color: '#ef4444' },
  playing: { text: 'PLY', color: '#10b981' },
  picking: { text: 'PICK', color: '#f59e0b' },
  error: { text: '!', color: '#dc2626' }
};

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
  // Restore global badge cleanly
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

  // 1. Set global red "!" badge (and on target tab if still open)
  await setTabBadge(null, 'error');
  if (typeof tabId === 'number') {
    await setTabBadge(tabId, 'error');
  }

  // 2. Desktop notification (if enabled in Settings)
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
      // Notifications may be muted at OS level; badge + Popup banner still surface the alert
    }
  }

  // 3. On-page error toast if target tab is still alive
  if (settings.showErrorToast && typeof tabId === 'number') {
    chrome.tabs
      .sendMessage(tabId, {
        type: 'CPAC_SHOW_ERROR_TOAST',
        title: alertObj.title,
        message: alertObj.message
      })
      .catch(() => {});
  }

  // 4. Broadcast alert to open Popup
  chrome.runtime.sendMessage({ type: 'CPAC_ALERT_UPDATED', alert: alertObj }).catch(() => {});
  return alertObj;
}

// =========================================================================
// Health Monitor for Active Isolated Session
// =========================================================================
function ensureHealthMonitor() {
  if (healthTimer) return;
  healthTimer = setInterval(async () => {
    if (!activeSession) {
      clearInterval(healthTimer);
      healthTimer = null;
      return;
    }

    const session = activeSession;
    const elapsedSinceBeat = Date.now() - (session.lastHeartbeat || session.startedAt);
    // Only probe if heartbeat is overdue (> 6s)
    if (elapsedSinceBeat < 6000) return;

    try {
      const live = await chrome.tabs.sendMessage(session.tabId, { type: 'CPAC_PING' });
      if (live && live.ok && live.state && live.state.mode !== 'idle') {
        session.lastHeartbeat = Date.now();
        return;
      }
      // Content script reports idle unexpectedly
      activeSession = null;
      tabStates.set(session.tabId, { mode: 'idle' });
      await setTabBadge(session.tabId, 'idle');
    } catch {
      // Content script became unresponsive or disconnected!
      activeSession = null;
      tabStates.delete(session.tabId);
      await raiseFailureAlert({
        code: 'SCRIPT_DISCONNECTED',
        title: 'Connection lost / 目標分頁斷線',
        message: `Lost connection to target tab (${session.domain || 'page'}). Execution was stopped safely.`,
        hint: 'Reopen the tab or reload the page, then start again.',
        tabId: session.tabId
      });
    }
  }, 3000);
}

function syncActiveSession(tabId, state, domain = '') {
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
    // Inject content/content.js on demand via activeTab + scripting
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
 * Saves a newly captured recording to chrome.storage.local.
 */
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

/**
 * Persists a coordinate picked on page either into Fixed Point or into a specific Macro Step.
 */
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
  const tab = await getActiveTab();
  if (!tab?.id) return;

  const settings = await getSettings();
  const current = tabStates.get(tab.id)?.mode || 'idle';

  if (command === 'toggle-autoclicker') {
    if (current === 'running' || current === 'playing') {
      await sendToTab(tab.id, { type: 'CPAC_STOP_ALL' }, tab.url, { notifyOnError: false });
    } else if (activeSession && activeSession.tabId !== tab.id && (activeSession.mode === 'running' || activeSession.mode === 'playing')) {
      // Strict single-tab isolation: stop background session cleanly if user hits stop
      await sendToTab(activeSession.tabId, { type: 'CPAC_STOP_ALL' }, null, { notifyOnError: false });
    } else {
      await clearLastAlert();
      const res = await sendToTab(
        tab.id,
        { type: 'CPAC_START_CLICKER', settings, targetTabId: tab.id },
        tab.url,
        { notifyOnError: true }
      );
      if (res && !res.ok && res.failure) {
        await raiseFailureAlert({ ...res.failure, tabId: tab.id });
      }
    }
  } else if (command === 'toggle-recording') {
    if (current === 'recording') {
      await sendToTab(tab.id, { type: 'CPAC_STOP_RECORDING', save: true }, tab.url, { notifyOnError: false });
    } else {
      await clearLastAlert();
      await sendToTab(
        tab.id,
        { type: 'CPAC_START_RECORDING', options: settings.recordOptions, targetTabId: tab.id },
        tab.url,
        { notifyOnError: true }
      );
    }
  }
});

// =========================================================================
// Tab Lifecycle Monitoring (Detect Closed / Navigated Running Tabs!)
// =========================================================================
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const prev = tabStates.get(tabId);
  tabStates.delete(tabId);
  if (activeSession && activeSession.tabId === tabId) {
    const domain = activeSession.domain || prev?.domain || 'target tab';
    activeSession = null;
    await raiseFailureAlert({
      code: 'TAB_CLOSED',
      title: 'Target tab closed / 目標分頁已關閉',
      message: `The active tab (${domain}) was closed, so execution stopped automatically.`,
      hint: 'Open a new tab and start again when ready.',
      tabId: null
    });
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    const prev = tabStates.get(tabId);
    const wasActive =
      (activeSession && activeSession.tabId === tabId) ||
      (prev && (prev.mode === 'running' || prev.mode === 'playing' || prev.mode === 'recording'));
    tabStates.set(tabId, { mode: 'idle' });
    if (wasActive) {
      const domain = activeSession?.domain || prev?.domain || 'page';
      if (activeSession?.tabId === tabId) activeSession = null;
      await raiseFailureAlert({
        code: 'TAB_NAVIGATED',
        title: 'Target tab navigated / 目標分頁已跳轉或重整',
        message: `Execution on ${domain} was interrupted because the page reloaded or navigated.`,
        hint: 'Wait for the page to finish loading, then start again.',
        tabId
      });
    } else {
      await setTabBadge(tabId, 'idle');
    }
  }
});

// =========================================================================
// Unified Message Router (Content Script <-> Background <-> Popup)
// =========================================================================
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  (async () => {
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
      syncActiveSession(tabId, state, domain);
      await setTabBadge(tabId, state.mode);
      if (state.mode !== 'idle') {
        // Clear any stale global error badge once running cleanly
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
      sendResponse({ ok: true });
      return;
    }

    // 3. Runtime failure reported by Content Script (e.g., consecutive dispatch errors / out-of-bounds)
    if (msg.type === 'CPAC_RUNTIME_FAILURE') {
      const tabId = sender.tab?.id ?? null;
      if (tabId !== null) {
        tabStates.set(tabId, { mode: 'idle' });
        if (activeSession && activeSession.tabId === tabId) activeSession = null;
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
      }
      chrome.runtime.sendMessage({ type: 'CPAC_RECORDINGS_UPDATED', recording: rec }).catch(() => {});
      sendResponse({ ok: true, recording: rec });
      return;
    }

    // 6. Popup queries active tab status + active background session + lastAlert
    //    Also gently arms the content script on injectable pages so custom in-page hotkeys (e.g., F6) work right away!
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
        try {
          const live = await chrome.tabs.sendMessage(tab.id, { type: 'CPAC_PING' });
          if (live && live.ok && live.state) {
            state = live.state;
            tabStates.set(tab.id, state);
            syncActiveSession(tab.id, state, domain);
          }
        } catch {
          // Arm content script lazily on popup open so custom in-page hotkeys work immediately on this tab
          try {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['content/content.js']
            });
          } catch {
            // Ignore (e.g. file:// without permission) — surfaced cleanly when user starts
          }
          state = { mode: 'idle' };
          tabStates.set(tab.id, state);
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

    // 7. Popup dismisses error alert card & clears red "!" badge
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

    // 8. Popup stops a background isolated session running on another tab (without switching focus!)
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
      sendResponse({ ok: true, activeSession: null });
      return;
    }

    // 9. Popup forwards command strictly to the current active tab (or explicit targetTabId)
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

      // If starting a new session while another tab has a running session, stop the old tab cleanly first (strict single-tab isolation)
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
        }
      }

      const payloadWithTarget = { ...(msg.payload || {}), targetTabId: tab.id };
      const res = await sendToTab(tab.id, payloadWithTarget, tab.url, { notifyOnError: isStartCmd || msg.payload?.type === 'CPAC_START_PICKER' });

      if (res && !res.ok && res.failure) {
        const alertObj = await raiseFailureAlert({ ...res.failure, tabId: tab.id });
        sendResponse({ ...res, alert: alertObj });
        return;
      }

      sendResponse(res || { ok: false, error: 'No response from page.' });
      return;
    }

    sendResponse({ ok: false, error: `Unknown message type: ${msg.type}` });
  })();

  return true;
});
