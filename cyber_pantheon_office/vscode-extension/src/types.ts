export type ThemeKey = 'cozy_wood' | 'cyber_violet' | 'midnight_neon';
export type DecoKey = 'plants' | 'coffee_bar' | 'cat_tree' | 'neon_sign' | 'bookshelves';
export type Lang = 'en' | 'zh-TW' | 'ja';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  turns: number;
  model: string | null;
}

export interface SubagentInfo {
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

export interface WorkspaceInfo {
  id: string;
  name: string;
  count: number;
  runningCount: number;
  isPrimary?: boolean;
}

export interface ActivityPoint {
  t: string;
  run?: boolean;
  tokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
}

export interface DepartmentInfo {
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

export interface OfficeSnapshot {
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

export interface DeptOverride {
  subtitle?: string;
  description?: string;
}

export interface RoomPrefs {
  theme: ThemeKey;
  deco: Record<DecoKey, boolean>;
}

export interface JumpResult {
  ok: boolean;
  method: string;
  message: string;
}
