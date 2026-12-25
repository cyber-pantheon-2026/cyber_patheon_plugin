import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { PIXEL_ASSETS, PIXEL_CHARS, PIXEL_LAYOUT, PIXEL_VFX, PLUGIN_VERSION } from './generated_assets';
import { I18N, type Lang } from './i18n';

type ThemeKey = 'cozy_wood' | 'cyber_violet' | 'midnight_neon';
type DecoKey = 'plants' | 'coffee_bar' | 'cat_tree' | 'neon_sign' | 'bookshelves';
type StatusFilter = 'all' | 'active';
type SortMode = 'active' | 'az' | 'za';
type TelemetryRange = '1M' | '1W' | '1D' | '5H';

interface ActivityPoint {
  t: string;
  run?: boolean;
  tokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
}

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  turns: number;
  model: string | null;
}

interface SubagentInfo {
  id: string;
  shortId: string;
  label: string;
  runState: string;
  updateTime: string | null;
  stepCount?: number | null;
  summary?: string;
  model?: string | null;
  isCurrentBatch?: boolean;
  usage?: TokenUsage | null;
  transcriptPath?: string | null;
}

type RefreshTransport = 'tool_refresh' | 'resource_state' | 'tool_open';

interface DeptOverride {
  subtitle?: string;
  description?: string;
}

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState?(): unknown;
  setState?(state: unknown): void;
}

interface WorkspaceInfo {
  id: string;
  name: string;
  count: number;
  runningCount: number;
  isPrimary?: boolean;
}

interface DepartmentInfo {
  key: string;
  name: string;
  zhName: string;
  zone: string;
  icon: string;
  accent: string;
  role: string;
  conversationId: string | null;
  projectId?: string;
  workspaceId?: string;
  workspaceName?: string;
  inWorkspace?: boolean;
  isCanonical?: boolean;
  runState: string;
  rawRunState?: string;
  updateTime: string | null;
  summary: string;
  stepCount?: number | null;
  model?: string | null;
  usage?: TokenUsage | null;
  transcriptPath?: string | null;
  activeSubagents: number;
  totalSubagents: number;
  recent5hSubagents?: number;
  recent24hSubagents: number;
  recent7dSubagents?: number;
  recent30dSubagents?: number;
  activityHistory?: ActivityPoint[];
  subagents: SubagentInfo[];
}

interface OfficeSnapshot {
  generatedAt: string;
  pluginVersion?: string;
  projectId: string;
  workspaces?: WorkspaceInfo[];
  connection: {
    connected: boolean;
    source?: 'conversation_service' | 'local_sqlite' | 'demo' | 'offline' | string;
    lsAddress: string;
    error: string | null;
  };
  kpis: {
    totalDepartments: number;
    runningDepartments: number;
    idleDepartments: number;
    offlineDepartments: number;
    onlineDepartments: number;
    activeSubagents: number;
    totalSubagents: number;
    recent24hSubagents: number;
    totalInputTokens?: number;
    totalOutputTokens?: number;
    totalCacheReadTokens?: number;
  };
  statusBreakdown: Record<string, number>;
  departments: DepartmentInfo[];
  subagentDistribution: Array<{
    key: string;
    name: string;
    zhName: string;
    accent: string;
    active: number;
    total: number;
    recent24h: number;
    runState: string;
    inWorkspace?: boolean;
  }>;
  activityTimeline: Array<{
    id: string;
    kind: string;
    departmentKey: string;
    departmentName: string;
    accent: string;
    label: string;
    runState: string;
    updateTime: string;
  }>;
}

interface RoomPrefs {
  theme: ThemeKey;
  deco: Record<DecoKey, boolean>;
}

type CharSpriteKey =
  | 'gemini'
  | 'gemini_neon'
  | 'gemini_carbon'
  | 'gemini_helium'
  | 'gemini_hydrogen'
  | 'claude'
  | 'chatgpt';

interface ModelAppearance {
  char: CharSpriteKey;
  shortTag: string;
  badgeLabel: string;
  tagColor: string;
  tagBg: string;
}

const THEMES: ThemeKey[] = ['cozy_wood', 'cyber_violet', 'midnight_neon'];
const DECOS: DecoKey[] = ['plants', 'coffee_bar', 'cat_tree', 'neon_sign', 'bookshelves'];
const LANGS: Array<{ code: Lang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'zh-TW', label: '繁中' },
  { code: 'ja', label: '日本語' },
];
const ALL_WS = '__all__';

const DEFAULT_THEME: Record<string, ThemeKey> = {
  orchestrator: 'cyber_violet',
  'video-dev': 'midnight_neon',
  'web-dev': 'cyber_violet',
  'game-dev': 'midnight_neon',
  'game-artist': 'cozy_wood',
  'tech-support': 'midnight_neon',
  'chat-handler': 'cozy_wood',
  'plugin-dev': 'cyber_violet',
};
const DEFAULT_DECO: Record<ThemeKey, DecoKey[]> = {
  cozy_wood: ['plants', 'bookshelves', 'cat_tree'],
  cyber_violet: ['plants', 'neon_sign', 'coffee_bar'],
  midnight_neon: ['neon_sign', 'coffee_bar', 'plants'],
};

const WORKING_FRESH_MS = 120_000; // RUNNING + no update > 2m => thinking
const REFRESH_TIMEOUT_MS = 10_000; // 10s per-transport timeout guard via Promise.race
const MAX_INFLIGHT_MS = REFRESH_TIMEOUT_MS * 3 + 2_000; // Allow full 3-tier fallback before watchdog intervenes
const ALL_REFRESH_TRANSPORTS: RefreshTransport[] = ['tool_refresh', 'resource_state', 'tool_open'];
const SMALL_HISTORY_INLINE_LIMIT = 5; // Show small rooms (<=5 historical subagents) inline; fold large archives
const EXPANDED_HISTORY_MAX = 24; // Safety cap when user clicks "+N history"
const SEATS_PER_ROW = 3;
const SG = PIXEL_LAYOUT.seat_grid;
const [CX, CY] = PIXEL_LAYOUT.cell_offset;
const expandedHistoryRooms = new Set<string>();

let currentSnapshot: OfficeSnapshot | null = null;
let lang: Lang = loadSavedLang();
let selectedWorkspace: string | null = null; // null => auto-pick primary workspace on first snapshot
let statusFilter: StatusFilter = 'all';
let sortMode: SortMode = 'active';
let telemetryRange: TelemetryRange = '1D';
let overviewOpen = false;
let openDeptKey: string | null = null;
let openSubId: string | null = null;
let editingDeptKey: string | null = null;
let demoBannerDismissed = false;
let autoRefreshSec: 0 | 5 | 10 = 5;
let refreshTimer: number | null = null;
let watchdogTimer: number | null = null;
let isRefreshing = false;
let refreshSeq = 0;
let inFlightStartedAt = 0;
let lastPollAttemptAt = 0;
let consecutivePollErrors = 0;
let lastPollError: string | null = null;
let activeRefreshTransport: RefreshTransport | null = null;
let hostConnected = false;
let shellMounted = false;
let lastTriggerEl: HTMLElement | null = null;
let lastSubTriggerEl: HTMLElement | null = null;
let copyFeedback = '';

// Layer 1 modal mounted state (zero-flash in-place patching)
let mountedSheetKey: string | null = null;
let mountedSheetLang: Lang | null = null;
let sheetHeroSig = '';
let sheetUnitsSig = '';
let sheetHistSig = '';
let sheetSubsSig = '';
let sheetHasTokenChart = false;

// Layer 2 subagent modal mounted state (zero-flash in-place patching)
let mountedSubDeptKey: string | null = null;
let mountedSubId: string | null = null;
let mountedSubLang: Lang | null = null;
let mountedSubHasUsage = false;
let subShareBarKeysSig = '';

// Transient button flash states (survives 5s auto-refresh ticks)
const chatBtnFlashes = new Map<string, { label: string; cls: string; timer: number; tooltip?: string }>();

// VS Code Webview dual-host bridge state
const vscodeApi: VsCodeApi | null =
  typeof (globalThis as unknown as { acquireVsCodeApi?: () => VsCodeApi }).acquireVsCodeApi === 'function'
    ? (globalThis as unknown as { acquireVsCodeApi: () => VsCodeApi }).acquireVsCodeApi()
    : null;
let vsBridgeBound = false;
let vsReqSeq = 0;
const pendingVsRefreshes = new Map<
  string,
  { resolve: (snap: OfficeSnapshot) => void; reject: (err: Error) => void; timer: number }
>();
const pendingOpenChatBtns = new Map<string, string>();

// Press-and-hold Workspace Dropdown state
let wsMenuOpen = false;
let wsHoldActive = false;
let wsDownAt = 0;

// Smooth numeric lerp state
const lerpCurrent = new Map<string, number>();
const lerpRafs = new Map<string, number>();

const roomNodes = new Map<string, HTMLElement>();
const roomSigs = new Map<string, string>();
const prefsMem: Record<string, RoomPrefs> = {};
const deptOverridesMem: Record<string, DeptOverride | null> = {};

const app = new App({ name: 'Cyber Pantheon Office', version: PLUGIN_VERSION }, {});

function loadSavedLang(): Lang {
  try {
    const raw = localStorage.getItem('cp-office:lang');
    if (raw === 'zh-TW' || raw === 'en' || raw === 'ja') return raw;
  } catch {
    // Ignore storage denial.
  }
  return 'en';
}

function setLang(next: Lang, syncToHost = true): void {
  if (lang === next) return;
  lang = next;
  try {
    localStorage.setItem('cp-office:lang', next);
  } catch {
    // Ignore storage denial.
  }
  if (syncToHost && vscodeApi) {
    vscodeApi.postMessage({ type: 'saveLang', lang: next });
  }
  if (currentSnapshot) {
    renderAll();
  }
}

function t() {
  return I18N[lang];
}

function esc(str: string | null | undefined): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nowMs(): number {
  return currentSnapshot ? Math.max(Date.now(), Date.parse(currentSnapshot.generatedAt) || 0) : Date.now();
}

function relTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const d = t();
  const diffSec = Math.max(0, Math.floor((nowMs() - ts) / 1000));
  if (diffSec < 10) return d.now;
  if (diffSec < 60) return `${diffSec}${d.secUnit}`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}${d.minUnit}`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}${d.hourUnit}` : `${Math.floor(h / 24)}${d.dayUnit}`;
}

