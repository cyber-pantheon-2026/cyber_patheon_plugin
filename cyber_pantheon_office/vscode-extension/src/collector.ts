import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type {
  ActivityPoint,
  DepartmentInfo,
  OfficeSnapshot,
  SubagentInfo,
  TokenUsage,
  WorkspaceInfo,
} from './types';

export const EXTENSION_VERSION = '2.6.0';
const LIVE_ACTIVITY_WINDOW_MS = 10_000;
const RECENT_BATCH_WINDOW_MS = 1_800_000; // 30m counts as current work batch
const HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000; // 30 days (1 month) telemetry retention
const MAX_PRIMARY_DEPTS = 16;
const MAX_OTHER_DEPTS = 12;
const MAX_HISTORICAL_SUBAGENTS = 120;

export interface CollectOptions {
  /** Optional override directory containing conversation_summaries.db & brain/. */
  dataDir?: string;
  /** Optional explicit DB path (takes precedence over dataDir for tests). */
  dbPath?: string;
  /** Optional explicit brain/ directory (takes precedence over dataDir for tests). */
  brainDir?: string;
  /** Currently open VS Code workspace folder basenames for primary workspace detection. */
  activeWorkspaceNames?: string[];
  /** Override current timestamp (for deterministic unit tests). */
  now?: Date;
  /** Force specific SQLite engine (useful for testing both node:sqlite and sql.js). */
  sqliteDriver?: 'auto' | 'node:sqlite' | 'sql.js';
  /** Optional directory containing sql-wasm.wasm. */
  wasmDir?: string;
}

export interface RawConversationRow {
  conversation_id: string;
  title: string;
  preview: string;
  last_modified_time: string | null;
  status: string;
  project_id: string;
  agent_name: string;
  parent_conversation_id: string;
  not_fully_idle: number;
  killed: number;
  step_count: number | null;
  workspace_uris: string;
}

interface UsageCacheEntry {
  mtimeMs: number;
  size: number;
  usage: TokenUsage | null;
}

interface ProbeCacheEntry {
  tMtimeMs: number | null;
  tSize: number | null;
  tfMtimeMs: number | null;
  stepsMtimeMs: number | null;
  isTerminalTurnEnd: boolean;
}

interface SwarmCacheEntry {
  mtimeMs: number;
  size: number;
  parked: Set<string>;
}

const usageCache = new Map<string, UsageCacheEntry>();
const probeCache = new Map<string, ProbeCacheEntry>();
const swarmParkedCache = new Map<string, SwarmCacheEntry>();

type SqlJsDatabase = {
  exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
  close(): void;
};

type SqlJsStatic = {
  Database: new (data?: Uint8Array) => SqlJsDatabase;
};

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

interface SwarmRosterCacheEntry {
  mtimeMs: number;
  size: number;
  activeIds: Set<string>;
  models: Map<string, string>;
}

const modelCache = new Map<string, { mtimeMs: number; size: number; model: string | null }>();
const swarmRosterCache = new Map<string, SwarmRosterCacheEntry>();

export function clearCollectorCaches(): void {
  usageCache.clear();
  modelCache.clear();
  probeCache.clear();
  swarmParkedCache.clear();
  swarmRosterCache.clear();
}

function expandHome(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

export function resolveAntigravityPaths(dataDirOverride?: string): {
  dataDir: string;
  dbPath: string;
  brainDir: string;
} {
  const override = expandHome(dataDirOverride || '');
  const dataDir = override
    ? path.resolve(override)
    : path.join(os.homedir(), '.gemini', 'antigravity');
  return {
    dataDir,
    dbPath: path.join(dataDir, 'conversation_summaries.db'),
    brainDir: path.join(dataDir, 'brain'),
  };
}

export function parseIsoMs(ts: string | null | undefined): number | null {
  if (!ts) return null;
  const trimmed = String(ts).trim();
  if (!trimmed) return null;
  // Normalize SQLite "YYYY-MM-DD HH:MM:SS" or nanosecond fractional strings
  let normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(normalized)) {
    normalized += 'Z';
  }
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

export function toIsoZ(ts: string | null | undefined): string | null {
  const ms = parseIsoMs(ts);
  if (ms === null) return ts ? String(ts).trim() || null : null;
  return new Date(ms).toISOString();
}

export function normalizeRunState(raw: string | null | undefined): string {
  if (!raw) return 'OFFLINE';
  const upper = raw.toUpperCase();
  if (upper.includes('RUNNING')) return 'RUNNING';
  if (upper.includes('CANCELLING')) return 'CANCELLING';
  if (upper.includes('IDLE')) return 'IDLE';
  return upper.replace(/^RUN_STATE_/, '').replace(/^CASCADE_RUN_STATUS_/, '');
}

export function parseWorkspaceInfo(workspaceUrisRaw: string | null | undefined): {
  workspaceId: string;
  workspaceName: string;
} {
  if (!workspaceUrisRaw) {
    return { workspaceId: 'Default', workspaceName: 'Default' };
  }
  let uris: string[] = [];
  const trimmed = String(workspaceUrisRaw).trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        uris = parsed.map((u) => String(u || '').trim()).filter(Boolean);
      } else if (typeof parsed === 'string' && parsed.trim()) {
        uris = [parsed.trim()];
      }
    } catch {
      uris = [trimmed];
    }
  }
  if (uris.length === 0) {
    return { workspaceId: 'Default', workspaceName: 'Default' };
  }
  let first = uris[0];
  if (first.toLowerCase().startsWith('file://')) {
    first = first.slice(7);
    // Windows file:///C:/Users/... -> C:/Users/...
    if (/^\/[a-zA-Z]:[\\/]/.test(first)) {
      first = first.slice(1);
    }
    try {
      first = decodeURIComponent(first);
    } catch {
      // Keep raw string if malformed percent-encoding
    }
  }
  const cleaned = first.replace(/[\\/]+$/, '');
  const segments = cleaned.split(/[\\/]/).filter(Boolean);
  const name = segments.length > 0 ? segments[segments.length - 1] : 'Default';
  return { workspaceId: name, workspaceName: name };
}

interface KeywordRule {
  pattern: RegExp;
  zhName: string;
  zone: string;
  icon: string;
  accent: string;
  defaultRole: string;
}

