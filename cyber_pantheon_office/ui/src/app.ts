import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { PIXEL_ASSETS, PIXEL_CHARS, PIXEL_LAYOUT } from './generated_assets';
import { I18N, type Lang } from './i18n';

type ThemeKey = 'cozy_wood' | 'cyber_violet' | 'midnight_neon';
type DecoKey = 'plants' | 'coffee_bar' | 'cat_tree' | 'neon_sign' | 'bookshelves';
type StatusFilter = 'all' | 'active';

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
  usage?: TokenUsage | null;
  activeSubagents: number;
  totalSubagents: number;
  recent24hSubagents: number;
  subagents: SubagentInfo[];
}

interface OfficeSnapshot {
  generatedAt: string;
  projectId: string;
  workspaces?: WorkspaceInfo[];
  connection: {
    connected: boolean;
    source?: 'conversation_service' | 'local_sqlite' | 'offline' | string;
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

const CAST = ['gemini', 'chatgpt', 'claude'] as const;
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
};
const DEFAULT_DECO: Record<ThemeKey, DecoKey[]> = {
  cozy_wood: ['plants', 'bookshelves', 'cat_tree'],
  cyber_violet: ['plants', 'neon_sign', 'coffee_bar'],
  midnight_neon: ['neon_sign', 'coffee_bar', 'plants'],
};

const WORKING_FRESH_MS = 120_000; // RUNNING + no update > 2m => thinking
const MAX_SEATS = 6; // 1 lead + up to 5 subagents
const SG = PIXEL_LAYOUT.seat_grid;
const SLOTS: Array<[number, number]> = Array.from({ length: MAX_SEATS }, (_, i) => [
  SG.col_x[i % 3],
  SG.first_row_y + Math.floor(i / 3) * SG.row_step_y,
]);
const [CX, CY] = PIXEL_LAYOUT.cell_offset;

let currentSnapshot: OfficeSnapshot | null = null;
let lang: Lang = loadSavedLang();
let selectedWorkspace: string | null = null; // null => auto-pick primary workspace on first snapshot
let statusFilter: StatusFilter = 'all';
let openDeptKey: string | null = null;
let autoRefreshSec: 0 | 5 | 10 = 5;
let refreshTimer: number | null = null;
let isRefreshing = false;
let shellMounted = false;
let lastTriggerEl: HTMLElement | null = null;
let copyFeedback = '';

// Modal mounted state (zero-flash in-place patching)
let mountedSheetKey: string | null = null;
let mountedSheetLang: Lang | null = null;
let sheetHeroSig = '';
let sheetUnitsSig = '';
let sheetHistSig = '';
let sheetSubsSig = '';
let sheetHasTokenChart = false;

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

const app = new App({ name: 'Cyber Pantheon Office', version: '2.1.0' }, {});

function loadSavedLang(): Lang {
  try {
    const raw = localStorage.getItem('cp-office:lang');
    if (raw === 'zh-TW' || raw === 'en' || raw === 'ja') return raw;
  } catch {
    // Ignore storage denial.
  }
  return 'en';
}

function setLang(next: Lang): void {
  if (lang === next) return;
  lang = next;
  try {
    localStorage.setItem('cp-office:lang', next);
  } catch {
    // Ignore storage denial.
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

function deptLocalized(d: DepartmentInfo) {
  const tr = t().depts[d.key];
  if (tr) return tr;
  return {
    name: d.name.toUpperCase(),
    sub: d.workspaceName || d.zhName,
    zone: d.zone,
    role: d.role,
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

function savePrefs(key: string): void {
  try {
    localStorage.setItem('cp-office:room:' + key, JSON.stringify(prefsMem[key]));
  } catch {
    // Ignore storage denial gracefully.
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

function seatsFor(d: DepartmentInfo) {
  if (d.runState === 'OFFLINE' || !d.conversationId) return [];
  const sortedSubs = [...d.subagents].sort(
    (a, b) => Number(b.runState === 'RUNNING') - Number(a.runState === 'RUNNING')
  );
  const shown = sortedSubs.slice(0, MAX_SEATS - 1);
  return [
    {
      lead: true,
      label: d.name,
      id: d.conversationId.slice(0, 8),
      state: seatState(d.runState, d.updateTime),
      char: CAST[0] as (typeof CAST)[number],
    },
    ...shown.map((s, idx) => ({
      lead: false,
      label: s.label,
      id: s.shortId,
      state: seatState(s.runState, s.updateTime),
      char: CAST[(idx + 1) % CAST.length] as (typeof CAST)[number],
    })),
  ];
}

function layerImg(src: string, z: number): string {
  return `<img class="obj" alt="" src="${src}" style="left:0;top:0;width:224px;height:144px;z-index:${z}">`;
}

function atImg(src: string, x: number, y: number, w: number, h: number, z: number): string {
  return `<img class="obj" alt="" src="${src}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z}">`;
}

function stageSignature(d: DepartmentInfo): string {
  const p = getPrefs(d.key);
  return JSON.stringify([
    d.runState,
    seatState(d.runState, d.updateTime),
    d.totalSubagents,
    p.theme,
    p.deco,
    d.subagents.slice(0, 5).map((s) => [s.id, s.runState, seatState(s.runState, s.updateTime)]),
  ]);
}

function stageHTML(d: DepartmentInfo): string {
  const p = getPrefs(d.key);
  const th = p.theme;
  const A = PIXEL_ASSETS[th];
  const seats = seatsFor(d);
  const hidden = Math.max(0, d.totalSubagents - Math.max(0, seats.length - 1));
  const isOffline = d.runState === 'OFFLINE' || !d.conversationId;

  let h = `<div class="stage ${isOffline ? 'offline' : ''}">`;
  h += layerImg(A.room_base, 1);
  if (p.deco.bookshelves) h += layerImg(A.layers.bookshelves, 2);
  if (p.deco.neon_sign) {
    h += `<i class="sprite neon" style="--sheet:url(${A.neon});left:${PIXEL_LAYOUT.neon[0]}px;top:${PIXEL_LAYOUT.neon[1]}px;z-index:3"></i>`;
  }
  if (p.deco.coffee_bar) h += layerImg(A.layers.coffee_bar, 4);
  if (p.deco.plants) h += layerImg(A.layers.plants, 5);

  seats.forEach((s, i) => {
    const [x, y] = SLOTS[i];
    const z = 10 + i;
    const on = s.state !== 'idle';
    const delay = (-(i * 0.23)).toFixed(2);
    const charUrl = PIXEL_CHARS[s.char];
    h += `<div class="seat" style="position:absolute;left:${x}px;top:${y}px;width:48px;height:48px;z-index:${z}">`;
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
      h += `<i class="nameplate" style="left:21px;top:34px;background:${d.accent};z-index:6"></i>`;
    }
    if (on || s.lead) {
      h += `<i class="sprite vfx-bubble ${s.lead ? '' : 'icon'} ${s.state}" style="left:${s.lead ? 12 : 30}px;top:2px;z-index:40"></i>`;
    }
    h += `</div>`;
  });

  if (p.deco.cat_tree) h += layerImg(A.layers.cat_tree, 30);
  h += `<i class="vfx-ambient ${th}" style="z-index:50"></i>`;
  if (hidden > 0) h += `<span class="plaque" style="z-index:60">+${hidden}</span>`;
  if (isOffline) h += `<span class="offline-sign" style="z-index:70">${esc(t().status.OFFLINE)}</span>`;
  return h + `</div>`;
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
  return JSON.stringify([
    stageSignature(d),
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

  return `
    <span class="vfx-cursor" aria-hidden="true"><i class="sprite"></i><i class="sprite"></i><i class="sprite"></i><i class="sprite"></i></span>
    <div class="room-head">
      <div>
        <div class="room-name">${esc(loc.name)}</div>
        <div class="room-zh">${esc(loc.sub)} · ${esc(loc.zone)}</div>
      </div>
      <span class="state-tag ${esc(tagClass)}" title="${esc(dict.statusTip)}">${esc(dict.status[stKey])}</span>
    </div>
    <button class="stage-btn" type="button" data-open="${esc(d.key)}" aria-label="${esc(loc.name)}: ${esc(dict.status[stKey])}">
      <div class="stage-wrap" style="--letterbox:${PIXEL_LAYOUT.letterbox[p.theme]}">${stageHTML(d)}</div>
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
      <span data-upd="${esc(d.key)}">${esc(dict.upd)} ${relTime(d.updateTime)}</span>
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
          <div class="brand-title"><span id="brand-title-txt">CYBER PANTHEON OFFICE</span> <span id="conn-badge" class="live">LIVE</span></div>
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
      </div>
      <div id="summary-line" class="summary-line" aria-live="polite"></div>
    </div>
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

  const badge = document.getElementById('conn-badge');
  if (badge) {
    badge.textContent = snap.connection.connected ? dict.live : dict.offline;
    badge.classList.toggle('offline', !snap.connection.connected);
  }
  const sub = document.getElementById('brand-sub');
  if (sub) {
    sub.textContent = `${dict.brandSubPrefix}・${snap.connection.source || 'live'} (${dict.zeroToken})`;
  }
  const clock = document.getElementById('upd-clock');
  if (clock) {
    clock.textContent = `${dict.upd} ${new Date(snap.generatedAt).toLocaleTimeString([], { hour12: false })}`;
  }
  const errSlot = document.getElementById('err-slot');
  if (errSlot) {
    errSlot.innerHTML = !snap.connection.connected
      ? `<div class="error-banner">⚠️ ${esc(dict.errConnect)} (<code>${esc(snap.connection.lsAddress)}</code>): ${esc(snap.connection.error)}</div>`
      : '';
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

function diffGrid(snap: OfficeSnapshot): void {
  const grid = document.getElementById('room-grid');
  if (!grid) return;

  const visibleDeps = snap.departments.filter((d) => isRoomVisible(d, snap));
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
  diffGrid(currentSnapshot);
  if (openDeptKey) {
    const dlg = document.getElementById('sheet') as HTMLDialogElement | null;
    if (dlg?.open) {
      syncSheet(openDeptKey, false);
    }
  }
}

// ── Zero-Flash Bottom-Sheet Modal with Smooth Lerp ───────────────────────────
function computeBuckets(d: DepartmentInfo) {
  const buckets = Array.from({ length: 12 }, () => ({ n: 0, run: 0 }));
  const stamp = (iso: string | null | undefined, run: boolean) => {
    if (!iso) return;
    const ageH = (nowMs() - Date.parse(iso)) / 3_600_000;
    if (Number.isNaN(ageH) || ageH < 0 || ageH >= 24) return;
    const b = buckets[11 - Math.floor(ageH / 2)];
    b.n++;
    if (run) b.run++;
  };
  d.subagents.forEach((s) => stamp(s.updateTime, s.runState === 'RUNNING'));
  stamp(d.updateTime, d.runState === 'RUNNING');
  const maxB = Math.max(1, ...buckets.map((b) => b.n));
  const unit = Math.max(1, Math.ceil(maxB / 8));
  return { buckets, unit };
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
      <div>
        <div class="sh-title" id="sh-title">${esc(loc.name)}</div>
        <div class="sh-sub" id="sh-sub">${esc(loc.sub)} · ${esc(loc.zone)}</div>
      </div>
      <span id="sh-state" class="state-tag ${esc(tagClass)}" style="margin-left:6px">${esc(dict.status[stKey])}</span>
      <button class="pbtn sh-close" type="button" id="sh-close" aria-label="${esc(dict.close)}">${esc(dict.close)}</button>
    </div>
    <div id="sheet-hero" class="stage-wrap sheet-stage" style="margin-top:12px;--letterbox:${PIXEL_LAYOUT.letterbox[p.theme]}">${stageHTML(d)}</div>
    <div id="sheet-body" class="sheet-body">
      <section class="sheet-section">
        <h3>${esc(dict.details)}</h3>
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
        <div class="kpis">
          <div class="kpi px-box"><div class="l">${esc(dict.activeSubagents)}</div><div class="v" style="color:var(--po-working)" data-s="kpi-active">0</div><div class="s">${esc(dict.runningCancelling)}</div></div>
          <div class="kpi px-box"><div class="l">${esc(dict.totalSubagents)}</div><div class="v" data-s="kpi-total">0</div><div class="s"><span data-s="kpi-share">0%</span> ${esc(dict.ofOrg)}</div></div>
          <div class="kpi px-box"><div class="l">${esc(dict.last24h)}</div><div class="v" data-s="kpi-24h">+0</div><div class="s">${esc(dict.updatedIn24h)}</div></div>
          <div class="kpi px-box">
            <div class="l" data-s="kpi-tok-lbl">${esc(dict.tokenUsage)}</div>
            <div class="v" style="color:var(--po-focus)" data-s="kpi-tok-val">—</div>
            <div class="s" data-s="kpi-tok-sub"></div>
          </div>
        </div>
      </section>

      <section class="sheet-section">
        <h3>${esc(dict.charts)}</h3>
        <div class="charts">
          <div class="chart px-box">
            <h4>${esc(dict.seatStates)} <small data-s="ch-listed"></small></h4>
            <div class="units" data-s="ch-units"></div>
            <div class="legend" data-s="ch-legend"></div>
          </div>
          <div class="chart px-box">
            <h4>${esc(dict.activity24h)} <small data-s="ch-unit"></small></h4>
            <div class="hist" data-s="ch-hist"></div>
            <div class="haxis">${Array.from({ length: 12 }, (_, i) => `<span>${i % 3 === 0 ? `-${24 - i * 2}H` : ''}</span>`).join('')}</div>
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
}

function patchSheetInPlace(panel: HTMLElement, snap: OfficeSnapshot, d: DepartmentInfo): void {
  const dict = t();
  const p = getPrefs(d.key);
  const stKey = statusKeyFor(d);
  const tagClass = stKey === 'THINKING' ? 'CANCELLING' : d.runState;

  // 1. Header status badge
  const stTag = panel.querySelector('#sh-state');
  if (stTag) {
    stTag.className = `state-tag ${tagClass}`;
    stTag.textContent = dict.status[stKey];
  }

  // 2. Hero stage: ONLY update if seats/runState/theme/deco actually changed (zero flicker!)
  const nextHeroSig = stageSignature(d);
  if (nextHeroSig !== sheetHeroSig) {
    const hero = panel.querySelector<HTMLElement>('#sheet-hero');
    if (hero) {
      hero.style.setProperty('--letterbox', PIXEL_LAYOUT.letterbox[p.theme]);
      hero.innerHTML = stageHTML(d);
      observeStageWrap(hero);
    }
    sheetHeroSig = nextHeroSig;
  }

  // 3. Details fields (in-place text updates, zero DOM wipe)
  const q = (sel: string) => panel.querySelector<HTMLElement>(`[data-s="${sel}"]`);
  const setTxt = (sel: string, txt: string) => {
    const el = q(sel);
    if (el && el.textContent !== txt) el.textContent = txt;
  };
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

  // 4. Smoothly Lerp KPI numeric counters
  const share = snap.kpis.totalSubagents ? Math.round((d.totalSubagents / snap.kpis.totalSubagents) * 100) : 0;
  lerpNumber(q('kpi-active'), `sh:${d.key}:active`, d.activeSubagents);
  lerpNumber(q('kpi-total'), `sh:${d.key}:total`, d.totalSubagents);
  lerpNumber(q('kpi-share'), `sh:${d.key}:share`, share, (v) => `${Math.round(v)}%`);
  lerpNumber(q('kpi-24h'), `sh:${d.key}:24h`, d.recent24hSubagents, (v) => `+${Math.round(v)}`);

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

  // 6. 24h Histogram (diffed by signature)
  const { buckets, unit } = computeBuckets(d);
  setTxt('ch-unit', `${dict.oneBlock} ${unit}`);
  const nextHistSig = JSON.stringify([unit, buckets]);
  if (nextHistSig !== sheetHistSig) {
    const histEl = q('ch-hist');
    if (histEl) {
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

  // 9. Subagents list (diffed by signature)
  setTxt('subs-count', `(${d.subagents.length} / ${d.totalSubagents})`);
  const nextSubsSig = JSON.stringify(d.subagents.map((s) => [s.id, s.runState, seatState(s.runState, s.updateTime)]));
  const subsEl = q('subs-list');
  if (subsEl) {
    if (nextSubsSig !== sheetSubsSig) {
      subsEl.innerHTML =
        d.subagents
          .map((s, i) => {
            const c = CAST[(i + 1) % CAST.length];
            const state = seatState(s.runState, s.updateTime);
            const charUrl = PIXEL_CHARS[c];
            return `<div class="sub">
              <i class="head" style="background-image:${charUrl ? `url(${charUrl})` : 'none'};background-position:${state === 'working' ? -96 : 0}px 0" aria-hidden="true"></i>
              <span class="lbl" title="${esc(s.id)}">${esc(s.label)} <span class="id">${esc(s.shortId)}</span></span>
              <span class="st"><i class="sprite vfx-bubble icon ${state}"></i></span>
              <span class="t" data-sub-t="${esc(s.id)}">${relTime(s.updateTime)}</span>
            </div>`;
          })
          .join('') || `<p class="legend">${esc(dict.noSubagents)}</p>`;
      sheetSubsSig = nextSubsSig;
    } else {
      for (const s of d.subagents) {
        const tEl = subsEl.querySelector(`[data-sub-t="${CSS.escape(s.id)}"]`);
        if (tEl) tEl.textContent = relTime(s.updateTime);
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

function bindDrag(handle: HTMLElement | null, panel: HTMLElement): void {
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
    if (dy > 90) closeSheet();
  };
}

// ── Event Delegation (wired once!) ───────────────────────────────────────────
const sheetDialog = document.getElementById('sheet') as HTMLDialogElement | null;
if (sheetDialog) {
  sheetDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeSheet();
  });
  sheetDialog.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'sheet') closeSheet();
  });
}

document.addEventListener('visibilitychange', () => {
  document.querySelectorAll('.stage').forEach((s) => s.classList.toggle('paused', document.hidden));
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

  const intBtn = target.closest<HTMLButtonElement>('[data-interval]');
  if (intBtn && intBtn.dataset.interval !== undefined) {
    autoRefreshSec = Number(intBtn.dataset.interval) as 0 | 5 | 10;
    scheduleAutoRefresh();
    if (currentSnapshot) updateChrome(currentSnapshot);
    return;
  }

  if (target.closest('#btn-refresh')) {
    void triggerRefresh();
    return;
  }

  const openBtn = target.closest<HTMLElement>('[data-open]');
  if (openBtn && openBtn.dataset.open) {
    openSheet(openBtn.dataset.open, openBtn);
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
    try {
      await navigator.clipboard.writeText(text);
      copyFeedback = text;
      if (openDeptKey) syncSheet(openDeptKey, false);
      window.setTimeout(() => {
        copyFeedback = '';
        if (openDeptKey) syncSheet(openDeptKey, false);
      }, 1500);
    } catch {
      // Clipboard may be restricted in sandboxed iframe.
    }
  }
});

// ── Zero-Token Live Polling via App-Only MCP Tool ────────────────────────────
async function triggerRefresh(): Promise<void> {
  if (isRefreshing) return;
  isRefreshing = true;
  if (currentSnapshot) updateChrome(currentSnapshot);
  try {
    const res = await app.callServerTool({
      name: 'refresh_office_state',
      arguments: {},
    });
    if (res?.structuredContent) {
      currentSnapshot = res.structuredContent as unknown as OfficeSnapshot;
    }
  } catch {
    // Keep last good snapshot on transient abort.
  } finally {
    isRefreshing = false;
    renderAll();
  }
}

function scheduleAutoRefresh(): void {
  if (refreshTimer !== null) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (autoRefreshSec > 0) {
    refreshTimer = window.setInterval(() => {
      if (!document.hidden) void triggerRefresh();
    }, autoRefreshSec * 1000);
  }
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
  if (result?.structuredContent) {
    currentSnapshot = result.structuredContent as unknown as OfficeSnapshot;
    renderAll();
    scheduleAutoRefresh();
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function bootstrap(): Promise<void> {
  const w = window as unknown as {
    __PREVIEW_SNAPSHOT__?: OfficeSnapshot;
    __PUSH_SNAPSHOT__?: (s: OfficeSnapshot) => void;
  };
  w.__PUSH_SNAPSHOT__ = (snap: OfficeSnapshot) => {
    currentSnapshot = snap;
    renderAll();
  };
  if (w.__PREVIEW_SNAPSHOT__) {
    currentSnapshot = w.__PREVIEW_SNAPSHOT__;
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
    return;
  }
  try {
    await app.connect();
    applyHostContext(app.getHostContext());
    if (!currentSnapshot) {
      await triggerRefresh();
      scheduleAutoRefresh();
    }
  } catch (err) {
    const root = document.getElementById('app');
    if (root) {
      root.innerHTML = `<div class="error-banner">Failed to connect MCP App host: ${esc(String(err))}</div>`;
    }
  }
}

void bootstrap();