function fmtTokens(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function lerpNumber(
  el: Element | null,
  key: string,
  target: number,
  fmt: (v: number) => string = (v) => String(Math.round(v)),
  durationMs = 380
): void {
  if (!el) return;
  const prev = lerpCurrent.get(key);
  const existingRaf = lerpRafs.get(key);
  if (existingRaf !== undefined) {
    cancelAnimationFrame(existingRaf);
    lerpRafs.delete(key);
  }
  if (prev === undefined || prev === target || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    lerpCurrent.set(key, target);
    el.textContent = fmt(target);
    return;
  }
  const start = performance.now();
  const delta = target - prev;
  const step = (now: number) => {
    const p = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = prev + delta * eased;
    lerpCurrent.set(key, val);
    el.textContent = fmt(p >= 1 ? target : val);
    if (p < 1) {
      lerpRafs.set(key, requestAnimationFrame(step));
    } else {
      lerpCurrent.set(key, target);
      lerpRafs.delete(key);
    }
  };
  lerpRafs.set(key, requestAnimationFrame(step));
}

function normalizeDeptOverride(ov: Partial<DeptOverride> | null | undefined): DeptOverride | null {
  if (!ov || typeof ov !== 'object') return null;
  const subtitle = typeof ov.subtitle === 'string' ? ov.subtitle.trim() : '';
  const description = typeof ov.description === 'string' ? ov.description.trim() : '';
  if (!subtitle && !description) return null;
  const res: DeptOverride = {};
  if (subtitle) res.subtitle = subtitle;
  if (description) res.description = description;
  return res;
}

function getDeptOverride(key: string): DeptOverride | null {
  if (key in deptOverridesMem) return deptOverridesMem[key];
  let saved: Partial<DeptOverride> | null = null;
  try {
    const raw = localStorage.getItem('cp-office:dept-override:' + key);
    if (raw) saved = JSON.parse(raw) as Partial<DeptOverride>;
  } catch {
    // Sandboxed iframe may deny localStorage; fall back to in-memory map.
  }
  const normalized = normalizeDeptOverride(saved);
  deptOverridesMem[key] = normalized;
  return normalized;
}

function saveDeptOverride(key: string, override: DeptOverride | null, syncToHost = true): void {
  const normalized = normalizeDeptOverride(override);
  deptOverridesMem[key] = normalized;
  try {
    const storageKey = 'cp-office:dept-override:' + key;
    if (normalized) {
      localStorage.setItem(storageKey, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(storageKey);
    }
  } catch {
    // Ignore storage denial gracefully.
  }
  if (syncToHost && vscodeApi) {
    vscodeApi.postMessage({ type: 'saveDeptOverride', key, override: normalized });
  }
}

function deptAutoLocalized(d: DepartmentInfo) {
  const tr = t().depts[d.key];
  if (tr) return tr;
  return {
    name: d.name.toUpperCase(),
    sub: d.zhName || d.workspaceName || d.key,
    zone: d.zone || d.workspaceName || '',
    role: d.role || '',
  };
}

function deptLocalized(d: DepartmentInfo) {
  const base = deptAutoLocalized(d);
  const ov = getDeptOverride(d.key);
  if (!ov) return base;
  return {
    name: base.name,
    sub: ov.subtitle || base.sub,
    zone: base.zone,
    role: ov.description || base.role,
  };
}

function getPrefs(key: string): RoomPrefs {
  if (prefsMem[key]) return prefsMem[key];
  let saved: Partial<RoomPrefs> | null = null;
  try {
    const raw = localStorage.getItem('cp-office:room:' + key);
    if (raw) saved = JSON.parse(raw) as Partial<RoomPrefs>;
  } catch {
    // Sandboxed iframe may deny localStorage; fall back to in-memory map.
  }
  const theme: ThemeKey =
    saved?.theme && THEMES.includes(saved.theme) ? saved.theme : DEFAULT_THEME[key] || 'cozy_wood';
  const deco = Object.fromEntries(
    DECOS.map((d) => [d, saved?.deco ? Boolean(saved.deco[d]) : DEFAULT_DECO[theme].includes(d)])
  ) as Record<DecoKey, boolean>;
  prefsMem[key] = { theme, deco };
  return prefsMem[key];
}

function savePrefs(key: string, syncToHost = true): void {
  try {
    localStorage.setItem('cp-office:room:' + key, JSON.stringify(prefsMem[key]));
  } catch {
    // Ignore storage denial gracefully.
  }
  if (syncToHost && vscodeApi && prefsMem[key]) {
    vscodeApi.postMessage({ type: 'saveRoomPrefs', key, prefs: prefsMem[key] });
  }
}

function seatState(runState: string, updateTime: string | null | undefined): 'working' | 'thinking' | 'idle' {
  if (runState === 'RUNNING') {
    const ts = Date.parse(updateTime || '');
    if (!Number.isNaN(ts) && nowMs() - ts >= WORKING_FRESH_MS) return 'thinking';
    return 'working';
  }
  if (runState === 'CANCELLING') return 'thinking';
  return 'idle';
}

const ANIM_FOR_STATE: Record<'working' | 'thinking' | 'idle', string> = {
  working: 'typing',
  thinking: 'thinking',
  idle: 'idle',
};

function statusKeyFor(d: DepartmentInfo): 'WORKING' | 'THINKING' | 'IDLE' | 'OFFLINE' | 'CANCELLING' {
  if (d.runState === 'RUNNING') {
    return seatState(d.runState, d.updateTime) === 'thinking' ? 'THINKING' : 'WORKING';
  }
  if (d.runState === 'CANCELLING') return 'CANCELLING';
  if (d.runState === 'OFFLINE') return 'OFFLINE';
  return 'IDLE';
}

function subStatusKeyFor(s: SubagentInfo): 'WORKING' | 'THINKING' | 'IDLE' | 'CANCELLING' {
  if (s.runState === 'RUNNING') {
    return seatState(s.runState, s.updateTime) === 'thinking' ? 'THINKING' : 'WORKING';
  }
  if (s.runState === 'CANCELLING') return 'CANCELLING';
  return 'IDLE';
}

function formatErrorSnippet(msg: string, maxLen = 84): string {
  const clean = msg.replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for sandboxed iframes.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function toFileUri(filePath: string): string {
  if (filePath.startsWith('file://')) return filePath;
  const normalized = filePath.replace(/\\/g, '/');
  const encoded = normalized
    .split('/')
    .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join('/');
  return encoded.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}

function applyChatBtnState(btn: HTMLElement | null, defaultLabel: string): void {
  if (!btn) return;
  const flash = btn.id ? chatBtnFlashes.get(btn.id) : undefined;
  btn.classList.remove('is-success', 'is-copied', 'is-warn', 'is-pending');
  if (flash) {
    btn.textContent = flash.label;
    btn.classList.add(flash.cls);
    if (flash.tooltip !== undefined) {
      btn.title = flash.tooltip;
      btn.dataset.flashTip = '1';
    }
  } else {
    const desiredHtml = `${esc(defaultLabel)}<span class="btn-ico" aria-hidden="true">↗</span>`;
    if (btn.innerHTML !== desiredHtml) {
      btn.innerHTML = desiredHtml;
    }
    if (btn.dataset.flashTip) {
      btn.removeAttribute('title');
      delete btn.dataset.flashTip;
    }
  }
}

function flashChatButton(
  btn: HTMLElement | undefined,
  tempLabel: string,
  cls: string,
  opts?: { tooltip?: string; durationMs?: number }
): void {
  if (!btn) return;
  const durationMs = opts?.durationMs ?? 1600;
  const key = btn.id;
  if (key) {
    const prev = chatBtnFlashes.get(key);
    if (prev) window.clearTimeout(prev.timer);
    const timer = window.setTimeout(() => {
      chatBtnFlashes.delete(key);
      const latestBtn = document.getElementById(key);
      if (latestBtn) {
        const dict = t();
        applyChatBtnState(latestBtn, key === 'sub-open-chat' ? dict.openSubChat : dict.openDeptChat);
      }
    }, durationMs);
    chatBtnFlashes.set(key, { label: tempLabel, cls, timer, tooltip: opts?.tooltip });
    applyChatBtnState(btn, tempLabel);
    return;
  }
  const orig = btn.innerHTML;
  const origTitle = btn.title;
  btn.textContent = tempLabel;
  btn.classList.remove('is-success', 'is-copied', 'is-warn', 'is-pending');
  btn.classList.add(cls);
  if (opts?.tooltip !== undefined) btn.title = opts.tooltip;
  window.setTimeout(() => {
    btn.classList.remove(cls);
    btn.innerHTML = orig;
    if (opts?.tooltip !== undefined) btn.title = origTitle;
  }, durationMs);
}

async function openConversationChat(
  conversationId: string,
  triggerBtn?: HTMLElement,
  opts?: { label?: string; transcriptPath?: string | null }
): Promise<void> {
  if (!conversationId) return;
  const url = `conversation://${conversationId}`;
  const dict = t();

  // 1. VS Code Webview mode: delegate to Extension Host for live command discovery / URI / transcript tab
  if (vscodeApi) {
    if (triggerBtn?.id) {
      pendingOpenChatBtns.set(conversationId, triggerBtn.id);
    }
    flashChatButton(triggerBtn, dict.openingChat, 'is-pending', { durationMs: 6000 });
    vscodeApi.postMessage({
      type: 'openConversation',
      conversationId,
      label: opts?.label,
      transcriptPath: opts?.transcriptPath ?? null,
    });
    return;
  }

  // 2. Antigravity MCP App mode — Tier A: direct sidecar UI hook if exposed
  try {
    const sidecarToggle = (
      window as unknown as { sidecar?: { ui?: { toggleConversation?: (id: string) => unknown } } }
    ).sidecar?.ui?.toggleConversation;
    if (typeof sidecarToggle === 'function') {
      await sidecarToggle(conversationId);
      flashChatButton(triggerBtn, dict.openedChat, 'is-success');
      return;
    }
  } catch {
    // Fall through to MCP host APIs.
  }

  // Tier B: standard MCP openLink with conversation:// URI
  if (hostConnected) {
    try {
      const res = await app.openLink({ url });
      if (!res?.isError) {
        flashChatButton(triggerBtn, dict.openedChat, 'is-success');
        return;
      }
    } catch {
      // Custom URI scheme may be restricted; fall through to Antigravity aux pane.
    }
  }

  // Tier C: Antigravity MCP App aux-pane fileView for live transcript.jsonl
  if (hostConnected && opts?.transcriptPath) {
    try {
      const passthroughSchema = {
        safeParse: (data: unknown) => ({
          success: true as const,
          data: (data && typeof data === 'object' ? data : {}) as { isError?: boolean },
        }),
      };
      const auxRes = await (
        app as unknown as {
          request: (
            req: { method: string; params: Record<string, unknown> },
            schema: unknown
          ) => Promise<{ isError?: boolean }>;
        }
      ).request(
        {
          method: 'com.google.antigravity/toggle-aux-pane',
          params: { tabType: 'fileView', uri: toFileUri(opts.transcriptPath) },
        },
        passthroughSchema
      );
      if (!auxRes?.isError) {
        void copyTextToClipboard(url);
        flashChatButton(triggerBtn, dict.openedLog, 'is-success', { tooltip: opts.transcriptPath });
        return;
      }
    } catch {
      // Host returned -32601 or surface has no side pane; fall through to clipboard.
    }
  }

  // Tier D: clipboard fallback
  const copied = await copyTextToClipboard(url);
  flashChatButton(triggerBtn, copied ? dict.copiedLink : dict.copyFailed, copied ? 'is-copied' : 'is-warn');
}

async function handleVsOpenConversationResult(msg: {
  conversationId?: string;
  ok?: boolean;
  method?: string;
  message?: string;
}): Promise<void> {
  const cid = String(msg.conversationId || '');
  if (!cid) return;
  const dict = t();
  const btnId = pendingOpenChatBtns.get(cid);
  pendingOpenChatBtns.delete(cid);
  const btn =
    (btnId ? document.getElementById(btnId) : null) ||
    document.querySelector<HTMLElement>(`[data-open-chat="${CSS.escape(cid)}"]`) ||
    undefined;

  const method = String(msg.method || '').toLowerCase();
  const tip = msg.message || undefined;
  if (msg.ok) {
    if (method.includes('clipboard') || method.includes('copy')) {
      flashChatButton(btn, dict.copiedLink, 'is-copied', { tooltip: tip, durationMs: 2200 });
    } else if (method.includes('transcript')) {
      flashChatButton(btn, dict.openedLog, 'is-success', { tooltip: tip, durationMs: 2200 });
    } else {
      flashChatButton(btn, dict.openedChat, 'is-success', { tooltip: tip, durationMs: 2200 });
    }
    return;
  }
  const copied = await copyTextToClipboard(`conversation://${cid}`);
  flashChatButton(
    btn,
    copied ? dict.copiedLink : dict.copyFailed,
    copied ? 'is-copied' : 'is-warn',
    { tooltip: tip, durationMs: 2200 }
  );
}

function resolveModelAppearance(modelStr: string | null | undefined): ModelAppearance {
  const m = String(modelStr || '').trim().toLowerCase();

  // 1. Claude (小克)
  if (/claude|opus|sonnet|haiku/.test(m)) {
    if (m.includes('opus')) {
      return { char: 'claude', shortTag: 'OPUS', badgeLabel: 'Opus', tagColor: '#fdba74', tagBg: '#3b1c0c' };
    }
    if (m.includes('sonnet')) {
      return { char: 'claude', shortTag: 'SONN', badgeLabel: 'Sonnet', tagColor: '#fdba74', tagBg: '#3b1c0c' };
    }
    if (m.includes('haiku')) {
      return { char: 'claude', shortTag: 'HAIK', badgeLabel: 'Haiku', tagColor: '#fed7aa', tagBg: '#3b1c0c' };
    }
    return { char: 'claude', shortTag: 'CLAU', badgeLabel: 'Claude', tagColor: '#fdba74', tagBg: '#3b1c0c' };
  }

  // 2. ChatGPT (龍娘)
  if (/gpt|chatgpt|codex|\bo1\b|\bo3\b|\bo4\b|o1[-_]|o3[-_]|o4[-_]/.test(m)) {
    if (m.includes('codex')) {
      return { char: 'chatgpt', shortTag: 'CODX', badgeLabel: 'Codex', tagColor: '#e2e8f0', tagBg: '#252238' };
    }
    if (/\bo4\b|o4[-_]/.test(m)) {
      return { char: 'chatgpt', shortTag: 'O4', badgeLabel: 'o4', tagColor: '#e2e8f0', tagBg: '#252238' };
    }
    if (/\bo3\b|o3[-_]/.test(m)) {
      return { char: 'chatgpt', shortTag: 'O3', badgeLabel: 'o3', tagColor: '#e2e8f0', tagBg: '#252238' };
    }
    if (/\bo1\b|o1[-_]/.test(m)) {
      return { char: 'chatgpt', shortTag: 'O1', badgeLabel: 'o1', tagColor: '#e2e8f0', tagBg: '#252238' };
    }
    return { char: 'chatgpt', shortTag: 'GPT', badgeLabel: 'GPT', tagColor: '#e2e8f0', tagBg: '#252238' };
  }

  // 3. Gemini (哈基米) + hair palette variants for Neon / Carbon / Helium / Hydrogen
  if (m.includes('neon')) {
    return { char: 'gemini_neon', shortTag: 'NEON', badgeLabel: 'Neon', tagColor: '#ff85b3', tagBg: '#2c1540' };
  }
  if (m.includes('carbon')) {
    return { char: 'gemini_carbon', shortTag: 'CARB', badgeLabel: 'Carbon', tagColor: '#e2e8f0', tagBg: '#1e212b' };
  }
  if (m.includes('helium')) {
    return { char: 'gemini_helium', shortTag: 'HELI', badgeLabel: 'Helium', tagColor: '#fde68a', tagBg: '#382509' };
  }
  if (m.includes('hydrogen')) {
    return { char: 'gemini_hydrogen', shortTag: 'H2', badgeLabel: 'Hydrogen', tagColor: '#7dd3fc', tagBg: '#0c2740' };
  }
  if (m.includes('flash')) {
    return { char: 'gemini', shortTag: 'FLSH', badgeLabel: 'Flash', tagColor: '#c4b5fd', tagBg: '#221a3a' };
  }
  if (m.includes('pro')) {
    return { char: 'gemini', shortTag: 'PRO', badgeLabel: 'Pro', tagColor: '#a5b4fc', tagBg: '#1e1c3d' };
  }
  return { char: 'gemini', shortTag: 'GEM', badgeLabel: 'Gemini', tagColor: '#c4b5fd', tagBg: '#221a3a' };
}

function deptModelFor(d: DepartmentInfo): string | null {
  return d.model || d.usage?.model || null;
}

function subModelFor(s: SubagentInfo, d: DepartmentInfo): string | null {
  return s.model || s.usage?.model || deptModelFor(d);
}

interface SeatPlan {
  seats: Array<{
    lead: boolean;
    label: string;
    id: string;
    state: 'working' | 'thinking' | 'idle';
    model: string | null;
    appearance: ModelAppearance;
  }>;
  hiddenHistoryCount: number;
  hasCollapsibleHistory: boolean;
  isExpanded: boolean;
}

function seatPlanFor(d: DepartmentInfo): SeatPlan {
  if (d.runState === 'OFFLINE' || !d.conversationId) {
    return { seats: [], hiddenHistoryCount: 0, hasCollapsibleHistory: false, isExpanded: false };
  }
  const leadModel = deptModelFor(d);
  const activeSubs = d.subagents.filter((s) => s.runState === 'RUNNING' || s.runState === 'CANCELLING');
  const currentBatchIdle = d.subagents.filter(
    (s) => s.runState !== 'RUNNING' && s.runState !== 'CANCELLING' && Boolean(s.isCurrentBatch)
  );
  const historicalSubs = d.subagents.filter(
    (s) => s.runState !== 'RUNNING' && s.runState !== 'CANCELLING' && !s.isCurrentBatch
  );
  const isExpanded = expandedHistoryRooms.has(d.key);

  let shownSubs: SubagentInfo[];
  const largeHistory =
    historicalSubs.length > SMALL_HISTORY_INLINE_LIMIT ||
    d.totalSubagents > activeSubs.length + currentBatchIdle.length + SMALL_HISTORY_INLINE_LIMIT;

  if (isExpanded) {
    shownSubs = [...activeSubs, ...currentBatchIdle, ...historicalSubs.slice(0, EXPANDED_HISTORY_MAX)];
  } else if (!largeHistory) {
    shownSubs = [...activeSubs, ...currentBatchIdle, ...historicalSubs];
  } else {
    // Anti-explosion safety valve: 100% of active + current batch; if none, keep up to 2 recent napping buddies
    const primary = [...activeSubs, ...currentBatchIdle];
    shownSubs = primary.length > 0 ? primary : historicalSubs.slice(0, 2);
  }

  const hiddenHistoryCount = Math.max(0, d.totalSubagents - shownSubs.length);
  const hasCollapsibleHistory = largeHistory && (hiddenHistoryCount > 0 || isExpanded);

  const seats = [
    {
      lead: true,
      label: d.name,
      id: d.conversationId.slice(0, 8),
      state: seatState(d.runState, d.updateTime),
      model: leadModel,
      appearance: resolveModelAppearance(leadModel),
    },
    ...shownSubs.map((s) => {
      const m = subModelFor(s, d);
      return {
        lead: false,
        label: s.label,
        id: s.shortId,
        state: seatState(s.runState, s.updateTime),
        model: m,
        appearance: resolveModelAppearance(m),
      };
    }),
  ];

  return { seats, hiddenHistoryCount, hasCollapsibleHistory, isExpanded };
}

function stageMetrics(seatCount: number): { rows: number; stageH: number; firstRowY: number } {
  const rows = Math.max(1, Math.ceil(Math.max(1, seatCount) / SEATS_PER_ROW));
  if (rows === 1) {
    return { rows: 1, stageH: 112, firstRowY: 56 };
  }
  return {
    rows,
    stageH: 144 + (rows - 2) * SG.row_step_y,
    firstRowY: SG.first_row_y,
  };
}

function layerImg(src: string, z: number): string {
  return `<img class="obj" alt="" src="${src}" style="left:0;top:0;width:224px;height:144px;z-index:${z}">`;
}

function atImg(src: string, x: number, y: number, w: number, h: number, z: number): string {
  return `<img class="obj" alt="" src="${src}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z}">`;
}

function stageSignature(d: DepartmentInfo): string {
  const p = getPrefs(d.key);
  const plan = seatPlanFor(d);
  return JSON.stringify([
    d.runState,
    seatState(d.runState, d.updateTime),
    deptModelFor(d),
    d.totalSubagents,
    plan.isExpanded,
    p.theme,
    p.deco,
    plan.seats.map((s) => [s.id, s.state, s.appearance.char, s.appearance.shortTag]),
  ]);
}

function stageHTML(d: DepartmentInfo): { html: string; stageH: number } {
  const p = getPrefs(d.key);
  const th = p.theme;
  const A = PIXEL_ASSETS[th];
  const plan = seatPlanFor(d);
  const { seats, hiddenHistoryCount } = plan;
  const isOffline = d.runState === 'OFFLINE' || !d.conversationId;
  const { rows, stageH, firstRowY } = stageMetrics(isOffline ? 1 : seats.length);
  const dict = t();

  let h = `<div class="stage ${isOffline ? 'offline' : ''}" data-rows="${rows}" style="--stage-h:${stageH}px">`;

  if (rows === 2) {
    h += layerImg(A.room_base, 1);
    if (p.deco.bookshelves) h += layerImg(A.layers.bookshelves, 2);
    if (p.deco.neon_sign) {
      h += `<i class="sprite neon" style="--sheet:url(${A.neon});left:${PIXEL_LAYOUT.neon[0]}px;top:${PIXEL_LAYOUT.neon[1]}px;z-index:3"></i>`;
    }
    if (p.deco.coffee_bar) h += layerImg(A.layers.coffee_bar, 4);
    if (p.deco.plants) h += layerImg(A.layers.plants, 5);
  } else {
    h += `<i class="floor-fill" style="left:0;top:48px;width:224px;height:${stageH - 48}px;background-image:url(${A.floor_tile});z-index:0"></i>`;
    h += atImg(A.room_top, 0, 0, 224, 80, 1);
    if (rows === 1) {
      h += atImg(A.rug_band, 40, 62, 152, 44, 2);
    } else {
      h += atImg(A.rug_band, 40, 92, 152, 48, 2);
      h += atImg(A.rug_band, 40, stageH - 52, 152, 48, 2);
    }
    if (p.deco.bookshelves) h += atImg(A.bookshelf_spr, 188, 18, 32, 48, 3);
    if (p.deco.neon_sign) {
      h += `<i class="sprite neon" style="--sheet:url(${A.neon});left:${PIXEL_LAYOUT.neon[0]}px;top:${PIXEL_LAYOUT.neon[1]}px;z-index:3"></i>`;
    }
    if (p.deco.coffee_bar) h += atImg(A.coffee_bar_spr, 4, 28, 32, 40, 4);
    if (p.deco.plants) {
      h += atImg(A.plant_tall_spr, 168, 36, 16, 32, 5);
      h += atImg(A.plant_small_spr, 6, stageH - 28, 16, 24, 48);
    }
  }

  seats.forEach((s, i) => {
    const col = i % SEATS_PER_ROW;
    const row = Math.floor(i / SEATS_PER_ROW);
    const x = SG.col_x[col];
    const y = firstRowY + row * SG.row_step_y;
    const z = 10 + row * 4 + col;
    const on = s.state !== 'idle';
    const delay = (-(i * 0.23)).toFixed(2);
    const charUrl = PIXEL_CHARS[s.appearance.char] || PIXEL_CHARS.gemini;
    const stateLabel =
      s.state === 'working'
        ? dict.status.WORKING
        : s.state === 'thinking'
          ? dict.status.THINKING
          : dict.nappingStatus;
    const seatTip = `${s.label} · ${s.model || s.appearance.badgeLabel} · ${stateLabel}`;

    h += `<div class="seat" data-char="${esc(s.appearance.char)}" data-state="${s.state}" title="${esc(seatTip)}" style="position:absolute;left:${x}px;top:${y}px;width:48px;height:48px;z-index:${z}">`;
    h += atImg(A.chair, 0, 0, 48, 48, 1);
    if (on) {
      h += `<i class="sprite vfx-glow ${th}" style="left:7px;top:20px;z-index:2;opacity:.85;animation-delay:${delay}s"></i>`;
      h += `<i class="sprite vfx-glow ${th}" style="left:41px;top:20px;z-index:2;opacity:.85;animation-delay:${(-0.5 - i * 0.23).toFixed(2)}s"></i>`;
    }
    if (charUrl) {
      h += `<i class="sprite char" data-anim="${ANIM_FOR_STATE[s.state]}" style="--sheet:url(${charUrl});left:${CX}px;top:${CY}px;z-index:3;animation-delay:${delay}s"></i>`;
    }
    h += atImg(A.desk, 0, 0, 48, 48, 4);
    h += `<i class="sprite mon ${on ? 'on' : ''}" style="--sheet:url(${A.monitors});left:0;top:0;z-index:5;animation-delay:${delay}s"></i>`;
    if (s.state === 'working') {
      h += `<i class="sprite vfx-sparkles ${th}" style="left:24px;top:27px;z-index:6;animation-delay:${delay}s"></i>`;
    }
    if (s.lead) {
      h += `<i class="nameplate" style="left:21px;top:28px;background:${d.accent};z-index:6"></i>`;
    }
    h += `<span class="model-tag" style="--mt-fg:${s.appearance.tagColor};--mt-bg:${s.appearance.tagBg};z-index:7">${esc(s.appearance.shortTag)}</span>`;
    if (on) {
      h += `<i class="sprite vfx-bubble ${s.lead ? '' : 'icon'} ${s.state}" style="left:${s.lead ? 12 : 30}px;top:2px;z-index:40"></i>`;
    } else {
      h += `<i class="sprite vfx-sleep" style="--sleep-sheet:url(${PIXEL_VFX.sleep});left:26px;top:0px;z-index:40;animation-delay:${delay}s"></i>`;
    }
    h += `</div>`;
  });

  if (p.deco.cat_tree) {
    if (rows === 2) {
      h += layerImg(A.layers.cat_tree, 46);
    } else {
      h += atImg(A.cat_tree_spr, 196, stageH - 52, 24, 48, 46);
    }
  }
  h += `<i class="vfx-ambient ${th}" style="z-index:50"></i>`;
  if (hiddenHistoryCount > 0) h += `<span class="plaque" style="z-index:60">+${hiddenHistoryCount}</span>`;
  if (isOffline) h += `<span class="offline-sign" style="z-index:70">${esc(t().status.OFFLINE)}</span>`;
  return { html: h + `</div>`, stageH };
}

function getWorkspaces(snap: OfficeSnapshot): WorkspaceInfo[] {
  if (snap.workspaces && snap.workspaces.length > 0) return snap.workspaces;
  const map = new Map<string, WorkspaceInfo>();
  for (const d of snap.departments) {
    const id = d.workspaceId || (d.inWorkspace !== false ? 'VideoIdea' : 'Other');
    const name = d.workspaceName || id;
    const prev = map.get(id) || { id, name, count: 0, runningCount: 0, isPrimary: d.inWorkspace !== false };
    prev.count++;
    if (d.runState === 'RUNNING' || d.runState === 'CANCELLING' || d.activeSubagents > 0) prev.runningCount++;
    map.set(id, prev);
  }
  return Array.from(map.values());
}

function resolveSelectedWorkspace(snap: OfficeSnapshot): string {
  const list = getWorkspaces(snap);
  if (selectedWorkspace === ALL_WS) return ALL_WS;
  if (selectedWorkspace && list.some((w) => w.id === selectedWorkspace)) return selectedWorkspace;
  const primary = list.find((w) => w.isPrimary) || list[0];
  selectedWorkspace = primary ? primary.id : ALL_WS;
  return selectedWorkspace;
}

function matchesWorkspace(d: DepartmentInfo, ws: string): boolean {
  if (ws === ALL_WS) return true;
  const dw = d.workspaceId || (d.inWorkspace !== false ? 'VideoIdea' : 'Other');
  return dw === ws;
}

function isDeptActive(d: DepartmentInfo): boolean {
  return d.runState === 'RUNNING' || d.runState === 'CANCELLING' || d.activeSubagents > 0;
}

function isRoomVisible(d: DepartmentInfo, snap: OfficeSnapshot): boolean {
  const ws = resolveSelectedWorkspace(snap);
  if (!matchesWorkspace(d, ws)) return false;
  if (statusFilter === 'active') return isDeptActive(d);
  return true;
}

function roomSignature(d: DepartmentInfo): string {
  const loc = deptLocalized(d);
  return JSON.stringify([
    stageSignature(d),
    loc.name,
    loc.sub,
    loc.zone,
    loc.role,
    d.activeSubagents,
    d.recent24hSubagents,
    d.usage?.totalTokens ?? null,
    openDeptKey === d.key,
    lang,
  ]);
}

function buildRoomInnerHTML(d: DepartmentInfo): string {
  const p = getPrefs(d.key);
  const dict = t();
  const loc = deptLocalized(d);
  const stKey = statusKeyFor(d);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : d.runState;
  const tokBadge = d.usage ? ` · ${fmtTokens(d.usage.totalTokens)} ${dict.tokShort}` : '';
  const renderedStage = stageHTML(d);
  const plan = seatPlanFor(d);
  const histBtn = plan.hasCollapsibleHistory
    ? `<button type="button" class="hist-toggle" data-toggle-hist="${esc(d.key)}" aria-expanded="${plan.isExpanded}">${
        plan.isExpanded
          ? `${esc(dict.historyHide)} ▴`
          : `+${plan.hiddenHistoryCount} ${esc(dict.historyShow)} ▾`
      }</button>`
    : '';

  return `
    <span class="vfx-cursor" aria-hidden="true"><i class="sprite"></i><i class="sprite"></i><i class="sprite"></i><i class="sprite"></i></span>
    <div class="room-head">
      <div>
        <div class="room-name">${esc(loc.name)}</div>
        <div class="room-zh">${loc.zone ? `${esc(loc.sub)} · ${esc(loc.zone)}` : esc(loc.sub)}</div>
      </div>
      <span class="state-tag ${esc(tagClass)}" title="${esc(dict.statusTip)}">${esc(dict.status[stKey])}</span>
    </div>
    <button class="stage-btn" type="button" data-open="${esc(d.key)}" aria-label="${esc(loc.name)}: ${esc(dict.status[stKey])}">
      <div class="stage-wrap" style="--letterbox:${PIXEL_LAYOUT.letterbox[p.theme]};--stage-h:${renderedStage.stageH}px">${renderedStage.html}</div>
    </button>
    <p class="room-desc">${esc(loc.role)}</p>
    <div class="room-ctrl">
      <div class="swatches" role="radiogroup" aria-label="Room theme">
        ${THEMES.map(
          (th) =>
            `<button type="button" role="radio" class="swatch ${th}" data-theme="${th}" data-key="${esc(d.key)}" aria-checked="${p.theme === th}" title="${esc(dict.themes[th])}"></button>`
        ).join('')}
      </div>
      <div class="decos">
        ${DECOS.map(
          (x) =>
            `<button type="button" class="deco" data-deco="${x}" data-key="${esc(d.key)}" aria-pressed="${!!p.deco[x]}">${esc(dict.decos[x])}</button>`
        ).join('')}
      </div>
    </div>
    <div class="room-foot">
      <span><b>${d.activeSubagents}</b> ${esc(dict.footActive)} / <b>${d.totalSubagents}</b> ${esc(dict.footTotal)} · +${d.recent24hSubagents} 24H${tokBadge}</span>
      <span style="display:inline-flex;align-items:center;gap:6px">${histBtn}<span data-upd="${esc(d.key)}">${esc(dict.upd)} ${relTime(d.updateTime)}</span></span>
    </div>`;
}

// Integer pixel scaling via ResizeObserver (rAF-deferred to avoid ResizeObserver loop warning)
const stageResizeObserver = new ResizeObserver((entries) => {
  requestAnimationFrame(() => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      const next = String(Math.max(1, Math.floor(e.contentRect.width / 224)));
      if (el.style.getPropertyValue('--s') !== next) {
        el.style.setProperty('--s', next);
      }
    }
  });
});

// Pause off-screen sprite animations for low CPU/GPU usage
const stageVisObserver = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      const stage = e.target.querySelector('.stage');
      if (stage) stage.classList.toggle('paused', !e.isIntersecting || document.hidden);
    }
  },
  { threshold: 0.05 }
);