const KEYWORD_RULES: KeywordRule[] = [
  {
    pattern: /\b(orchestrat\w*|coordinator|swarm|dispatch\w*|command|hq|lead|router)\b/i,
    zhName: 'Command Bridge',
    zone: 'Command Bridge',
    icon: 'crown',
    accent: '#fbbf24',
    defaultRole: 'Cross-department strategy, multi-agent coordination & task routing',
  },
  {
    pattern: /\b(video|mv|media|film|audio|music|render\w*|animat\w*|clip|cinema)\b/i,
    zhName: 'Studio Wing',
    zone: 'Studio Wing',
    icon: 'film',
    accent: '#fb7299',
    defaultRole: 'Video editing, audio production & creative media pipeline',
  },
  {
    pattern: /\b(web|frontend|front-end|site|landing|react|vue|svelte|next\.?js|css|html|ui|ux|webapp)\b/i,
    zhName: 'Frontend Lab',
    zone: 'Frontend Lab',
    icon: 'globe',
    accent: '#38bdf8',
    defaultRole: 'Web application, interactive UI & frontend architecture',
  },
  {
    pattern: /\b(game|arcade|unity|godot|unreal|phaser|canvas|gameplay|rpg|puzzle)\b/i,
    zhName: 'Arcade Forge',
    zone: 'Arcade Forge',
    icon: 'gamepad',
    accent: '#a78bfa',
    defaultRole: 'Interactive gameplay engineering & playable experiences',
  },
  {
    pattern: /\b(art|artist|design|sprite|pixel|illust\w*|icon|theme|visual|blender|3d|shader)\b/i,
    zhName: 'Art Atelier',
    zone: 'Art Atelier',
    icon: 'palette',
    accent: '#f472b6',
    defaultRole: 'Sprites, visual assets, art direction & design systems',
  },
  {
    pattern: /\b(plugin|extension|ext|vsix|mcp|addon|sidebar|webview|vscode)\b/i,
    zhName: 'Plugin Workshop',
    zone: 'Plugin Workshop',
    icon: 'puzzle',
    accent: '#22d3ee',
    defaultRole: 'IDE extensions, MCP apps & developer plugin tooling',
  },
  {
    pattern: /\b(tech|ops|infra|devops|deploy\w*|docker|k8s|linux|ci|cd|support|cli|script|build|setup)\b/i,
    zhName: 'Ops & Infra',
    zone: 'Ops & Infra',
    icon: 'wrench',
    accent: '#34d399',
    defaultRole: 'Infrastructure, deployment pipelines & developer operations',
  },
  {
    pattern: /\b(chat|comms|pr|mail|email|social|community|triage|marketing|announce|release)\b/i,
    zhName: 'Comms Desk',
    zone: 'Comms Desk',
    icon: 'message',
    accent: '#fb923c',
    defaultRole: 'Communications, release packaging & community triage',
  },
  {
    pattern: /\b(backend|back-end|api|server|database|db|sql|auth|service|graphql|rest|worker|queue)\b/i,
    zhName: 'Backend Core',
    zone: 'Backend Core',
    icon: 'server',
    accent: '#60a5fa',
    defaultRole: 'APIs, data pipelines, services & backend engineering',
  },
  {
    pattern: /\b(test|tests|qa|debug\w*|bug|fix|verify|audit|bench\w*|perf|security|lint)\b/i,
    zhName: 'QA Lab',
    zone: 'QA Lab',
    icon: 'shield',
    accent: '#4ade80',
    defaultRole: 'Automated testing, debugging & quality verification',
  },
  {
    pattern: /\b(docs?|readme|plan\w*|spec|rfc|note|wiki|research|guide|roadmap)\b/i,
    zhName: 'Design Studio',
    zone: 'Design Studio',
    icon: 'book',
    accent: '#c084fc',
    defaultRole: 'Architecture specs, planning & technical documentation',
  },
  {
    pattern: /\b(ai|ml|llm|model|agent|prompt|rag|eval|embedding|data)\b/i,
    zhName: 'AI Lab',
    zone: 'AI Lab',
    icon: 'sparkles',
    accent: '#818cf8',
    defaultRole: 'AI agent workflows, prompting & model evaluation',
  },
];

