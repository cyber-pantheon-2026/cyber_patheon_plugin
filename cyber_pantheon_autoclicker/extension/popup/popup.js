/**
 * Popup Controller for Cyber Pantheon Auto Clicker (MV3).
 * Syncs settings/recordings/alerts with chrome.storage.local and controls active tab via background.js.
 */

import {
  STORAGE_KEYS,
  clampNumber,
  createDefaultCustomHotkeys,
  createDefaultSettings,
  createExampleMacroSteps,
  createMacroStep,
  formatDuration,
  formatHotkey,
  formatKeyCombo,
  getActivePreset,
  inferKeyCode,
  makeId,
  sanitizeSettings
} from '../shared/schema.js';

let settings = createDefaultSettings();
let recordings = [];
let tabState = { mode: 'idle', detail: '', recordingId: null, loopProgress: '' };
let currentTabId = null;
let currentDomain = '';
let activeSession = null;
let lastAlert = null;
let activeViewTab = 'clicker'; // 'clicker' | 'recorder' | 'settings'
let capturingStepId = null;
let capturingHotkeySlot = null; // 'toggleClicker' | 'toggleRecording' | null
let globalShortcuts = { toggleClicker: 'Alt+Shift+1', toggleRecording: 'Alt+Shift+2' };

// =========================================================================
// DOM References
// =========================================================================
const els = {
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  settingsToggle: document.getElementById('settingsToggle'),
  themeToggle: document.getElementById('themeToggle'),
  themeIconSun: document.getElementById('themeIconSun'),
  themeIconMoon: document.getElementById('themeIconMoon'),
  alertCard: document.getElementById('alertCard'),
  alertTitle: document.getElementById('alertTitle'),
  alertMsg: document.getElementById('alertMsg'),
  alertHint: document.getElementById('alertHint'),
  alertDismissBtn: document.getElementById('alertDismissBtn'),
  bgSessionBar: document.getElementById('bgSessionBar'),
  bgSessionText: document.getElementById('bgSessionText'),
  bgSessionStopBtn: document.getElementById('bgSessionStopBtn'),
  panelClicker: document.getElementById('panelClicker'),
  panelRecorder: document.getElementById('panelRecorder'),
  panelSettings: document.getElementById('panelSettings'),
  cardInterval: document.getElementById('cardInterval'),
  cardClick: document.getElementById('cardClick'),
  intervalFixedRow: document.getElementById('intervalFixedRow'),
  intervalRandomRow: document.getElementById('intervalRandomRow'),
  fixedIntervalInput: document.getElementById('fixedIntervalInput'),
  randomMinInput: document.getElementById('randomMinInput'),
  randomMaxInput: document.getElementById('randomMaxInput'),
  repeatTimesRow: document.getElementById('repeatTimesRow'),
  repeatTimesInput: document.getElementById('repeatTimesInput'),
  macroCycleDelayRow: document.getElementById('macroCycleDelayRow'),
  macroCycleDelayInput: document.getElementById('macroCycleDelayInput'),
  posMousePane: document.getElementById('posMousePane'),
  posFixedPane: document.getElementById('posFixedPane'),
  posListPane: document.getElementById('posListPane'),
  fixedXInput: document.getElementById('fixedXInput'),
  fixedYInput: document.getElementById('fixedYInput'),
  pickFixedBtn: document.getElementById('pickFixedBtn'),
  pickedDomainHint: document.getElementById('pickedDomainHint'),
  presetSelect: document.getElementById('presetSelect'),
  presetNewBtn: document.getElementById('presetNewBtn'),
  presetRenameBtn: document.getElementById('presetRenameBtn'),
  presetDeleteBtn: document.getElementById('presetDeleteBtn'),
  loadExampleMacroBtn: document.getElementById('loadExampleMacroBtn'),
  macroList: document.getElementById('macroList'),
  showEffectsToggle: document.getElementById('showEffectsToggle'),
  loopExtraRow: document.getElementById('loopExtraRow'),
  loopTimesField: document.getElementById('loopTimesField'),
  loopTimesInput: document.getElementById('loopTimesInput'),
  loopDelayInput: document.getElementById('loopDelayInput'),
  recordingsList: document.getElementById('recordingsList'),
  hotkeyClickerBtn: document.getElementById('hotkeyClickerBtn'),
  hotkeyRecordBtn: document.getElementById('hotkeyRecordBtn'),
  clearHotkeyClickerBtn: document.getElementById('clearHotkeyClickerBtn'),
  clearHotkeyRecordBtn: document.getElementById('clearHotkeyRecordBtn'),
  resetHotkeysBtn: document.getElementById('resetHotkeysBtn'),
  disableSingleKeyToggle: document.getElementById('disableSingleKeyToggle'),
  notifyFailureToggle: document.getElementById('notifyFailureToggle'),
  showErrorToastToggle: document.getElementById('showErrorToastToggle'),
  openChromeShortcutsBtn: document.getElementById('openChromeShortcutsBtn'),
  resetAllSettingsBtn: document.getElementById('resetAllSettingsBtn'),
  primaryCtaBtn: document.getElementById('primaryCtaBtn'),
  shortcutToggleKbd: document.getElementById('shortcutToggleKbd'),
  shortcutRecordKbd: document.getElementById('shortcutRecordKbd'),
  heroRecordKbd: document.getElementById('heroRecordKbd'),
  changeShortcutsBtn: document.getElementById('changeShortcutsBtn')
};