function observeStageWrap(wrap: Element | null): void {
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  if (rect.width > 0) {
    const s = Math.max(1, Math.floor(rect.width / 224));
    (wrap as HTMLElement).style.setProperty('--s', String(s));
  }
  stageResizeObserver.observe(wrap);
  stageVisObserver.observe(wrap);
}

function mountShell(): void {
  const root = document.getElementById('app');
  if (!root || shellMounted) return;
  root.style.setProperty('--brand-sprite', PIXEL_CHARS.gemini ? `url(${PIXEL_CHARS.gemini})` : 'none');
  root.innerHTML = `
    <header class="topbar px-box">
      <div class="brand">
        <i class="brand-mark" aria-hidden="true"></i>
        <div>
          <div class="brand-title"><span id="brand-title-txt">CYBER PANTHEON OFFICE</span> <span id="ver-badge" class="ver-badge">v${esc(PLUGIN_VERSION)}</span> <span id="conn-badge" class="live">LIVE</span></div>
          <div id="brand-sub" class="brand-sub"></div>
        </div>
      </div>
      <div class="controls">
        <div class="lang-switch" role="group" aria-label="Language">
          ${LANGS.map(
            (l) => `<button class="pbtn" type="button" data-lang="${l.code}">${l.label}</button>`
          ).join('')}
        </div>
        <span id="upd-clock">UPD --:--:--</span>
        <button class="pbtn" type="button" data-interval="0" id="btn-int-0">OFF</button>
        <button class="pbtn active" type="button" data-interval="5">5S</button>
        <button class="pbtn" type="button" data-interval="10">10S</button>
        <button class="pbtn" type="button" id="btn-refresh">REFRESH</button>
        <button class="pbtn pbtn-icon" type="button" id="btn-analytics" aria-expanded="false" aria-label="Analytics" title="Analytics">
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="1" y="9" width="3" height="6"></rect>
            <rect x="6.5" y="5" width="3" height="10"></rect>
            <rect x="12" y="2" width="3" height="13"></rect>
          </svg>
        </button>
      </div>
    </header>
    <div id="err-slot"></div>
    <div class="filterbar">
      <div class="filter-left">
        <div class="ws-dd" id="ws-dd">
          <button type="button" class="ws-trigger" id="ws-trigger" aria-haspopup="listbox" aria-expanded="false">
            <span id="ws-label">ALL WORKSPACES</span>
            <span class="n" id="ws-count">0</span>
            <span class="caret" aria-hidden="true">▾</span>
          </button>
          <div class="ws-menu" id="ws-menu" role="listbox"></div>
        </div>
        <div class="seg" role="group" aria-label="Status filter">
          <button type="button" data-sf="all" aria-pressed="true"><span id="lbl-sf-all">ALL</span><span class="n" id="cnt-sf-all">0</span></button>
          <button type="button" data-sf="active" aria-pressed="false"><span id="lbl-sf-active">ACTIVE</span><span class="n" id="cnt-sf-active">0</span></button>
        </div>
        <div class="sort-seg" role="group" aria-label="Sort order">
          <button type="button" data-sort="active" aria-pressed="true" id="btn-sort-active">ACTIVE</button>
          <button type="button" data-sort="az" aria-pressed="false" id="btn-sort-az">A-Z</button>
          <button type="button" data-sort="za" aria-pressed="false" id="btn-sort-za">Z-A</button>
        </div>
      </div>
      <div id="summary-line" class="summary-line" aria-live="polite"></div>
    </div>
    <section id="workspace-overview" class="overview-panel px-box" hidden></section>
    <section id="room-grid" class="grid"></section>
  `;
  bindWorkspaceDropdown();
  shellMounted = true;
}

function setWsMenuOpen(open: boolean): void {
  wsMenuOpen = open;
  const dd = document.getElementById('ws-dd');
  const trig = document.getElementById('ws-trigger');
  if (dd) dd.classList.toggle('open', open);
  if (trig) trig.setAttribute('aria-expanded', String(open));
  if (!open) {
    document.querySelectorAll('.ws-opt.is-hover').forEach((el) => el.classList.remove('is-hover'));
  }
}

function bindWorkspaceDropdown(): void {
  const trigger = document.getElementById('ws-trigger');
  if (!trigger) return;

  // Press-down -> hold -> move over item -> release-up to select!
  trigger.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (wsMenuOpen && !wsHoldActive) {
      setWsMenuOpen(false);
      return;
    }
    wsHoldActive = true;
    wsDownAt = performance.now();
    setWsMenuOpen(true);
  });

  document.addEventListener('pointermove', (e) => {
    if (!wsHoldActive || !wsMenuOpen) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.ws-opt') || null;
    document.querySelectorAll<HTMLElement>('.ws-opt').forEach((opt) => {
      opt.classList.toggle('is-hover', opt === hit);
    });
  });

  document.addEventListener('pointerup', (e) => {
    if (!wsHoldActive) return;
    wsHoldActive = false;
    const hitOpt = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.ws-opt') || null;
    const hitTrigger = document.elementFromPoint(e.clientX, e.clientY)?.closest('#ws-trigger');
    const elapsed = performance.now() - wsDownAt;

    if (hitOpt && hitOpt.dataset.ws) {
      selectedWorkspace = hitOpt.dataset.ws;
      if (selectedWorkspace === ALL_WS) sortMode = 'active';
      setWsMenuOpen(false);
      renderAll();
      return;
    }
    // Quick tap on trigger (<250ms) keeps menu open for standard click accessibility
    if (hitTrigger && elapsed < 250) {
      return;
    }
    // Released outside after holding -> cancel & keep previous workspace unchanged
    setWsMenuOpen(false);
  });

  document.addEventListener('pointerdown', (e) => {
    if (!wsMenuOpen || wsHoldActive) return;
    if (!(e.target as HTMLElement).closest('#ws-dd')) {
      setWsMenuOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && wsMenuOpen) {
      wsHoldActive = false;
      setWsMenuOpen(false);
    }
  });
}

function updateChrome(snap: OfficeSnapshot): void {
  const dict = t();
  const titleTxt = document.getElementById('brand-title-txt');
  if (titleTxt) titleTxt.textContent = dict.brandTitle;

  const verBadge = document.getElementById('ver-badge');
  if (verBadge) {
    const uiVer = PLUGIN_VERSION;
    const srvVer = (snap.pluginVersion || '').trim();
    const displayVer = srvVer || uiVer;
    verBadge.textContent = `v${displayVer}`;
    verBadge.title =
      srvVer && srvVer !== uiVer
        ? `Server v${srvVer} · UI v${uiVer}`
        : `Cyber Pantheon Office v${displayVer}`;
  }

  const badge = document.getElementById('conn-badge');
  const isOffline = !snap.connection.connected;
  const isDemo = !isOffline && snap.connection.source === 'demo';
  const isRetrying = !isOffline && !isDemo && consecutivePollErrors >= 2;
  if (badge) {
    badge.textContent = isOffline
      ? dict.offline
      : isDemo
        ? dict.demo
        : isRetrying
          ? dict.retrying
          : dict.live;
    badge.classList.toggle('offline', isOffline);
    badge.classList.toggle('demo', isDemo);
    badge.classList.toggle('retrying', isRetrying);
    badge.title = lastPollError ? lastPollError : isDemo ? dict.demoBanner : '';
  }
  const sub = document.getElementById('brand-sub');
  if (sub) {
    const baseSub = `${dict.brandSubPrefix}・${snap.connection.source || 'live'} (${dict.zeroToken})`;
    if (isRetrying && lastPollError) {
      sub.innerHTML = `${esc(baseSub)}<span class="poll-err-hint" title="${esc(lastPollError)}">· ⚠ ${esc(formatErrorSnippet(lastPollError))}</span>`;
      sub.title = lastPollError;
    } else {
      if (sub.textContent !== baseSub || sub.querySelector('.poll-err-hint')) {
        sub.textContent = baseSub;
      }
      sub.title = '';
    }
  }
  const clock = document.getElementById('upd-clock');
  if (clock) {
    clock.textContent = `${dict.upd} ${new Date(snap.generatedAt).toLocaleTimeString([], { hour12: false })}`;
  }
  const errSlot = document.getElementById('err-slot');
  if (errSlot) {
    let slotHtml = '';
    if (isOffline) {
      slotHtml = `<div class="error-banner">⚠️ ${esc(dict.errConnect)} (<code>${esc(snap.connection.lsAddress)}</code>): ${esc(snap.connection.error)}</div>`;
    } else if (isDemo && !demoBannerDismissed) {
      slotHtml = `<div class="demo-banner" role="status"><span class="demo-banner-txt">✨ ${esc(dict.demoBanner)}</span><button type="button" class="demo-dismiss" id="btn-dismiss-demo" aria-label="${esc(dict.dismiss)}" title="${esc(dict.dismiss)}">✕</button></div>`;
    }
    if (errSlot.dataset.sig !== slotHtml) {
      errSlot.innerHTML = slotHtml;
      errSlot.dataset.sig = slotHtml;
    }
  }

  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === lang);
  });
  const offBtn = document.getElementById('btn-int-0');
  if (offBtn) offBtn.textContent = dict.off;
  document.querySelectorAll<HTMLButtonElement>('[data-interval]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.interval) === autoRefreshSec);
  });
  const refBtn = document.getElementById('btn-refresh') as HTMLButtonElement | null;
  if (refBtn) {
    refBtn.disabled = isRefreshing;
    refBtn.textContent = isRefreshing ? dict.syncing : dict.refresh;
  }
  const anaBtn = document.getElementById('btn-analytics') as HTMLButtonElement | null;
  if (anaBtn) {
    anaBtn.classList.toggle('active', overviewOpen);
    anaBtn.setAttribute('aria-expanded', String(overviewOpen));
    anaBtn.setAttribute('aria-label', dict.analyticsBtn);
    anaBtn.title = dict.analyticsBtn;
  }

  // Workspace Dropdown + Composable Status Filter
  const wsList = getWorkspaces(snap);
  const curWs = resolveSelectedWorkspace(snap);
  const wsScoped = snap.departments.filter((d) => matchesWorkspace(d, curWs));
  const curWsMeta = wsList.find((w) => w.id === curWs);

  const wsLabel = document.getElementById('ws-label');
  const wsCount = document.getElementById('ws-count');
  if (wsLabel) wsLabel.textContent = curWs === ALL_WS ? dict.allWorkspaces : curWsMeta?.name || curWs;
  if (wsCount) wsCount.textContent = String(wsScoped.length);

  const wsMenu = document.getElementById('ws-menu');
  if (wsMenu) {
    const totalRunning = snap.departments.filter(isDeptActive).length;
    const optsHtml = [
      `<button type="button" class="ws-opt ${curWs === ALL_WS ? 'selected' : ''}" role="option" aria-selected="${curWs === ALL_WS}" data-ws="${ALL_WS}">
        <span class="ws-opt-name">${esc(dict.allWorkspaces)}</span>
        <span class="ws-opt-meta">${totalRunning > 0 ? '<i class="ws-dot"></i>' : ''}<span class="n">${snap.departments.length}</span></span>
      </button>`,
      ...wsList.map(
        (w) => `<button type="button" class="ws-opt ${curWs === w.id ? 'selected' : ''}" role="option" aria-selected="${curWs === w.id}" data-ws="${esc(w.id)}">
          <span class="ws-opt-name">${esc(w.name)}</span>
          <span class="ws-opt-meta">${w.runningCount > 0 ? '<i class="ws-dot"></i>' : ''}<span class="n">${w.count}</span></span>
        </button>`
      ),
      `<div class="ws-hint">${esc(dict.wsHoldHint)}</div>`,
    ].join('');
    if (wsMenu.dataset.sig !== optsHtml) {
      wsMenu.innerHTML = optsHtml;
      wsMenu.dataset.sig = optsHtml;
    }
  }

  const lblAll = document.getElementById('lbl-sf-all');
  const lblAct = document.getElementById('lbl-sf-active');
  if (lblAll) lblAll.textContent = dict.filterAll;
  if (lblAct) lblAct.textContent = dict.filterActive;

  const cntAll = document.getElementById('cnt-sf-all');
  const cntAct = document.getElementById('cnt-sf-active');
  if (cntAll) cntAll.textContent = String(wsScoped.length);
  if (cntAct) cntAct.textContent = String(wsScoped.filter(isDeptActive).length);

  (['all', 'active'] as StatusFilter[]).forEach((sf) => {
    const btn = document.querySelector<HTMLButtonElement>(`[data-sf="${sf}"]`);
    if (btn) btn.setAttribute('aria-pressed', String(statusFilter === sf));
  });

  const btnSortActive = document.getElementById('btn-sort-active');
  const btnSortAz = document.getElementById('btn-sort-az');
  const btnSortZa = document.getElementById('btn-sort-za');
  if (btnSortActive) btnSortActive.textContent = dict.sortActive;
  if (btnSortAz) btnSortAz.textContent = dict.sortAZ;
  if (btnSortZa) btnSortZa.textContent = dict.sortZA;
  (['active', 'az', 'za'] as SortMode[]).forEach((sm) => {
    const btn = document.querySelector<HTMLButtonElement>(`[data-sort="${sm}"]`);
    if (btn) btn.setAttribute('aria-pressed', String(sortMode === sm));
  });

  const summaryEl = document.getElementById('summary-line');
  if (summaryEl) {
    const tokTotal = (snap.kpis.totalInputTokens || 0) + (snap.kpis.totalOutputTokens || 0);
    const tokPart = tokTotal > 0 ? ` · <b>${fmtTokens(tokTotal)}</b> ${esc(dict.tokensLabel)}` : '';
    summaryEl.innerHTML = `<b>${snap.kpis.runningDepartments}</b>/${snap.kpis.totalDepartments} ${esc(dict.roomsRunning)} · <b>${snap.kpis.activeSubagents}</b> ${esc(dict.activeLabel)} / ${snap.kpis.totalSubagents} ${esc(dict.subagentsLabel)} · +${snap.kpis.recent24hSubagents} 24H${tokPart}`;
  }
}

