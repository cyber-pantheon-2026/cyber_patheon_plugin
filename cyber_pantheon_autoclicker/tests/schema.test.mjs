import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyRestrictedUrl,
  computeNextIntervalMs,
  createDefaultSettings,
  createExampleMacroSteps,
  createMacroStep,
  formatDuration,
  formatHotkey,
  formatKeyCombo,
  getActivePreset,
  inferKeyCode,
  isInjectableUrl,
  isSingleKeyHotkey,
  matchesHotkey,
  sanitizeSettings,
  summarizeRecordingEvents,
  validateStartConfig
} from '../extension/shared/schema.js';

test('default settings and sanitization enforce safe bounds and preserve cleared hotkeys', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.theme, 'dark');
  assert.equal(defaults.positionMode, 'mouse');
  assert.equal(defaults.playbackLoopMode, 'once');
  assert.equal(defaults.customHotkeys.toggleClicker.code, 'F6');
  assert.equal(defaults.disableSingleKeyWhileTyping, true);
  assert.equal(defaults.notifyOnFailure, true);

  const sanitized = sanitizeSettings({
    theme: 'light',
    intervalMode: 'fixed',
    fixedIntervalMs: 2, // below MIN_INTERVAL_MS (10)
    randomMinMs: 800,
    randomMaxMs: 200, // swapped -> should align max >= min
    playbackSpeed: 99, // invalid -> fallback 1
    customHotkeys: {
      toggleClicker: null, // explicitly cleared
      toggleRecording: { key: 'q', code: 'KeyQ', alt: true }
    }
  });

  assert.equal(sanitized.theme, 'light');
  assert.equal(sanitized.fixedIntervalMs, 10);
  assert.equal(sanitized.randomMinMs, 800);
  assert.equal(sanitized.randomMaxMs, 800);
  assert.equal(sanitized.playbackSpeed, 1);
  assert.equal(sanitized.customHotkeys.toggleClicker, null);
  assert.equal(formatHotkey(sanitized.customHotkeys.toggleRecording), 'Alt+Q');
});

test('computeNextIntervalMs supports fixed and deterministic random ranges', () => {
  assert.equal(computeNextIntervalMs({ intervalMode: 'fixed', fixedIntervalMs: 250 }), 250);
  assert.equal(
    computeNextIntervalMs({ intervalMode: 'random', randomMinMs: 100, randomMaxMs: 500 }, () => 0),
    100
  );
  assert.equal(
    computeNextIntervalMs({ intervalMode: 'random', randomMinMs: 100, randomMaxMs: 500 }, () => 0.5),
    300
  );
  assert.equal(
    computeNextIntervalMs({ intervalMode: 'random', randomMinMs: 100, randomMaxMs: 500 }, () => 0.999999),
    500
  );
});

test('macro steps and example macro cover Mouse, Dummy, and Keyboard Down/Up/Press', () => {
  const example = createExampleMacroSteps();
  assert.equal(example.length, 3);
  assert.equal(example[0].type, 'mouse');
  assert.equal(example[0].delayMs, 100);
  assert.equal(example[1].type, 'dummy');
  assert.equal(example[1].delayMs, 100);
  assert.equal(example[2].type, 'keyboard');
  assert.equal(example[2].key, 'y');
  assert.equal(example[2].keyCode, 89);

  const downStep = createMacroStep('keyboard', {
    key: 'w',
    code: 'KeyW',
    action: 'down',
    modifiers: { ctrl: true }
  });
  assert.equal(downStep.action, 'down');
  assert.equal(formatKeyCombo(downStep), 'Ctrl+W');
  assert.equal(inferKeyCode('Enter', 'Enter'), 13);
});

test('hotkey formatting, matching, and single-key detection work accurately', () => {
  const f8 = { key: 'F8', code: 'F8', ctrl: false, alt: false, shift: false, meta: false };
  const altQ = { key: 'q', code: 'KeyQ', ctrl: false, alt: true, shift: false, meta: false };

  assert.equal(formatHotkey(f8), 'F8');
  assert.equal(isSingleKeyHotkey(f8), true);
  assert.equal(matchesHotkey({ code: 'F8', key: 'F8', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }, f8), true);
  assert.equal(matchesHotkey({ code: 'F8', key: 'F8', ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }, f8), false);

  assert.equal(formatHotkey(altQ), 'Alt+Q');
  assert.equal(isSingleKeyHotkey(altQ), false);
  assert.equal(matchesHotkey({ code: 'KeyQ', key: 'q', ctrlKey: false, altKey: true, shiftKey: false, metaKey: false }, altQ), true);
});

test('summarizeRecordingEvents accurately counts clicks and separate keydown/keyup events', () => {
  const summary = summarizeRecordingEvents([
    { type: 'mousemove', t: 0, x: 10, y: 10 },
    { type: 'mousedown', t: 50, x: 10, y: 10, button: 0 },
    { type: 'mouseup', t: 90, x: 10, y: 10, button: 0 },
    { type: 'keydown', t: 120, key: 'k', code: 'KeyK' },
    { type: 'keyup', t: 420, key: 'k', code: 'KeyK' },
    { type: 'wheel', t: 500, x: 10, y: 10, deltaY: 120 }
  ]);

  assert.equal(summary.durationMs, 500);
  assert.equal(summary.clicks, 1);
  assert.equal(summary.keys, 1);
  assert.equal(summary.keyDowns, 1);
  assert.equal(summary.keyUps, 1);
  assert.equal(summary.moves, 1);
  assert.equal(summary.scrolls, 1);
  assert.equal(formatDuration(2600), '2.6 s');
});

test('URL classification and pre-flight validation catch restricted pages, empty macros, and out-of-bounds coords', () => {
  assert.equal(isInjectableUrl('https://example.com/game'), true);
  assert.equal(isInjectableUrl('http://127.0.0.1:8080/test'), true);
  assert.equal(isInjectableUrl('chrome://extensions'), false);
  assert.equal(isInjectableUrl('https://chromewebstore.google.com/detail/xyz'), false);
  assert.equal(isInjectableUrl('https://example.com/doc.pdf'), false);
  assert.equal(classifyRestrictedUrl('chrome://settings')?.code, 'RESTRICTED_PAGE');

  const s = createDefaultSettings();
  s.positionMode = 'list';
  getActivePreset(s).steps = [];
  assert.equal(validateStartConfig(s, { width: 1280, height: 800 })?.code, 'EMPTY_MACRO');

  s.positionMode = 'fixed';
  s.fixedPoint = { x: 5000, y: 5000, domain: 'example.com' };
  assert.equal(validateStartConfig(s, { width: 1280, height: 800 })?.code, 'COORDS_OUT_OF_BOUNDS');

  s.fixedPoint = { x: 200, y: 200, domain: 'example.com' };
  assert.equal(validateStartConfig(s, { width: 1280, height: 800 }), null);
});