// =========================================================================
// Storage & Messaging Helpers
// =========================================================================
async function persistSettings() {
  settings = sanitizeSettings(settings);
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
}

async function persistRecordings() {
  await chrome.storage.local.set({ [STORAGE_KEYS.RECORDINGS]: recordings });
}

function renderAlert() {
  if (!lastAlert) {
    els.alertCard.classList.add('hidden');
    return;
  }
  els.alertTitle.textContent = lastAlert.title || 'Execution interrupted';
  els.alertMsg.textContent = lastAlert.message || '';
  if (lastAlert.hint) {
    els.alertHint.textContent = lastAlert.hint;
    els.alertHint.classList.remove('hidden');
  } else {
    els.alertHint.classList.add('hidden');
  }
  els.alertCard.classList.remove('hidden');
}

function renderBackgroundSession() {
  const showBg =
    activeSession &&
    activeSession.mode &&
    activeSession.mode !== 'idle' &&
    currentTabId !== null &&
    activeSession.tabId !== currentTabId;

  if (!showBg) {
    els.bgSessionBar.classList.add('hidden');
    return;
  }

  const label = activeSession.domain || `Tab #${activeSession.tabId}`;
  const modeLabel =
    activeSession.mode === 'playing'
      ? 'Playing'
      : activeSession.mode === 'recording'
        ? 'Recording'
        : 'Running';
  els.bgSessionText.textContent = `🔒 ${modeLabel} isolated on ${label}`;
  els.bgSessionBar.classList.remove('hidden');
}

async function forwardToActiveTab(payload) {
  const res = await chrome.runtime.sendMessage({ type: 'CPAC_POPUP_FORWARD', payload });
  if (!res || !res.ok) {
    if (res?.alert) {
      lastAlert = res.alert;
    } else {
      lastAlert = {
        title: 'Action failed / 無法執行',
        message: res?.error || 'Could not reach the active tab.',
        hint: 'Switch to a standard http:// or https:// webpage and try again.'
      };
    }
    renderAlert();
    return res;
  }
  lastAlert = null;
  renderAlert();
  if (res.state) {
    tabState = res.state;
    renderStatusAndCta();
  }
  return res;
}

// =========================================================================
// Rendering
// =========================================================================
function formatUnitValue(ms) {
  if (settings.intervalUnit === 'ms') return String(Math.round(ms));
  return String(Number((ms / 1000).toFixed(3)));
}

function parseUnitInput(rawVal, fallbackMs) {
  const n = Number(rawVal);
  if (!Number.isFinite(n) || n <= 0) return fallbackMs;
  const ms = settings.intervalUnit === 'ms' ? n : n * 1000;
  return Math.round(clampNumber(ms, 10, 3_600_000, fallbackMs));
}

function renderTheme() {
  document.documentElement.setAttribute('data-theme', settings.theme);
  const isLight = settings.theme === 'light';
  els.themeIconSun.classList.toggle('hidden', isLight);
  els.themeIconMoon.classList.toggle('hidden', !isLight);
}

function renderShortcutLabels() {
  const clickerLabel = settings.customHotkeys?.toggleClicker
    ? formatHotkey(settings.customHotkeys.toggleClicker)
    : globalShortcuts.toggleClicker;
  const recordLabel = settings.customHotkeys?.toggleRecording
    ? formatHotkey(settings.customHotkeys.toggleRecording)
    : globalShortcuts.toggleRecording;

  els.shortcutToggleKbd.textContent = clickerLabel;
  els.shortcutToggleKbd.title = `Global Chrome shortcut: ${globalShortcuts.toggleClicker}`;
  els.shortcutRecordKbd.textContent = recordLabel;
  els.shortcutRecordKbd.title = `Global Chrome shortcut: ${globalShortcuts.toggleRecording}`;
  els.heroRecordKbd.textContent = recordLabel;
}

function renderStatusAndCta() {
  const mode = tabState.mode || 'idle';
  els.statusDot.className = `status-dot ${mode === 'idle' ? '' : mode}`;

  let text = 'Ready';
  if (mode === 'running') {
    text = tabState.loopProgress ? `Running · ${tabState.loopProgress}` : 'Running';
  } else if (mode === 'recording') {
    text = 'Recording...';
  } else if (mode === 'playing') {
    text = tabState.loopProgress ? `Playing · Loop ${tabState.loopProgress}` : 'Playing...';
  } else if (mode === 'picking') {
    text = 'Picking coordinate...';
  }
  els.statusText.textContent = text;

  const showCta = activeViewTab !== 'settings';
  els.primaryCtaBtn.classList.toggle('hidden', !showCta);

  if (activeViewTab === 'clicker') {
    if (mode === 'running' || mode === 'playing') {
      els.primaryCtaBtn.textContent = settings.positionMode === 'list' ? 'Stop macro' : 'Stop clicking';
      els.primaryCtaBtn.classList.add('danger');
    } else {
      els.primaryCtaBtn.textContent = settings.positionMode === 'list' ? 'Start macro' : 'Start clicking';
      els.primaryCtaBtn.classList.remove('danger');
    }
  } else if (activeViewTab === 'recorder') {
    if (mode === 'recording') {
      els.primaryCtaBtn.textContent = 'Stop recording';
      els.primaryCtaBtn.classList.add('danger');
    } else {
      els.primaryCtaBtn.textContent = 'Start recording';
      els.primaryCtaBtn.classList.remove('danger');
    }
  }
}

function renderTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === activeViewTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  els.settingsToggle.classList.toggle('active', activeViewTab === 'settings');
  els.panelClicker.classList.toggle('hidden', activeViewTab !== 'clicker');
  els.panelRecorder.classList.toggle('hidden', activeViewTab !== 'recorder');
  els.panelSettings.classList.toggle('hidden', activeViewTab !== 'settings');
  renderStatusAndCta();
}

function renderClickerControls() {
  const isList = settings.positionMode === 'list';

  els.cardInterval.classList.toggle('hidden', isList);
  els.cardClick.classList.toggle('hidden', isList);
  els.macroCycleDelayRow.classList.toggle('hidden', !isList);

  document.querySelectorAll('[data-interval-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.intervalMode === settings.intervalMode);
  });
  els.intervalFixedRow.classList.toggle('hidden', settings.intervalMode !== 'fixed');
  els.intervalRandomRow.classList.toggle('hidden', settings.intervalMode !== 'random');

  document.querySelectorAll('[data-toggle-unit]').forEach((btn) => {
    btn.textContent = settings.intervalUnit;
  });
  const stepAttr = settings.intervalUnit === 'ms' ? '10' : '0.05';
  const minAttr = settings.intervalUnit === 'ms' ? '10' : '0.01';
  [els.fixedIntervalInput, els.randomMinInput, els.randomMaxInput].forEach((inp) => {
    inp.step = stepAttr;
    inp.min = minAttr;
  });
  els.fixedIntervalInput.value = formatUnitValue(settings.fixedIntervalMs);
  els.randomMinInput.value = formatUnitValue(settings.randomMinMs);
  els.randomMaxInput.value = formatUnitValue(settings.randomMaxMs);

  document.querySelectorAll('[data-click-button]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.clickButton === settings.clickButton);
  });
  document.querySelectorAll('[data-click-type]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.clickType === settings.clickType);
  });

  document.querySelectorAll('[data-repeat-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.repeatMode === settings.repeatMode);
  });
  els.repeatTimesRow.classList.toggle('hidden', settings.repeatMode !== 'times');
  els.repeatTimesInput.value = String(settings.repeatTimes);
  els.macroCycleDelayInput.value = String(settings.macroCycleDelayMs);

  document.querySelectorAll('[data-position-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.positionMode === settings.positionMode);
  });
  els.posMousePane.classList.toggle('hidden', settings.positionMode !== 'mouse');
  els.posFixedPane.classList.toggle('hidden', settings.positionMode !== 'fixed');
  els.posListPane.classList.toggle('hidden', settings.positionMode !== 'list');

  els.fixedXInput.value = String(settings.fixedPoint.x);
  els.fixedYInput.value = String(settings.fixedPoint.y);
  if (settings.fixedPoint.domain) {
    const sameSite = currentDomain && settings.fixedPoint.domain === currentDomain;
    els.pickedDomainHint.className = sameSite ? 'hint-text ok' : 'hint-text';
    els.pickedDomainHint.textContent = sameSite
      ? `Picked on ${settings.fixedPoint.domain}. Ready for this site.`
      : `Picked on ${settings.fixedPoint.domain}. Pick again for this site.`;
  } else {
    els.pickedDomainHint.className = 'hint-text';
    els.pickedDomainHint.textContent = 'Click "Pick on page" to select coordinates visually.';
  }

  els.showEffectsToggle.checked = settings.showEffects;

  renderMacroBuilder();
}