function patchSingleRoom(d: DepartmentInfo, force = false): HTMLElement {
  const sig = roomSignature(d);
  let node = roomNodes.get(d.key);
  if (!node) {
    node = document.createElement('article');
    node.className = 'room px-box';
    node.dataset.key = d.key;
    roomNodes.set(d.key, node);
    force = true;
  }
  node.style.setProperty('--accent', d.accent);
  node.classList.toggle('selected', openDeptKey === d.key);

  if (force || roomSigs.get(d.key) !== sig) {
    node.innerHTML = buildRoomInnerHTML(d);
    roomSigs.set(d.key, sig);
    observeStageWrap(node.querySelector('.stage-wrap'));
  } else {
    // Only refresh relative timestamp text without touching running sprite animations
    const upd = node.querySelector(`[data-upd="${CSS.escape(d.key)}"]`);
    if (upd) upd.textContent = `${t().upd} ${relTime(d.updateTime)}`;
  }
  return node;
}

function sortDepartments(list: DepartmentInfo[]): DepartmentInfo[] {
  const arr = [...list];
  if (sortMode === 'az') {
    arr.sort((a, b) => deptLocalized(a).name.localeCompare(deptLocalized(b).name));
    return arr;
  }
  if (sortMode === 'za') {
    arr.sort((a, b) => deptLocalized(b).name.localeCompare(deptLocalized(a).name));
    return arr;
  }
  // 'active': Active departments pinned to top, then by activeSubagents desc, then most recently updated
  arr.sort((a, b) => {
    const aAct = Number(isDeptActive(a));
    const bAct = Number(isDeptActive(b));
    if (bAct !== aAct) return bAct - aAct;
    const aRun = Number(a.runState === 'RUNNING');
    const bRun = Number(b.runState === 'RUNNING');
    if (bRun !== aRun) return bRun - aRun;
    if (b.activeSubagents !== a.activeSubagents) return b.activeSubagents - a.activeSubagents;
    const aMs = Date.parse(a.updateTime || '') || 0;
    const bMs = Date.parse(b.updateTime || '') || 0;
    if (bMs !== aMs) return bMs - aMs;
    return deptLocalized(a).name.localeCompare(deptLocalized(b).name);
  });
  return arr;
}

function renderWorkspaceOverview(snap: OfficeSnapshot): void {
  const panel = document.getElementById('workspace-overview');
  if (!panel) return;
  panel.hidden = !overviewOpen;
  if (!overviewOpen) return;

  const dict = t();
  const curWs = resolveSelectedWorkspace(snap);
  const isAll = curWs === ALL_WS;

  if (isAll) {
    interface WsAgg {
      id: string;
      name: string;
      depts: number;
      activeDepts: number;
      activeSubs: number;
      totalSubs: number;
      tokens: number;
      inputTokens: number;
      outputTokens: number;
      cacheTokens: number;
    }
    const map = new Map<string, WsAgg>();
    for (const d of snap.departments) {
      const wid = d.workspaceId || (d.inWorkspace !== false ? 'VideoIdea' : 'Other');
      const wname = d.workspaceName || wid;
      const prev = map.get(wid) ?? {
        id: wid,
        name: wname,
        depts: 0,
        activeDepts: 0,
        activeSubs: 0,
        totalSubs: 0,
        tokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheTokens: 0,
      };
      prev.depts += 1;
      if (isDeptActive(d)) prev.activeDepts += 1;
      prev.activeSubs += d.activeSubagents;
      prev.totalSubs += d.totalSubagents;
      const u = d.usage;
      if (u) {
        prev.tokens += u.totalTokens;
        prev.inputTokens += u.inputTokens;
        prev.outputTokens += u.outputTokens;
        prev.cacheTokens += u.cacheReadTokens;
      }
      map.set(wid, prev);
    }
    const rows = Array.from(map.values()).sort(
      (a, b) => b.tokens - a.tokens || b.activeDepts - a.activeDepts || b.depts - a.depts
    );
    const totalTok = rows.reduce((s, r) => s + r.tokens, 0);
    const maxTok = Math.max(1, ...rows.map((r) => r.tokens));
    const totalDepts = rows.reduce((s, r) => s + r.depts, 0);
    const totalSubs = rows.reduce((s, r) => s + r.totalSubs, 0);
    const activeSubs = rows.reduce((s, r) => s + r.activeSubs, 0);

    panel.innerHTML = `
      <div class="ov-head">
        <div>
          <div class="ov-title">${esc(dict.overviewTitle)}</div>
          <div class="ov-sub">${esc(dict.overviewWsCompare)}</div>
        </div>
      </div>
      <div class="ov-kpis">
        <div class="kpi px-box"><div class="l">${esc(dict.overviewTotalWorkspaces)}</div><div class="v">${rows.length}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewDepts)}</div><div class="v">${totalDepts}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewSubagents)}</div><div class="v"><span style="color:var(--po-working)">${activeSubs}</span> / ${totalSubs}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewTotalTokens)}</div><div class="v" style="color:var(--po-focus)">${fmtTokens(totalTok)}</div></div>
      </div>
      <div class="ov-table-wrap">
        <table class="ov-table">
          <thead>
            <tr>
              <th>${esc(dict.overviewRank)}</th>
              <th>${esc(dict.overviewWorkspace)}</th>
              <th class="ov-num">${esc(dict.overviewDepts)}</th>
              <th class="ov-num">${esc(dict.overviewActive)}</th>
              <th class="ov-num">${esc(dict.overviewSubagents)}</th>
              <th class="ov-bar-cell">${esc(dict.overviewTokens)}</th>
              <th class="ov-num">${esc(dict.overviewShare)}</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length
                ? rows
                    .map((r, i) => {
                      const pct = totalTok > 0 ? Math.round((r.tokens / totalTok) * 100) : 0;
                      const barW = r.tokens > 0 ? Math.max(4, Math.round((r.tokens / maxTok) * 100)) : 0;
                      const rankCls = i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : '';
                      return `<tr class="ov-row-clickable" data-ov-ws="${esc(r.id)}">
                        <td><span class="ov-rank ${rankCls}">#${i + 1}</span></td>
                        <td><b>${esc(r.name)}</b></td>
                        <td class="ov-num">${r.depts}</td>
                        <td class="ov-num">${r.activeDepts > 0 ? `<span class="ov-act-dot"></span>${r.activeDepts}` : '0'}</td>
                        <td class="ov-num">${r.activeSubs} / ${r.totalSubs}</td>
                        <td class="ov-bar-cell">
                          <div><b>${fmtTokens(r.tokens)}</b> <span style="color:var(--po-text-3);font-size:9.5px">(${esc(dict.inTok)} ${fmtTokens(r.inputTokens)} · ${esc(dict.outTok)} ${fmtTokens(r.outputTokens)})</span></div>
                          <div class="ov-bar-track"><span class="ov-bar-fill" style="width:${barW}%"></span></div>
                        </td>
                        <td class="ov-num">${pct}%</td>
                      </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="7" style="text-align:center;color:var(--po-text-3)">${esc(dict.overviewNoData)}</td></tr>`
            }
          </tbody>
        </table>
      </div>`;
  } else {
    const wsDepts = snap.departments.filter((d) => matchesWorkspace(d, curWs));
    const sorted = [...wsDepts].sort(
      (a, b) => (b.usage?.totalTokens ?? 0) - (a.usage?.totalTokens ?? 0) || b.totalSubagents - a.totalSubagents
    );
    const totalTok = sorted.reduce((s, d) => s + (d.usage?.totalTokens ?? 0), 0);
    const maxTok = Math.max(1, ...sorted.map((d) => d.usage?.totalTokens ?? 0));
    const activeDepts = sorted.filter(isDeptActive).length;
    const totalSubs = sorted.reduce((s, d) => s + d.totalSubagents, 0);
    const activeSubs = sorted.reduce((s, d) => s + d.activeSubagents, 0);

    panel.innerHTML = `
      <div class="ov-head">
        <div>
          <div class="ov-title">${esc(dict.overviewTitle)} · ${esc(curWs)}</div>
          <div class="ov-sub">${esc(dict.overviewDeptCompare)}</div>
        </div>
        <button type="button" class="pbtn pbtn-accent pbtn-xs" data-ov-all="1">${esc(dict.overviewSwitchAll)}</button>
      </div>
      <div class="ov-kpis">
        <div class="kpi px-box"><div class="l">${esc(dict.overviewDepts)}</div><div class="v">${sorted.length}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewActive)}</div><div class="v" style="color:var(--po-working)">${activeDepts}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewSubagents)}</div><div class="v">${activeSubs} / ${totalSubs}</div></div>
        <div class="kpi px-box"><div class="l">${esc(dict.overviewTotalTokens)}</div><div class="v" style="color:var(--po-focus)">${fmtTokens(totalTok)}</div></div>
      </div>
      <div class="ov-table-wrap">
        <table class="ov-table">
          <thead>
            <tr>
              <th>${esc(dict.overviewRank)}</th>
              <th>${esc(dict.overviewDepts)}</th>
              <th class="ov-num">${esc(dict.overviewSubagents)}</th>
              <th class="ov-bar-cell">${esc(dict.overviewTokens)}</th>
              <th class="ov-num">${esc(dict.overviewShare)}</th>
            </tr>
          </thead>
          <tbody>
            ${sorted
              .map((d, i) => {
                const tok = d.usage?.totalTokens ?? 0;
                const pct = totalTok > 0 ? Math.round((tok / totalTok) * 100) : 0;
                const barW = tok > 0 ? Math.max(4, Math.round((tok / maxTok) * 100)) : 0;
                const rankCls = i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : '';
                return `<tr class="ov-row-clickable" data-open="${esc(d.key)}">
                  <td><span class="ov-rank ${rankCls}">#${i + 1}</span></td>
                  <td><span class="dept-dot" style="--accent:${esc(d.accent)}"></span><b>${esc(deptLocalized(d).name)}</b></td>
                  <td class="ov-num">${d.activeSubagents} / ${d.totalSubagents}</td>
                  <td class="ov-bar-cell">
                    <div><b>${fmtTokens(tok)}</b></div>
                    <div class="ov-bar-track"><span class="ov-bar-fill" style="width:${barW}%;background:${esc(d.accent)}"></span></div>
                  </td>
                  <td class="ov-num">${pct}%</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>`;
  }
}

function diffGrid(snap: OfficeSnapshot): void {
  const grid = document.getElementById('room-grid');
  if (!grid) return;

  const visibleDeps = sortDepartments(snap.departments.filter((d) => isRoomVisible(d, snap)));
  const emptyEl = grid.querySelector('.empty-grid');
  if (visibleDeps.length === 0) {
    grid.innerHTML = `<div class="empty-grid">${esc(t().noRoomsMatch)}</div>`;
    return;
  }
  if (emptyEl) emptyEl.remove();

  const visibleKeys = new Set(visibleDeps.map((d) => d.key));
  for (const child of Array.from(grid.children)) {
    const k = (child as HTMLElement).dataset.key;
    if (!k || !visibleKeys.has(k)) child.remove();
  }

  visibleDeps.forEach((d, idx) => {
    const node = patchSingleRoom(d);
    const currentAtIdx = grid.children[idx];
    if (currentAtIdx !== node) {
      grid.insertBefore(node, currentAtIdx || null);
    }
  });
}

function renderAll(): void {
  if (!currentSnapshot) return;
  mountShell();
  updateChrome(currentSnapshot);
  renderWorkspaceOverview(currentSnapshot);
  diffGrid(currentSnapshot);
  if (openDeptKey) {
    const dlg = document.getElementById('sheet') as HTMLDialogElement | null;
    if (dlg?.open) {
      syncSheet(openDeptKey, false);
    }
  }
  if (openDeptKey && openSubId) {
    const subDlg = document.getElementById('sub-sheet') as HTMLDialogElement | null;
    if (subDlg?.open) {
      syncSubSheet(openDeptKey, openSubId, false);
    }
  }
}

// ── Zero-Flash Bottom-Sheet Modal with Smooth Lerp ───────────────────────────
function rangeConfig(r: TelemetryRange): {
  hours: number;
  bucketCount: number;
  axisLabels: string[];
} {
  if (r === '5H') {
    return {
      hours: 5,
      bucketCount: 10,
      axisLabels: ['-5H', '', '', '-3.5H', '', '', '-2H', '', '', '-0.5H'],
    };
  }
  if (r === '1W') {
    return {
      hours: 24 * 7,
      bucketCount: 14,
      axisLabels: ['-7D', '', '', '-5D', '', '', '-3D', '', '', '-1D', '', '', '', '0'],
    };
  }
  if (r === '1M') {
    return {
      hours: 24 * 30,
      bucketCount: 15,
      axisLabels: ['-30D', '', '', '', '-20D', '', '', '', '', '-10D', '', '', '', '', '0'],
    };
  }
  return {
    hours: 24,
    bucketCount: 12,
    axisLabels: Array.from({ length: 12 }, (_, i) => (i % 3 === 0 ? `-${24 - i * 2}H` : '')),
  };
}

function computeBuckets(d: DepartmentInfo, r: TelemetryRange = telemetryRange) {
  const cfg = rangeConfig(r);
  const buckets = Array.from({ length: cfg.bucketCount }, () => ({ n: 0, run: 0 }));
  const stepH = cfg.hours / cfg.bucketCount;
  const now = nowMs();
  let inRangeCount = 0;

  const stamp = (iso: string | null | undefined, run: boolean) => {
    if (!iso) return;
    const ageH = (now - Date.parse(iso)) / 3_600_000;
    if (Number.isNaN(ageH) || ageH < 0 || ageH >= cfg.hours) return;
    inRangeCount += 1;
    const idx = Math.max(0, Math.min(cfg.bucketCount - 1, cfg.bucketCount - 1 - Math.floor(ageH / stepH)));
    buckets[idx].n++;
    if (run) buckets[idx].run++;
  };

  if (d.activityHistory && d.activityHistory.length > 0) {
    d.activityHistory.forEach((pt) => stamp(pt.t, Boolean(pt.run)));
  } else {
    d.subagents.forEach((s) => stamp(s.updateTime, s.runState === 'RUNNING'));
    stamp(d.updateTime, d.runState === 'RUNNING');
  }

  const maxB = Math.max(1, ...buckets.map((b) => b.n));
  const unit = Math.max(1, Math.ceil(maxB / 8));
  return { buckets, unit, cfg, inRangeCount };
}

function rangeButtonsHTML(): string {
  const dict = t();
  const items: Array<{ id: TelemetryRange; label: string }> = [
    { id: '1M', label: dict.range1M },
    { id: '1W', label: dict.range1W },
    { id: '1D', label: dict.range1D },
    { id: '5H', label: dict.range5H },
  ];
  return `<div class="range-bar" role="group" aria-label="Time range">${items
    .map(
      (it) =>
        `<button type="button" class="range-btn ${telemetryRange === it.id ? 'active' : ''}" data-range="${it.id}" aria-pressed="${telemetryRange === it.id}">${esc(it.label)}</button>`
    )
    .join('')}</div>`;
}

function mountSheetSkeleton(panel: HTMLElement, snap: OfficeSnapshot, d: DepartmentInfo): void {
  const dict = t();
  const loc = deptLocalized(d);
  const p = getPrefs(d.key);
  const stKey = statusKeyFor(d);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : d.runState;
  const dist = snap.subagentDistribution.filter((x) => x.inWorkspace !== false || x.key === d.key);
  const hasTok = Boolean(d.usage);
  sheetHasTokenChart = hasTok;

  panel.style.setProperty('--accent', d.accent);
  panel.innerHTML = `
    <div class="sheet-grabber" id="grab" aria-hidden="true"></div>
    <div class="sh-head">
      <div class="sh-head-main">
        <div class="sh-title" id="sh-title">${esc(loc.name)}</div>
        <div class="sh-sub" id="sh-sub">${loc.zone ? `${esc(loc.sub)} · ${esc(loc.zone)}` : esc(loc.sub)}</div>
      </div>
      <span id="sh-state" class="state-tag ${esc(tagClass)}">${esc(dict.status[stKey])}</span>
      <div class="sh-actions">
        <button class="pbtn pbtn-accent sh-open-chat" type="button" id="sh-open-chat" data-open-chat="${esc(d.conversationId || '')}" ${d.conversationId ? '' : 'hidden disabled'}>${esc(dict.openDeptChat)}<span class="btn-ico" aria-hidden="true">↗</span></button>
        <button class="pbtn sh-close" type="button" id="sh-close" aria-label="${esc(dict.close)}">${esc(dict.close)}</button>
      </div>
    </div>
    <div id="sheet-hero" class="stage-wrap sheet-stage" style="margin-top:12px;--letterbox:${PIXEL_LAYOUT.letterbox[p.theme]};--stage-h:${(() => { const r = stageHTML(d); return `${r.stageH}px">${r.html}`; })()}</div>
    <div id="sheet-body" class="sheet-body">
      <section class="sheet-section">
        <div class="sec-head">
          <h3>${esc(dict.details)} <span id="dept-custom-pill" class="custom-pill" ${getDeptOverride(d.key) ? '' : 'hidden'}>${esc(dict.customBadge)}</span></h3>
          <button type="button" class="pbtn pbtn-xs ${editingDeptKey === d.key ? 'active' : ''}" id="dept-edit-toggle" data-dept-edit-toggle="${esc(d.key)}" aria-expanded="${editingDeptKey === d.key}">${esc(dict.editDept)}</button>
        </div>
        <div id="dept-edit-slot"></div>
        <dl class="kv">
          <dt>${esc(dict.role)}</dt><dd data-s="role">${esc(loc.role)}</dd>
          <dt>${esc(dict.summary)}</dt><dd data-s="summary"></dd>
          <dt>${esc(dict.chat)}</dt><dd data-s="chat"></dd>
          <dt>${esc(dict.modelSteps)}</dt><dd data-s="model-steps"></dd>
          <dt>${esc(dict.updated)}</dt><dd data-s="updated"></dd>
          <dt>${esc(dict.source)}</dt><dd data-s="source"></dd>
        </dl>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.telemetry)}</h3>
        ${rangeButtonsHTML()}
        <div class="kpis">
          <div class="kpi px-box"><div class="l">${esc(dict.activeSubagents)}</div><div class="v" style="color:var(--po-working)" data-s="kpi-active">0</div><div class="s">${esc(dict.runningCancelling)}</div></div>
          <div class="kpi px-box"><div class="l">${esc(dict.totalSubagents)}</div><div class="v" data-s="kpi-total">0</div><div class="s"><span data-s="kpi-share">0%</span> ${esc(dict.ofOrg)}</div></div>
          <div class="kpi px-box"><div class="l" data-s="kpi-range-lbl">${esc(dict.last24h)}</div><div class="v" data-s="kpi-24h">+0</div><div class="s" data-s="kpi-range-sub">${esc(dict.updatedInRange)}</div></div>
          <div class="kpi px-box">
            <div class="l" data-s="kpi-tok-lbl">${esc(dict.tokenUsage)}</div>
            <div class="v" style="color:var(--po-focus)" data-s="kpi-tok-val">—</div>
            <div class="s" data-s="kpi-tok-sub"></div>
          </div>
        </div>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.charts)}</h3>
        ${rangeButtonsHTML()}
        <div class="charts">
          <div class="chart px-box">
            <h4>${esc(dict.seatStates)} <small data-s="ch-listed"></small></h4>
            <div class="units" data-s="ch-units"></div>
            <div class="legend" data-s="ch-legend"></div>
          </div>
          <div class="chart px-box">
            <h4><span data-s="ch-act-title">${esc(dict.activity24h)}</span> <small data-s="ch-unit"></small></h4>
            <div class="hist" data-s="ch-hist"></div>
            <div class="haxis" data-s="ch-haxis"></div>
          </div>
          <div class="chart px-box">
            <h4>${esc(dict.orgSubagents)} <small>${esc(dict.sqrtTotalActive)}</small></h4>
            <div class="bars" data-s="ch-org-bars">
              ${dist
                .map(
                  (x) => `<div class="bar ${x.key === d.key ? 'me' : ''}" data-org-key="${esc(x.key)}">
                    <span>${esc(x.name.toUpperCase().slice(0, 12))}</span>
                    <span class="track">
                      <span class="fill" data-org-total="${esc(x.key)}" style="--c:${x.key === d.key ? x.accent : 'var(--po-line-hi)'};width:0%"></span>
                      <span class="fill act" data-org-act="${esc(x.key)}" style="width:0%"></span>
                    </span>
                    <span class="num" data-org-num="${esc(x.key)}">0</span>
                  </div>`
                )
                .join('')}
            </div>
          </div>
          ${
            hasTok
              ? `<div class="chart px-box" data-s="tok-chart">
                  <h4>${esc(dict.tokenBreakdown)} <small data-s="tok-chart-sub"></small></h4>
                  <div class="bars">
                    <div class="bar me">
                      <span>${esc(dict.inputLabel)}</span>
                      <span class="track"><span class="fill" data-tok-bar="in" style="--c:#38bdf8;width:0%"></span></span>
                      <span class="num" data-tok-num="in">—</span>
                    </div>
                    <div class="bar me">
                      <span>${esc(dict.outputLabel)}</span>
                      <span class="track"><span class="fill" data-tok-bar="out" style="--c:#fbbf24;width:0%"></span></span>
                      <span class="num" data-tok-num="out">—</span>
                    </div>
                    <div class="bar me">
                      <span>${esc(dict.cacheReadLabel)}</span>
                      <span class="track"><span class="fill" data-tok-bar="cache" style="--c:#a78bfa;width:0%"></span></span>
                      <span class="num" data-tok-num="cache">—</span>
                    </div>
                  </div>
                </div>`
              : ''
          }
        </div>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.subagentsHeading)} <span style="color:var(--po-text-3)" data-s="subs-count"></span></h3>
        <div class="subs" data-s="subs-list"></div>
      </section>
    </div>`;

  observeStageWrap(panel.querySelector('#sheet-hero'));
  const closeBtn = panel.querySelector<HTMLButtonElement>('#sh-close');
  if (closeBtn) closeBtn.onclick = closeSheet;
  bindDrag(panel.querySelector<HTMLElement>('#grab'), panel);

  mountedSheetKey = d.key;
  mountedSheetLang = lang;
  sheetHeroSig = stageSignature(d);
  sheetUnitsSig = '';
  sheetHistSig = '';
  sheetSubsSig = '';

  if (editingDeptKey === d.key) {
    renderDeptEditForm(panel, d, false);
  }
}

function renderDeptEditForm(panel: HTMLElement, d: DepartmentInfo, focusInput = true): void {
  const slot = panel.querySelector<HTMLElement>('#dept-edit-slot');
  if (!slot) return;
  const dict = t();
  const autoLoc = deptAutoLocalized(d);
  const ov = getDeptOverride(d.key);

  slot.innerHTML = `
    <form class="dept-edit-form" id="dept-edit-form" data-edit-key="${esc(d.key)}">
      <div class="dept-edit-field">
        <label for="dept-edit-sub">${esc(dict.subtitleLabel)}</label>
        <input id="dept-edit-sub" class="dept-edit-input" type="text" maxlength="80" value="${esc(ov?.subtitle ?? '')}" placeholder="${esc(autoLoc.sub)}" autocomplete="off" />
      </div>
      <div class="dept-edit-field">
        <label for="dept-edit-desc">${esc(dict.descriptionLabel)}</label>
        <textarea id="dept-edit-desc" class="dept-edit-textarea" rows="2" maxlength="240" placeholder="${esc(autoLoc.role)}">${esc(ov?.description ?? '')}</textarea>
      </div>
      <div class="dept-edit-actions">
        <button type="submit" class="pbtn pbtn-accent pbtn-xs" id="dept-edit-save">${esc(dict.saveBtn)}</button>
        <button type="button" class="pbtn pbtn-xs" id="dept-edit-cancel">${esc(dict.cancelBtn)}</button>
        <button type="button" class="pbtn pbtn-ghost pbtn-xs dept-edit-reset" id="dept-edit-reset">${esc(dict.resetAutoBtn)}</button>
      </div>
    </form>`;

  const form = slot.querySelector<HTMLFormElement>('#dept-edit-form');
  if (form) {
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      saveDeptEditForm(d.key);
    });
    form.addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        saveDeptEditForm(d.key);
      }
    });
  }
  const cancelBtn = slot.querySelector<HTMLButtonElement>('#dept-edit-cancel');
  if (cancelBtn) {
    cancelBtn.onclick = () => exitDeptEditMode(d.key);
  }
  const resetBtn = slot.querySelector<HTMLButtonElement>('#dept-edit-reset');
  if (resetBtn) {
    resetBtn.onclick = () => resetDeptEditForm(d.key);
  }
  if (focusInput) {
    const subInput = slot.querySelector<HTMLInputElement>('#dept-edit-sub');
    if (subInput) {
      subInput.focus({ preventScroll: true });
      subInput.setSelectionRange(subInput.value.length, subInput.value.length);
    }
  }
}

