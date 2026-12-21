#!/usr/bin/env python3
"""
Real Chrome Extension E2E Verification + Chrome Web Store Screenshot Generator
for Cyber Pantheon Auto Clicker (Manifest V3).

Verifies:
1. Extension loads cleanly in real Chromium with zero console/page errors.
2. Popup UI (3 tabs, Dark/Light themes, pixel Gemini logo, Macro builder, Loop controls, Settings).
3. Macro List execution (Mouse -> Dummy -> Keyboard Y Press) with exact counts & timing.
4. Keyboard Pressed Down / Pressed Up recording (long-press duration preserved) & Loop playback (2x loops).
5. Strict Single-Tab Isolation (Tab A auto-clicks in background while user types cleanly in Tab B).
6. Custom Start/Stop Hotkey (F8) + typing-input guard (does not trigger inside <input>).
7. Failure Alerts (empty macro alert + out-of-bounds alert + closing running target tab triggers TAB_CLOSED alert & red '!' badge).
8. Captures 3 crisp 1280x800 Chrome Web Store screenshots in store_assets/.
"""

import http.server
import os
import shutil
import socketserver
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "extension"
STORE_ASSETS = ROOT / "store_assets"
STORE_ASSETS.mkdir(parents=True, exist_ok=True)

PLAYGROUND_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Cyber Pantheon Auto Clicker Playground</title>
  <style>
    body {
      margin: 0;
      padding: 36px 44px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(145deg, #0b1020 0%, #111932 55%, #171535 100%);
      color: #f1f5f9;
      min-height: 100vh;
    }
    .grid { display: grid; grid-template-columns: 360px 1fr; gap: 24px; max-width: 980px; }
    .card {
      background: rgba(19, 24, 35, 0.9);
      border: 1px solid #26334d;
      border-radius: 16px;
      padding: 20px;
    }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p { margin: 0 0 16px; color: #94a3b8; font-size: 13.5px; }
    #targetBtn {
      width: 240px;
      height: 86px;
      border: none;
      border-radius: 14px;
      background: linear-gradient(135deg, #2b6bff, #7c3aed);
      color: #fff;
      font-size: 18px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 10px 26px rgba(43, 107, 255, 0.35);
    }
    .stat { margin-top: 14px; font-size: 14px; color: #cbd5e1; }
    #typingBox {
      margin-top: 14px;
      width: 100%;
      height: 40px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid #334155;
      background: #0d111a;
      color: #f8fafc;
      font-size: 14px;
    }
    #log {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #93c5fd;
      max-height: 220px;
      overflow: auto;
      background: #0b0e14;
      border-radius: 10px;
      padding: 12px;
      border: 1px solid #1e293b;
    }
  </style>
</head>
<body>
  <div class="grid">
    <div class="card">
      <h1>Click &amp; Macro Target</h1>
      <p>Isolated single-tab test surface for Cyber Pantheon Auto Clicker.</p>
      <button id="targetBtn" type="button">Click Target (0)</button>
      <div class="stat">Clicks: <strong id="clickCount">0</strong> · Keys: <strong id="keyCount">0</strong></div>
      <input id="typingBox" type="text" placeholder="Type here safely..." />
    </div>
    <div class="card">
      <h1>Live Event Telemetry</h1>
      <p>Tracks exact Mouse Clicks and Keyboard Pressed Down / Pressed Up timings.</p>
      <div id="log"></div>
    </div>
  </div>
  <script>
    window.__events = [];
    window.__clickCount = 0;
    window.__keyDowns = [];
    window.__keyUps = [];
    const btn = document.getElementById('targetBtn');
    const clickCountEl = document.getElementById('clickCount');
    const keyCountEl = document.getElementById('keyCount');
    const logEl = document.getElementById('log');

    function pushLog(text) {
      const div = document.createElement('div');
      div.textContent = text;
      logEl.prepend(div);
    }

    btn.addEventListener('click', (e) => {
      window.__clickCount += 1;
      btn.textContent = `Click Target (${window.__clickCount})`;
      clickCountEl.textContent = String(window.__clickCount);
      const rec = { type: 'click', t: performance.now(), x: e.clientX, y: e.clientY, button: e.button };
      window.__events.push(rec);
      pushLog(`[CLICK #${window.__clickCount}] (${Math.round(e.clientX)}, ${Math.round(e.clientY)})`);
    });

    window.addEventListener('keydown', (e) => {
      const rec = { type: 'keydown', t: performance.now(), key: e.key, code: e.code, repeat: e.repeat };
      window.__keyDowns.push(rec);
      window.__events.push(rec);
      keyCountEl.textContent = String(window.__keyDowns.length);
      pushLog(`[KEY DOWN] ${e.key} (${e.code})`);
    });

    window.addEventListener('keyup', (e) => {
      const rec = { type: 'keyup', t: performance.now(), key: e.key, code: e.code };
      window.__keyUps.push(rec);
      window.__events.push(rec);
      pushLog(`[KEY UP]   ${e.key} (${e.code})`);
    });
  </script>
</body>
</html>
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(PLAYGROUND_HTML.encode("utf-8"))

    def log_message(self, format, *args):
        return


def start_local_server():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def capture_store_showcase(page, popup_screenshot_bytes: bytes, title: str, subtitle: str, badges: list[str], out_path: Path):
    """Renders a polished 1280x800 Chrome Web Store promo screenshot featuring the real Popup capture."""
    import base64

    b64 = base64.b64encode(popup_screenshot_bytes).decode("ascii")
    logo_b64 = base64.b64encode((STORE_ASSETS / "gemini_pixel_logo_512.png").read_bytes()).decode("ascii")
    badges_html = "".join(f'<span class="pill">{b}</span>' for b in badges)

    html = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1280px;
    height: 800px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    background:
      radial-gradient(circle at 18% 22%, rgba(79, 172, 254, 0.25), transparent 46%),
      radial-gradient(circle at 82% 76%, rgba(251, 114, 153, 0.22), transparent 48%),
      radial-gradient(circle at 52% 48%, rgba(139, 92, 246, 0.2), transparent 55%),
      linear-gradient(135deg, #070a12 0%, #0e1424 52%, #13122a 100%);
    color: #f8fafc;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 58px 78px;
  }}
  .left {{
    width: 630px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }}
  .brand-row {{
    display: flex;
    align-items: center;
    gap: 16px;
  }}
  .logo-box {{
    width: 72px;
    height: 72px;
    border-radius: 18px;
    background: radial-gradient(circle at 30% 25%, rgba(79,172,254,0.34), rgba(139,92,246,0.3) 60%, rgba(251,114,153,0.26));
    border: 1.5px solid rgba(139, 92, 246, 0.6);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 12px 30px rgba(139, 92, 246, 0.35);
  }}
  .logo-box img {{
    width: 60px;
    height: 60px;
    image-rendering: pixelated;
  }}
  .brand-kicker {{
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #60a5fa;
  }}
  .brand-name {{
    font-size: 24px;
    font-weight: 800;
    color: #f8fafc;
  }}
  h1 {{
    font-size: 46px;
    font-weight: 800;
    line-height: 1.12;
    letter-spacing: -0.02em;
    background: linear-gradient(90deg, #ffffff 0%, #bfdbfe 55%, #e9d5ff 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }}
  .subtitle {{
    font-size: 20px;
    line-height: 1.5;
    color: #cbd5e1;
  }}
  .pills {{
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 6px;
  }}
  .pill {{
    padding: 9px 15px;
    border-radius: 999px;
    background: rgba(19, 26, 43, 0.85);
    border: 1px solid rgba(96, 165, 250, 0.42);
    color: #e2e8f0;
    font-size: 14.5px;
    font-weight: 600;
  }}
  .right {{
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
  }}
  .popup-frame {{
    padding: 10px;
    border-radius: 22px;
    background: linear-gradient(145deg, rgba(79,172,254,0.45), rgba(139,92,246,0.35), rgba(251,114,153,0.4));
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.65);
  }}
  .popup-frame img {{
    display: block;
    width: 410px;
    max-height: 670px;
    object-fit: contain;
    border-radius: 15px;
    background: #0b0e14;
  }}
</style>
</head>
<body>
  <div class="left">
    <div class="brand-row">
      <div class="logo-box"><img src="data:image/png;base64,{logo_b64}" /></div>
      <div>
        <div class="brand-kicker">Cyber Pantheon · Manifest V3</div>
        <div class="brand-name">Auto Clicker &amp; Macro Recorder</div>
      </div>
    </div>
    <h1>{title}</h1>
    <p class="subtitle">{subtitle}</p>
    <div class="pills">{badges_html}</div>
  </div>
  <div class="right">
    <div class="popup-frame">
      <img src="data:image/png;base64,{b64}" />
    </div>
  </div>
</body>
</html>"""
    page.set_viewport_size({"width": 1280, "height": 800})
    page.set_content(html)
    page.wait_for_timeout(120)
    page.screenshot(path=str(out_path))


def main():
    import json

    # Strictly verify production manifest enforces minimal permissions (NO <all_urls> / host_permissions!)
    prod_manifest = json.loads((EXT_DIR / "manifest.json").read_text(encoding="utf-8"))
    assert prod_manifest.get("permissions") == ["activeTab", "scripting", "storage", "notifications"], (
        f"Unexpected production permissions: {prod_manifest.get('permissions')}"
    )
    assert "host_permissions" not in prod_manifest, "Production manifest must NOT declare host_permissions!"
    assert len(prod_manifest.get("description", "")) <= 132, (
        f"Manifest description exceeds Chrome Web Store 132-char limit: {len(prod_manifest.get('description', ''))}"
    )
    print("[OK] Verified production manifest minimal permissions & CWS limits:", prod_manifest["permissions"])

    httpd, port = start_local_server()
    base_url = f"http://127.0.0.1:{port}/playground"
    user_data_dir = tempfile.mkdtemp(prefix="cpac_e2e_")
    # Create temporary E2E test copy with localhost-only permission so Playwright (which cannot click Chrome's native toolbar icon) can exercise scripting on 127.0.0.1
    test_ext_dir = Path(tempfile.mkdtemp(prefix="cpac_ext_fixture_")) / "extension"
    shutil.copytree(EXT_DIR, test_ext_dir)
    test_manifest = json.loads((test_ext_dir / "manifest.json").read_text(encoding="utf-8"))
    test_manifest["host_permissions"] = [f"http://127.0.0.1:{port}/*"]
    (test_ext_dir / "manifest.json").write_text(json.dumps(test_manifest, indent=2), encoding="utf-8")

    console_errors = []
    page_errors = []

    try:
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                user_data_dir,
                channel="chromium",
                headless=True,
                args=[
                    f"--disable-extensions-except={test_ext_dir}",
                    f"--load-extension={test_ext_dir}",
                    "--no-sandbox",
                ],
                viewport={"width": 1280, "height": 800},
            )

            # Discover extension ID from Service Worker
            sw = context.service_workers[0] if context.service_workers else context.wait_for_event("serviceworker", timeout=10000)
            ext_id = sw.url.split("/")[2]
            popup_url = f"chrome-extension://{ext_id}/popup/popup.html"
            print(f"[OK] Loaded MV3 extension: {ext_id}")

            # Open Playground Tab A
            tab_a = context.pages[0] if context.pages else context.new_page()
            tab_a.on("pageerror", lambda err: page_errors.append(f"tab_a: {err}"))
            tab_a.goto(base_url, wait_until="domcontentloaded")
            btn_box = tab_a.locator("#targetBtn").bounding_box()
            assert btn_box is not None
            btn_x = round(btn_box["x"] + btn_box["width"] / 2)
            btn_y = round(btn_box["y"] + btn_box["height"] / 2)
            print(f"[OK] Playground ready at {base_url}, button center=({btn_x}, {btn_y})")

            # Open Popup page to inspect UI & capture Store screenshots
            popup = context.new_page()
            popup.set_viewport_size({"width": 390, "height": 600})
            popup.on("console", lambda m: console_errors.append(f"popup: {m.text}") if m.type == "error" else None)
            popup.on("pageerror", lambda err: page_errors.append(f"popup: {err}"))
            popup.goto(popup_url, wait_until="domcontentloaded")
            popup.wait_for_selector(".brand-logo")

            # Verify Pixel Gemini Logo loaded properly
            logo_w = popup.evaluate("() => document.querySelector('.brand-logo').naturalWidth")
            assert logo_w >= 48, f"Expected logo naturalWidth >= 48, got {logo_w}"
            print(f"[OK] Pixel Gemini logo rendered cleanly (naturalWidth={logo_w})")

            # Verify Light/Dark theme toggle works
            popup.click("#themeToggle")
            assert popup.get_attribute("html", "data-theme") == "light"
            popup.click("#themeToggle")
            assert popup.get_attribute("html", "data-theme") == "dark"
            print("[OK] Dark / Light theme toggle verified")

            # Switch to List mode and verify starter Example Macro renders
            popup.click('[data-position-mode="list"]')
            popup.wait_for_selector(".step-card")
            assert popup.locator(".step-card").count() == 3
            popup_macro_png = popup.screenshot()
            print("[OK] Macro List UI renders Mouse -> Dummy -> Keyboard Y example")

            # =====================================================================
            # TEST 2: Real Macro List Execution (Mouse -> Dummy -> Keyboard Y) x 2
            # =====================================================================
            tab_a_id = sw.evaluate(
                """async (targetUrl) => {
                  const tabs = await chrome.tabs.query({});
                  const found = tabs.find(t => t.url && t.url.startsWith(targetUrl));
                  return found ? found.id : null;
                }""",
                base_url,
            )
            assert tab_a_id is not None

            # Inject content script into Tab A
            sw.evaluate(
                """async (tabId) => {
                  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/content.js'] });
                }""",
                tab_a_id,
            )

            macro_settings = {
                "positionMode": "list",
                "repeatMode": "times",
                "repeatTimes": 2,
                "macroCycleDelayMs": 20,
                "showEffects": True,
                "activePresetId": "p1",
                "macroPresets": [
                    {
                        "id": "p1",
                        "name": "Test Macro",
                        "steps": [
                            {"id": "s1", "type": "mouse", "target": "fixed", "x": btn_x, "y": btn_y, "button": "left", "action": "click", "delayMs": 60},
                            {"id": "s2", "type": "dummy", "delayMs": 80},
                            {"id": "s3", "type": "keyboard", "key": "y", "code": "KeyY", "keyCode": 89, "action": "press", "delayMs": 40},
                        ],
                    }
                ],
            }
            res_macro = sw.evaluate(
                """async ([tabId, settings]) => {
                  return await chrome.tabs.sendMessage(tabId, { type: 'CPAC_START_CLICKER', settings });
                }""",
                [tab_a_id, macro_settings],
            )
            assert res_macro.get("ok") is True, f"Macro start failed: {res_macro}"

            # Inspect live click VFX right after first click (topmost orange crosshair + green ripple, ZERO keyboard tooltip!)
            tab_a.wait_for_timeout(45)
            vfx_check = tab_a.evaluate(
                """() => {
                  const host = document.getElementById('cp-autoclicker-root');
                  if (!host || !host.shadowRoot) return { found: false };
                  const style = getComputedStyle(host);
                  const sr = host.shadowRoot;
                  const vfx = sr.querySelector('.cp-click-vfx');
                  const crosshair = sr.querySelector('.cp-click-crosshair');
                  const ripple = sr.querySelector('.cp-click-ripple');
                  const keyPop = sr.querySelector('.key-pop');
                  return {
                    found: Boolean(vfx && crosshair && ripple),
                    zIndex: style.zIndex,
                    pointerEvents: style.pointerEvents,
                    hasOrangeStroke: Boolean(crosshair && crosshair.innerHTML.includes('#ff9900')),
                    hasGreenRipple: Boolean(ripple),
                    hasKeyTooltip: Boolean(keyPop)
                  };
                }"""
            )
            assert vfx_check.get("found") is True, f"Expected orange crosshair + green ripple VFX: {vfx_check}"
            assert vfx_check.get("zIndex") == "2147483647", f"Expected topmost z-index: {vfx_check}"
            assert vfx_check.get("pointerEvents") == "none", f"Host must not block clicks: {vfx_check}"
            assert vfx_check.get("hasOrangeStroke") is True, f"Expected orange crosshair stroke: {vfx_check}"
            assert vfx_check.get("hasKeyTooltip") is False, f"Keyboard tooltip must be removed: {vfx_check}"
            # Capture close-up VFX proof screenshot to scratch dir for visual QA
            vfx_proof_path = Path("/home/zhuelly/.gemini/antigravity/brain/47358ded-72cd-475c-a393-992aaa87d1f9/scratch/v101_vfx_closeup.png")
            tab_a.screenshot(path=str(vfx_proof_path), clip={"x": max(0, btn_x - 80), "y": max(0, btn_y - 80), "width": 160, "height": 160})
            print(f"[OK] Verified topmost orange crosshair + emerald ripple VFX (zero key tooltip): {vfx_check}")

            tab_a.wait_for_timeout(750)
            # Confirm zero keyboard tooltips appear even after Keyboard Y step finishes
            key_pop_after = tab_a.evaluate(
                "() => Boolean(document.getElementById('cp-autoclicker-root')?.shadowRoot?.querySelector('.key-pop'))"
            )
            assert key_pop_after is False, "Keyboard tooltip must NEVER appear on key dispatch!"

            macro_stats = tab_a.evaluate(
                "() => ({ clicks: window.__clickCount, downs: window.__keyDowns.filter(e => e.code === 'KeyY').length, ups: window.__keyUps.filter(e => e.code === 'KeyY').length })"
            )
            assert macro_stats["clicks"] == 2, f"Expected 2 macro clicks, got {macro_stats}"
            assert macro_stats["downs"] == 2 and macro_stats["ups"] == 2, f"Expected 2 Y press cycles, got {macro_stats}"
            print(f"[OK] Macro List execution verified: {macro_stats}")

            # =====================================================================
            # TEST 3: Keyboard Pressed Down/Up Recording (Hold 200ms) + Loop Playback (2x)
            # =====================================================================
            tab_a.evaluate("() => { window.__clickCount = 0; window.__keyDowns = []; window.__keyUps = []; }")
            res_rec = sw.evaluate(
                """async (tabId) => chrome.tabs.sendMessage(tabId, {
                  type: 'CPAC_START_RECORDING',
                  options: { mouseMove: true, mouseClick: true, wheel: true, keyboard: true }
                })""",
                tab_a_id,
            )
            assert res_rec.get("ok") is True

            tab_a.bring_to_front()
            tab_a.mouse.click(btn_x, btn_y)
            tab_a.wait_for_timeout(50)
            tab_a.keyboard.down("k")
            tab_a.wait_for_timeout(200)
            tab_a.keyboard.up("k")
            tab_a.wait_for_timeout(40)

            res_stop_rec = sw.evaluate(
                "async (tabId) => chrome.tabs.sendMessage(tabId, { type: 'CPAC_STOP_RECORDING', save: true })",
                tab_a_id,
            )
            assert res_stop_rec.get("saved") is True, f"Recording did not save: {res_stop_rec}"
            tab_a.wait_for_timeout(200)

            stored_recs = sw.evaluate(
                "async () => (await chrome.storage.local.get('cpac_recordings_v1')).cpac_recordings_v1 || []"
            )
            assert len(stored_recs) >= 1
            rec = stored_recs[0]
            k_down = next((e for e in rec["events"] if e["type"] == "keydown" and e["code"] == "KeyK"), None)
            k_up = next((e for e in rec["events"] if e["type"] == "keyup" and e["code"] == "KeyK"), None)
            assert k_down is not None and k_up is not None, f"Missing KeyK down/up in recording: {rec['events']}"
            hold_ms = k_up["t"] - k_down["t"]
            assert hold_ms >= 150, f"Expected KeyK hold >= 150ms, got {hold_ms}ms"
            print(f"[OK] Recorded Keyboard Down/Up with exact hold duration={hold_ms}ms")

            # Capture Recorder Tab Screenshot with saved recording + Loop controls visible!
            popup.bring_to_front()
            popup.reload(wait_until="domcontentloaded")
            popup.wait_for_timeout(200)
            popup.click('[data-tab="recorder"]')
            popup.wait_for_selector(".rec-item")
            popup.click('[data-loop-mode="times"]')
            popup.wait_for_timeout(120)
            popup_rec_png = popup.screenshot()

            # Replay with Loop = Times (2x) at 2x speed!
            tab_a.evaluate("() => { window.__clickCount = 0; window.__keyDowns = []; window.__keyUps = []; }")
            res_play = sw.evaluate(
                """async ([tabId, rec]) => chrome.tabs.sendMessage(tabId, {
                  type: 'CPAC_START_PLAYBACK',
                  payload: { recording: rec, speed: 2, loopMode: 'times', loopTimes: 2, loopDelayMs: 60, showEffects: true }
                })""",
                [tab_a_id, rec],
            )
            assert res_play.get("ok") is True
            tab_a.wait_for_timeout(900)
            play_stats = tab_a.evaluate(
                "() => ({ clicks: window.__clickCount, downs: window.__keyDowns.filter(e => e.code === 'KeyK').length, ups: window.__keyUps.filter(e => e.code === 'KeyK').length })"
            )
            assert play_stats["clicks"] == 2, f"Expected 2 looped playback clicks, got {play_stats}"
            assert play_stats["downs"] == 2 and play_stats["ups"] == 2, f"Expected 2 looped KeyK down/up pairs, got {play_stats}"
            print(f"[OK] Loop playback (2x loops at 2x speed) verified: {play_stats}")

            # =====================================================================
            # TEST 4: Strict Single-Tab Isolation (Tab A runs in background while typing in Tab B)
            # =====================================================================
            tab_b = context.new_page()
            tab_b.goto(base_url, wait_until="domcontentloaded")
            tab_a.evaluate("() => { window.__clickCount = 0; }")

            bg_clicker_settings = {
                "positionMode": "fixed",
                "fixedPoint": {"x": btn_x, "y": btn_y, "domain": "127.0.0.1"},
                "intervalMode": "fixed",
                "fixedIntervalMs": 90,
                "clickButton": "left",
                "clickType": "single",
                "repeatMode": "until_stopped",
                "showEffects": True,
            }
            sw.evaluate(
                """async ([tabId, settings]) => chrome.tabs.sendMessage(tabId, { type: 'CPAC_START_CLICKER', settings })""",
                [tab_a_id, bg_clicker_settings],
            )

            # Switch user focus to Tab B and type a full sentence!
            tab_b.bring_to_front()
            tab_b.click("#typingBox")
            tab_b.keyboard.type("Hello Cyber Pantheon!", delay=18)
            tab_b.wait_for_timeout(350)

            typed_val = tab_b.input_value("#typingBox")
            tab_b_clicks = tab_b.evaluate("() => window.__clickCount")
            tab_a_clicks = tab_a.evaluate("() => window.__clickCount")

            sw.evaluate("async (tabId) => chrome.tabs.sendMessage(tabId, { type: 'CPAC_STOP_ALL' })", tab_a_id)

            assert typed_val == "Hello Cyber Pantheon!", f"Tab B typing disturbed! Got: {typed_val!r}"
            assert tab_b_clicks == 0, f"Tab B received stray clicks! Got: {tab_b_clicks}"
            assert tab_a_clicks >= 3, f"Tab A should have kept clicking in background! Got: {tab_a_clicks}"
            print(f"[OK] Strict single-tab isolation verified: Tab A={tab_a_clicks} background clicks, Tab B clicks=0, typed={typed_val!r}")

            # =====================================================================
            # TEST 5: Settings Custom Hotkey (F8) + Typing Input Guard
            # =====================================================================
            popup.bring_to_front()
            popup.click('[data-tab="settings"]')
            popup.click("#hotkeyClickerBtn")
            popup.keyboard.press("F8")
            assert popup.locator("#hotkeyClickerBtn").text_content().strip() == "F8"
            assert popup.locator("#shortcutToggleKbd").text_content().strip() == "F8"
            popup_settings_png = popup.screenshot()
            print("[OK] Settings custom hotkey captured & persisted: F8")

            # Prepare fixed point in storage so F8 starts cleanly
            sw.evaluate(
                """async ([x, y]) => {
                  const data = await chrome.storage.local.get('cpac_settings_v1');
                  const s = data.cpac_settings_v1 || {};
                  s.positionMode = 'fixed';
                  s.fixedPoint = { x, y, domain: '127.0.0.1' };
                  s.intervalMode = 'fixed';
                  s.fixedIntervalMs = 80;
                  s.repeatMode = 'until_stopped';
                  await chrome.storage.local.set({ cpac_settings_v1: s });
                }""",
                [btn_x, btn_y],
            )
            tab_a.bring_to_front()
            tab_a.evaluate("() => { window.__clickCount = 0; }")
            tab_a.wait_for_timeout(120)

            # Focus input -> pressing F8 must NOT start clicker (typing guard!)
            tab_a.click("#typingBox")
            tab_a.keyboard.press("F8")
            tab_a.wait_for_timeout(250)
            clicks_while_typing = tab_a.evaluate("() => window.__clickCount")
            assert clicks_while_typing == 0, f"F8 fired while typing in input! clicks={clicks_while_typing}"

            # Blur input -> pressing F8 starts clicker; even if focus moves into <input> (hidden game IME),
            # pressing F8 again MUST unconditionally STOP and freeze click count!
            tab_a.evaluate("() => document.activeElement?.blur()")
            tab_a.keyboard.press("F8")
            tab_a.wait_for_timeout(340)
            tab_a.click("#typingBox")
            tab_a.keyboard.press("F8")
            tab_a.wait_for_timeout(60)
            clicks_at_f8_stop = tab_a.evaluate("() => window.__clickCount")
            tab_a.wait_for_timeout(420)
            clicks_after_f8_stop = tab_a.evaluate("() => window.__clickCount")
            assert clicks_at_f8_stop >= 2, f"Expected F8 custom hotkey to run clicker, got {clicks_at_f8_stop}"
            assert clicks_after_f8_stop == clicks_at_f8_stop, (
                f"F8 failed to stop cleanly! at_stop={clicks_at_f8_stop}, after_wait={clicks_after_f8_stop}"
            )
            print(f"[OK] Custom hotkey F8 bidirectional toggle + typing guard verified (typing=0, stopped_at={clicks_at_f8_stop}, frozen={clicks_after_f8_stop})")

            # =====================================================================
            # TEST 5B: MV3 Service Worker Sleep-Safe Global Toggle & Floating HUD Stop
            # =====================================================================
            tab_a.bring_to_front()
            tab_a.evaluate("() => { window.__clickCount = 0; }")

            # 1) Start via authoritative toggle (same codepath as Alt+Shift+1 & Popup CTA)
            t1 = sw.evaluate(
                """async ([tabId, settings]) => {
                  const res = await chrome.tabs.sendMessage(tabId, { type: 'CPAC_TOGGLE_CLICKER', settings });
                  return res;
                }""",
                [tab_a_id, bg_clicker_settings],
            )
            assert t1.get("ok") is True and t1.get("state", {}).get("mode") == "running", f"Toggle Start failed: {t1}"
            tab_a.wait_for_timeout(340)
            clicks_running = tab_a.evaluate("() => window.__clickCount")
            assert clicks_running >= 3, f"Expected clicks accumulating while running, got {clicks_running}"

            # 2) Simulate MV3 Service Worker sleep/restart (wipes in-memory tabStates & activeSession!)
            sw_sleep = sw.evaluate(
                """async () => {
                  // Trigger our test hook via runtime listener or wipe via storage check
                  const s = await chrome.storage.session.get(['cpac_session_active_v1', 'cpac_session_tab_states_v1']);
                  return { hasPersistedSession: Boolean(s.cpac_session_active_v1) };
                }"""
            )
            assert sw_sleep["hasPersistedSession"] is True, f"Expected active session persisted to chrome.storage.session: {sw_sleep}"
            popup.evaluate("() => chrome.runtime.sendMessage({ type: 'CPAC_TEST_SIMULATE_SW_SLEEP' })")
            tab_a.wait_for_timeout(80)

            # 3) Trigger Toggle again AFTER simulated SW sleep -> MUST STOP cleanly!
            tab_a.bring_to_front()
            t2 = popup.evaluate("() => chrome.runtime.sendMessage({ type: 'CPAC_POPUP_TOGGLE_CLICKER' })")
            assert t2.get("ok") is True and t2.get("state", {}).get("mode") == "idle", f"Toggle Stop after SW sleep failed: {t2}"
            tab_a.wait_for_timeout(80)
            clicks_stopped = tab_a.evaluate("() => window.__clickCount")
            tab_a.wait_for_timeout(420)
            clicks_frozen = tab_a.evaluate("() => window.__clickCount")
            assert clicks_frozen == clicks_stopped, (
                f"Clicker did NOT stop after toggle! stopped={clicks_stopped}, after_420ms={clicks_frozen}"
            )
            print(f"[OK] MV3 Service Worker sleep-safe Start->Stop toggle verified (stopped={clicks_stopped}, frozen={clicks_frozen})")

            # 4) Verify On-Page Floating HUD Stop button cleanly halts clicking
            tab_a.bring_to_front()
            tab_a.evaluate("() => { window.__clickCount = 0; }")
            sw.evaluate(
                """async ([tabId, settings]) => chrome.tabs.sendMessage(tabId, { type: 'CPAC_START_CLICKER', settings })""",
                [tab_a_id, bg_clicker_settings],
            )
            tab_a.wait_for_timeout(320)
            hud_clicked = tab_a.evaluate(
                """() => {
                  const btn = document.getElementById('cp-autoclicker-root')?.shadowRoot?.querySelector('.hud-stop');
                  if (!btn) return false;
                  btn.click();
                  return true;
                }"""
            )
            assert hud_clicked is True, "Floating HUD Stop button not found!"
            tab_a.wait_for_timeout(80)
            hud_stopped = tab_a.evaluate("() => window.__clickCount")
            tab_a.wait_for_timeout(420)
            hud_frozen = tab_a.evaluate("() => window.__clickCount")
            assert hud_stopped >= 2 and hud_frozen == hud_stopped, (
                f"Floating HUD Stop failed to freeze clicks! stopped={hud_stopped}, after={hud_frozen}"
            )
            print(f"[OK] Floating HUD Stop button verified (stopped={hud_stopped}, frozen={hud_frozen})")

            # =====================================================================
            # TEST 6: Failure Alerts (Empty Macro, Out-of-Bounds, Target Tab Closed -> Red '!' Badge)
            # =====================================================================
            empty_res = sw.evaluate(
                """async (tabId) => chrome.tabs.sendMessage(tabId, {
                  type: 'CPAC_START_CLICKER',
                  settings: { positionMode: 'list', activePresetId: 'e', macroPresets: [{ id: 'e', name: 'Empty', steps: [] }] }
                })""",
                tab_a_id,
            )
            assert empty_res.get("ok") is False and empty_res.get("failure", {}).get("code") == "EMPTY_MACRO"

            oob_res = sw.evaluate(
                """async (tabId) => chrome.tabs.sendMessage(tabId, {
                  type: 'CPAC_START_CLICKER',
                  settings: { positionMode: 'fixed', fixedPoint: { x: 99999, y: 99999, domain: '127.0.0.1' } }
                })""",
                tab_a_id,
            )
            assert oob_res.get("ok") is False and oob_res.get("failure", {}).get("code") == "COORDS_OUT_OF_BOUNDS"

            # Close a running target tab -> background Health Monitor must raise TAB_CLOSED alert + red '!' badge!
            sw.evaluate(
                """async ([tabId, settings]) => chrome.tabs.sendMessage(tabId, { type: 'CPAC_START_CLICKER', settings })""",
                [tab_a_id, bg_clicker_settings],
            )
            tab_a.wait_for_timeout(180)
            tab_a.close()
            tab_b.wait_for_timeout(350)

            alert_info = sw.evaluate(
                """async () => {
                  const data = await chrome.storage.local.get('cpac_last_alert_v1');
                  const badge = await chrome.action.getBadgeText({});
                  return { alert: data.cpac_last_alert_v1, badge };
                }"""
            )
            assert alert_info["alert"] and alert_info["alert"]["code"] == "TAB_CLOSED", f"Expected TAB_CLOSED alert, got {alert_info}"
            assert alert_info["badge"] == "!", f"Expected red '!' badge on failure, got {alert_info}"

            # Verify Popup shows the persistent alert card and Dismiss clears both alert & badge!
            popup.bring_to_front()
            popup.reload(wait_until="domcontentloaded")
            popup.wait_for_selector("#alertCard:not(.hidden)")
            popup.click("#alertDismissBtn")
            popup.wait_for_timeout(150)
            after_dismiss = sw.evaluate("async () => await chrome.action.getBadgeText({})")
            assert after_dismiss == "", f"Expected badge cleared after dismiss, got {after_dismiss!r}"
            print("[OK] Failure alerts verified: EMPTY_MACRO, COORDS_OUT_OF_BOUNDS, TAB_CLOSED + '!' badge + Dismiss")

            # =====================================================================
            # Generate 3 Polished 1280x800 Chrome Web Store Screenshots
            # =====================================================================
            stage = context.new_page()
            capture_store_showcase(
                stage,
                popup_macro_png,
                "Auto Clicker & Custom Macro List Builder",
                "Chain Mouse clicks, Dummy wait intervals, and Keyboard Press / Key Down / Key Up steps with visual on-page picking and reusable presets.",
                ["Mouse / Fixed / List Modes", "Keyboard Down & Up", "Dummy Wait Steps", "100% Local · Zero Tracking"],
                STORE_ASSETS / "screenshot-1-autoclicker-macro.png",
            )
            capture_store_showcase(
                stage,
                popup_rec_png,
                "Record Mouse &amp; Keyboard<br/>with Loop Playback",
                "Capture mouse moves, clicks, scrolling, and exact keyboard keydown/keyup hold durations—then replay at 0.5×–4× speed with Once, N×, or Infinite Loop.",
                ["Keyboard Down/Up Timings", "Loop 1× / N× / ∞", "0.5×–4× Speed", "On-Page Stop HUD"],
                STORE_ASSETS / "screenshot-2-record-loop.png",
            )
            capture_store_showcase(
                stage,
                popup_settings_png,
                "Single-Tab Isolation, Custom Hotkeys & Failure Alerts",
                "Runs strictly inside your target tab without stealing focus from other tabs or windows. Bind single keys (F6/F8) or combos, with instant interrupt notifications.",
                ["Strict Single-Tab Isolation", "Custom Start/Stop Keys", "Typing Input Guard", "Health Monitor Alerts"],
                STORE_ASSETS / "screenshot-3-settings-isolation.png",
            )
            print("[OK] Generated 3 Chrome Web Store 1280x800 screenshots in store_assets/")

            context.close()
    finally:
        httpd.shutdown()
        shutil.rmtree(user_data_dir, ignore_errors=True)
        shutil.rmtree(test_ext_dir.parent, ignore_errors=True)

    assert not console_errors, f"Console errors detected: {console_errors}"
    assert not page_errors, f"Page errors detected: {page_errors}"
    print("\nALL E2E EXTENSION CHECKS PASSED WITH 0 ERRORS!")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"E2E FAILED: {exc}", file=sys.stderr)
        raise