function renderMacroBuilder() {
  els.presetSelect.innerHTML = '';
  for (const preset of settings.macroPresets) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = `${preset.name} (${preset.steps.length})`;
    if (preset.id === settings.activePresetId) opt.selected = true;
    els.presetSelect.appendChild(opt);
  }
  els.presetDeleteBtn.disabled = settings.macroPresets.length <= 1;

  const activePreset = getActivePreset(settings);
  els.macroList.innerHTML = '';

  if (!activePreset || activePreset.steps.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No steps yet. Add Mouse, Keyboard, or Dummy steps above, or click "Example".';
    els.macroList.appendChild(empty);
    return;
  }

  activePreset.steps.forEach((step, index) => {
    const card = document.createElement('div');
    card.className = 'step-card';
    card.dataset.stepId = step.id;

    const head = document.createElement('div');
    head.className = 'step-head';

    const title = document.createElement('div');
    title.className = 'step-title';
    const idxEl = document.createElement('span');
    idxEl.className = 'step-index';
    idxEl.textContent = `#${index + 1}`;
    const badge = document.createElement('span');
    badge.className = `step-badge ${step.type}`;
    badge.textContent = step.type === 'keyboard' ? 'KEY' : step.type.toUpperCase();
    title.append(idxEl, badge);

    const acts = document.createElement('div');
    acts.className = 'step-actions';

    const mkAct = (label, tip, cls, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `step-act-btn ${cls || ''}`;
      b.textContent = label;
      b.title = tip;
      b.addEventListener('click', onClick);
      return b;
    };

    acts.append(
      mkAct('↑', 'Move up', '', () => moveStep(index, -1)),
      mkAct('↓', 'Move down', '', () => moveStep(index, 1)),
      mkAct('⧉', 'Duplicate step', '', () => duplicateStep(index)),
      mkAct('×', 'Remove step', 'del', () => removeStep(index))
    );

    head.append(title, acts);
    card.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'step-grid';

    if (step.type === 'mouse') {
      const targetSel = document.createElement('select');
      targetSel.className = 'step-select';
      targetSel.innerHTML = `
        <option value="cursor" ${step.target === 'cursor' ? 'selected' : ''}>Cursor</option>
        <option value="fixed" ${step.target === 'fixed' ? 'selected' : ''}>X / Y</option>
      `;
      targetSel.addEventListener('change', () => {
        step.target = targetSel.value;
        persistSettings();
        renderMacroBuilder();
      });
      grid.appendChild(targetSel);

      if (step.target === 'fixed') {
        const xInp = document.createElement('input');
        xInp.type = 'number';
        xInp.className = 'step-input num';
        xInp.value = String(step.x);
        xInp.title = 'X coordinate';
        xInp.addEventListener('change', () => {
          step.x = Math.round(clampNumber(xInp.value, 0, 100000, step.x));
          persistSettings();
        });

        const yInp = document.createElement('input');
        yInp.type = 'number';
        yInp.className = 'step-input num';
        yInp.value = String(step.y);
        yInp.title = 'Y coordinate';
        yInp.addEventListener('change', () => {
          step.y = Math.round(clampNumber(yInp.value, 0, 100000, step.y));
          persistSettings();
        });

        const pickBtn = document.createElement('button');
        pickBtn.type = 'button';
        pickBtn.className = 'step-pick-btn';
        pickBtn.textContent = 'Pick';
        pickBtn.title = 'Pick X/Y directly on page';
        pickBtn.addEventListener('click', () => startStepPicker(activePreset.id, step.id));

        grid.append(xInp, yInp, pickBtn);
      }

      const btnSel = document.createElement('select');
      btnSel.className = 'step-select';
      btnSel.innerHTML = `
        <option value="left" ${step.button === 'left' ? 'selected' : ''}>Left</option>
        <option value="middle" ${step.button === 'middle' ? 'selected' : ''}>Middle</option>
        <option value="right" ${step.button === 'right' ? 'selected' : ''}>Right</option>
      `;
      btnSel.addEventListener('change', () => {
        step.button = btnSel.value;
        persistSettings();
      });

      const actSel = document.createElement('select');
      actSel.className = 'step-select';
      actSel.innerHTML = `
        <option value="click" ${step.action === 'click' ? 'selected' : ''}>Click</option>
        <option value="double" ${step.action === 'double' ? 'selected' : ''}>Double</option>
        <option value="down" ${step.action === 'down' ? 'selected' : ''}>Down</option>
        <option value="up" ${step.action === 'up' ? 'selected' : ''}>Up</option>
      `;
      actSel.addEventListener('change', () => {
        step.action = actSel.value;
        persistSettings();
      });

      const delayInp = document.createElement('input');
      delayInp.type = 'number';
      delayInp.className = 'step-input delay';
      delayInp.min = '0';
      delayInp.step = '10';
      delayInp.value = String(step.delayMs);
      delayInp.title = 'Delay after this step (ms)';
      delayInp.addEventListener('change', () => {
        step.delayMs = Math.round(clampNumber(delayInp.value, 0, 3_600_000, step.delayMs));
        delayInp.value = String(step.delayMs);
        persistSettings();
      });

      const unit = document.createElement('span');
      unit.className = 'step-unit';
      unit.textContent = 'ms';

      grid.append(btnSel, actSel, delayInp, unit);
    } else if (step.type === 'keyboard') {
      const capBtn = document.createElement('button');
      capBtn.type = 'button';
      const isCapturing = capturingStepId === step.id;
      capBtn.className = `key-capture-btn ${isCapturing ? 'capturing' : ''}`;
      capBtn.textContent = isCapturing ? 'Press key...' : formatKeyCombo(step);
      capBtn.title = 'Click, then press any key on your keyboard to bind';
      capBtn.addEventListener('click', () => {
        capturingHotkeySlot = null;
        capturingStepId = capturingStepId === step.id ? null : step.id;
        renderMacroBuilder();
      });

      const actSel = document.createElement('select');
      actSel.className = 'step-select';
      actSel.innerHTML = `
        <option value="press" ${step.action === 'press' ? 'selected' : ''}>Press (↓+↑)</option>
        <option value="down" ${step.action === 'down' ? 'selected' : ''}>Key Down</option>
        <option value="up" ${step.action === 'up' ? 'selected' : ''}>Key Up</option>
      `;
      actSel.addEventListener('change', () => {
        step.action = actSel.value;
        persistSettings();
      });

      const delayInp = document.createElement('input');
      delayInp.type = 'number';
      delayInp.className = 'step-input delay';
      delayInp.min = '0';
      delayInp.step = '10';
      delayInp.value = String(step.delayMs);
      delayInp.title = 'Delay after this key step (ms)';
      delayInp.addEventListener('change', () => {
        step.delayMs = Math.round(clampNumber(delayInp.value, 0, 3_600_000, step.delayMs));
        delayInp.value = String(step.delayMs);
        persistSettings();
      });

      const unit = document.createElement('span');
      unit.className = 'step-unit';
      unit.textContent = 'ms';

      grid.append(capBtn, actSel, delayInp, unit);
    } else {
      const waitLbl = document.createElement('span');
      waitLbl.className = 'step-unit';
      waitLbl.textContent = 'Wait';

      const delayInp = document.createElement('input');
      delayInp.type = 'number';
      delayInp.className = 'step-input delay';
      delayInp.min = '10';
      delayInp.step = '50';
      delayInp.value = String(step.delayMs);
      delayInp.title = 'Wait duration (ms)';
      delayInp.addEventListener('change', () => {
        step.delayMs = Math.round(clampNumber(delayInp.value, 10, 3_600_000, step.delayMs));
        delayInp.value = String(step.delayMs);
        persistSettings();
      });

      const unit = document.createElement('span');
      unit.className = 'step-unit';
      unit.textContent = 'ms (idle delay)';

      grid.append(waitLbl, delayInp, unit);
    }

    card.appendChild(grid);
    els.macroList.appendChild(card);
  });
}