function enterDeptEditMode(key: string): void {
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === key);
  const panel = document.getElementById('sheet-panel');
  if (!d || !panel) return;
  editingDeptKey = key;
  renderDeptEditForm(panel, d, true);
  const toggleBtn = panel.querySelector<HTMLButtonElement>('#dept-edit-toggle');
  if (toggleBtn) {
    toggleBtn.classList.add('active');
    toggleBtn.setAttribute('aria-expanded', 'true');
  }
}

function exitDeptEditMode(key?: string): void {
  if (key && editingDeptKey !== key) return;
  editingDeptKey = null;
  const panel = document.getElementById('sheet-panel');
  if (!panel) return;
  const slot = panel.querySelector<HTMLElement>('#dept-edit-slot');
  if (slot) slot.innerHTML = '';
  const toggleBtn = panel.querySelector<HTMLButtonElement>('#dept-edit-toggle');
  if (toggleBtn) {
    toggleBtn.classList.remove('active');
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.focus({ preventScroll: true });
  }
}

function applyDeptOverrideUpdate(key: string, override: DeptOverride | null): void {
  saveDeptOverride(key, override, true);
  editingDeptKey = null;
  const panel = document.getElementById('sheet-panel');
  if (panel) {
    const slot = panel.querySelector<HTMLElement>('#dept-edit-slot');
    if (slot) slot.innerHTML = '';
  }
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === key);
  if (!d) return;
  patchSingleRoom(d, true);
  if (panel && openDeptKey === key) {
    patchSheetInPlace(panel, currentSnapshot, d);
  }
}

function saveDeptEditForm(key: string): void {
  const panel = document.getElementById('sheet-panel');
  const subInput = panel?.querySelector<HTMLInputElement>('#dept-edit-sub');
  const descInput = panel?.querySelector<HTMLTextAreaElement>('#dept-edit-desc');
  const subtitle = subInput ? subInput.value.trim() : '';
  const description = descInput ? descInput.value.trim() : '';
  const override: DeptOverride | null =
    subtitle || description
      ? {
          ...(subtitle ? { subtitle } : {}),
          ...(description ? { description } : {}),
        }
      : null;
  applyDeptOverrideUpdate(key, override);
}

function resetDeptEditForm(key: string): void {
  applyDeptOverrideUpdate(key, null);
}

function patchSheetInPlace(panel: HTMLElement, snap: OfficeSnapshot, d: DepartmentInfo): void {
  const dict = t();
  const loc = deptLocalized(d);
  const p = getPrefs(d.key);
  const stKey = statusKeyFor(d);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : d.runState;

  // 1. Header subtitle, status badge & Open Chat button
  const shSub = panel.querySelector<HTMLElement>('#sh-sub');
  const nextSubText = loc.zone ? `${loc.sub} · ${loc.zone}` : loc.sub;
  if (shSub && shSub.textContent !== nextSubText) {
    shSub.textContent = nextSubText;
  }
  const stTag = panel.querySelector('#sh-state');
  if (stTag) {
    stTag.className = `state-tag ${tagClass}`;
    stTag.textContent = dict.status[stKey];
  }
  const openChatBtn = panel.querySelector<HTMLButtonElement>('#sh-open-chat');
  if (openChatBtn) {
    const hasConv = Boolean(d.conversationId);
    openChatBtn.hidden = !hasConv;
    openChatBtn.disabled = !hasConv;
    openChatBtn.dataset.openChat = d.conversationId || '';
    applyChatBtnState(openChatBtn, dict.openDeptChat);
  }
  const customPill = panel.querySelector<HTMLElement>('#dept-custom-pill');
  if (customPill) {
    customPill.hidden = !getDeptOverride(d.key);
  }
  const editToggle = panel.querySelector<HTMLButtonElement>('#dept-edit-toggle');
  if (editToggle) {
    const isEd = editingDeptKey === d.key;
    editToggle.classList.toggle('active', isEd);
    editToggle.setAttribute('aria-expanded', String(isEd));
  }

  // 2. Hero stage: ONLY update if seats/runState/theme/deco actually changed (zero flicker!)
  const nextHeroSig = stageSignature(d);
  if (nextHeroSig !== sheetHeroSig) {
    const hero = panel.querySelector<HTMLElement>('#sheet-hero');
    if (hero) {
      const rendered = stageHTML(d);
      hero.style.setProperty('--letterbox', PIXEL_LAYOUT.letterbox[p.theme]);
      hero.style.setProperty('--stage-h', `${rendered.stageH}px`);
      hero.innerHTML = rendered.html;
      observeStageWrap(hero);
    }
    sheetHeroSig = nextHeroSig;
  }

  // 3. Details fields (in-place text updates; NEVER touches #dept-edit-slot while editing!)
  const q = (sel: string) => panel.querySelector<HTMLElement>(`[data-s="${sel}"]`);
  const setTxt = (sel: string, txt: string) => {
    const el = q(sel);
    if (el && el.textContent !== txt) el.textContent = txt;
  };
  setTxt('role', loc.role || '—');
  setTxt('summary', d.summary || '—');

  const conv = d.conversationId ? `conversation://${d.conversationId}` : null;
  const chatEl = q('chat');
  if (chatEl) {
    const chatHtml = conv
      ? `<span class="code">${esc(conv)}</span><button type="button" class="copy-btn" data-copy="${esc(conv)}">${esc(copyFeedback === conv ? dict.copied : dict.copy)}</button>`
      : '—';
    if (chatEl.dataset.sig !== chatHtml) {
      chatEl.innerHTML = chatHtml;
      chatEl.dataset.sig = chatHtml;
    }
  }

  const u = d.usage;
  const msEl = q('model-steps');
  if (msEl) {
    const msHtml = `${u?.model ? `<span class="code">${esc(u.model)}</span> ` : ''}${d.stepCount != null ? `<span class="code">${d.stepCount} ${esc(dict.stepsUnit)}</span>` : '—'}`;
    if (msEl.dataset.sig !== msHtml) {
      msEl.innerHTML = msHtml;
      msEl.dataset.sig = msHtml;
    }
  }

  const relUpd = relTime(d.updateTime);
  const relSuffix = relUpd === dict.now || relUpd === '—' ? '' : (lang === 'en' ? ` ${dict.ago}` : dict.ago);
  setTxt(
    'updated',
    d.updateTime ? `${new Date(d.updateTime).toLocaleString()} · ${relUpd}${relSuffix}` : '—'
  );
  const srcEl = q('source');
  if (srcEl) {
    const srcHtml = `<span class="code">${esc(snap.connection.source || 'live')}</span> <span class="code">${esc(snap.connection.lsAddress)}</span>`;
    if (srcEl.dataset.sig !== srcHtml) {
      srcEl.innerHTML = srcHtml;
      srcEl.dataset.sig = srcHtml;
    }
  }

  // 4. Smoothly Lerp KPI numeric counters + sync range buttons
  panel.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((rb) => {
    const active = rb.dataset.range === telemetryRange;
    rb.classList.toggle('active', active);
    rb.setAttribute('aria-pressed', String(active));
  });
  const { buckets, unit, cfg, inRangeCount } = computeBuckets(d, telemetryRange);
  const rangeLabelMap: Record<TelemetryRange, { kpi: string; chart: string; count: number }> = {
    '5H': { kpi: dict.last5h, chart: dict.activity5h, count: d.recent5hSubagents ?? inRangeCount },
    '1D': { kpi: dict.last24h, chart: dict.activity24h, count: d.recent24hSubagents },
    '1W': { kpi: dict.last7d, chart: dict.activity7d, count: d.recent7dSubagents ?? inRangeCount },
    '1M': { kpi: dict.last30d, chart: dict.activity30d, count: d.recent30dSubagents ?? inRangeCount },
  };
  const rMeta = rangeLabelMap[telemetryRange];
  setTxt('kpi-range-lbl', rMeta.kpi);
  setTxt('kpi-range-sub', dict.updatedInRange);
  setTxt('ch-act-title', rMeta.chart);

  const share = snap.kpis.totalSubagents ? Math.round((d.totalSubagents / snap.kpis.totalSubagents) * 100) : 0;
  lerpNumber(q('kpi-active'), `sh:${d.key}:active`, d.activeSubagents);
  lerpNumber(q('kpi-total'), `sh:${d.key}:total`, d.totalSubagents);
  lerpNumber(q('kpi-share'), `sh:${d.key}:share`, share, (v) => `${Math.round(v)}%`);
  lerpNumber(q('kpi-24h'), `sh:${d.key}:range:${telemetryRange}`, rMeta.count, (v) => `+${Math.round(v)}`);

  if (u) {
    setTxt('kpi-tok-lbl', `${dict.tokenUsage} (${u.turns} ${dict.turnsUnit})`);
    const tokValEl = q('kpi-tok-val');
    if (tokValEl) tokValEl.style.color = 'var(--po-focus)';
    lerpNumber(tokValEl, `sh:${d.key}:tok`, u.totalTokens, (v) => fmtTokens(v));
    setTxt(
      'kpi-tok-sub',
      `${dict.inTok} ${fmtTokens(u.inputTokens)} · ${dict.outTok} ${fmtTokens(u.outputTokens)} · ${dict.cacheTok} ${fmtTokens(u.cacheReadTokens)}`
    );
  } else {
    setTxt('kpi-tok-lbl', dict.tokenUsage);
    const tokValEl = q('kpi-tok-val');
    if (tokValEl) {
      tokValEl.style.color = 'var(--po-text-3)';
      tokValEl.textContent = '—';
    }
    setTxt('kpi-tok-sub', `${d.stepCount != null ? `${d.stepCount} ${dict.stepsUnit} · ` : ''}${dict.noTokenRecords}`);
  }

  // 5. Seat States unit chart (diffed by signature)
  const st: Record<string, number> = { RUNNING: 0, IDLE: 0, CANCELLING: 0 };
  d.subagents.forEach((s) => {
    st[s.runState] = (st[s.runState] || 0) + 1;
  });
  setTxt('ch-listed', `${d.subagents.length} ${dict.listed}`);
  const nextUnitsSig = JSON.stringify(d.subagents.map((s) => [s.id, s.runState]));
  if (nextUnitsSig !== sheetUnitsSig) {
    const unitsEl = q('ch-units');
    if (unitsEl) {
      unitsEl.innerHTML =
        d.subagents
          .map((s) => `<i class="unit ${esc(s.runState)}" title="${esc(s.label)} · ${esc(s.runState)}"></i>`)
          .join('') || `<span class="legend">${esc(dict.noSubagents)}</span>`;
    }
    const legEl = q('ch-legend');
    if (legEl) {
      legEl.innerHTML = `
        <span><i style="background:var(--po-working)"></i>${esc(dict.runShort)} ${st.RUNNING}</span>
        <span><i style="background:var(--po-idle)"></i>${esc(dict.idleShort)} ${st.IDLE}</span>
        <span><i style="background:var(--po-thinking)"></i>${esc(dict.cancelShort)} ${st.CANCELLING || 0}</span>`;
    }
    sheetUnitsSig = nextUnitsSig;
  }

  // 6. Multi-Range Histogram (1M / 1W / 1D / 5H, diffed by signature)
  setTxt('ch-unit', `${dict.oneBlock} ${unit}`);
  const nextHistSig = JSON.stringify([telemetryRange, unit, buckets]);
  if (nextHistSig !== sheetHistSig) {
    const histEl = q('ch-hist');
    if (histEl) {
      histEl.style.gridTemplateColumns = `repeat(${cfg.bucketCount}, 1fr)`;
      histEl.innerHTML = buckets
        .map(
          (b) =>
            `<div class="hcol">${Array.from(
              { length: Math.ceil(b.n / unit) },
              (_, i) => `<i class="${i < Math.ceil(b.run / unit) ? 'run' : ''}"></i>`
            ).join('')}</div>`
        )
        .join('');
    }
    const haxisEl = q('ch-haxis');
    if (haxisEl) {
      haxisEl.style.gridTemplateColumns = `repeat(${cfg.bucketCount}, 1fr)`;
      haxisEl.innerHTML = cfg.axisLabels.map((lbl) => `<span>${esc(lbl)}</span>`).join('');
    }
    sheetHistSig = nextHistSig;
  }

  // 7. Org Subagents √-scale bars (smooth CSS width transition + lerp numbers)
  const dist = snap.subagentDistribution.filter((x) => x.inWorkspace !== false || x.key === d.key);
  const maxT = Math.sqrt(Math.max(1, ...dist.map((x) => x.total)));
  const sq = (v: number) => `${((Math.sqrt(v) / maxT) * 100).toFixed(1)}%`;
  for (const x of dist) {
    const tBar = panel.querySelector<HTMLElement>(`[data-org-total="${CSS.escape(x.key)}"]`);
    const aBar = panel.querySelector<HTMLElement>(`[data-org-act="${CSS.escape(x.key)}"]`);
    const nEl = panel.querySelector<HTMLElement>(`[data-org-num="${CSS.escape(x.key)}"]`);
    if (tBar) tBar.style.width = sq(x.total);
    if (aBar) aBar.style.width = sq(x.active);
    lerpNumber(nEl, `sh:org:${x.key}`, x.total);
  }

  // 8. Token Breakdown √-scale bars (smooth CSS width transition + lerp numbers)
  if (u) {
    setTxt('tok-chart-sub', `${dict.sqrtScale} · ${u.turns} ${dict.turnsUnit}`);
    const maxTok = Math.sqrt(Math.max(1, u.inputTokens, u.outputTokens, u.cacheReadTokens));
    const setTokRow = (rk: string, val: number) => {
      const bEl = panel.querySelector<HTMLElement>(`[data-tok-bar="${rk}"]`);
      const nEl = panel.querySelector<HTMLElement>(`[data-tok-num="${rk}"]`);
      if (bEl) bEl.style.width = `${((Math.sqrt(val) / maxTok) * 100).toFixed(1)}%`;
      lerpNumber(nEl, `sh:${d.key}:tok:${rk}`, val, (v) => fmtTokens(v));
    };
    setTokRow('in', u.inputTokens);
    setTokRow('out', u.outputTokens);
    setTokRow('cache', u.cacheReadTokens);
  }

  // 9. Subagents list (clickable rows -> Layer 2 modal, diffed by signature)
  setTxt('subs-count', `(${d.subagents.length} / ${d.totalSubagents})`);
  const nextSubsSig = JSON.stringify(
    d.subagents.map((s) => [s.id, s.label, s.runState, seatState(s.runState, s.updateTime), subModelFor(s, d), Boolean(s.usage)])
  );
  const subsEl = q('subs-list');
  if (subsEl) {
    if (nextSubsSig !== sheetSubsSig) {
      subsEl.innerHTML =
        d.subagents
          .map((s) => {
            const appMeta = resolveModelAppearance(subModelFor(s, d));
            const state = seatState(s.runState, s.updateTime);
            const charUrl = PIXEL_CHARS[appMeta.char] || PIXEL_CHARS.gemini;
            const tokPill = s.usage
              ? `<span class="sub-tok" data-sub-tok="${esc(s.id)}">${fmtTokens(s.usage.totalTokens)} ${esc(dict.tokShort)}</span>`
              : '';
            const modelPill = `<span class="sub-model-pill" style="--mt-fg:${appMeta.tagColor};--mt-bg:${appMeta.tagBg}" title="${esc(subModelFor(s, d) || appMeta.badgeLabel)}">${esc(appMeta.badgeLabel)}</span>`;
            const stateIco =
              state === 'idle'
                ? `<i class="sprite vfx-sleep" style="--sleep-sheet:url(${PIXEL_VFX.sleep})" title="${esc(dict.nappingStatus)}"></i>`
                : `<i class="sprite vfx-bubble icon ${state}"></i>`;
            return `<button type="button" class="sub sub-btn" data-open-sub="${esc(s.id)}" title="${esc(dict.inspectSubagent)} · ${esc(s.id)}">
              <i class="head" style="background-image:${charUrl ? `url(${charUrl})` : 'none'};background-position:${state === 'working' ? -96 : 0}px 0" aria-hidden="true"></i>
              <span class="lbl">${esc(s.label)} <span class="id">${esc(s.shortId)}</span></span>
              ${modelPill}
              <span class="sub-tok-wrap">${tokPill}</span>
              <span class="st">${stateIco}</span>
              <span class="t" data-sub-t="${esc(s.id)}">${relTime(s.updateTime)}</span>
              <span class="sub-chev" aria-hidden="true">›</span>
            </button>`;
          })
          .join('') || `<p class="legend">${esc(dict.noSubagents)}</p>`;
      sheetSubsSig = nextSubsSig;
    } else {
      for (const s of d.subagents) {
        const tEl = subsEl.querySelector(`[data-sub-t="${CSS.escape(s.id)}"]`);
        if (tEl) tEl.textContent = relTime(s.updateTime);
        if (s.usage) {
          const tokEl = subsEl.querySelector(`[data-sub-tok="${CSS.escape(s.id)}"]`);
          const nextTok = `${fmtTokens(s.usage.totalTokens)} ${dict.tokShort}`;
          if (tokEl && tokEl.textContent !== nextTok) tokEl.textContent = nextTok;
        }
      }
    }
  }
}

