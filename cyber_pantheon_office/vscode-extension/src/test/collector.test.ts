import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  EXTENSION_VERSION,
  clearCollectorCaches,
  collectOfficeSnapshot,
  inferDeptMetadata,
  parseWorkspaceInfo,
  readTranscriptUsage,
} from '../collector';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cp-office-test-'));
}

async function createSqliteDb(
  dbPath: string,
  rows: Array<{
    conversation_id: string;
    title: string;
    preview?: string;
    last_modified_time: string;
    status: string;
    project_id?: string;
    agent_name?: string;
    parent_conversation_id?: string;
    not_fully_idle?: number;
    killed?: number;
    step_count?: number | null;
    workspace_uris?: string;
  }>
): Promise<void> {
  // Use sql.js to create a portable fixture SQLite DB on every Node version
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const initSqlJs = require('sql.js') as (cfg?: {
    locateFile?: (file: string) => string;
  }) => Promise<{
    Database: new () => {
      run(sql: string, params?: unknown[]): void;
      export(): Uint8Array;
      close(): void;
    };
  }>;

  const wasmCandidates = [
    path.join(__dirname, 'sql-wasm.wasm'),
    path.join(__dirname, '..', 'dist', 'sql-wasm.wasm'),
    path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  const wasmPath = wasmCandidates.find((p) => fs.existsSync(p)) ?? wasmCandidates[0];
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      title TEXT,
      preview TEXT,
      last_modified_time TEXT,
      status TEXT,
      project_id TEXT,
      agent_name TEXT,
      parent_conversation_id TEXT,
      not_fully_idle INTEGER DEFAULT 0,
      killed INTEGER DEFAULT 0,
      step_count INTEGER,
      workspace_uris TEXT
    )
  `);

  for (const r of rows) {
    db.run(
      `INSERT INTO conversation_summaries (
        conversation_id, title, preview, last_modified_time, status,
        project_id, agent_name, parent_conversation_id, not_fully_idle,
        killed, step_count, workspace_uris
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.conversation_id,
        r.title,
        r.preview ?? '',
        r.last_modified_time,
        r.status,
        r.project_id ?? '',
        r.agent_name ?? '',
        r.parent_conversation_id ?? '',
        r.not_fully_idle ?? 0,
        r.killed ?? 0,
        r.step_count ?? null,
        r.workspace_uris ?? '',
      ]
    );
  }

  fs.writeFileSync(dbPath, Buffer.from(db.export()));
  db.close();
}