function renderRecorderControls() {
  document.querySelectorAll('[data-rec-opt]').forEach((chip) => {
    const key = chip.dataset.recOpt;
    chip.classList.toggle('active', Boolean(settings.recordOptions[key]));
  });

  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.speed) === settings.playbackSpeed);
  });

  document.querySelectorAll('[data-loop-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.loopMode === settings.playbackLoopMode);
  });
  const showLoopExtra = settings.playbackLoopMode !== 'once';
  els.loopExtraRow.classList.toggle('hidden', !showLoopExtra);
  els.loopTimesField.classList.toggle('hidden', settings.playbackLoopMode !== 'times');
  els.loopTimesInput.value = String(settings.playbackLoopTimes);
  els.loopDelayInput.value = String(settings.playbackLoopDelayMs);

  renderRecordingsList();
}

function renderRecordingsList() {
  els.recordingsList.innerHTML = '';

  if (recordings.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No recordings yet.';
    els.recordingsList.appendChild(empty);
    return;
  }

  recordings.forEach((rec) => {
    const isPlayingThis = tabState.mode === 'playing' && tabState.recordingId === rec.id;
    const item = document.createElement('div');
    item.className = `rec-item ${isPlayingThis ? 'playing' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'rec-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'rec-name-row';
    const nameEl = document.createElement('span');
    nameEl.className = 'rec-name';
    nameEl.textContent = rec.name;
    nameRow.appendChild(nameEl);

    const sub = document.createElement('div');
    sub.className = 'rec-sub';
    const parts = [rec.domain || 'page', formatDuration(rec.durationMs)];
    const clicks = rec.stats?.clicks || 0;
    const keys = rec.stats?.keys || 0;
    if (clicks > 0 || keys === 0) parts.push(`${clicks} ${clicks === 1 ? 'click' : 'clicks'}`);
    if (keys > 0) parts.push(`${keys} ${keys === 1 ? 'key' : 'keys'} (↓/↑)`);
    if (isPlayingThis && tabState.loopProgress) parts.push(`Loop ${tabState.loopProgress}`);
    sub.textContent = parts.join(' · ');

    meta.append(nameRow, sub);

    const actions = document.createElement('div');
    actions.className = 'rec-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = `rec-btn ${isPlayingThis ? 'stop' : 'play'}`;
    playBtn.title = isPlayingThis ? 'Stop playback' : 'Play recording';
    playBtn.textContent = isPlayingThis ? '■' : '▶';
    playBtn.addEventListener('click', () => {
      if (isPlayingThis) {
        forwardToActiveTab({ type: 'CPAC_STOP_ALL' });
      } else {
        forwardToActiveTab({
          type: 'CPAC_START_PLAYBACK',
          payload: {
            recording: rec,
            speed: settings.playbackSpeed,
            loopMode: settings.playbackLoopMode,
            loopTimes: settings.playbackLoopTimes,
            loopDelayMs: settings.playbackLoopDelayMs,
            showEffects: settings.showEffects
          }
        });
      }
    });

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'rec-btn rename';
    renameBtn.title = 'Rename recording';
    renameBtn.textContent = '✎';
    renameBtn.addEventListener('click', async () => {
      const nextName = window.prompt('Rename recording:', rec.name);
      if (nextName && nextName.trim()) {
        rec.name = nextName.trim().slice(0, 60);
        await persistRecordings();
        renderRecordingsList();
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'rec-btn delete';
    delBtn.title = 'Delete recording';
    delBtn.textContent = '🗑';
    delBtn.addEventListener('click', async () => {
      recordings = recordings.filter((r) => r.id !== rec.id);
      await persistRecordings();
      renderRecordingsList();
    });

    actions.append(playBtn, renameBtn, delBtn);
    item.append(meta, actions);
    els.recordingsList.appendChild(item);
  });
}

function renderSettingsControls() {
  const isCapClicker = capturingHotkeySlot === 'toggleClicker';
  const isCapRecord = capturingHotkeySlot === 'toggleRecording';

  els.hotkeyClickerBtn.classList.toggle('capturing', isCapClicker);
  els.hotkeyClickerBtn.textContent = isCapClicker
    ? 'Press key...'
    : formatHotkey(settings.customHotkeys?.toggleClicker);

  els.hotkeyRecordBtn.classList.toggle('capturing', isCapRecord);
  els.hotkeyRecordBtn.textContent = isCapRecord
    ? 'Press key...'
    : formatHotkey(settings.customHotkeys?.toggleRecording);

  els.disableSingleKeyToggle.checked = settings.disableSingleKeyWhileTyping;
  els.notifyFailureToggle.checked = settings.notifyOnFailure;
  els.showErrorToastToggle.checked = settings.showErrorToast;
  renderShortcutLabels();
}

function renderAll() {
  renderTheme();
  renderTabs();
  renderAlert();
  renderBackgroundSession();
  renderClickerControls();
  renderRecorderControls();
  renderSettingsControls();
  renderStatusAndCta();
}

// =========================================================================
// Macro List Actions
// =========================================================================
function addStep(type) {
  const preset = getActivePreset(settings);
  if (!preset) return;
  preset.steps.push(createMacroStep(type));
  persistSettings();
  renderMacroBuilder();
  els.macroList.scrollTop = els.macroList.scrollHeight;
}

function moveStep(index, delta) {
  const preset = getActivePreset(settings);
  if (!preset) return;
  const target = index + delta;
  if (target < 0 || target >= preset.steps.length) return;
  const [moved] = preset.steps.splice(index, 1);
  preset.steps.splice(target, 0, moved);
  persistSettings();
  renderMacroBuilder();
}

function duplicateStep(index) {
  const preset = getActivePreset(settings);
  if (!preset) return;
  const orig = preset.steps[index];
  if (!orig) return;
  const copy = createMacroStep(orig.type, { ...orig, id: makeId('step') });
  preset.steps.splice(index + 1, 0, copy);
  persistSettings();
  renderMacroBuilder();
}

function removeStep(index) {
  const preset = getActivePreset(settings);
  if (!preset) return;
  preset.steps.splice(index, 1);
  persistSettings();
  renderMacroBuilder();
}

async function startStepPicker(presetId, stepId) {
  const res = await forwardToActiveTab({
    type: 'CPAC_START_PICKER',
    context: { purpose: 'macro_step', presetId, stepId }
  });
  if (res && res.ok) {
    window.close();
  }
}

// Unified key capture listener for both Macro Keyboard Steps & Settings Custom Hotkeys
window.addEventListener(
  'keydown',
  (e) => {
    if (!capturingStepId && !capturingHotkeySlot) return;
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;

    e.preventDefault();
    e.stopPropagation();

    if (capturingHotkeySlot) {
      if (e.key === 'Escape') {
        capturingHotkeySlot = null;
        renderSettingsControls();
        return;
      }
      settings.customHotkeys[capturingHotkeySlot] = {
        key: e.key,
        code: e.code || e.key,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey
      };
      capturingHotkeySlot = null;
      persistSettings();
      renderSettingsControls();
      return;
    }

    if (capturingStepId) {
      const preset = getActivePreset(settings);
      const step = preset?.steps.find((s) => s.id === capturingStepId);
      if (step && step.type === 'keyboard') {
        step.key = e.key;
        step.code = e.code || e.key;
        step.keyCode = e.keyCode || inferKeyCode(e.key, e.code);
        step.modifiers = {
          ctrl: e.ctrlKey,
          alt: e.altKey,
          shift: e.shiftKey,
          meta: e.metaKey
        };
        persistSettings();
      }
      capturingStepId = null;
      renderMacroBuilder();
    }
  },
  true
);

// =========================================================================
// Event Wiring
// =========================================================================
function bindEvents() {
  // Theme toggle
  els.themeToggle.addEventListener('click', () => {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    persistSettings();
    renderTheme();
  });

  // Settings gear toggle
  els.settingsToggle.addEventListener('click', () => {
    activeViewTab = activeViewTab === 'settings' ? settings.activeTab : 'settings';
    renderTabs();
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeViewTab = btn.dataset.tab;
      if (activeViewTab === 'clicker' || activeViewTab === 'recorder') {
        settings.activeTab = activeViewTab;
        persistSettings();
      }
      renderTabs();
    });
  });

  // Dismiss alert card & clear red "!" badge
  els.alertDismissBtn.addEventListener('click', async () => {
    lastAlert = null;
    renderAlert();
    await chrome.runtime.sendMessage({ type: 'CPAC_DISMISS_ALERT' }).catch(() => {});
  });

  // Stop background isolated session running on another tab
  els.bgSessionStopBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    await chrome.runtime.sendMessage({ type: 'CPAC_STOP_TARGET_TAB', tabId: activeSession.tabId });
    activeSession = null;
    renderBackgroundSession();
  });

  // Interval mode
  document.querySelectorAll('[data-interval-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.intervalMode = btn.dataset.intervalMode;
      persistSettings();
      renderClickerControls();
    });
  });

  document.querySelectorAll('[data-toggle-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.intervalUnit = settings.intervalUnit === 's' ? 'ms' : 's';
      persistSettings();
      renderClickerControls();
    });
  });

  els.fixedIntervalInput.addEventListener('change', () => {
    settings.fixedIntervalMs = parseUnitInput(els.fixedIntervalInput.value, settings.fixedIntervalMs);
    persistSettings();
    renderClickerControls();
  });

  els.randomMinInput.addEventListener('change', () => {
    settings.randomMinMs = parseUnitInput(els.randomMinInput.value, settings.randomMinMs);
    if (settings.randomMaxMs < settings.randomMinMs) settings.randomMaxMs = settings.randomMinMs;
    persistSettings();
    renderClickerControls();
  });

  els.randomMaxInput.addEventListener('change', () => {
    settings.randomMaxMs = parseUnitInput(els.randomMaxInput.value, settings.randomMaxMs);
    if (settings.randomMaxMs < settings.randomMinMs) settings.randomMinMs = settings.randomMaxMs;
    persistSettings();
    renderClickerControls();
  });

  // Click button & type
  document.querySelectorAll('[data-click-button]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.clickButton = btn.dataset.clickButton;
      persistSettings();
      renderClickerControls();
    });
  });

  document.querySelectorAll('[data-click-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.clickType = btn.dataset.clickType;
      persistSettings();
      renderClickerControls();
    });
  });

  // Repeat
  document.querySelectorAll('[data-repeat-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.repeatMode = btn.dataset.repeatMode;
      persistSettings();
      renderClickerControls();
    });
  });

  els.repeatTimesInput.addEventListener('change', () => {
    settings.repeatTimes = Math.round(clampNumber(els.repeatTimesInput.value, 1, 1_000_000, settings.repeatTimes));
    persistSettings();
    renderClickerControls();
  });

  els.macroCycleDelayInput.addEventListener('change', () => {
    settings.macroCycleDelayMs = Math.round(clampNumber(els.macroCycleDelayInput.value, 0, 600_000, 0));
    persistSettings();
    renderClickerControls();
  });

  // Position mode
  document.querySelectorAll('[data-position-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.positionMode = btn.dataset.positionMode;
      persistSettings();
      renderClickerControls();
      renderStatusAndCta();
    });
  });

  // Fixed point
  els.fixedXInput.addEventListener('change', () => {
    settings.fixedPoint.x = Math.round(clampNumber(els.fixedXInput.value, 0, 100000, 0));
    persistSettings();
  });

  els.fixedYInput.addEventListener('change', () => {
    settings.fixedPoint.y = Math.round(clampNumber(els.fixedYInput.value, 0, 100000, 0));
    persistSettings();
  });

  els.pickFixedBtn.addEventListener('click', async () => {
    const res = await forwardToActiveTab({
      type: 'CPAC_START_PICKER',
      context: { purpose: 'fixed_point' }
    });
    if (res && res.ok) {
      window.close();
    }
  });

  // Macro presets
  els.presetSelect.addEventListener('change', () => {
    settings.activePresetId = els.presetSelect.value;
    persistSettings();
    renderMacroBuilder();
  });

  els.presetNewBtn.addEventListener('click', () => {
    const name = window.prompt('New macro name:', `Macro ${settings.macroPresets.length + 1}`);
    if (!name || !name.trim()) return;
    const preset = { id: makeId('preset'), name: name.trim().slice(0, 60), steps: [] };
    settings.macroPresets.push(preset);
    settings.activePresetId = preset.id;
    persistSettings();
    renderMacroBuilder();
  });

  els.presetRenameBtn.addEventListener('click', () => {
    const preset = getActivePreset(settings);
    if (!preset) return;
    const name = window.prompt('Rename macro:', preset.name);
    if (!name || !name.trim()) return;
    preset.name = name.trim().slice(0, 60);
    persistSettings();
    renderMacroBuilder();
  });

  els.presetDeleteBtn.addEventListener('click', () => {
    if (settings.macroPresets.length <= 1) return;
    settings.macroPresets = settings.macroPresets.filter((p) => p.id !== settings.activePresetId);
    settings.activePresetId = settings.macroPresets[0].id;
    persistSettings();
    renderMacroBuilder();
  });

  document.querySelectorAll('[data-add-step]').forEach((btn) => {
    btn.addEventListener('click', () => addStep(btn.dataset.addStep));
  });

  els.loadExampleMacroBtn.addEventListener('click', () => {
    const preset = getActivePreset(settings);
    if (!preset) return;
    preset.steps = createExampleMacroSteps();
    persistSettings();
    renderMacroBuilder();
  });

  els.showEffectsToggle.addEventListener('change', () => {
    settings.showEffects = els.showEffectsToggle.checked;
    persistSettings();
  });

  // Record option chips
  document.querySelectorAll('[data-rec-opt]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.recOpt;
      settings.recordOptions[key] = !settings.recordOptions[key];
      persistSettings();
      renderRecorderControls();
    });
  });

  // Playback speed & loop
  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.playbackSpeed = Number(btn.dataset.speed);
      persistSettings();
      renderRecorderControls();
    });
  });

  document.querySelectorAll('[data-loop-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.playbackLoopMode = btn.dataset.loopMode;
      persistSettings();
      renderRecorderControls();
    });
  });

  els.loopTimesInput.addEventListener('change', () => {
    settings.playbackLoopTimes = Math.round(clampNumber(els.loopTimesInput.value, 1, 100_000, 3));
    persistSettings();
    renderRecorderControls();
  });

  els.loopDelayInput.addEventListener('change', () => {
    settings.playbackLoopDelayMs = Math.round(clampNumber(els.loopDelayInput.value, 0, 600_000, 200));
    persistSettings();
    renderRecorderControls();
  });

  // Settings Panel: Custom Hotkeys
  document.querySelectorAll('[data-hotkey-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      capturingStepId = null;
      const slot = btn.dataset.hotkeySlot;
      capturingHotkeySlot = capturingHotkeySlot === slot ? null : slot;
      renderSettingsControls();
    });
  });

  els.clearHotkeyClickerBtn.addEventListener('click', () => {
    settings.customHotkeys.toggleClicker = null;
    capturingHotkeySlot = null;
    persistSettings();
    renderSettingsControls();
  });

  els.clearHotkeyRecordBtn.addEventListener('click', () => {
    settings.customHotkeys.toggleRecording = null;
    capturingHotkeySlot = null;
    persistSettings();
    renderSettingsControls();
  });

  els.resetHotkeysBtn.addEventListener('click', () => {
    settings.customHotkeys = createDefaultCustomHotkeys();
    capturingHotkeySlot = null;
    persistSettings();
    renderSettingsControls();
  });

  els.disableSingleKeyToggle.addEventListener('change', () => {
    settings.disableSingleKeyWhileTyping = els.disableSingleKeyToggle.checked;
    persistSettings();
  });

  els.notifyFailureToggle.addEventListener('change', () => {
    settings.notifyOnFailure = els.notifyFailureToggle.checked;
    persistSettings();
  });

  els.showErrorToastToggle.addEventListener('change', () => {
    settings.showErrorToast = els.showErrorToastToggle.checked;
    persistSettings();
  });

  els.openChromeShortcutsBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  els.resetAllSettingsBtn.addEventListener('click', () => {
    settings = createDefaultSettings();
    persistSettings();
    renderAll();
  });

  // Primary CTA — uses sleep-safe authoritative Toggle handlers so Stop ALWAYS wins when active
  els.primaryCtaBtn.addEventListener('click', async () => {
    if (activeViewTab === 'clicker') {
      if (tabState.mode === 'running' || tabState.mode === 'playing') {
        await forwardToActiveTab({ type: 'CPAC_STOP_ALL' });
      } else {
        const res = await chrome.runtime.sendMessage({
          type: 'CPAC_POPUP_TOGGLE_CLICKER',
          settings
        });
        if (!res || !res.ok) {
          lastAlert = res?.alert || {
            title: 'Action failed / 無法執行',
            message: res?.error || 'Could not reach the active tab.',
            hint: 'Switch to a standard http:// or https:// webpage and try again.'
          };
          renderAlert();
        } else {
          lastAlert = null;
          renderAlert();
          if (res.state) {
            tabState = res.state;
            renderStatusAndCta();
          }
        }
      }
    } else if (activeViewTab === 'recorder') {
      if (tabState.mode === 'recording') {
        await forwardToActiveTab({ type: 'CPAC_STOP_RECORDING', save: true });
      } else {
        const res = await chrome.runtime.sendMessage({
          type: 'CPAC_POPUP_TOGGLE_RECORDING',
          options: settings.recordOptions
        });
        if (!res || !res.ok) {
          lastAlert = res?.alert || {
            title: 'Recording failed / 無法錄製',
            message: res?.error || 'Could not reach the active tab.',
            hint: 'Switch to a standard http:// or https:// webpage and try again.'
          };
          renderAlert();
        } else if (res.state?.mode === 'recording') {
          window.close();
        } else if (res.state) {
          tabState = res.state;
          renderStatusAndCta();
        }
      }
    }
  });

  // Footer Change link -> jump to Settings tab directly for custom hotkeys (with Chrome shortcuts inside)
  els.changeShortcutsBtn.addEventListener('click', () => {
    activeViewTab = 'settings';
    renderTabs();
  });
}

// =========================================================================
// Live Sync from Background Worker
// =========================================================================
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || typeof msg.type !== 'string') return;
  if (msg.type === 'CPAC_POPUP_STATE_BROADCAST') {
    if (msg.tabId === currentTabId && msg.state) {
      tabState = msg.state;
    }
    if ('activeSession' in msg) {
      activeSession = msg.activeSession;
    }
    renderStatusAndCta();
    renderBackgroundSession();
    renderRecordingsList();
  } else if (msg.type === 'CPAC_ALERT_UPDATED') {
    lastAlert = msg.alert || null;
    renderAlert();
  } else if (msg.type === 'CPAC_SETTINGS_UPDATED' && msg.settings) {
    settings = sanitizeSettings(msg.settings);
    renderAll();
  } else if (msg.type === 'CPAC_RECORDINGS_UPDATED') {
    chrome.storage.local.get(STORAGE_KEYS.RECORDINGS).then((data) => {
      recordings = Array.isArray(data[STORAGE_KEYS.RECORDINGS]) ? data[STORAGE_KEYS.RECORDINGS] : [];
      renderRecordingsList();
    });
  }
});

// =========================================================================
// Bootstrap
// =========================================================================
async function init() {
  bindEvents();

  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.RECORDINGS,
    STORAGE_KEYS.LAST_ALERT
  ]);
  settings = sanitizeSettings(stored[STORAGE_KEYS.SETTINGS]);
  recordings = Array.isArray(stored[STORAGE_KEYS.RECORDINGS]) ? stored[STORAGE_KEYS.RECORDINGS] : [];
  lastAlert = stored[STORAGE_KEYS.LAST_ALERT] || null;
  activeViewTab = settings.activeTab || 'clicker';

  try {
    const cmds = await chrome.commands.getAll();
    for (const cmd of cmds) {
      if (cmd.name === 'toggle-autoclicker' && cmd.shortcut) {
        globalShortcuts.toggleClicker = cmd.shortcut;
      }
      if (cmd.name === 'toggle-recording' && cmd.shortcut) {
        globalShortcuts.toggleRecording = cmd.shortcut;
      }
    }
  } catch {
    // Keep defaults
  }

  try {
    const status = await chrome.runtime.sendMessage({ type: 'CPAC_POPUP_GET_STATUS' });
    if (status && status.ok) {
      currentTabId = status.tabId ?? null;
      currentDomain = status.domain || '';
      tabState = status.state || { mode: 'idle' };
      activeSession = status.activeSession || null;
      if ('lastAlert' in status) lastAlert = status.lastAlert;
    }
  } catch {
    // Fallback
  }

  renderAll();
}

init();