function syncSheet(key: string, forceRemount: boolean): void {
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === key);
  if (!d) return;
  const panel = document.getElementById('sheet-panel');
  if (!panel) return;

  // CRITICAL: Never remount or wipe the sheet while user is actively editing inline inputs
  if (
    editingDeptKey === key &&
    !forceRemount &&
    mountedSheetKey === key &&
    mountedSheetLang === lang &&
    panel.querySelector('#dept-edit-form')
  ) {
    patchSheetInPlace(panel, currentSnapshot, d);
    return;
  }

  const needsMount =
    forceRemount ||
    mountedSheetKey !== key ||
    mountedSheetLang !== lang ||
    Boolean(d.usage) !== sheetHasTokenChart ||
    !panel.querySelector('#sheet-body');

  if (needsMount) {
    mountSheetSkeleton(panel, currentSnapshot, d);
    // Trigger initial values on next frame so bars glide smoothly from 0 -> target on first open
    requestAnimationFrame(() => {
      if (currentSnapshot && openDeptKey === key) {
        const latest = currentSnapshot.departments.find((x) => x.key === key);
        if (latest) patchSheetInPlace(panel, currentSnapshot, latest);
      }
    });
  } else {
    patchSheetInPlace(panel, currentSnapshot, d);
  }
}

function openSheet(key: string, trigger?: HTMLElement | null): void {
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === key);
  if (!d) return;
  const prevKey = openDeptKey;
  if (prevKey !== key) {
    editingDeptKey = null;
  }
  openDeptKey = key;
  lastTriggerEl = trigger || null;
  if (prevKey && prevKey !== key) {
    const prevDept = currentSnapshot.departments.find((x) => x.key === prevKey);
    if (prevDept) patchSingleRoom(prevDept);
  }
  patchSingleRoom(d);
  syncSheet(key, true);

  const dlg = document.getElementById('sheet') as HTMLDialogElement | null;
  if (!dlg) return;
  dlg.classList.remove('closing');
  if (!dlg.open) dlg.showModal();
  const closeBtn = document.getElementById('sh-close');
  if (closeBtn) closeBtn.focus({ preventScroll: true });
}

function closeSheet(): void {
  editingDeptKey = null;
  const subDlg = document.getElementById('sub-sheet') as HTMLDialogElement | null;
  if (subDlg?.open) {
    openSubId = null;
    mountedSubDeptKey = null;
    mountedSubId = null;
    subDlg.close();
    subDlg.classList.remove('closing');
  }
  const dlg = document.getElementById('sheet') as HTMLDialogElement | null;
  if (!dlg || !dlg.open) return;
  const closedKey = openDeptKey;
  openDeptKey = null;
  mountedSheetKey = null;
  if (closedKey && currentSnapshot) {
    const d = currentSnapshot.departments.find((x) => x.key === closedKey);
    if (d) patchSingleRoom(d);
  }
  const finish = () => {
    dlg.close();
    dlg.classList.remove('closing');
    if (lastTriggerEl) lastTriggerEl.focus({ preventScroll: true });
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }
  dlg.classList.add('closing');
  const panel = dlg.querySelector('.sheet-panel');
  if (panel) {
    panel.addEventListener('animationend', finish, { once: true });
  } else {
    finish();
  }
}

// ── Layer 2: Stacked Subagent Analytics Modal (Zero-Flash + Smooth Lerp) ─────
function computeDeptTokenPool(d: DepartmentInfo) {
  const parentTokens = d.usage?.totalTokens ?? 0;
  const listedSubsTokens = d.subagents.reduce((sum, item) => sum + (item.usage?.totalTokens ?? 0), 0);
  return {
    parentTokens,
    listedSubsTokens,
    totalPool: parentTokens + listedSubsTokens,
  };
}

interface SubShareEntry {
  key: string;
  label: string;
  tokens: number;
  color: string;
  isMe: boolean;
}

function buildSubShareEntries(d: DepartmentInfo, s: SubagentInfo): { entries: SubShareEntry[]; totalPool: number } {
  const dict = t();
  const loc = deptLocalized(d);
  const { parentTokens, totalPool } = computeDeptTokenPool(d);
  if (totalPool <= 0) {
    return { entries: [], totalPool: 0 };
  }
  const entries: SubShareEntry[] = [
    {
      key: `me:${s.id}`,
      label: `${s.label || s.shortId} (${dict.thisSubTag})`,
      tokens: s.usage?.totalTokens ?? 0,
      color: 'var(--po-focus)',
      isMe: true,
    },
  ];
  if (d.usage || parentTokens > 0) {
    entries.push({
      key: '__parent__',
      label: `${loc.name} (${dict.parentLeadTag})`,
      tokens: parentTokens,
      color: d.accent,
      isMe: false,
    });
  }
  const siblingsWithTok = d.subagents
    .filter((x) => x.id !== s.id && x.usage && x.usage.totalTokens > 0)
    .sort((a, b) => (b.usage?.totalTokens ?? 0) - (a.usage?.totalTokens ?? 0));

  const topSiblings = siblingsWithTok.slice(0, 5);
  for (const sib of topSiblings) {
    entries.push({
      key: `sib:${sib.id}`,
      label: sib.label || sib.shortId,
      tokens: sib.usage?.totalTokens ?? 0,
      color: 'var(--po-line-hi)',
      isMe: false,
    });
  }
  if (siblingsWithTok.length > topSiblings.length) {
    const rest = siblingsWithTok.slice(topSiblings.length);
    const restSum = rest.reduce((acc, item) => acc + (item.usage?.totalTokens ?? 0), 0);
    if (restSum > 0) {
      entries.push({
        key: '__others__',
        label: `${dict.otherSiblings} (${rest.length})`,
        tokens: restSum,
        color: '#6b5785',
        isMe: false,
      });
    }
  }
  return { entries, totalPool };
}

function mountSubSheetSkeleton(
  panel: HTMLElement,
  _snap: OfficeSnapshot,
  d: DepartmentInfo,
  s: SubagentInfo,
  subIdx: number
): void {
  const dict = t();
  const loc = deptLocalized(d);
  const state = seatState(s.runState, s.updateTime);
  const stKey = subStatusKeyFor(s);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : s.runState;
  const appMeta = resolveModelAppearance(subModelFor(s, d));
  const charUrl = PIXEL_CHARS[appMeta.char] || PIXEL_CHARS.gemini;
  const hasUsage = Boolean(s.usage);
  const avatarBubble =
    state === 'idle'
      ? `<i class="sprite vfx-sleep sub-avatar-bubble" data-ss="avatar-bubble" style="--sleep-sheet:url(${PIXEL_VFX.sleep})"></i>`
      : `<i class="sprite vfx-bubble icon ${state} sub-avatar-bubble" data-ss="avatar-bubble"></i>`;

  panel.style.setProperty('--accent', d.accent);
  panel.innerHTML = `
    <div class="sheet-grabber" id="sub-grab" aria-hidden="true"></div>
    <div class="sh-head sub-head">
      <button class="pbtn sub-back-btn" type="button" id="sub-back">${esc(dict.back)}</button>
      <div class="sub-avatar-box" aria-hidden="true">
        ${charUrl ? `<i class="sprite char" data-ss="avatar-char" data-anim="${ANIM_FOR_STATE[state]}" style="--sheet:url(${charUrl})"></i>` : ''}
        ${avatarBubble}
      </div>
      <div class="sh-head-main">
        <div class="sub-title-row">
          <div class="sh-title" id="sub-title" data-ss="title">${esc(s.label)}</div>
          <span class="sub-shortid" data-ss="short-id">${esc(s.shortId)}</span>
        </div>
        <div class="sub-dept-pill" style="--dept-c:${esc(d.accent)}">${esc(loc.name)} · ${esc(loc.sub)}</div>
      </div>
      <span id="sub-state" class="state-tag ${esc(tagClass)}">${esc(dict.status[stKey])}</span>
      <div class="sh-actions">
        <button class="pbtn pbtn-accent" type="button" id="sub-open-chat" data-open-chat="${esc(s.id)}">${esc(dict.openSubChat)}<span class="btn-ico" aria-hidden="true">↗</span></button>
        <button class="pbtn sh-close" type="button" id="sub-close" aria-label="${esc(dict.close)}">${esc(dict.close)}</button>
      </div>
    </div>
    <div id="sub-sheet-body" class="sheet-body">
      <section class="sheet-section">
        <h3>${esc(dict.subagentDetails)}</h3>
        <dl class="kv">
          <dt>${esc(dict.parentDept)}</dt><dd data-ss="parent"></dd>
          <dt>${esc(dict.summary)}</dt><dd data-ss="summary"></dd>
          <dt>${esc(dict.chat)}</dt><dd data-ss="chat"></dd>
          <dt>${esc(dict.modelSteps)}</dt><dd data-ss="model-steps"></dd>
          <dt>${esc(dict.updated)}</dt><dd data-ss="updated"></dd>
        </dl>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.telemetry)}</h3>
        <div class="kpis">
          <div class="kpi px-box">
            <div class="l" data-ss="kpi-tok-lbl">${esc(dict.tokenUsage)}</div>
            <div class="v" style="color:var(--po-focus)" data-ss="kpi-tok-val">—</div>
            <div class="s" data-ss="kpi-tok-sub"></div>
          </div>
          <div class="kpi px-box">
            <div class="l">${esc(dict.ioCacheLabel)}</div>
            <div class="v v-split"><span data-ss="kpi-in" style="color:#38bdf8">—</span> / <span data-ss="kpi-out" style="color:#fbbf24">—</span></div>
            <div class="s">${esc(dict.cacheTok)} <span data-ss="kpi-cache" style="color:#a78bfa">—</span></div>
          </div>
          <div class="kpi px-box">
            <div class="l">${esc(dict.deptTokenShareKpi)}</div>
            <div class="v" style="color:var(--accent)" data-ss="kpi-share-val">—</div>
            <div class="s" data-ss="kpi-share-sub"></div>
          </div>
          <div class="kpi px-box">
            <div class="l">${esc(dict.stepCountLabel)}</div>
            <div class="v" data-ss="kpi-steps-val">—</div>
            <div class="s" data-ss="kpi-steps-sub"></div>
          </div>
        </div>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.charts)}</h3>
        <div class="charts">
          <div class="chart px-box">
            <h4>${esc(dict.subTokenBreakdown)} <small data-ss="tok-sub"></small></h4>
            ${
              hasUsage
                ? `<div class="bars">
                    <div class="bar me">
                      <span>${esc(dict.inputLabel)}</span>
                      <span class="track"><span class="fill" data-sub-tok-bar="in" style="--c:#38bdf8;width:0%"></span></span>
                      <span class="num" data-sub-tok-num="in">—</span>
                    </div>
                    <div class="bar me">
                      <span>${esc(dict.outputLabel)}</span>
                      <span class="track"><span class="fill" data-sub-tok-bar="out" style="--c:#fbbf24;width:0%"></span></span>
                      <span class="num" data-sub-tok-num="out">—</span>
                    </div>
                    <div class="bar me">
                      <span>${esc(dict.cacheReadLabel)}</span>
                      <span class="track"><span class="fill" data-sub-tok-bar="cache" style="--c:#a78bfa;width:0%"></span></span>
                      <span class="num" data-sub-tok-num="cache">—</span>
                    </div>
                  </div>`
                : `<div class="chart-empty">${esc(dict.noTokenRecords)}</div>`
            }
          </div>
          <div class="chart px-box">
            <h4>${esc(dict.deptTokenShare)} <small data-ss="share-sub"></small></h4>
            <div class="bars" data-ss="share-bars"></div>
          </div>
        </div>
      </section>
    </div>`;

  const backBtn = panel.querySelector<HTMLButtonElement>('#sub-back');
  if (backBtn) backBtn.onclick = closeSubSheet;
  const closeBtn = panel.querySelector<HTMLButtonElement>('#sub-close');
  if (closeBtn) closeBtn.onclick = closeSubSheet;
  bindDrag(panel.querySelector<HTMLElement>('#sub-grab'), panel, closeSubSheet);

  mountedSubDeptKey = d.key;
  mountedSubId = s.id;
  mountedSubLang = lang;
  mountedSubHasUsage = hasUsage;
  subShareBarKeysSig = '';
}