function writeTranscript(
  brainDir: string,
  cid: string,
  entries: Array<Record<string, unknown>>,
  mtimeDate?: Date
): string {
  const logsDir = path.join(brainDir, cid, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const filePath = path.join(logsDir, 'transcript.jsonl');
  const content = entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
  fs.writeFileSync(filePath, content, 'utf8');
  if (mtimeDate) {
    fs.utimesSync(filePath, mtimeDate, mtimeDate);
  }
  return filePath;
}

function writeSwarmMembers(
  brainDir: string,
  ownerCid: string,
  members: Record<string, Record<string, unknown>>
): void {
  const swarmDir = path.join(brainDir, ownerCid, '.system_generated', 'swarm');
  fs.mkdirSync(swarmDir, { recursive: true });
  fs.writeFileSync(path.join(swarmDir, 'members.json'), JSON.stringify({ members }), 'utf8');
}

test('Demo Mode fallback when database does not exist or has zero conversations', async () => {
  clearCollectorCaches();
  const tmp = createTempDir();
  try {
    const missingSnap = await collectOfficeSnapshot({
      dataDir: path.join(tmp, 'nonexistent'),
    });
    assert.equal(missingSnap.connection.connected, true);
    assert.equal(missingSnap.connection.source, 'demo');
    assert.equal(missingSnap.connection.lsAddress, 'demo:preview');
    assert.equal(missingSnap.pluginVersion, EXTENSION_VERSION);
    assert.equal(missingSnap.departments.length, 4);
    assert.ok(missingSnap.kpis.totalSubagents > 0);
    assert.ok((missingSnap.kpis.totalInputTokens ?? 0) > 0);

    // Also test empty DB (only killed row)
    const emptyDb = path.join(tmp, 'empty.db');
    await createSqliteDb(emptyDb, [
      {
        conversation_id: 'killed-11111111',
        title: 'Deleted Chat',
        last_modified_time: '2026-12-18T12:00:00Z',
        status: 'CASCADE_RUN_STATUS_IDLE',
        killed: 1,
      },
    ]);
    const emptySnap = await collectOfficeSnapshot({
      dbPath: emptyDb,
      brainDir: path.join(tmp, 'brain'),
    });
    assert.equal(emptySnap.connection.source, 'demo');
    assert.equal(emptySnap.departments.length, 4);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Cross-platform workspace URI parsing (Linux, macOS, Windows, Default)', () => {
  assert.deepEqual(parseWorkspaceInfo('["file:///home/alice/projects/MyWebApp"]'), {
    workspaceId: 'MyWebApp',
    workspaceName: 'MyWebApp',
  });
  assert.deepEqual(parseWorkspaceInfo('["file:///Users/bob/Code/Space%20App/"]'), {
    workspaceId: 'Space App',
    workspaceName: 'Space App',
  });
  assert.deepEqual(parseWorkspaceInfo('["file:///C:/Users/carol/Repos/WinGame"]'), {
    workspaceId: 'WinGame',
    workspaceName: 'WinGame',
  });
  assert.deepEqual(parseWorkspaceInfo(''), {
    workspaceId: 'Default',
    workspaceName: 'Default',
  });
});

test('Smart auto-inferred subtitles, zones, accents, and descriptions', () => {
  const orch = inferDeptMetadata('Sprint Orchestrator', 'AcmeApp', '', true);
  assert.equal(orch.zhName, 'Command Bridge');
  assert.equal(orch.zone, 'Command Bridge');
  assert.equal(orch.accent, '#fbbf24');

  const web = inferDeptMetadata(
    'Frontend Dashboard',
    'AcmeApp',
    'Implementing responsive layout grid and dark theme switcher',
    true
  );
  assert.equal(web.zhName, 'Frontend Lab');
  assert.equal(web.role, 'Implementing responsive layout grid and dark theme switcher');

  const plugin = inferDeptMetadata('VS Code Extension Build', 'AcmeApp', '', true);
  assert.equal(plugin.zhName, 'Plugin Workshop');
  assert.equal(plugin.icon, 'puzzle');

  const fallback = inferDeptMetadata('Mystery Project X', 'CustomRepo', '', false);
  assert.equal(fallback.zhName, 'CustomRepo');
  assert.equal(fallback.zone, 'External Lab');
  assert.ok(fallback.accent.startsWith('#'));
});

test('Universal discovery, display limits, real telemetry, reconciliation & dual SQLite engines', async () => {
  clearCollectorCaches();
  const tmp = createTempDir();
  const dbPath = path.join(tmp, 'conversation_summaries.db');
  const brainDir = path.join(tmp, 'brain');
  fs.mkdirSync(brainDir, { recursive: true });

  const now = new Date('2026-12-18T14:00:00.000Z');
  const twoSecAgo = new Date(now.getTime() - 2_000);
  const twoMinAgo = new Date(now.getTime() - 120_000);

  const rows: Parameters<typeof createSqliteDb>[1] = [
    // Primary workspace: BetaService (matched via activeWorkspaceNames)
    {
      conversation_id: 'conv-backend-0001',
      title: 'Auth API Backend',
      preview: 'Refactoring OAuth2 token refresh middleware and rate limits',
      last_modified_time: '2026-12-18T13:59:50Z',
      status: 'CASCADE_RUN_STATUS_IDLE', // Should promote to RUNNING via fresh non-terminal transcript
      workspace_uris: '["file:///Users/dev/BetaService"]',
      step_count: 24,
    },
    {
      conversation_id: 'conv-plugin-0002',
      title: 'Plugin Extension Release',
      preview: 'Packaging universal VSIX bundle for Open VSX',
      last_modified_time: '2026-12-18T13:55:00Z',
      status: 'CASCADE_RUN_STATUS_RUNNING', // Should demote to IDLE via terminal PLANNER_RESPONSE DONE
      workspace_uris: '["file:///Users/dev/BetaService"]',
      step_count: 15,
    },
    {
      conversation_id: 'conv-parked-0003',
      title: 'QA Swarm Worker',
      preview: 'Waiting for board notifications',
      last_modified_time: '2026-12-18T13:50:00Z',
      status: 'CASCADE_RUN_STATUS_RUNNING', // Should demote to IDLE via parked swarm members.json
      workspace_uris: '["file:///Users/dev/BetaService"]',
      step_count: 9,
    },
    // Other workspace: AlphaWeb (Windows URI)
    {
      conversation_id: 'conv-web-0004',
      title: 'Web Frontend Portal',
      preview: 'Updating landing page animations',
      last_modified_time: '2026-12-18T13:40:00Z',
      status: 'CASCADE_RUN_STATUS_IDLE',
      workspace_uris: '["file:///C:/Users/dev/AlphaWeb"]',
      step_count: 12,
    },
    // Killed conversation (must be filtered out)
    {
      conversation_id: 'conv-killed-9999',
      title: 'Deleted Experiment',
      last_modified_time: '2026-12-18T13:59:59Z',
      status: 'CASCADE_RUN_STATUS_RUNNING',
      workspace_uris: '["file:///Users/dev/BetaService"]',
      killed: 1,
    },
  ];

  // Add 14 child subagents under conv-backend-0001 to verify 12-subagent cap + sorting
  for (let i = 1; i <= 14; i++) {
    const sec = String(i).padStart(2, '0');
    rows.push({
      conversation_id: `sub-backend-${String(i).padStart(4, '0')}`,
      title: `Subtask ${i}`,
      agent_name: `worker-${i}`,
      preview: `Executing batch task #${i}`,
      last_modified_time: `2026-12-18T13:58:${sec}Z`,
      status: i === 14 ? 'CASCADE_RUN_STATUS_RUNNING' : 'CASCADE_RUN_STATUS_IDLE',
      parent_conversation_id: 'conv-backend-0001',
      step_count: i * 2,
    });
  }

  await createSqliteDb(dbPath, rows);

  // 1) Active streaming transcript for conv-backend-0001 (has tool_calls, mtime = 2s ago)
  const backendTranscript = writeTranscript(
    brainDir,
    'conv-backend-0001',
    [
      {
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-3-pro',
        input_tokens: 1200,
        output_tokens: 300,
        cache_read_tokens: 500,
        tool_calls: [{ name: 'run_command' }],
      },
    ],
    twoSecAgo
  );

  // 2) Terminal finished transcript for conv-plugin-0002 (DONE, no tool_calls, mtime = 2m ago)
  const pluginTranscript = writeTranscript(
    brainDir,
    'conv-plugin-0002',
    [
      {
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'claude-sonnet',
        input_tokens: 2000,
        output_tokens: 450,
        cache_read_tokens: 1000,
        content: 'All checks passed.',
      },
    ],
    twoMinAgo
  );

  // 3) Parked swarm member for conv-parked-0003 (older mtime + wake_mode=mentions)
  writeTranscript(
    brainDir,
    'conv-parked-0003',
    [{ step_index: 1, type: 'GENERIC', status: 'DONE', content: 'Parked.' }],
    twoMinAgo
  );
  writeSwarmMembers(brainDir, 'conv-parked-0003', {
    qa: { conversation_id: 'conv-parked-0003', wake_mode: 'mentions', killed: false },
  });

  // 4) Transcript for newest subagent sub-backend-0014
  const sub14Transcript = writeTranscript(
    brainDir,
    'sub-backend-0014',
    [
      {
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-3-flash',
        input_tokens: 600,
        output_tokens: 150,
        cache_read_tokens: 200,
        tool_calls: [{ name: 'edit_file' }],
      },
    ],
    twoSecAgo
  );

  try {
    // Test BOTH sql.js AND node:sqlite (if available in current Node runtime)
    const drivers: Array<'sql.js' | 'node:sqlite' | 'auto'> = ['sql.js', 'auto'];
    let hasNodeSqlite = false;
    try {
      const modName = 'node:sqlite';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const m = require(modName) as { DatabaseSync?: unknown };
      if (typeof m?.DatabaseSync === 'function') {
        hasNodeSqlite = true;
        drivers.push('node:sqlite');
      }
    } catch {
      // Older Node
    }

    const snapshots = [];
    for (const driver of drivers) {
      clearCollectorCaches();
      const snap = await collectOfficeSnapshot({
        dbPath,
        brainDir,
        activeWorkspaceNames: ['BetaService'],
        now,
        sqliteDriver: driver,
      });
      snapshots.push({ driver, snap });

      assert.equal(snap.connection.connected, true);
      assert.equal(snap.connection.source, 'local_sqlite');
      assert.equal(snap.pluginVersion, EXTENSION_VERSION);
      assert.equal(snap.projectId, 'BetaService');
      assert.equal(snap.departments.length, 4); // 3 in BetaService + 1 in AlphaWeb (killed excluded)

      // Primary workspace check
      assert.equal(snap.workspaces?.[0]?.id, 'BetaService');
      assert.equal(snap.workspaces?.[0]?.isPrimary, true);
      assert.equal(snap.workspaces?.[0]?.count, 3);

      // Reconciled run states
      const backend = snap.departments.find((d) => d.conversationId === 'conv-backend-0001');
      const plugin = snap.departments.find((d) => d.conversationId === 'conv-plugin-0002');
      const parked = snap.departments.find((d) => d.conversationId === 'conv-parked-0003');
      const web = snap.departments.find((d) => d.conversationId === 'conv-web-0004');
      assert.ok(backend && plugin && parked && web);

      assert.equal(backend.runState, 'RUNNING', `${driver}: active streaming should promote IDLE -> RUNNING`);
      assert.equal(plugin.runState, 'IDLE', `${driver}: terminal DONE should demote RUNNING -> IDLE`);
      assert.equal(parked.runState, 'IDLE', `${driver}: parked swarm member should demote RUNNING -> IDLE`);
      assert.equal(web.runState, 'IDLE');
      assert.equal(web.inWorkspace, false);

      // Real token telemetry (never fabricated)
      assert.deepEqual(backend.usage, {
        inputTokens: 1200,
        outputTokens: 300,
        cacheReadTokens: 500,
        totalTokens: 1500,
        turns: 1,
        model: 'gemini-3-pro',
      });
      assert.equal(backend.transcriptPath, backendTranscript);
      assert.equal(plugin.transcriptPath, pluginTranscript);
      assert.equal(web.usage, null);
      assert.equal(web.transcriptPath, null);

      // v2.5.0: active + current-batch never truncated; historical capped at 36 (all 14 returned here, newest/active first)
      assert.equal(backend.totalSubagents, 14);
      assert.equal(backend.subagents.length, 14);
      assert.equal(backend.model, 'gemini-3-pro');
      assert.equal(backend.subagents[0].id, 'sub-backend-0014');
      assert.equal(backend.subagents[0].label, 'worker-14');
      assert.equal(backend.subagents[0].isCurrentBatch, true);
      assert.equal(backend.subagents[0].usage?.totalTokens, 750);
      assert.equal(backend.subagents[0].transcriptPath, sub14Transcript);
      assert.equal(backend.subagents[1].usage, null);
      // Subagent without its own transcript inherits parent department's model
      assert.equal(backend.subagents[1].model, 'gemini-3-pro');
      assert.equal(backend.subagents[1].transcriptPath, null);

      // Org KPIs
      assert.equal(snap.kpis.totalDepartments, 4);
      assert.equal(snap.kpis.runningDepartments, 1);
      assert.equal(snap.kpis.idleDepartments, 3);
      assert.equal(snap.kpis.totalSubagents, 14);
      assert.equal(snap.kpis.activeSubagents, 1);
      assert.equal(snap.kpis.totalInputTokens, 3200);
      assert.equal(snap.kpis.totalOutputTokens, 750);
      assert.equal(snap.kpis.totalCacheReadTokens, 1500);
    }

    // Verify sql.js and node:sqlite produce identical department telemetry
    if (hasNodeSqlite) {
      const sqlJsSnap = snapshots.find((s) => s.driver === 'sql.js')!.snap;
      const nodeSnap = snapshots.find((s) => s.driver === 'node:sqlite')!.snap;
      assert.deepEqual(sqlJsSnap.departments, nodeSnap.departments);
      assert.deepEqual(sqlJsSnap.kpis, nodeSnap.kpis);
      assert.deepEqual(sqlJsSnap.workspaces, nodeSnap.workspaces);
    }

    // Verify usage cache invalidation when transcript grows
    const beforeUsage = readTranscriptUsage('conv-backend-0001', brainDir);
    assert.equal(beforeUsage?.totalTokens, 1500);
    fs.appendFileSync(
      backendTranscript,
      JSON.stringify({
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        model: 'gemini-3-pro',
        input_tokens: 800,
        output_tokens: 200,
        cache_read_tokens: 100,
      }) + '\n'
    );
    const future = new Date(now.getTime() + 5_000);
    fs.utimesSync(backendTranscript, future, future);
    const afterUsage = readTranscriptUsage('conv-backend-0001', brainDir);
    assert.equal(afterUsage?.totalTokens, 2500);
    assert.equal(afterUsage?.turns, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Display caps (16 primary + 12 other) and automatic largest-workspace primary selection', async () => {
  clearCollectorCaches();
  const tmp = createTempDir();
  const dbPath = path.join(tmp, 'caps.db');
  const rows: Parameters<typeof createSqliteDb>[1] = [];

  for (let i = 1; i <= 18; i++) {
    rows.push({
      conversation_id: `prim-${String(i).padStart(4, '0')}`,
      title: `Primary Task ${i}`,
      last_modified_time: `2026-12-18T12:${String(i).padStart(2, '0')}:00Z`,
      status: 'CASCADE_RUN_STATUS_IDLE',
      workspace_uris: '["file:///home/user/BigRepo"]',
    });
  }
  for (let i = 1; i <= 15; i++) {
    rows.push({
      conversation_id: `ext-${String(i).padStart(4, '0')}`,
      title: `Side Task ${i}`,
      last_modified_time: `2026-12-18T11:${String(i).padStart(2, '0')}:00Z`,
      status: 'CASCADE_RUN_STATUS_IDLE',
      workspace_uris: '["file:///home/user/SmallRepo"]',
    });
  }

  await createSqliteDb(dbPath, rows);
  try {
    const snap = await collectOfficeSnapshot({
      dbPath,
      brainDir: path.join(tmp, 'brain'),
    });
    assert.equal(snap.projectId, 'BigRepo');
    assert.equal(snap.workspaces?.[0]?.id, 'BigRepo');
    assert.equal(snap.workspaces?.[0]?.isPrimary, true);
    const primDepts = snap.departments.filter((d) => d.inWorkspace);
    const otherDepts = snap.departments.filter((d) => !d.inWorkspace);
    assert.equal(primDepts.length, 16);
    assert.equal(otherDepts.length, 12);
    assert.equal(snap.departments.length, 28);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Zero hardcoded personal conversation IDs, project IDs, or personal file paths', () => {
  const extRoot = path.resolve(__dirname, '..');
  const filesToAudit = [
    path.join(extRoot, 'package.json'),
    path.join(extRoot, 'src', 'collector.ts'),
    path.join(extRoot, 'src', 'jump.ts'),
    path.join(extRoot, 'src', 'extension.ts'),
    path.join(extRoot, 'src', 'types.ts'),
  ];

  const forbiddenPatterns = [
    /28b946e3-0e54-430a-870d-d0ced3b6240c/i,
    /47358ded-72cd-475c-a393-992aaa87d1f9/i,
    /b70398a6-265d-4a19-9746-384722bf4441/i,
    /\/home\/zhuelly/i,
    /\/media\/zhuelly/i,
  ];

  for (const file of filesToAudit) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(
        pat.test(content),
        false,
        `Found forbidden personal identifier ${pat} in ${path.basename(file)}`
      );
    }
  }
});

test('30-day telemetry history retention & range counts (5H / 1D / 1W / 1M)', async () => {
  clearCollectorCaches();
  const tmp = createTempDir();
  const dbPath = path.join(tmp, 'conversation_summaries.db');
  const brainDir = path.join(tmp, 'brain');
  fs.mkdirSync(brainDir, { recursive: true });

  const now = new Date('2026-12-25T12:00:00.000Z');
  const agoH = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

  await createSqliteDb(dbPath, [
    {
      conversation_id: 'dept-hist-0001',
      title: 'Telemetry Dept',
      last_modified_time: agoH(1),
      status: 'CASCADE_RUN_STATUS_IDLE',
      workspace_uris: '["file:///workspace/Alpha"]',
    },
    {
      conversation_id: 'sub-2h',
      title: 'Sub 2H',
      parent_conversation_id: 'dept-hist-0001',
      last_modified_time: agoH(2),
      status: 'CASCADE_RUN_STATUS_IDLE',
    },
    {
      conversation_id: 'sub-12h',
      title: 'Sub 12H',
      parent_conversation_id: 'dept-hist-0001',
      last_modified_time: agoH(12),
      status: 'CASCADE_RUN_STATUS_IDLE',
    },
    {
      conversation_id: 'sub-4d',
      title: 'Sub 4D',
      parent_conversation_id: 'dept-hist-0001',
      last_modified_time: agoH(96),
      status: 'CASCADE_RUN_STATUS_IDLE',
    },
    {
      conversation_id: 'sub-20d',
      title: 'Sub 20D',
      parent_conversation_id: 'dept-hist-0001',
      last_modified_time: agoH(20 * 24),
      status: 'CASCADE_RUN_STATUS_IDLE',
    },
    {
      conversation_id: 'sub-40d',
      title: 'Sub 40D (outside 30d)',
      parent_conversation_id: 'dept-hist-0001',
      last_modified_time: agoH(40 * 24),
      status: 'CASCADE_RUN_STATUS_IDLE',
    },
  ]);

  try {
    const snap = await collectOfficeSnapshot({ dbPath, brainDir, now });
    assert.equal(snap.departments.length, 1);
    const d = snap.departments[0];
    assert.equal(d.recent5hSubagents, 1);
    assert.equal(d.recent24hSubagents, 2);
    assert.equal(d.recent7dSubagents, 3);
    assert.equal(d.recent30dSubagents, 4);
    assert.ok(Array.isArray(d.activityHistory));
    // Dept itself (1h) + 4 subagents within 30d = 5 history points (40d excluded)
    assert.equal(d.activityHistory!.length, 5);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