const CURATED_ACCENTS = [
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#fbbf24',
  '#fb7299',
  '#22d3ee',
  '#fb923c',
  '#f472b6',
  '#60a5fa',
  '#c084fc',
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cleanSnippet(text: string, maxLen: number): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1).trimEnd()}…`;
}

export function inferDeptMetadata(
  title: string,
  workspaceName: string,
  preview: string,
  inPrimaryWorkspace: boolean
): { zhName: string; zone: string; icon: string; accent: string; role: string } {
  const cleanTitle = (title || '').trim();
  const cleanWs = (workspaceName || '').trim();
  const cleanPreview = cleanSnippet(preview || '', 140);

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(cleanTitle)) {
      return {
        zhName: rule.zhName,
        zone: rule.zone,
        icon: rule.icon,
        accent: rule.accent,
        role: cleanPreview.length >= 10 ? cleanPreview : rule.defaultRole,
      };
    }
  }

  // Secondary check against preview text if title was generic
  for (const rule of KEYWORD_RULES) {
    if (cleanPreview && rule.pattern.test(cleanPreview)) {
      return {
        zhName: rule.zhName,
        zone: rule.zone,
        icon: rule.icon,
        accent: rule.accent,
        role: cleanPreview.length >= 10 ? cleanPreview : rule.defaultRole,
      };
    }
  }

  const accent = CURATED_ACCENTS[hashString(`${cleanTitle}:${cleanWs}`) % CURATED_ACCENTS.length];
  const hasRealWs = Boolean(cleanWs && cleanWs !== 'Default');
  const zhName = hasRealWs ? cleanWs : inPrimaryWorkspace ? 'Workspace Lab' : 'Project Annex';
  const zone = inPrimaryWorkspace ? 'Workspace Lab' : 'External Lab';
  const defaultRole = hasRealWs
    ? `Active agent conversation in ${cleanWs}`
    : 'Active Antigravity agent conversation';

  return {
    zhName,
    zone,
    icon: 'sparkles',
    accent,
    role: cleanPreview.length >= 10 ? cleanPreview : defaultRole,
  };
}

function conversationLabel(row: RawConversationRow): string {
  const agentName = (row.agent_name || '').trim();
  if (agentName) return agentName;
  const title = (row.title || '').trim();
  if (title) return title;
  const preview = cleanSnippet(row.preview || '', 64);
  if (preview) return preview;
  const cid = row.conversation_id || '';
  return cid ? `Agent ${cid.slice(0, 8)}` : 'Subagent';
}

export function readTranscriptUsage(
  conversationId: string | null | undefined,
  brainDir: string
): TokenUsage | null {
  if (!conversationId) return null;
  const transcriptPath = path.join(
    brainDir,
    conversationId,
    '.system_generated',
    'logs',
    'transcript.jsonl'
  );
  let st: fs.Stats;
  try {
    st = fs.statSync(transcriptPath);
    if (!st.isFile()) return null;
  } catch {
    return null;
  }

  const cached = usageCache.get(transcriptPath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.usage;
  }

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let turns = 0;
  let lastModel = '';

  try {
    const content = fs.readFileSync(transcriptPath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      if (
        !line ||
        (!line.includes('"input_tokens"') &&
          !line.includes('"output_tokens"') &&
          !line.includes('"model"'))
      ) {
        continue;
      }
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        if (typeof obj.model === 'string' && obj.model.trim()) {
          lastModel = obj.model.trim();
        }
        const it = obj.input_tokens;
        const ot = obj.output_tokens;
        const ct = obj.cache_read_tokens;
        if (typeof it === 'number' || typeof ot === 'number') {
          turns += 1;
          inputTokens += typeof it === 'number' ? Math.trunc(it) : 0;
          outputTokens += typeof ot === 'number' ? Math.trunc(ot) : 0;
          cacheReadTokens += typeof ct === 'number' ? Math.trunc(ct) : 0;
        }
      } catch {
        // Skip malformed partial lines
      }
    }
  } catch {
    return null;
  }

  const usage: TokenUsage | null =
    turns > 0
      ? {
          inputTokens,
          outputTokens,
          cacheReadTokens,
          totalTokens: inputTokens + outputTokens,
          turns,
          model: lastModel || null,
        }
      : null;

  usageCache.set(transcriptPath, { mtimeMs: st.mtimeMs, size: st.size, usage });
  modelCache.set(transcriptPath, { mtimeMs: st.mtimeMs, size: st.size, model: lastModel || null });
  return usage;
}

function readTranscriptModel(conversationId: string, brainDir: string): string | null {
  if (!conversationId) return null;
  const transcriptPath = path.join(
    brainDir,
    conversationId,
    '.system_generated',
    'logs',
    'transcript.jsonl'
  );
  let st: fs.Stats;
  try {
    st = fs.statSync(transcriptPath);
    if (!st.isFile()) return null;
  } catch {
    return null;
  }
  const cached = modelCache.get(transcriptPath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.model;
  }
  readTranscriptUsage(conversationId, brainDir);
  return modelCache.get(transcriptPath)?.model ?? null;
}

function loadSwarmRoster(
  conversationId: string,
  brainDir: string
): { activeIds: Set<string>; models: Map<string, string> } {
  if (!conversationId) return { activeIds: new Set(), models: new Map() };
  const membersPath = path.join(brainDir, conversationId, '.system_generated', 'swarm', 'members.json');
  let st: fs.Stats;
  try {
    st = fs.statSync(membersPath);
    if (!st.isFile()) return { activeIds: new Set(), models: new Map() };
  } catch {
    return { activeIds: new Set(), models: new Map() };
  }
  const cached = swarmRosterCache.get(membersPath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return { activeIds: cached.activeIds, models: cached.models };
  }
  const activeIds = new Set<string>();
  const models = new Map<string, string>();
  try {
    const data = JSON.parse(fs.readFileSync(membersPath, 'utf8')) as {
      members?: Record<string, Record<string, unknown>>;
    };
    if (data && data.members && typeof data.members === 'object') {
      for (const m of Object.values(data.members)) {
        if (!m || typeof m !== 'object') continue;
        const mcid = typeof m.conversation_id === 'string' ? m.conversation_id.trim() : '';
        if (!mcid) continue;
        if (!m.killed) activeIds.add(mcid);
        const mod = String(m.applied_model || m.model || m.desired_model || '').trim();
        if (mod) models.set(mcid, mod);
      }
    }
  } catch {
    return { activeIds: new Set(), models: new Map() };
  }
  swarmRosterCache.set(membersPath, { mtimeMs: st.mtimeMs, size: st.size, activeIds, models });
  return { activeIds, models };
}

function readLastTranscriptEntry(transcriptPath: string): Record<string, unknown> | null {
  let size = 0;
  try {
    size = fs.statSync(transcriptPath).size;
  } catch {
    return null;
  }
  if (size <= 0) return null;

  for (const chunkSize of [16_384, 131_072]) {
    const readLen = Math.min(size, chunkSize);
    let raw = '';
    let fd: number | null = null;
    try {
      fd = fs.openSync(transcriptPath, 'r');
      const buf = Buffer.allocUnsafe(readLen);
      const bytesRead = fs.readSync(fd, buf, 0, readLen, size - readLen);
      raw = buf.toString('utf8', 0, bytesRead);
    } catch {
      return null;
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
      }
    }

    const lines = raw.split(/\r?\n/);
    const startIdx = readLen < size && lines.length > 1 ? 1 : 0;
    for (let i = lines.length - 1; i >= startIdx; i--) {
      const s = lines[i].trim();
      if (!s || !s.startsWith('{')) continue;
      try {
        const parsed = JSON.parse(s);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Keep scanning backwards
      }
    }
    if (readLen >= size) break;
  }
  return null;
}

function loadParkedSwarmMembers(membersPath: string): Set<string> {
  let st: fs.Stats;
  try {
    st = fs.statSync(membersPath);
    if (!st.isFile()) return new Set();
  } catch {
    return new Set();
  }

  const cached = swarmParkedCache.get(membersPath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parked;
  }

  const parked = new Set<string>();
  try {
    const data = JSON.parse(fs.readFileSync(membersPath, 'utf8')) as {
      members?: Record<string, Record<string, unknown>>;
    };
    if (data && data.members && typeof data.members === 'object') {
      for (const m of Object.values(data.members)) {
        if (!m || typeof m !== 'object') continue;
        const cid = typeof m.conversation_id === 'string' ? m.conversation_id : '';
        if (!cid) continue;
        if (m.killed) {
          parked.add(cid);
        } else {
          const wakeMode = String(m.wake_mode || '').toLowerCase();
          if (
            wakeMode === 'mentions' ||
            wakeMode === 'anything' ||
            wakeMode === 'waiting' ||
            wakeMode === 'idle'
          ) {
            parked.add(cid);
          }
        }
      }
    }
  } catch {
    return new Set();
  }

  swarmParkedCache.set(membersPath, { mtimeMs: st.mtimeMs, size: st.size, parked });
  return parked;
}

function isSwarmMemberParked(
  conversationId: string,
  brainDir: string,
  parentConversationId?: string | null
): boolean {
  const dirs = [path.join(brainDir, conversationId)];
  if (parentConversationId) {
    dirs.push(path.join(brainDir, parentConversationId));
  }
  for (const dir of dirs) {
    const mp = path.join(dir, '.system_generated', 'swarm', 'members.json');
    if (loadParkedSwarmMembers(mp).has(conversationId)) {
      return true;
    }
  }
  return false;
}

function probeTranscriptActivity(
  conversationId: string | null | undefined,
  brainDir: string,
  nowMs: number
): {
  isActivelyStreaming: boolean;
  isTerminalTurnEnd: boolean;
  latestMs: number | null;
  transcriptMs: number | null;
  ageMs: number | null;
} {
  if (!conversationId) {
    return {
      isActivelyStreaming: false,
      isTerminalTurnEnd: false,
      latestMs: null,
      transcriptMs: null,
      ageMs: null,
    };
  }

  const sysgen = path.join(brainDir, conversationId, '.system_generated');
  const transcriptPath = path.join(sysgen, 'logs', 'transcript.jsonl');
  const transcriptFullPath = path.join(sysgen, 'logs', 'transcript_full.jsonl');
  const stepsDir = path.join(sysgen, 'steps');

  let tMtimeMs: number | null = null;
  let tSize: number | null = null;
  let tfMtimeMs: number | null = null;
  let stepsMtimeMs: number | null = null;
  let latestMs: number | null = null;

  try {
    const st = fs.statSync(transcriptPath);
    tMtimeMs = st.mtimeMs;
    tSize = st.size;
    latestMs = st.mtimeMs;
  } catch {
    // missing
  }

  try {
    const st = fs.statSync(transcriptFullPath);
    tfMtimeMs = st.mtimeMs;
    if (latestMs === null || st.mtimeMs > latestMs) latestMs = st.mtimeMs;
  } catch {
    // missing
  }

  try {
    const st = fs.statSync(stepsDir);
    stepsMtimeMs = st.mtimeMs;
    if (latestMs === null || st.mtimeMs > latestMs) latestMs = st.mtimeMs;
  } catch {
    // missing
  }

  if (latestMs === null) {
    return {
      isActivelyStreaming: false,
      isTerminalTurnEnd: false,
      latestMs: null,
      transcriptMs: null,
      ageMs: null,
    };
  }

  const ageMs = nowMs - latestMs;
  const cached = probeCache.get(conversationId);
  let isTerminalTurnEnd = false;

  if (
    cached &&
    cached.tMtimeMs === tMtimeMs &&
    cached.tSize === tSize &&
    cached.tfMtimeMs === tfMtimeMs &&
    cached.stepsMtimeMs === stepsMtimeMs
  ) {
    isTerminalTurnEnd = cached.isTerminalTurnEnd;
  } else {
    if (tMtimeMs !== null) {
      const lastEntry = readLastTranscriptEntry(transcriptPath);
      if (lastEntry) {
        const entryType = String(lastEntry.type || '').toUpperCase();
        const entryStatus = String(lastEntry.status || '').toUpperCase();
        const toolCalls = lastEntry.tool_calls;
        const hasToolCalls = Array.isArray(toolCalls)
          ? toolCalls.length > 0
          : Boolean(toolCalls);
        const stepsStartedAfter = stepsMtimeMs !== null && stepsMtimeMs > tMtimeMs + 1_000;
        if (
          entryType === 'PLANNER_RESPONSE' &&
          entryStatus === 'DONE' &&
          !hasToolCalls &&
          !stepsStartedAfter
        ) {
          isTerminalTurnEnd = true;
        }
      }
    }
    probeCache.set(conversationId, {
      tMtimeMs,
      tSize,
      tfMtimeMs,
      stepsMtimeMs,
      isTerminalTurnEnd,
    });
  }

  const isWithinWindow = ageMs <= LIVE_ACTIVITY_WINDOW_MS;
  const isActivelyStreaming = isWithinWindow && !isTerminalTurnEnd;

  return {
    isActivelyStreaming,
    isTerminalTurnEnd,
    latestMs,
    transcriptMs: tMtimeMs,
    ageMs,
  };
}

export function reconcileRunState(
  rawState: string | null | undefined,
  updateTime: string | null,
  conversationId: string | null | undefined,
  brainDir: string,
  nowMs: number,
  parentConversationId?: string | null
): { runState: string; updateTime: string | null } {
  let runState = normalizeRunState(rawState);
  const origUpdMs = parseIsoMs(updateTime);
  let resolvedUpdateTime = updateTime;

  const probe = probeTranscriptActivity(conversationId, brainDir, nowMs);

  if (probe.latestMs !== null) {
    if (origUpdMs === null || probe.latestMs > origUpdMs) {
      resolvedUpdateTime = new Date(probe.latestMs).toISOString();
    }
  }

  if (runState === 'IDLE' && probe.isActivelyStreaming) {
    runState = 'RUNNING';
  } else if (runState === 'RUNNING') {
    if (probe.isTerminalTurnEnd && probe.transcriptMs !== null) {
      const newTurnStarted = origUpdMs !== null && origUpdMs > probe.transcriptMs + 2_000;
      if (!newTurnStarted) {
        runState = 'IDLE';
      }
    } else if (
      conversationId &&
      !probe.isActivelyStreaming &&
      probe.ageMs !== null &&
      probe.ageMs > LIVE_ACTIVITY_WINDOW_MS
    ) {
      if (isSwarmMemberParked(conversationId, brainDir, parentConversationId)) {
        runState = 'IDLE';
      }
    }
  }

  return { runState, updateTime: resolvedUpdateTime };
}

function getTranscriptPathIfExists(
  conversationId: string | null | undefined,
  brainDir: string
): string | null {
  if (!conversationId) return null;
  const candidate = path.join(
    brainDir,
    conversationId,
    '.system_generated',
    'logs',
    'transcript.jsonl'
  );
  try {
    return fs.statSync(candidate).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

function buildSelectQuery(columns: Set<string>): string {
  const has = (col: string, fallback: string) => (columns.has(col) ? col : `${fallback} AS ${col}`);
  return `
    SELECT
      ${has('conversation_id', "''")},
      ${has('title', "''")},
      ${has('preview', "''")},
      ${has('last_modified_time', 'NULL')},
      ${has('status', "''")},
      ${has('project_id', "''")},
      ${has('agent_name', "''")},
      ${has('parent_conversation_id', "''")},
      ${has('not_fully_idle', '0')},
      ${has('killed', '0')},
      ${has('step_count', 'NULL')},
      ${has('workspace_uris', "''")}
    FROM conversation_summaries
    ${columns.has('killed') ? 'WHERE killed = 0' : ''}
    ${columns.has('last_modified_time') ? 'ORDER BY last_modified_time DESC' : ''}
  `;
}

function normalizeRowValues(row: unknown[]): RawConversationRow {
  const stepRaw = row[10];
  const stepCount =
    typeof stepRaw === 'number' && Number.isFinite(stepRaw)
      ? Math.trunc(stepRaw)
      : typeof stepRaw === 'bigint'
        ? Number(stepRaw)
        : null;
  return {
    conversation_id: String(row[0] ?? ''),
    title: String(row[1] ?? ''),
    preview: String(row[2] ?? ''),
    last_modified_time: row[3] !== null && row[3] !== undefined ? String(row[3]) : null,
    status: String(row[4] ?? ''),
    project_id: String(row[5] ?? ''),
    agent_name: String(row[6] ?? ''),
    parent_conversation_id: String(row[7] ?? ''),
    not_fully_idle: Number(row[8] ?? 0),
    killed: Number(row[9] ?? 0),
    step_count: stepCount,
    workspace_uris: String(row[11] ?? ''),
  };
}

function tryReadWithNodeSqlite(dbPath: string): RawConversationRow[] | null {
  type NodeSqliteMod = {
    DatabaseSync?: new (
      location: string,
      options?: { readOnly?: boolean; open?: boolean }
    ) => {
      prepare(sql: string): { all(): Array<Record<string, unknown>> };
      close(): void;
    };
  };

  let mod: NodeSqliteMod | null = null;
  try {
    // Indirect specifier prevents esbuild from failing while staying runtime-safe on Node < 22.5
    const modName = 'node:sqlite';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require(modName) as NodeSqliteMod;
  } catch {
    return null;
  }
  if (!mod || typeof mod.DatabaseSync !== 'function') {
    return null;
  }

  let db: InstanceType<NonNullable<NodeSqliteMod['DatabaseSync']>> | null = null;
  try {
    db = new mod.DatabaseSync(dbPath, { readOnly: true });
    const tableInfo = db.prepare('PRAGMA table_info(conversation_summaries)').all();
    if (tableInfo.length === 0) return [];
    const cols = new Set<string>(tableInfo.map((r) => String(r.name ?? '')));
    const sql = buildSelectQuery(cols);
    const records = db.prepare(sql).all();
    return records.map((rec) =>
      normalizeRowValues([
        rec.conversation_id,
        rec.title,
        rec.preview,
        rec.last_modified_time,
        rec.status,
        rec.project_id,
        rec.agent_name,
        rec.parent_conversation_id,
        rec.not_fully_idle,
        rec.killed,
        rec.step_count,
        rec.workspace_uris,
      ])
    );
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  }
}

function resolveWasmFile(file: string, customWasmDir?: string): string {
  const candidates = [
    customWasmDir ? path.join(customWasmDir, file) : '',
    path.join(__dirname, file),
    path.join(__dirname, '..', 'dist', file),
    path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file),
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return path.join(__dirname, file);
}

async function getSqlJs(customWasmDir?: string): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const initSqlJs = require('sql.js') as (cfg?: {
        locateFile?: (file: string) => string;
      }) => Promise<SqlJsStatic>;
      return initSqlJs({
        locateFile: (file: string) => resolveWasmFile(file, customWasmDir),
      });
    })();
  }
  return sqlJsPromise;
}

async function readWithSqlJs(dbPath: string, customWasmDir?: string): Promise<RawConversationRow[]> {
  const SQL = await getSqlJs(customWasmDir);
  const bytes = fs.readFileSync(dbPath);
  if (bytes.length === 0) return [];
  const db = new SQL.Database(new Uint8Array(bytes));
  try {
    const pragmaRes = db.exec('PRAGMA table_info(conversation_summaries)');
    if (pragmaRes.length === 0 || pragmaRes[0].values.length === 0) return [];
    const nameIdx = pragmaRes[0].columns.indexOf('name');
    const colIdx = nameIdx >= 0 ? nameIdx : 1;
    const cols = new Set<string>(pragmaRes[0].values.map((r) => String(r[colIdx] ?? '')));
    const sql = buildSelectQuery(cols);
    const res = db.exec(sql);
    if (res.length === 0) return [];
    return res[0].values.map((row) => normalizeRowValues(row));
  } finally {
    db.close();
  }
}

async function loadRowsFromSqlite(
  dbPath: string,
  driver: 'auto' | 'node:sqlite' | 'sql.js',
  wasmDir?: string
): Promise<{ rows: RawConversationRow[]; engine: 'node:sqlite' | 'sql.js' }> {
  if (driver === 'node:sqlite') {
    const rows = tryReadWithNodeSqlite(dbPath);
    if (rows === null) {
      throw new Error('node:sqlite is unavailable in this Node runtime');
    }
    return { rows, engine: 'node:sqlite' };
  }

  if (driver === 'sql.js') {
    const rows = await readWithSqlJs(dbPath, wasmDir);
    return { rows, engine: 'sql.js' };
  }

  // 'auto': fast-path node:sqlite (native WAL support), universal fallback sql.js WASM
  try {
    const rows = tryReadWithNodeSqlite(dbPath);
    if (rows !== null) {
      return { rows, engine: 'node:sqlite' };
    }
  } catch {
    // Fall through to sql.js WASM
  }

  const rows = await readWithSqlJs(dbPath, wasmDir);
  return { rows, engine: 'sql.js' };
}

export function buildDemoSnapshot(now: Date = new Date()): OfficeSnapshot {
  const nowMs = now.getTime();
  const isoAgo = (sec: number) => new Date(nowMs - sec * 1_000).toISOString();
  const makeDemoHistory = (seed: number): ActivityPoint[] => {
    const pts: ActivityPoint[] = [];
    // Spread activity across 5H, 1D, 1W, and 1M (30 days) for rich multi-range telemetry preview
    const offsetsH = [0.2, 0.8, 1.5, 2.8, 4.2, 7, 11, 16, 21, 36, 54, 80, 110, 148, 210, 290, 380, 490, 610, 690];
    offsetsH.forEach((h, i) => {
      if ((i + seed) % 3 === 0 && i > 5) return;
      pts.push({
        t: isoAgo(Math.round(h * 3600)),
        run: i < 3 && seed < 2,
        tokens: 8_000 + ((i * 3_700 + seed * 5_100) % 24_000),
      });
    });
    return pts;
  };

  const demoDepts: DepartmentInfo[] = [
    {
      key: 'demo-orchestrator',
      name: 'Orchestrator',
      zhName: 'Command Bridge',
      zone: 'Command Bridge',
      icon: 'crown',
      accent: '#fbbf24',
      role: 'Multi-agent planning, task delegation & workspace coordination (Demo)',
      conversationId: 'demo-conv-orchestrator-0001',
      projectId: 'demo-workspace',
      workspaceId: 'Demo Workspace',
      workspaceName: 'Demo Workspace',
      inWorkspace: true,
      isCanonical: false,
      runState: 'RUNNING',
      rawRunState: 'CASCADE_RUN_STATUS_RUNNING',
      updateTime: isoAgo(18),
      summary: 'Coordinating sprint milestones across Frontend, Backend, and QA rooms.',
      stepCount: 42,
      usage: {
        inputTokens: 148_200,
        outputTokens: 19_450,
        cacheReadTokens: 112_800,
        totalTokens: 167_650,
        turns: 14,
        model: 'gemini-4-neon-high',
      },
      model: 'gemini-4-neon-high',
      transcriptPath: null,
      activeSubagents: 4,
      totalSubagents: 6,
      recent5hSubagents: 6,
      recent24hSubagents: 6,
      recent7dSubagents: 11,
      recent30dSubagents: 18,
      activityHistory: makeDemoHistory(0),
      subagents: [
        {
          id: 'demo-sub-orch-01',
          shortId: 'demo-sub',
          label: 'sprint-planner',
          runState: 'RUNNING',
          updateTime: isoAgo(12),
          stepCount: 16,
          model: 'gemini-4-carbon-high',
          isCurrentBatch: true,
          summary: 'Drafting release checklist and verifying workspace dependencies.',
          usage: {
            inputTokens: 42_100,
            outputTokens: 6_320,
            cacheReadTokens: 31_000,
            totalTokens: 48_420,
            turns: 6,
            model: 'gemini-4-carbon-high',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-orch-02',
          shortId: 'demo-sub',
          label: 'docs-auditor',
          runState: 'RUNNING',
          updateTime: isoAgo(44),
          stepCount: 11,
          model: 'gemini-4-helium-high',
          isCurrentBatch: true,
          summary: 'Reviewing README screenshots and Open VSX publishing metadata.',
          usage: {
            inputTokens: 29_500,
            outputTokens: 4_180,
            cacheReadTokens: 18_400,
            totalTokens: 33_680,
            turns: 4,
            model: 'gemini-4-helium-high',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-orch-03',
          shortId: 'demo-sub',
          label: 'sprite-renderer',
          runState: 'RUNNING',
          updateTime: isoAgo(52),
          stepCount: 10,
          model: 'gemini-4-hydrogen-high',
          isCurrentBatch: true,
          summary: 'Rendering crystal ice-blue Hydrogen hair variant sprites.',
          usage: {
            inputTokens: 22_100,
            outputTokens: 3_110,
            cacheReadTokens: 15_000,
            totalTokens: 25_210,
            turns: 4,
            model: 'gemini-4-hydrogen-high',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-orch-04',
          shortId: 'demo-sub',
          label: 'code-reviewer',
          runState: 'RUNNING',
          updateTime: isoAgo(65),
          stepCount: 14,
          model: 'claude-opus-4-6',
          isCurrentBatch: true,
          summary: 'Reviewing dynamic N-row layout edge cases.',
          usage: {
            inputTokens: 34_800,
            outputTokens: 5_040,
            cacheReadTokens: 21_200,
            totalTokens: 39_840,
            turns: 5,
            model: 'claude-opus-4-6',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-orch-05',
          shortId: 'demo-sub',
          label: 'spec-writer',
          runState: 'IDLE',
          updateTime: isoAgo(320),
          stepCount: 9,
          model: 'gpt-5.3-codex',
          isCurrentBatch: true,
          summary: 'Taking an afternoon nap after updating API contracts.',
          usage: {
            inputTokens: 18_200,
            outputTokens: 2_600,
            cacheReadTokens: 11_000,
            totalTokens: 20_800,
            turns: 3,
            model: 'gpt-5.3-codex',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-orch-06',
          shortId: 'demo-sub',
          label: 'changelog-bot',
          runState: 'IDLE',
          updateTime: isoAgo(920),
          stepCount: 8,
          model: 'gemini-4-neon-high',
          isCurrentBatch: true,
          summary: 'Prepared semantic version notes for v2.5.0.',
          usage: {
            inputTokens: 15_400,
            outputTokens: 2_050,
            cacheReadTokens: 9_800,
            totalTokens: 17_450,
            turns: 3,
            model: 'gemini-4-neon-high',
          },
          transcriptPath: null,
        },
      ],
    },
    {
      key: 'demo-frontend',
      name: 'Frontend Studio',
      zhName: 'Frontend Lab',
      zone: 'Frontend Lab',
      icon: 'globe',
      accent: '#38bdf8',
      role: 'Pixel-art UI animations, responsive modals & theme customization (Demo)',
      conversationId: 'demo-conv-frontend-0002',
      projectId: 'demo-workspace',
      workspaceId: 'Demo Workspace',
      workspaceName: 'Demo Workspace',
      inWorkspace: true,
      isCanonical: false,
      runState: 'RUNNING',
      rawRunState: 'CASCADE_RUN_STATUS_RUNNING',
      updateTime: isoAgo(165),
      summary: 'Refining smooth counter Lerp curves and room theme transitions.',
      stepCount: 31,
      usage: {
        inputTokens: 96_400,
        outputTokens: 14_900,
        cacheReadTokens: 74_200,
        totalTokens: 111_300,
        turns: 11,
        model: 'claude-sonnet',
      },
      transcriptPath: null,
      activeSubagents: 1,
      totalSubagents: 2,
      recent5hSubagents: 2,
      recent24hSubagents: 2,
      recent7dSubagents: 5,
      recent30dSubagents: 12,
      activityHistory: makeDemoHistory(1),
      subagents: [
        {
          id: 'demo-sub-fe-01',
          shortId: 'demo-fe1',
          label: 'css-polisher',
          runState: 'RUNNING',
          updateTime: isoAgo(25),
          stepCount: 9,
          summary: 'Tuning midnight neon monitor glow and crisp integer scaling.',
          usage: {
            inputTokens: 24_800,
            outputTokens: 3_750,
            cacheReadTokens: 16_200,
            totalTokens: 28_550,
            turns: 4,
            model: 'claude-sonnet',
          },
          transcriptPath: null,
        },
        {
          id: 'demo-sub-fe-02',
          shortId: 'demo-fe2',
          label: 'i18n-checker',
          runState: 'IDLE',
          updateTime: isoAgo(1_840),
          stepCount: 6,
          summary: 'Verified EN / 繁中 / 日本語 localization keys.',
          usage: {
            inputTokens: 12_300,
            outputTokens: 1_940,
            cacheReadTokens: 8_100,
            totalTokens: 14_240,
            turns: 2,
            model: 'gemini-3-flash',
          },
          transcriptPath: null,
        },
      ],
    },
    {
      key: 'demo-backend',
      name: 'Backend Core',
      zhName: 'Backend Core',
      zone: 'Backend Core',
      icon: 'server',
      accent: '#34d399',
      role: 'Cross-platform SQLite collector, WASM fallback & telemetry engine (Demo)',
      conversationId: 'demo-conv-backend-0003',
      projectId: 'cyber-lab',
      workspaceId: 'Cyber Lab',
      workspaceName: 'Cyber Lab',
      inWorkspace: false,
      isCanonical: false,
      runState: 'IDLE',
      rawRunState: 'CASCADE_RUN_STATUS_IDLE',
      updateTime: isoAgo(640),
      summary: 'Completed zero-native-addon SQLite WAL collector with mtime caching.',
      stepCount: 27,
      usage: {
        inputTokens: 84_600,
        outputTokens: 11_200,
        cacheReadTokens: 61_500,
        totalTokens: 95_800,
        turns: 9,
        model: 'gemini-3-pro',
      },
      transcriptPath: null,
      activeSubagents: 0,
      totalSubagents: 1,
      recent5hSubagents: 1,
      recent24hSubagents: 1,
      recent7dSubagents: 4,
      recent30dSubagents: 9,
      activityHistory: makeDemoHistory(2),
      subagents: [
        {
          id: 'demo-sub-be-01',
          shortId: 'demo-be1',
          label: 'sqlite-verifier',
          runState: 'IDLE',
          updateTime: isoAgo(710),
          stepCount: 7,
          summary: 'Confirmed node:sqlite and sql.js WASM return identical snapshots.',
          usage: {
            inputTokens: 19_200,
            outputTokens: 2_840,
            cacheReadTokens: 12_900,
            totalTokens: 22_040,
            turns: 3,
            model: 'gemini-3-flash',
          },
          transcriptPath: null,
        },
      ],
    },
    {
      key: 'demo-qa',
      name: 'QA & Release',
      zhName: 'QA Lab',
      zone: 'QA Lab',
      icon: 'shield',
      accent: '#a78bfa',
      role: 'Automated test suites, VSIX packaging & cross-platform verification (Demo)',
      conversationId: 'demo-conv-qa-0004',
      projectId: 'cyber-lab',
      workspaceId: 'Cyber Lab',
      workspaceName: 'Cyber Lab',
      inWorkspace: false,
      isCanonical: false,
      runState: 'IDLE',
      rawRunState: 'CASCADE_RUN_STATUS_IDLE',
      updateTime: isoAgo(2_400),
      summary: 'All unit tests green across Linux, macOS, and Windows path fixtures.',
      stepCount: 19,
      usage: {
        inputTokens: 52_100,
        outputTokens: 7_450,
        cacheReadTokens: 38_000,
        totalTokens: 59_550,
        turns: 7,
        model: 'gpt-5',
      },
      transcriptPath: null,
      activeSubagents: 0,
      totalSubagents: 1,
      recent5hSubagents: 1,
      recent24hSubagents: 1,
      recent7dSubagents: 3,
      recent30dSubagents: 8,
      activityHistory: makeDemoHistory(3),
      subagents: [
        {
          id: 'demo-sub-qa-01',
          shortId: 'demo-qa1',
          label: 'smoke-runner',
          runState: 'IDLE',
          updateTime: isoAgo(2_520),
          stepCount: 5,
          summary: 'Validated clean bundle size and zero personal IDs.',
          usage: {
            inputTokens: 11_800,
            outputTokens: 1_620,
            cacheReadTokens: 7_400,
            totalTokens: 13_420,
            turns: 2,
            model: 'gpt-5',
          },
          transcriptPath: null,
        },
      ],
    },
  ];

  const totalInputTokens = demoDepts.reduce((s, d) => s + (d.usage?.inputTokens ?? 0), 0);
  const totalOutputTokens = demoDepts.reduce((s, d) => s + (d.usage?.outputTokens ?? 0), 0);
  const totalCacheReadTokens = demoDepts.reduce((s, d) => s + (d.usage?.cacheReadTokens ?? 0), 0);

  return {
    generatedAt: now.toISOString(),
    pluginVersion: EXTENSION_VERSION,
    projectId: 'demo-workspace',
    workspaces: [
      {
        id: 'Demo Workspace',
        name: 'Demo Workspace',
        count: 2,
        runningCount: 2,
        isPrimary: true,
      },
      {
        id: 'Cyber Lab',
        name: 'Cyber Lab',
        count: 2,
        runningCount: 0,
        isPrimary: false,
      },
    ],
    connection: {
      connected: true,
      source: 'demo',
      lsAddress: 'demo:preview',
      error: null,
    },
    kpis: {
      totalDepartments: demoDepts.length,
      runningDepartments: 2,
      idleDepartments: 2,
      offlineDepartments: 0,
      onlineDepartments: demoDepts.length,
      activeSubagents: 3,
      totalSubagents: 7,
      recent24hSubagents: 7,
      totalInputTokens,
      totalOutputTokens,
      totalCacheReadTokens,
    },
    statusBreakdown: {
      RUNNING: 2,
      IDLE: 2,
      CANCELLING: 0,
      OFFLINE: 0,
    },
    departments: demoDepts,
    subagentDistribution: demoDepts.map((d) => ({
      key: d.key,
      name: d.name,
      zhName: d.zhName,
      accent: d.accent,
      active: d.activeSubagents,
      total: d.totalSubagents,
      recent24h: d.recent24hSubagents,
      runState: d.runState,
      inWorkspace: d.inWorkspace,
    })),
    activityTimeline: [
      {
        id: 'demo-sub-orch-01',
        kind: 'subagent',
        departmentKey: 'demo-orchestrator',
        departmentName: 'Orchestrator',
        accent: '#fbbf24',
        label: 'Orchestrator · sprint-planner',
        runState: 'RUNNING',
        updateTime: isoAgo(12),
      },
      {
        id: 'demo-conv-orchestrator-0001',
        kind: 'department',
        departmentKey: 'demo-orchestrator',
        departmentName: 'Orchestrator',
        accent: '#fbbf24',
        label: 'Orchestrator (Command Bridge)',
        runState: 'RUNNING',
        updateTime: isoAgo(18),
      },
      {
        id: 'demo-sub-fe-01',
        kind: 'subagent',
        departmentKey: 'demo-frontend',
        departmentName: 'Frontend Studio',
        accent: '#38bdf8',
        label: 'Frontend Studio · css-polisher',
        runState: 'RUNNING',
        updateTime: isoAgo(25),
      },
      {
        id: 'demo-conv-backend-0003',
        kind: 'department',
        departmentKey: 'demo-backend',
        departmentName: 'Backend Core',
        accent: '#34d399',
        label: 'Backend Core (Backend Core)',
        runState: 'IDLE',
        updateTime: isoAgo(640),
      },
    ],
  };
}

export async function collectOfficeSnapshot(options: CollectOptions = {}): Promise<OfficeSnapshot> {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const cutoff5hMs = nowMs - 5 * 60 * 60 * 1_000;
  const cutoff24hMs = nowMs - 24 * 60 * 60 * 1_000;
  const cutoff7dMs = nowMs - 7 * 24 * 60 * 60 * 1_000;
  const cutoff30dMs = nowMs - HISTORY_RETENTION_MS;

  const resolved = resolveAntigravityPaths(options.dataDir);
  const dbPath = options.dbPath ? path.resolve(expandHome(options.dbPath)) : resolved.dbPath;
  const brainDir = options.brainDir
    ? path.resolve(expandHome(options.brainDir))
    : resolved.brainDir;

  if (!fs.existsSync(dbPath)) {
    return buildDemoSnapshot(now);
  }

  let rows: RawConversationRow[];
  let engine: 'node:sqlite' | 'sql.js';
  try {
    const loaded = await loadRowsFromSqlite(
      dbPath,
      options.sqliteDriver ?? 'auto',
      options.wasmDir
    );
    rows = loaded.rows;
    engine = loaded.engine;
  } catch (err) {
    // If DB cannot be opened or is uninitialized, gracefully serve Demo Mode
    const msg = err instanceof Error ? err.message : String(err);
    const demo = buildDemoSnapshot(now);
    demo.connection.error = `Local DB unavailable (${msg}); showing Demo Mode`;
    return demo;
  }

  const topConvs: RawConversationRow[] = [];
  const childrenByParent = new Map<string, RawConversationRow[]>();

  for (const row of rows) {
    if (!row.conversation_id) continue;
    if (row.killed) continue;
    const parentId = (row.parent_conversation_id || '').trim();
    if (parentId) {
      const list = childrenByParent.get(parentId) ?? [];
      list.push(row);
      childrenByParent.set(parentId, list);
    } else {
      topConvs.push(row);
    }
  }

  if (topConvs.length === 0) {
    return buildDemoSnapshot(now);
  }

  // Group top-level conversations by workspace basename
  interface WorkspaceBucket {
    id: string;
    name: string;
    convs: RawConversationRow[];
    newestMs: number;
  }

  const wsBuckets = new Map<string, WorkspaceBucket>();
  for (const conv of topConvs) {
    const { workspaceId, workspaceName } = parseWorkspaceInfo(conv.workspace_uris);
    const updMs = parseIsoMs(conv.last_modified_time) ?? 0;
    const bucket = wsBuckets.get(workspaceId) ?? {
      id: workspaceId,
      name: workspaceName,
      convs: [],
      newestMs: 0,
    };
    bucket.convs.push(conv);
    if (updMs > bucket.newestMs) bucket.newestMs = updMs;
    wsBuckets.set(workspaceId, bucket);
  }

  // Determine primary workspace(s): match active VS Code workspace folder names first,
  // otherwise pick workspace with most conversations (tie-break by newest modification time).
  const activeLower = new Set(
    (options.activeWorkspaceNames ?? [])
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean)
  );

  const matchedBuckets: WorkspaceBucket[] = [];
  if (activeLower.size > 0) {
    for (const bucket of wsBuckets.values()) {
      if (activeLower.has(bucket.name.toLowerCase())) {
        matchedBuckets.push(bucket);
      }
    }
  }

  let primaryWorkspaceId: string;
  if (matchedBuckets.length > 0) {
    matchedBuckets.sort((a, b) => b.convs.length - a.convs.length || b.newestMs - a.newestMs);
    primaryWorkspaceId = matchedBuckets[0].id;
  } else {
    const allBuckets = Array.from(wsBuckets.values()).sort(
      (a, b) =>
        b.convs.length - a.convs.length ||
        b.newestMs - a.newestMs ||
        a.name.toLowerCase().localeCompare(b.name.toLowerCase())
    );
    primaryWorkspaceId = allBuckets[0].id;
  }

  const sortByUpdatedDesc = (a: RawConversationRow, b: RawConversationRow) =>
    (parseIsoMs(b.last_modified_time) ?? 0) - (parseIsoMs(a.last_modified_time) ?? 0);

  const primaryConvs: RawConversationRow[] = [];
  const otherConvs: RawConversationRow[] = [];
  for (const conv of topConvs) {
    const { workspaceId } = parseWorkspaceInfo(conv.workspace_uris);
    if (workspaceId === primaryWorkspaceId) {
      primaryConvs.push(conv);
    } else {
      otherConvs.push(conv);
    }
  }
  primaryConvs.sort(sortByUpdatedDesc);
  otherConvs.sort(sortByUpdatedDesc);

  const selectedConvs: Array<{ conv: RawConversationRow; inWorkspace: boolean }> = [
    ...primaryConvs.slice(0, MAX_PRIMARY_DEPTS).map((conv) => ({ conv, inWorkspace: true })),
    ...otherConvs.slice(0, MAX_OTHER_DEPTS).map((conv) => ({ conv, inWorkspace: false })),
  ];

  const departments: DepartmentInfo[] = [];
  const timelineEvents: OfficeSnapshot['activityTimeline'] = [];
  const statusCounts: Record<string, number> = {
    RUNNING: 0,
    IDLE: 0,
    CANCELLING: 0,
    OFFLINE: 0,
  };
  let totalActiveSubagents = 0;
  let totalSubagents = 0;
  let totalRecent24h = 0;
  let orgInputTokens = 0;
  let orgOutputTokens = 0;
  let orgCacheReadTokens = 0;
  const usedKeys = new Set<string>();

  for (const { conv, inWorkspace } of selectedConvs) {
    const cid = conv.conversation_id;
    const { workspaceId, workspaceName } = parseWorkspaceInfo(conv.workspace_uris);
    const label = conversationLabel(conv);
    const rawUpdateTime = toIsoZ(conv.last_modified_time);
    const reconciled = reconcileRunState(conv.status, rawUpdateTime, cid, brainDir, nowMs);
    const runState = reconciled.runState;
    const updateTime = reconciled.updateTime;

    statusCounts[runState] = (statusCounts[runState] ?? 0) + 1;

    const summary = cleanSnippet(conv.preview || '', 240);
    const inferred = inferDeptMetadata(label, workspaceName, summary, inWorkspace);
    const usage = readTranscriptUsage(cid, brainDir);
    const swarmRoster = loadSwarmRoster(cid, brainDir);
    const deptModel =
      usage?.model ||
      readTranscriptModel(cid, brainDir) ||
      swarmRoster.models.get(cid) ||
      null;
    if (usage) {
      orgInputTokens += usage.inputTokens;
      orgOutputTokens += usage.outputTokens;
      orgCacheReadTokens += usage.cacheReadTokens;
    }

    let key = `conv-${cid.slice(0, 8)}`;
    if (usedKeys.has(key)) {
      key = `conv-${cid.slice(0, 14)}`;
    }
    usedKeys.add(key);

    const children = childrenByParent.get(cid) ?? [];
    let activeCnt = 0;
    let recent5hCnt = 0;
    let recent24hCnt = 0;
    let recent7dCnt = 0;
    let recent30dCnt = 0;
    const cutoffBatchMs = nowMs - RECENT_BATCH_WINDOW_MS;
    const subagentRecords: SubagentInfo[] = [];
    const activityHistory: ActivityPoint[] = [];

    const deptUpdMs = parseIsoMs(updateTime);
    if (updateTime && deptUpdMs !== null && deptUpdMs >= cutoff30dMs) {
      activityHistory.push({
        t: updateTime,
        run: runState === 'RUNNING' || runState === 'CANCELLING',
        tokens: usage?.totalTokens,
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
        cacheReadTokens: usage?.cacheReadTokens,
      });
    }

    for (const ch of children) {
      const chId = ch.conversation_id;
      const chRawUpd = toIsoZ(ch.last_modified_time);
      const chRec = reconcileRunState(ch.status, chRawUpd, chId, brainDir, nowMs, cid);
      const chUpdMs = parseIsoMs(chRec.updateTime);

      const isActive = chRec.runState === 'RUNNING' || chRec.runState === 'CANCELLING';
      if (isActive) {
        activeCnt += 1;
      }
      if (chUpdMs !== null) {
        if (chUpdMs >= cutoff5hMs) recent5hCnt += 1;
        if (chUpdMs >= cutoff24hMs) recent24hCnt += 1;
        if (chUpdMs >= cutoff7dMs) recent7dCnt += 1;
        if (chUpdMs >= cutoff30dMs) {
          recent30dCnt += 1;
          if (chRec.updateTime) {
            activityHistory.push({
              t: chRec.updateTime,
              run: isActive,
            });
          }
        }
      }
      const isCurrentBatch = Boolean(
        isActive ||
          swarmRoster.activeIds.has(chId) ||
          (chUpdMs !== null && chUpdMs >= cutoffBatchMs)
      );

      subagentRecords.push({
        id: chId,
        shortId: chId.slice(0, 8),
        label: conversationLabel(ch),
        runState: chRec.runState,
        updateTime: chRec.updateTime,
        stepCount: ch.step_count,
        summary: cleanSnippet(ch.preview || '', 240),
        isCurrentBatch,
      });
    }

    subagentRecords.sort((a, b) => {
      const aAct = Number(a.runState === 'RUNNING' || a.runState === 'CANCELLING');
      const bAct = Number(b.runState === 'RUNNING' || b.runState === 'CANCELLING');
      if (bAct !== aAct) return bAct - aAct;
      const aCur = Number(Boolean(a.isCurrentBatch));
      const bCur = Number(Boolean(b.isCurrentBatch));
      if (bCur !== aCur) return bCur - aCur;
      return (b.updateTime || '').localeCompare(a.updateTime || '');
    });
    const currentSubs = subagentRecords.filter((s) => s.isCurrentBatch);
    const histSubs = subagentRecords.filter((s) => !s.isCurrentBatch);
    const topSubagents = [...currentSubs, ...histSubs.slice(0, MAX_HISTORICAL_SUBAGENTS)];
    const usageBudget = Math.max(currentSubs.length + 12, 12);
    topSubagents.forEach((sub, idx) => {
      const subUsage = idx < usageBudget ? readTranscriptUsage(sub.id, brainDir) : null;
      const subModel =
        subUsage?.model ||
        (idx < usageBudget ? readTranscriptModel(sub.id, brainDir) : null) ||
        swarmRoster.models.get(sub.id) ||
        deptModel;
      sub.usage = subUsage;
      sub.model = subModel;
      sub.transcriptPath = getTranscriptPathIfExists(sub.id, brainDir);
    });

    totalActiveSubagents += activeCnt;
    totalSubagents += children.length;
    totalRecent24h += recent24hCnt;

    const displayName = label.slice(0, 36);
    const dept: DepartmentInfo = {
      key,
      name: displayName,
      zhName: inferred.zhName,
      zone: inferred.zone,
      icon: inferred.icon,
      accent: inferred.accent,
      role: inferred.role,
      conversationId: cid,
      projectId: conv.project_id || workspaceId,
      workspaceId,
      workspaceName,
      inWorkspace,
      isCanonical: false,
      runState,
      rawRunState: conv.status || '',
      updateTime,
      summary,
      stepCount: conv.step_count,
      model: deptModel,
      usage,
      transcriptPath: getTranscriptPathIfExists(cid, brainDir),
      activeSubagents: activeCnt,
      totalSubagents: children.length,
      recent5hSubagents: recent5hCnt,
      recent24hSubagents: recent24hCnt,
      recent7dSubagents: recent7dCnt,
      recent30dSubagents: recent30dCnt,
      activityHistory,
      subagents: topSubagents,
    };

    departments.push(dept);

    if (updateTime) {
      timelineEvents.push({
        id: cid,
        kind: 'department',
        departmentKey: key,
        departmentName: displayName,
        accent: inferred.accent,
        label: `${displayName} (${inferred.zhName})`,
        runState,
        updateTime,
      });
    }
    for (const sub of topSubagents.slice(0, 4)) {
      if (sub.updateTime) {
        timelineEvents.push({
          id: sub.id,
          kind: 'subagent',
          departmentKey: key,
          departmentName: displayName,
          accent: inferred.accent,
          label: `${displayName} · ${sub.label}`,
          runState: sub.runState,
          updateTime: sub.updateTime,
        });
      }
    }
  }

  timelineEvents.sort((a, b) => b.updateTime.localeCompare(a.updateTime));

  // Aggregate workspace list for the press-and-hold Workspace Dropdown
  const wsMap = new Map<string, WorkspaceInfo>();
  for (const d of departments) {
    const wid = d.workspaceId || 'Default';
    const wname = d.workspaceName || wid;
    const entry = wsMap.get(wid) ?? {
      id: wid,
      name: wname,
      count: 0,
      runningCount: 0,
      isPrimary: wid === primaryWorkspaceId,
    };
    entry.count += 1;
    if (d.runState === 'RUNNING' || d.runState === 'CANCELLING' || d.activeSubagents > 0) {
      entry.runningCount += 1;
    }
    if (wid === primaryWorkspaceId) {
      entry.isPrimary = true;
    }
    wsMap.set(wid, entry);
  }

  const workspaces = Array.from(wsMap.values()).sort((a, b) => {
    if (Boolean(a.isPrimary) !== Boolean(b.isPrimary)) return a.isPrimary ? -1 : 1;
    if (b.count !== a.count) return b.count - a.count;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });

  const totalDepts = departments.length;
  const runningDepts = (statusCounts.RUNNING ?? 0) + (statusCounts.CANCELLING ?? 0);
  const offlineDepts = statusCounts.OFFLINE ?? 0;

  return {
    generatedAt: now.toISOString(),
    pluginVersion: EXTENSION_VERSION,
    projectId: primaryWorkspaceId,
    workspaces,
    connection: {
      connected: true,
      source: 'local_sqlite',
      lsAddress: `local:${path.basename(dbPath)} (${engine})`,
      error: null,
    },
    kpis: {
      totalDepartments: totalDepts,
      runningDepartments: runningDepts,
      idleDepartments: statusCounts.IDLE ?? 0,
      offlineDepartments: offlineDepts,
      onlineDepartments: totalDepts - offlineDepts,
      activeSubagents: totalActiveSubagents,
      totalSubagents,
      recent24hSubagents: totalRecent24h,
      totalInputTokens: orgInputTokens,
      totalOutputTokens: orgOutputTokens,
      totalCacheReadTokens: orgCacheReadTokens,
    },
    statusBreakdown: statusCounts,
    departments,
    subagentDistribution: departments.map((d) => ({
      key: d.key,
      name: d.name,
      zhName: d.zhName,
      accent: d.accent,
      active: d.activeSubagents,
      total: d.totalSubagents,
      recent24h: d.recent24hSubagents,
      runState: d.runState,
      inWorkspace: d.inWorkspace,
    })),
    activityTimeline: timelineEvents.slice(0, 15),
  };
}