function patchSubSheetInPlace(
  panel: HTMLElement,
  _snap: OfficeSnapshot,
  d: DepartmentInfo,
  s: SubagentInfo,
  _subIdx: number
): void {
  const dict = t();
  const loc = deptLocalized(d);
  const state = seatState(s.runState, s.updateTime);
  const stKey = subStatusKeyFor(s);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : s.runState;
  const q = (sel: string) => panel.querySelector<HTMLElement>(`[data-ss="${sel}"]`);
  const setTxt = (sel: string, txt: string) => {
    const el = q(sel);
    if (el && el.textContent !== txt) el.textContent = txt;
  };

  // 1. Header avatar, title, status pill, Open Subagent Chat button
  const appMeta = resolveModelAppearance(subModelFor(s, d));
  const charUrl = PIXEL_CHARS[appMeta.char] || PIXEL_CHARS.gemini;
  const charEl = q('avatar-char');
  if (charEl) {
    if (charEl.dataset.anim !== ANIM_FOR_STATE[state]) {
      charEl.dataset.anim = ANIM_FOR_STATE[state];
    }
    if (charUrl) charEl.style.setProperty('--sheet', `url(${charUrl})`);
  }
  const bubbleEl = q('avatar-bubble');
  const nextBubbleCls =
    state === 'idle'
      ? 'sprite vfx-sleep sub-avatar-bubble'
      : `sprite vfx-bubble icon ${state} sub-avatar-bubble`;
  if (bubbleEl && bubbleEl.className !== nextBubbleCls) {
    bubbleEl.className = nextBubbleCls;
    if (state === 'idle') {
      bubbleEl.style.setProperty('--sleep-sheet', `url(${PIXEL_VFX.sleep})`);
    }
  }
  setTxt('title', s.label);
  setTxt('short-id', s.shortId);
  const stTag = panel.querySelector('#sub-state');
  if (stTag) {
    stTag.className = `state-tag ${tagClass}`;
    stTag.textContent = dict.status[stKey];
  }
  const openChatBtn = panel.querySelector<HTMLButtonElement>('#sub-open-chat');
  if (openChatBtn) {
    openChatBtn.dataset.openChat = s.id;
    applyChatBtnState(openChatBtn, dict.openSubChat);
  }

  // 2. Details fields
  const parentEl = q('parent');
  if (parentEl) {
    const parentHtml = `<span class="dept-dot"></span>${esc(loc.name)} · ${esc(loc.sub)}${loc.zone ? ` (${esc(loc.zone)})` : ''}`;
    if (parentEl.dataset.sig !== parentHtml) {
      parentEl.innerHTML = parentHtml;
      parentEl.dataset.sig = parentHtml;
    }
  }
  setTxt('summary', s.summary || '—');

  const conv = `conversation://${s.id}`;
  const chatEl = q('chat');
  if (chatEl) {
    const chatHtml = `<span class="code">${esc(conv)}</span><button type="button" class="copy-btn" data-copy="${esc(conv)}">${esc(copyFeedback === conv ? dict.copied : dict.copy)}</button>`;
    if (chatEl.dataset.sig !== chatHtml) {
      chatEl.innerHTML = chatHtml;
      chatEl.dataset.sig = chatHtml;
    }
  }

  const u = s.usage;
  const msEl = q('model-steps');
  if (msEl) {
    const msHtml = `${u?.model ? `<span class="code">${esc(u.model)}</span> ` : ''}${s.stepCount != null ? `<span class="code">${s.stepCount} ${esc(dict.stepsUnit)}</span>` : '—'}`;
    if (msEl.dataset.sig !== msHtml) {
      msEl.innerHTML = msHtml;
      msEl.dataset.sig = msHtml;
    }
  }

  const relUpd = relTime(s.updateTime);
  const relSuffix = relUpd === dict.now || relUpd === '—' ? '' : (lang === 'en' ? ` ${dict.ago}` : dict.ago);
  setTxt(
    'updated',
    s.updateTime ? `${new Date(s.updateTime).toLocaleString()} · ${relUpd}${relSuffix}` : '—'
  );

  // 3. Telemetry KPIs with smooth Lerp
  const { totalPool } = computeDeptTokenPool(d);
  if (u) {
    setTxt('kpi-tok-lbl', `${dict.tokenUsage} (${u.turns} ${dict.turnsUnit})`);
    const tokValEl = q('kpi-tok-val');
    if (tokValEl) tokValEl.style.color = 'var(--po-focus)';
    lerpNumber(tokValEl, `sub:${s.id}:tok`, u.totalTokens, (v) => fmtTokens(v));
    setTxt('kpi-tok-sub', u.model ? u.model : `${u.turns} ${dict.turnsUnit}`);

    lerpNumber(q('kpi-in'), `sub:${s.id}:in`, u.inputTokens, (v) => fmtTokens(v));
    lerpNumber(q('kpi-out'), `sub:${s.id}:out`, u.outputTokens, (v) => fmtTokens(v));
    lerpNumber(q('kpi-cache'), `sub:${s.id}:cache`, u.cacheReadTokens, (v) => fmtTokens(v));
  } else {
    setTxt('kpi-tok-lbl', dict.tokenUsage);
    const tokValEl = q('kpi-tok-val');
    if (tokValEl) {
      tokValEl.style.color = 'var(--po-text-3)';
      tokValEl.textContent = '—';
    }
    setTxt('kpi-tok-sub', dict.noTokenRecords);
    setTxt('kpi-in', '—');
    setTxt('kpi-out', '—');
    setTxt('kpi-cache', '—');
  }

  const shareValEl = q('kpi-share-val');
  if (u && totalPool > 0) {
    const pct = (u.totalTokens / totalPool) * 100;
    if (shareValEl) shareValEl.style.color = 'var(--accent)';
    lerpNumber(
      shareValEl,
      `sub:${s.id}:share`,
      pct,
      (v) => (v > 0 && v < 0.1 ? '<0.1%' : v >= 10 ? `${Math.round(v)}%` : `${v.toFixed(1)}%`)
    );
    setTxt('kpi-share-sub', `${dict.ofDeptPool} (${fmtTokens(totalPool)} ${dict.tokShort})`);
  } else {
    if (shareValEl) {
      shareValEl.style.color = 'var(--po-text-3)';
      shareValEl.textContent = '—';
    }
    setTxt('kpi-share-sub', totalPool > 0 ? `${dict.poolShort} ${fmtTokens(totalPool)} ${dict.tokShort}` : dict.noTokenRecords);
  }

  const stepsValEl = q('kpi-steps-val');
  if (s.stepCount != null) {
    if (stepsValEl) stepsValEl.style.color = 'var(--po-text)';
    lerpNumber(stepsValEl, `sub:${s.id}:steps`, s.stepCount);
    setTxt('kpi-steps-sub', u ? `${u.turns} ${dict.turnsUnit} · ${dict.status[stKey]}` : dict.status[stKey]);
  } else {
    if (stepsValEl) {
      stepsValEl.style.color = 'var(--po-text-3)';
      stepsValEl.textContent = '—';
    }
    setTxt('kpi-steps-sub', dict.status[stKey]);
  }

  // 4. Chart 1: Subagent Token Breakdown (√-scale bars + Lerp)
  if (u) {
    setTxt('tok-sub', `${dict.sqrtScale} · ${u.turns} ${dict.turnsUnit}`);
    const maxTok = Math.sqrt(Math.max(1, u.inputTokens, u.outputTokens, u.cacheReadTokens));
    const setSubTokRow = (rk: string, val: number) => {
      const bEl = panel.querySelector<HTMLElement>(`[data-sub-tok-bar="${rk}"]`);
      const nEl = panel.querySelector<HTMLElement>(`[data-sub-tok-num="${rk}"]`);
      if (bEl) bEl.style.width = `${((Math.sqrt(val) / maxTok) * 100).toFixed(1)}%`;
      lerpNumber(nEl, `sub:${s.id}:bar:${rk}`, val, (v) => fmtTokens(v));
    };
    setSubTokRow('in', u.inputTokens);
    setSubTokRow('out', u.outputTokens);
    setSubTokRow('cache', u.cacheReadTokens);
  } else {
    setTxt('tok-sub', '—');
  }

  // 5. Chart 2: Department Token Share (real comparison bars, zero-flash diff)
  const { entries, totalPool: poolSum } = buildSubShareEntries(d, s);
  const shareBarsEl = q('share-bars');
  if (entries.length === 0 || poolSum <= 0) {
    setTxt('share-sub', '—');
    if (shareBarsEl && subShareBarKeysSig !== '__empty__') {
      shareBarsEl.innerHTML = `<div class="chart-empty">${esc(dict.noTokenRecords)}</div>`;
      subShareBarKeysSig = '__empty__';
    }
    return;
  }

  setTxt('share-sub', `${dict.sqrtScale} · ${dict.poolShort} ${fmtTokens(poolSum)}`);
  const nextKeysSig = JSON.stringify(entries.map((e) => [e.key, e.label, e.color, e.isMe]));
  if (shareBarsEl && nextKeysSig !== subShareBarKeysSig) {
    shareBarsEl.innerHTML = entries
      .map(
        (e) => `<div class="bar sub-bar ${e.isMe ? 'me' : ''}" data-share-row="${esc(e.key)}">
          <span class="bar-lbl" title="${esc(e.label)}">${esc(e.label)}</span>
          <span class="track"><span class="fill" data-share-bar="${esc(e.key)}" style="--c:${e.color};width:0%"></span></span>
          <span class="num" data-share-num="${esc(e.key)}">—</span>
        </div>`
      )
      .join('');
    subShareBarKeysSig = nextKeysSig;
    // Animate widths smoothly from 0% on initial row creation
    const maxEntrySq = Math.sqrt(Math.max(1, ...entries.map((e) => e.tokens)));
    requestAnimationFrame(() => {
      for (const e of entries) {
        const bEl = shareBarsEl.querySelector<HTMLElement>(`[data-share-bar="${CSS.escape(e.key)}"]`);
        const nEl = shareBarsEl.querySelector<HTMLElement>(`[data-share-num="${CSS.escape(e.key)}"]`);
        if (bEl) bEl.style.width = `${((Math.sqrt(e.tokens) / maxEntrySq) * 100).toFixed(1)}%`;
        lerpNumber(nEl, `sub:${s.id}:sharebar:${e.key}`, e.tokens, (v) => fmtTokens(v));
      }
    });
  } else if (shareBarsEl) {
    const maxEntrySq = Math.sqrt(Math.max(1, ...entries.map((e) => e.tokens)));
    for (const e of entries) {
      const bEl = shareBarsEl.querySelector<HTMLElement>(`[data-share-bar="${CSS.escape(e.key)}"]`);
      const nEl = shareBarsEl.querySelector<HTMLElement>(`[data-share-num="${CSS.escape(e.key)}"]`);
      if (bEl) bEl.style.width = `${((Math.sqrt(e.tokens) / maxEntrySq) * 100).toFixed(1)}%`;
      lerpNumber(nEl, `sub:${s.id}:sharebar:${e.key}`, e.tokens, (v) => fmtTokens(v));
    }
  }
}

function syncSubSheet(deptKey: string, subId: string, forceRemount: boolean): void {
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === deptKey);
  if (!d) return;
  const subIdx = d.subagents.findIndex((x) => x.id === subId);
  if (subIdx < 0) return;
  const s = d.subagents[subIdx];
  const panel = document.getElementById('sub-sheet-panel');
  if (!panel) return;

  const needsMount =
    forceRemount ||
    mountedSubDeptKey !== deptKey ||
    mountedSubId !== subId ||
    mountedSubLang !== lang ||
    Boolean(s.usage) !== mountedSubHasUsage ||
    !panel.querySelector('#sub-sheet-body');

  if (needsMount) {
    mountSubSheetSkeleton(panel, currentSnapshot, d, s, subIdx);
    requestAnimationFrame(() => {
      if (currentSnapshot && openDeptKey === deptKey && openSubId === subId) {
        const latestDept = currentSnapshot.departments.find((x) => x.key === deptKey);
        const latestIdx = latestDept ? latestDept.subagents.findIndex((x) => x.id === subId) : -1;
        if (latestDept && latestIdx >= 0) {
          patchSubSheetInPlace(panel, currentSnapshot, latestDept, latestDept.subagents[latestIdx], latestIdx);
        }
      }
    });
  } else {
    patchSubSheetInPlace(panel, currentSnapshot, d, s, subIdx);
  }
}

function openSubSheet(deptKey: string, subId: string, trigger?: HTMLElement | null): void {
  if (!currentSnapshot) return;
  const d = currentSnapshot.departments.find((x) => x.key === deptKey);
  if (!d) return;
  const s = d.subagents.find((x) => x.id === subId);
  if (!s) return;

  openSubId = s.id;
  lastSubTriggerEl = trigger || null;
  syncSubSheet(deptKey, s.id, true);

  const subDlg = document.getElementById('sub-sheet') as HTMLDialogElement | null;
  if (!subDlg) return;
  subDlg.classList.remove('closing');
  if (!subDlg.open) subDlg.showModal();
  const backBtn = document.getElementById('sub-back');
  if (backBtn) backBtn.focus({ preventScroll: true });
}

function closeSubSheet(): void {
  const subDlg = document.getElementById('sub-sheet') as HTMLDialogElement | null;
  if (!subDlg || !subDlg.open) return;
  openSubId = null;
  mountedSubDeptKey = null;
  mountedSubId = null;
  const finish = () => {
    subDlg.close();
    subDlg.classList.remove('closing');
    if (lastSubTriggerEl && lastSubTriggerEl.isConnected) {
      lastSubTriggerEl.focus({ preventScroll: true });
    } else {
      const shClose = document.getElementById('sh-close');
      if (shClose) shClose.focus({ preventScroll: true });
    }
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }
  subDlg.classList.add('closing');
  const panel = subDlg.querySelector('.sub-sheet-panel');
  if (panel) {
    panel.addEventListener('animationend', finish, { once: true });
  } else {
    finish();
  }
}

function bindDrag(handle: HTMLElement | null, panel: HTMLElement, onClose: () => void = closeSheet): void {
  if (!handle) return;
  let y0: number | null = null;
  handle.onpointerdown = (e) => {
    y0 = e.clientY;
    handle.setPointerCapture(e.pointerId);
    panel.style.transition = 'none';
  };
  handle.onpointermove = (e) => {
    if (y0 === null) return;
    panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`;
  };
  handle.onpointerup = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    panel.style.transition = 'transform 200ms cubic-bezier(.16,1,.3,1)';
    panel.style.transform = '';
    if (dy > 90) onClose();
  };
}

// ── Event Delegation (wired once!) ───────────────────────────────────────────
const sheetDialog = document.getElementById('sheet') as HTMLDialogElement | null;
if (sheetDialog) {
  sheetDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (editingDeptKey && editingDeptKey === openDeptKey) {
      exitDeptEditMode(editingDeptKey);
      return;
    }
    closeSheet();
  });
  sheetDialog.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'sheet') closeSheet();
  });
}

const subSheetDialog = document.getElementById('sub-sheet') as HTMLDialogElement | null;
if (subSheetDialog) {
  subSheetDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeSubSheet();
  });
  subSheetDialog.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'sub-sheet') closeSubSheet();
  });
}

function canPollLive(): boolean {
  const w = window as unknown as { __MOCK_REFRESH__?: () => Promise<OfficeSnapshot> };
  return Boolean(vscodeApi) || hostConnected || Boolean(w.__MOCK_REFRESH__);
}

function handleResumeRefresh(reason: string): void {
  if (document.hidden || autoRefreshSec <= 0 || !canPollLive()) return;
  scheduleAutoRefresh();
  if (Date.now() - lastPollAttemptAt >= 1200) {
    void triggerRefresh(reason);
  }
}

document.addEventListener('visibilitychange', () => {
  document.querySelectorAll('.stage').forEach((s) => s.classList.toggle('paused', document.hidden));
  if (!document.hidden) {
    handleResumeRefresh('visibility');
  }
});

window.addEventListener('focus', () => {
  handleResumeRefresh('focus');
});

window.addEventListener('pageshow', () => {
  handleResumeRefresh('pageshow');
});

document.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;

  const langBtn = target.closest<HTMLButtonElement>('[data-lang]');
  if (langBtn && langBtn.dataset.lang) {
    setLang(langBtn.dataset.lang as Lang);
    return;
  }

  const wsOpt = target.closest<HTMLElement>('.ws-opt');
  if (wsOpt && wsOpt.dataset.ws) {
    selectedWorkspace = wsOpt.dataset.ws;
    if (selectedWorkspace === ALL_WS) sortMode = 'active';
    setWsMenuOpen(false);
    renderAll();
    return;
  }

  const sfBtn = target.closest<HTMLButtonElement>('[data-sf]');
  if (sfBtn && sfBtn.dataset.sf) {
    statusFilter = sfBtn.dataset.sf as StatusFilter;
    renderAll();
    return;
  }

  const sortBtn = target.closest<HTMLButtonElement>('[data-sort]');
  if (sortBtn && sortBtn.dataset.sort) {
    sortMode = sortBtn.dataset.sort as SortMode;
    renderAll();
    return;
  }

  const rangeBtn = target.closest<HTMLButtonElement>('[data-range]');
  if (rangeBtn && rangeBtn.dataset.range) {
    telemetryRange = rangeBtn.dataset.range as TelemetryRange;
    if (openDeptKey) syncSheet(openDeptKey, false);
    return;
  }

  if (target.closest('#btn-analytics')) {
    overviewOpen = !overviewOpen;
    if (currentSnapshot) {
      updateChrome(currentSnapshot);
      renderWorkspaceOverview(currentSnapshot);
    }
    return;
  }

  const ovAllBtn = target.closest<HTMLElement>('[data-ov-all]');
  if (ovAllBtn) {
    selectedWorkspace = ALL_WS;
    sortMode = 'active';
    renderAll();
    return;
  }

  const ovWsRow = target.closest<HTMLElement>('[data-ov-ws]');
  if (ovWsRow && ovWsRow.dataset.ovWs) {
    selectedWorkspace = ovWsRow.dataset.ovWs;
    renderAll();
    return;
  }

  const intBtn = target.closest<HTMLButtonElement>('[data-interval]');
  if (intBtn && intBtn.dataset.interval !== undefined) {
    autoRefreshSec = Number(intBtn.dataset.interval) as 0 | 5 | 10;
    scheduleAutoRefresh();
    if (currentSnapshot) updateChrome(currentSnapshot);
    return;
  }

  if (target.closest('#btn-refresh')) {
    void triggerRefresh('manual');
    return;
  }

  if (target.closest('#btn-dismiss-demo')) {
    demoBannerDismissed = true;
    if (currentSnapshot) updateChrome(currentSnapshot);
    return;
  }

  const editToggleBtn = target.closest<HTMLElement>('[data-dept-edit-toggle]');
  if (editToggleBtn && editToggleBtn.dataset.deptEditToggle) {
    const key = editToggleBtn.dataset.deptEditToggle;
    if (editingDeptKey === key) {
      exitDeptEditMode(key);
    } else {
      enterDeptEditMode(key);
    }
    return;
  }

  const histBtn = target.closest<HTMLButtonElement>('[data-toggle-hist]');
  if (histBtn && histBtn.dataset.toggleHist) {
    const key = histBtn.dataset.toggleHist;
    if (expandedHistoryRooms.has(key)) {
      expandedHistoryRooms.delete(key);
    } else {
      expandedHistoryRooms.add(key);
    }
    const d = currentSnapshot?.departments.find((x) => x.key === key);
    if (d) patchSingleRoom(d, true);
    if (openDeptKey === key) syncSheet(key, false);
    return;
  }

  const openBtn = target.closest<HTMLElement>('[data-open]');
  if (openBtn && openBtn.dataset.open) {
    openSheet(openBtn.dataset.open, openBtn);
    return;
  }

  const openChatBtn = target.closest<HTMLElement>('[data-open-chat]');
  if (openChatBtn && openChatBtn.dataset.openChat) {
    const cid = openChatBtn.dataset.openChat;
    let label: string | undefined;
    let transcriptPath: string | null | undefined;
    if (currentSnapshot) {
      if (openChatBtn.id === 'sub-open-chat' && openDeptKey) {
        const dept = currentSnapshot.departments.find((x) => x.key === openDeptKey);
        const sub = dept?.subagents.find((s) => s.id === cid);
        if (sub) {
          label = sub.label;
          transcriptPath = sub.transcriptPath ?? null;
        }
      } else {
        const dept =
          (openDeptKey ? currentSnapshot.departments.find((x) => x.key === openDeptKey) : undefined) ||
          currentSnapshot.departments.find((x) => x.conversationId === cid);
        if (dept && dept.conversationId === cid) {
          label = deptLocalized(dept).name;
          transcriptPath = dept.transcriptPath ?? null;
        } else {
          for (const d of currentSnapshot.departments) {
            const sub = d.subagents.find((s) => s.id === cid);
            if (sub) {
              label = sub.label;
              transcriptPath = sub.transcriptPath ?? null;
              break;
            }
          }
        }
      }
    }
    void openConversationChat(cid, openChatBtn, { label, transcriptPath });
    return;
  }

  const openSubBtn = target.closest<HTMLElement>('[data-open-sub]');
  if (openSubBtn && openSubBtn.dataset.openSub && openDeptKey) {
    openSubSheet(openDeptKey, openSubBtn.dataset.openSub, openSubBtn);
    return;
  }

  const themeBtn = target.closest<HTMLElement>('[data-theme]');
  if (themeBtn && themeBtn.dataset.key && themeBtn.dataset.theme) {
    const key = themeBtn.dataset.key;
    const p = getPrefs(key);
    p.theme = themeBtn.dataset.theme as ThemeKey;
    savePrefs(key);
    const d = currentSnapshot?.departments.find((x) => x.key === key);
    if (d) patchSingleRoom(d, true);
    if (openDeptKey === key) syncSheet(key, false);
    return;
  }

  const decoBtn = target.closest<HTMLElement>('[data-deco]');
  if (decoBtn && decoBtn.dataset.key && decoBtn.dataset.deco) {
    const key = decoBtn.dataset.key;
    const deco = decoBtn.dataset.deco as DecoKey;
    const p = getPrefs(key);
    p.deco[deco] = !p.deco[deco];
    savePrefs(key);
    const d = currentSnapshot?.departments.find((x) => x.key === key);
    if (d) patchSingleRoom(d, true);
    if (openDeptKey === key) syncSheet(key, false);
    return;
  }

  const copyBtn = target.closest<HTMLElement>('[data-copy]');
  if (copyBtn && copyBtn.dataset.copy) {
    const text = copyBtn.dataset.copy;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      copyFeedback = text;
      if (openDeptKey) syncSheet(openDeptKey, false);
      if (openDeptKey && openSubId) syncSubSheet(openDeptKey, openSubId, false);
      window.setTimeout(() => {
        copyFeedback = '';
        if (openDeptKey) syncSheet(openDeptKey, false);
        if (openDeptKey && openSubId) syncSubSheet(openDeptKey, openSubId, false);
      }, 1500);
    }
  }
});

// ── Bulletproof 3-Tier Zero-Token Live Polling ───────────────────────────────
function isValidSnapshot(v: unknown): v is OfficeSnapshot {
  return Boolean(v && typeof v === 'object' && Array.isArray((v as OfficeSnapshot).departments));
}

function extractSnapshotFromToolResult(res: unknown): OfficeSnapshot | null {
  if (!res || typeof res !== 'object') return null;
  const obj = res as Record<string, unknown>;
  if (isValidSnapshot(obj.structuredContent)) return obj.structuredContent;
  if (isValidSnapshot(obj.structured_content)) return obj.structured_content;

  const content = obj.content;
  if (Array.isArray(content)) {
    for (const item of content) {
      if (!item || typeof item !== 'object') continue;
      const text = (item as Record<string, unknown>).text;
      if (typeof text !== 'string') continue;
      const trimmed = text.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (isValidSnapshot(parsed)) return parsed;
      } catch {
        // Ignore non-JSON text blocks.
      }
    }
  }
  return null;
}

function extractToolErrorText(res: unknown, fallback: string): string {
  if (!res || typeof res !== 'object') return fallback;
  const content = (res as Record<string, unknown>).content;
  if (Array.isArray(content)) {
    const joined = content
      .map((c) => (c && typeof c === 'object' && typeof (c as Record<string, unknown>).text === 'string' ? (c as { text: string }).text : ''))
      .filter(Boolean)
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  return fallback;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timerId: number | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => reject(new Error(`${label} timed out (${ms / 1000}s)`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timerId !== null) window.clearTimeout(timerId);
  }
}

async function tryRefreshTransport(transport: RefreshTransport): Promise<OfficeSnapshot> {
  if (transport === 'tool_refresh') {
    const res = await withTimeout(
      app.callServerTool({ name: 'refresh_office_state', arguments: {} }),
      REFRESH_TIMEOUT_MS,
      'refresh_office_state'
    );
    if (res?.isError) {
      throw new Error(extractToolErrorText(res, 'refresh_office_state returned isError'));
    }
    const snap = extractSnapshotFromToolResult(res);
    if (!snap) throw new Error('refresh_office_state returned empty snapshot');
    return snap;
  }

  if (transport === 'resource_state') {
    const res = await withTimeout(
      app.readServerResource({ uri: 'ui://cyber-pantheon-office/state.json' }),
      REFRESH_TIMEOUT_MS,
      'readServerResource'
    );
    const contents = res?.contents;
    if (Array.isArray(contents)) {
      for (const item of contents) {
        if (item && 'text' in item && typeof item.text === 'string') {
          const trimmed = item.text.trim();
          if (trimmed.startsWith('{')) {
            const parsed: unknown = JSON.parse(trimmed);
            if (isValidSnapshot(parsed)) return parsed;
          }
        }
      }
    }
    throw new Error('state.json resource returned invalid snapshot');
  }

  // Tier 3: open_office tool fallback
  const res = await withTimeout(
    app.callServerTool({ name: 'open_office', arguments: {} }),
    REFRESH_TIMEOUT_MS,
    'open_office'
  );
  if (res?.isError) {
    throw new Error(extractToolErrorText(res, 'open_office returned isError'));
  }
  const snap = extractSnapshotFromToolResult(res);
  if (!snap) throw new Error('open_office returned empty snapshot');
  return snap;
}

async function callRefreshWithTimeout(): Promise<OfficeSnapshot> {
  const w = window as unknown as {
    __MOCK_REFRESH__?: () => Promise<OfficeSnapshot>;
  };
  if (w.__MOCK_REFRESH__) {
    return await withTimeout(w.__MOCK_REFRESH__(), REFRESH_TIMEOUT_MS, 'mock_refresh');
  }

  if (vscodeApi) {
    const reqId = `ref-${++vsReqSeq}`;
    return await new Promise<OfficeSnapshot>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingVsRefreshes.delete(reqId);
        reject(new Error(`vscode refresh timed out (${REFRESH_TIMEOUT_MS / 1000}s)`));
      }, REFRESH_TIMEOUT_MS);
      pendingVsRefreshes.set(reqId, { resolve, reject, timer });
      vscodeApi.postMessage({ type: 'refresh', reqId });
    });
  }

  const order: RefreshTransport[] = activeRefreshTransport
    ? [activeRefreshTransport, ...ALL_REFRESH_TRANSPORTS.filter((tr) => tr !== activeRefreshTransport)]
    : ALL_REFRESH_TRANSPORTS;

  const errors: string[] = [];
  for (const transport of order) {
    try {
      const snap = await tryRefreshTransport(transport);
      activeRefreshTransport = transport;
      return snap;
    } catch (err) {
      if (activeRefreshTransport === transport) {
        activeRefreshTransport = null;
      }
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${transport}: ${msg}`);
    }
  }
  throw new Error(errors.join(' | ') || 'All refresh transports failed');
}

function scheduleNextPoll(): void {
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (autoRefreshSec <= 0 || !canPollLive()) return;
  const baseMs = autoRefreshSec * 1000;
  // Fast automatic recovery retry after transient MCP server restart (e.g. RefreshMcpServers)
  const delayMs =
    consecutivePollErrors > 0
      ? Math.min(baseMs, 2000 * Math.min(consecutivePollErrors, 3))
      : baseMs;
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    if (autoRefreshSec <= 0) return;
    if (!document.hidden) {
      void triggerRefresh('timer');
    } else {
      scheduleNextPoll();
    }
  }, delayMs);
}

async function triggerRefresh(_reason = 'poll'): Promise<void> {
  const now = Date.now();
  // Guard against concurrent polls while auto-recovering if an older call ever hung past timeout
  if (isRefreshing && now - inFlightStartedAt < MAX_INFLIGHT_MS) {
    return;
  }
  const mySeq = ++refreshSeq;
  isRefreshing = true;
  inFlightStartedAt = now;
  lastPollAttemptAt = now;
  if (currentSnapshot) updateChrome(currentSnapshot);
  try {
    const nextSnap = await callRefreshWithTimeout();
    if (mySeq === refreshSeq) {
      currentSnapshot = nextSnap;
      consecutivePollErrors = 0;
      lastPollError = null;
    }
  } catch (err) {
    if (mySeq === refreshSeq) {
      consecutivePollErrors++;
      lastPollError = err instanceof Error ? err.message : String(err);
      console.warn('[cp-office] refresh failed:', lastPollError);
    }
  } finally {
    if (mySeq === refreshSeq) {
      isRefreshing = false;
    }
    renderAll();
    scheduleNextPoll();
  }
}

function scheduleAutoRefresh(): void {
  if (watchdogTimer !== null) {
    window.clearInterval(watchdogTimer);
    watchdogTimer = null;
  }
  if (autoRefreshSec <= 0) {
    if (refreshTimer !== null) {
      window.clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    return;
  }
  scheduleNextPoll();
  // Watchdog heartbeat ensures background-tab throttling or dropped timers can never permanently freeze UPD
  const watchdogMs = Math.max(2500, autoRefreshSec * 1000);
  watchdogTimer = window.setInterval(() => {
    if (autoRefreshSec <= 0 || document.hidden || !canPollLive()) return;
    const now = Date.now();
    if (isRefreshing && now - inFlightStartedAt >= MAX_INFLIGHT_MS) {
      isRefreshing = false;
      void triggerRefresh('watchdog-timeout');
      return;
    }
    if (!isRefreshing && now - lastPollAttemptAt >= autoRefreshSec * 1000) {
      void triggerRefresh('watchdog');
    }
  }, watchdogMs);
}

function applyHostContext(ctx: ReturnType<App['getHostContext']>): void {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

app.ontoolinput = () => {
  if (!currentSnapshot && !shellMounted) {
    const root = document.getElementById('app');
    if (root) {
      root.innerHTML = `<div class="loading-screen"><div class="loading-orb"></div><div class="loading-title">${esc(t().brandTitle)}</div><div class="loading-sub">${esc(t().loadingSub)}</div></div>`;
    }
  }
};

app.ontoolresult = (result) => {
  const snap = extractSnapshotFromToolResult(result);
  if (snap) {
    currentSnapshot = snap;
    consecutivePollErrors = 0;
    lastPollError = null;
    lastPollAttemptAt = Date.now();
    renderAll();
    scheduleAutoRefresh();
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

function applyHostPersistedState(msg: {
  deptOverrides?: Record<string, DeptOverride | null>;
  roomPrefs?: Record<string, Partial<RoomPrefs>>;
  lang?: string;
}): void {
  if (msg.lang === 'zh-TW' || msg.lang === 'en' || msg.lang === 'ja') {
    lang = msg.lang;
    try {
      localStorage.setItem('cp-office:lang', msg.lang);
    } catch {
      // Ignore storage denial.
    }
  }
  if (msg.deptOverrides && typeof msg.deptOverrides === 'object') {
    for (const [k, v] of Object.entries(msg.deptOverrides)) {
      saveDeptOverride(k, v, false);
    }
  }
  if (msg.roomPrefs && typeof msg.roomPrefs === 'object') {
    for (const [k, saved] of Object.entries(msg.roomPrefs)) {
      if (!saved || typeof saved !== 'object') continue;
      const theme: ThemeKey =
        saved.theme && THEMES.includes(saved.theme) ? saved.theme : DEFAULT_THEME[k] || 'cozy_wood';
      const deco = Object.fromEntries(
        DECOS.map((d) => [d, saved.deco ? Boolean(saved.deco[d]) : DEFAULT_DECO[theme].includes(d)])
      ) as Record<DecoKey, boolean>;
      prefsMem[k] = { theme, deco };
      savePrefs(k, false);
    }
  }
}

function bindVsCodeBridge(): void {
  if (vsBridgeBound || !vscodeApi) return;
  vsBridgeBound = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const msg = ev.data as Record<string, unknown> | null;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (msg.type === 'snapshot') {
      applyHostPersistedState({
        deptOverrides: msg.deptOverrides as Record<string, DeptOverride | null> | undefined,
        roomPrefs: msg.roomPrefs as Record<string, Partial<RoomPrefs>> | undefined,
        lang: typeof msg.lang === 'string' ? msg.lang : undefined,
      });
      const snap = isValidSnapshot(msg.snapshot) ? msg.snapshot : null;
      const reqId = typeof msg.reqId === 'string' ? msg.reqId : null;
      if (reqId && pendingVsRefreshes.has(reqId)) {
        const pending = pendingVsRefreshes.get(reqId)!;
        window.clearTimeout(pending.timer);
        pendingVsRefreshes.delete(reqId);
        if (snap) {
          pending.resolve(snap);
        } else {
          pending.reject(new Error('VS Code host returned invalid snapshot'));
        }
        return;
      }
      if (snap) {
        currentSnapshot = snap;
        consecutivePollErrors = 0;
        lastPollError = null;
        lastPollAttemptAt = Date.now();
        renderAll();
        scheduleAutoRefresh();
      }
      return;
    }

    if (msg.type === 'openConversationResult') {
      void handleVsOpenConversationResult({
        conversationId: typeof msg.conversationId === 'string' ? msg.conversationId : undefined,
        ok: Boolean(msg.ok),
        method: typeof msg.method === 'string' ? msg.method : undefined,
        message: typeof msg.message === 'string' ? msg.message : undefined,
      });
      return;
    }

    if (msg.type === 'error') {
      const errMsg = typeof msg.message === 'string' ? msg.message : 'VS Code host error';
      const reqId = typeof msg.reqId === 'string' ? msg.reqId : null;
      if (reqId && pendingVsRefreshes.has(reqId)) {
        const pending = pendingVsRefreshes.get(reqId)!;
        window.clearTimeout(pending.timer);
        pendingVsRefreshes.delete(reqId);
        pending.reject(new Error(errMsg));
        return;
      }
      if (pendingVsRefreshes.size > 0) {
        for (const [id, pending] of pendingVsRefreshes.entries()) {
          window.clearTimeout(pending.timer);
          pendingVsRefreshes.delete(id);
          pending.reject(new Error(errMsg));
        }
        return;
      }
      consecutivePollErrors++;
      lastPollError = errMsg;
      if (currentSnapshot) {
        updateChrome(currentSnapshot);
      } else {
        const root = document.getElementById('app');
        if (root) {
          root.innerHTML = `<div class="error-banner">⚠️ ${esc(errMsg)}</div>`;
        }
      }
    }
  });
}

async function bootstrap(): Promise<void> {
  const w = window as unknown as {
    __PREVIEW_SNAPSHOT__?: OfficeSnapshot;
    __PUSH_SNAPSHOT__?: (s: OfficeSnapshot) => void;
    __MOCK_REFRESH__?: () => Promise<OfficeSnapshot>;
  };
  w.__PUSH_SNAPSHOT__ = (snap: OfficeSnapshot) => {
    currentSnapshot = snap;
    renderAll();
  };
  if (w.__PREVIEW_SNAPSHOT__) {
    currentSnapshot = w.__PREVIEW_SNAPSHOT__;
    lastPollAttemptAt = Date.now();
    renderAll();
    const q = new URLSearchParams(location.search);
    if (q.get('lang') === 'zh-TW' || q.get('lang') === 'en' || q.get('lang') === 'ja') {
      setLang(q.get('lang') as Lang);
    }
    if (q.get('ws')) {
      selectedWorkspace = q.get('ws')!;
      renderAll();
    }
    if (q.get('sf') === 'active' || q.get('sf') === 'all') {
      statusFilter = q.get('sf') as StatusFilter;
      renderAll();
    }
    if (q.get('open')) {
      openSheet(q.get('open')!);
    }
    const openSubParam = q.get('openSub');
    if (openSubParam && currentSnapshot) {
      let targetDept: DepartmentInfo | undefined = openDeptKey
        ? currentSnapshot.departments.find((d) => d.key === openDeptKey)
        : undefined;
      let targetSub: SubagentInfo | undefined;
      const matchSub = (d: DepartmentInfo) =>
        openSubParam === 'first' || openSubParam === '0'
          ? d.subagents[0]
          : d.subagents.find(
              (s) => s.id === openSubParam || s.shortId === openSubParam || s.id.startsWith(openSubParam)
            );
      if (targetDept) {
        targetSub = matchSub(targetDept);
      }
      if (!targetSub) {
        for (const d of currentSnapshot.departments) {
          const hit = matchSub(d);
          if (hit) {
            targetDept = d;
            targetSub = hit;
            break;
          }
        }
      }
      if (targetDept && targetSub) {
        if (openDeptKey !== targetDept.key) {
          openSheet(targetDept.key);
        }
        openSubSheet(targetDept.key, targetSub.id);
      }
    }
    if (w.__MOCK_REFRESH__) {
      scheduleAutoRefresh();
    }
    return;
  }

  if (vscodeApi) {
    bindVsCodeBridge();
    vscodeApi.postMessage({ type: 'ready' });
    return;
  }

  try {
    await app.connect();
    hostConnected = true;
    applyHostContext(app.getHostContext());
    if (!currentSnapshot) {
      await triggerRefresh('init');
    }
    scheduleAutoRefresh();
  } catch (err) {
    const root = document.getElementById('app');
    if (root) {
      root.innerHTML = `<div class="error-banner">Failed to connect MCP App host: ${esc(String(err))}</div>`;
    }
  }
}

void bootstrap();
