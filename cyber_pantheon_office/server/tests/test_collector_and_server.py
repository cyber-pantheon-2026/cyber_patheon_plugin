"""Unit tests for Cyber Pantheon Office v2 collector and MCP App server."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone

import httpx
import pytest

from office_plugin import collector as collector_mod
from office_plugin.collector import (
    PLUGIN_VERSION,
    _PROBE_CACHE,
    _SWARM_PARKED_CACHE,
    _infer_dept_metadata,
    _is_swarm_member_parked,
    _probe_transcript_activity,
    collect_office_snapshot,
    read_transcript_usage,
)
from office_plugin.server import (
    APP_ONLY_META,
    APP_URI,
    PANE_META,
    STATE_URI,
    mcp,
    office_state_json,
    open_office,
    refresh_office_state,
)


def _mock_transport(top_convs: list[dict], children_map: dict[str, list[dict]]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/product.v1.ConversationService/ListConversations")
        body = json.loads(request.content.decode("utf-8"))
        parent_id = body.get("parentConversationId")
        if parent_id:
            return httpx.Response(200, json={"conversations": children_map.get(parent_id, [])})
        return httpx.Response(200, json={"conversations": top_convs})

    return httpx.MockTransport(handler)


def test_collector_maps_8_departments_subagents_and_filters(tmp_path) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    top = [
        {
            "id": "dept-orch-1111",
            "annotations": {"title": "Orchestrator"},
            "metadata": {"projectId": "proj-1"},
            "state": {"runState": "RUN_STATE_RUNNING", "updateTime": now_iso, "summary": "Coordinating"},
        },
        {
            "id": "dept-video-2222",
            "annotations": {"title": "Video Dev"},
            "metadata": {"projectId": "proj-1"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "MV ready"},
        },
        {
            "id": "47358ded-72cd-475c-a393-992aaa87d1f9",
            "annotations": {"title": "Plugin Dev"},
            "metadata": {"projectId": "proj-1"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "Office v2.2"},
        },
        {
            "id": "ext-other-9999",
            "annotations": {"title": "Pet Plugin Dev"},
            "metadata": {"projectId": "other-proj"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "Pet"},
        },
    ]
    children = {
        "dept-orch-1111": [
            {
                "id": "sub-a1111111",
                "annotations": {"title": "chat-ops"},
                "state": {"runState": "RUN_STATE_RUNNING", "updateTime": now_iso},
            },
            {
                "id": "sub-b2222222",
                "annotations": {},
                "state": {"runState": "RUN_STATE_IDLE", "updateTime": "2026-01-01T00:00:00Z"},
            },
        ],
        "dept-video-2222": [
            {
                "id": "sub-c3333333",
                "annotations": {"title": "flow-worker"},
                "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso},
            }
        ],
    }

    with httpx.Client(transport=_mock_transport(top, children)) as client:
        snap = collect_office_snapshot(
            project_id="proj-1",
            ls_address="localhost:9999",
            csrf_token="test-token",
            http_client=client,
            brain_dir=tmp_path,
        )

    assert snap["connection"]["connected"] is True
    assert snap["pluginVersion"] == PLUGIN_VERSION
    assert PLUGIN_VERSION == "2.5.0"
    # 8 canonical + 1 external workspace conversation
    assert snap["kpis"]["totalDepartments"] == 9
    assert snap["kpis"]["runningDepartments"] == 1
    assert snap["kpis"]["activeSubagents"] == 1
    assert snap["kpis"]["totalSubagents"] == 3
    assert snap["kpis"]["recent24hSubagents"] == 2

    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["orchestrator"]["inWorkspace"] is True
    assert by_key["orchestrator"]["runState"] == "RUNNING"
    assert by_key["game-artist"]["zhName"] == "遊戲美術部"
    assert by_key["plugin-dev"]["zhName"] == "插件研發部"
    assert by_key["plugin-dev"]["conversationId"] == "47358ded-72cd-475c-a393-992aaa87d1f9"
    assert by_key["plugin-dev"]["isCanonical"] is True
    assert by_key["web-dev"]["runState"] == "OFFLINE"
    assert by_key["web-dev"]["transcriptPath"] is None
    ext_depts = [d for d in snap["departments"] if not d["inWorkspace"]]
    assert len(ext_depts) == 1
    assert ext_depts[0]["name"] == "Pet Plugin Dev"
    assert ext_depts[0]["zhName"] == "Plugin Workshop"
    assert ext_depts[0]["zone"] == "Plugin Workshop"
    assert ext_depts[0]["role"] == "Pet"
    assert ext_depts[0]["transcriptPath"] is None


def test_collector_graceful_offline_fallback(tmp_path) -> None:
    def fail_handler(_: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused")

    missing_db = tmp_path / "does_not_exist.db"
    with httpx.Client(transport=httpx.MockTransport(fail_handler)) as client:
        snap = collect_office_snapshot(
            ls_address="localhost:1",
            csrf_token="",
            http_client=client,
            summaries_db_path=missing_db,
            brain_dir=tmp_path,
        )

    assert snap["connection"]["connected"] is False
    assert snap["pluginVersion"] == PLUGIN_VERSION
    assert snap["kpis"]["totalDepartments"] == 8
    assert snap["kpis"]["offlineDepartments"] == 8
    assert snap["kpis"]["runningDepartments"] == 0
    assert all(d["transcriptPath"] is None for d in snap["departments"])


def test_real_transcript_token_telemetry_and_no_fabrication(tmp_path) -> None:
    cid_with = "cid-tokens-1"
    log_dir = tmp_path / cid_with / ".system_generated" / "logs"
    log_dir.mkdir(parents=True)
    (log_dir / "transcript.jsonl").write_text(
        "\n".join(
            [
                json.dumps({"step_index": 1, "input_tokens": 1000, "output_tokens": 250, "cache_read_tokens": 5000, "model": "gemini-4-neon-high"}),
                json.dumps({"step_index": 2, "source": "USER", "content": "hi"}),
                json.dumps({"step_index": 3, "input_tokens": 2000, "output_tokens": 500, "cache_read_tokens": 10000, "model": "gemini-4-neon-high"}),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    usage = read_transcript_usage(cid_with, brain_dir=tmp_path)
    assert usage is not None
    assert usage["inputTokens"] == 3000
    assert usage["outputTokens"] == 750
    assert usage["cacheReadTokens"] == 15000
    assert usage["totalTokens"] == 3750
    assert usage["turns"] == 2
    assert usage["model"] == "gemini-4-neon-high"

    # Missing transcript must return None (never fabricated!)
    assert read_transcript_usage("cid-missing", brain_dir=tmp_path) is None


def test_collector_local_sqlite_with_tokens_and_step_count(tmp_path) -> None:
    db_path = tmp_path / "conversation_summaries.db"
    con = sqlite3.connect(db_path)
    con.execute(
        """
        CREATE TABLE conversation_summaries (
            conversation_id text PRIMARY KEY,
            title text NOT NULL DEFAULT '',
            preview text NOT NULL DEFAULT '',
            last_modified_time datetime NOT NULL,
            status text NOT NULL DEFAULT '',
            project_id text NOT NULL DEFAULT '',
            agent_name text NOT NULL DEFAULT '',
            parent_conversation_id text NOT NULL DEFAULT '',
            not_fully_idle numeric NOT NULL DEFAULT 0,
            killed numeric NOT NULL DEFAULT 0,
            step_count integer NOT NULL DEFAULT 0
        )
        """
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    con.executemany(
        "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            ("d-orch", "Orchestrator", "Swarm lead", now_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 0, 0, 180),
            ("d-tech", "Tech Support", "Hotfix", now_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "", "", 1, 0, 350),
            ("b70398a6-265d-4a19-9746-384722bf4441", "Game Artist", "Sprites", now_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 0, 0, 42),
            ("sub-1", "", "worker task", now_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "chat-ops", "d-orch", 1, 0, 12),
            ("sub-2", "", "old task", "2026-01-01 00:00:00+00:00", "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "d-orch", 0, 0, 5),
        ],
    )
    con.commit()
    con.close()

    # Add real transcript for d-tech only
    log_dir = tmp_path / "d-tech" / ".system_generated" / "logs"
    log_dir.mkdir(parents=True)
    (log_dir / "transcript.jsonl").write_text(
        json.dumps({"input_tokens": 5000, "output_tokens": 400, "cache_read_tokens": 20000, "model": "gemini-4-neon-high"}) + "\n",
        encoding="utf-8",
    )

    snap = collect_office_snapshot(
        project_id="proj-1",
        ls_address="",
        csrf_token="",
        summaries_db_path=db_path,
        brain_dir=tmp_path,
    )
    assert snap["connection"]["connected"] is True
    assert snap["pluginVersion"] == PLUGIN_VERSION
    assert PLUGIN_VERSION == "2.5.0"
    assert snap["connection"]["source"] == "local_sqlite"
    assert snap["kpis"]["totalDepartments"] == 8
    assert snap["kpis"]["totalInputTokens"] == 5000
    assert snap["kpis"]["totalOutputTokens"] == 400
    assert snap["kpis"]["totalCacheReadTokens"] == 20000

    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["tech-support"]["stepCount"] == 350
    assert by_key["tech-support"]["usage"]["totalTokens"] == 5400
    assert by_key["tech-support"]["transcriptPath"] == str(log_dir / "transcript.jsonl")
    assert by_key["orchestrator"]["usage"] is None
    assert by_key["orchestrator"]["transcriptPath"] is None
    assert by_key["web-dev"]["transcriptPath"] is None
    assert by_key["game-artist"]["conversationId"] == "b70398a6-265d-4a19-9746-384722bf4441"


def test_mcp_app_metadata_and_entrypoints() -> None:
    assert APP_URI.startswith("ui://")
    assert PANE_META["ui"]["resourceUri"] == APP_URI
    entrypoints = PANE_META["com.google.antigravity/ui"]["entrypoints"]
    types = {e["type"] for e in entrypoints}
    assert types == {"aux_pane", "global"}
    assert APP_ONLY_META["ui"]["visibility"] == ["app"]

    tool_names = set(mcp._tool_manager._tools.keys())
    assert "open_office" in tool_names
    assert "refresh_office_state" in tool_names

    res = mcp._resource_manager._resources.get(APP_URI)
    assert res is not None
    assert res.mime_type == "text/html;profile=mcp-app"

    state_res = mcp._resource_manager._resources.get(STATE_URI)
    assert state_res is not None
    assert STATE_URI == "ui://cyber-pantheon-office/state.json"
    assert state_res.mime_type == "application/json"


def test_tools_return_structured_content_and_json_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_snap = {
        "generatedAt": "2026-12-18T00:00:00+00:00",
        "pluginVersion": "2.5.0",
        "projectId": "proj-1",
        "connection": {"connected": True, "source": "local_sqlite", "lsAddress": "local:db", "error": None},
        "kpis": {
            "totalDepartments": 7,
            "runningDepartments": 1,
            "idleDepartments": 6,
            "offlineDepartments": 0,
            "onlineDepartments": 7,
            "activeSubagents": 2,
            "totalSubagents": 10,
            "recent24hSubagents": 4,
            "totalInputTokens": 1000,
            "totalOutputTokens": 200,
            "totalCacheReadTokens": 5000,
        },
        "statusBreakdown": {"RUNNING": 1, "IDLE": 6, "CANCELLING": 0, "OFFLINE": 0},
        "departments": [],
        "subagentDistribution": [],
        "activityTimeline": [],
    }
    monkeypatch.setattr("office_plugin.server.collect_office_snapshot", lambda project_id=None: fake_snap)

    r1 = open_office()
    assert r1.structured_content == fake_snap
    assert "1/7 departments running" in r1.content[0].text

    r2 = refresh_office_state()
    assert r2.structured_content == fake_snap
    assert json.loads(r2.content[0].text) == fake_snap

    raw_state = office_state_json()
    assert json.loads(raw_state) == fake_snap


def test_live_activity_probe_and_workspace_uris(tmp_path: Path) -> None:
    import os
    import time

    db_path = tmp_path / "summaries.db"
    con = sqlite3.connect(db_path)
    con.execute(
        """
        CREATE TABLE conversation_summaries (
            conversation_id text PRIMARY KEY,
            title text NOT NULL DEFAULT '',
            preview text NOT NULL DEFAULT '',
            last_modified_time datetime NOT NULL,
            status text NOT NULL DEFAULT '',
            project_id text NOT NULL DEFAULT '',
            agent_name text NOT NULL DEFAULT '',
            parent_conversation_id text NOT NULL DEFAULT '',
            not_fully_idle numeric NOT NULL DEFAULT 0,
            killed numeric NOT NULL DEFAULT 0,
            step_count integer NOT NULL DEFAULT 0,
            workspace_uris text NOT NULL DEFAULT ''
        )
        """
    )
    old_iso = "2026-01-01 00:00:00+00:00"
    con.executemany(
        "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            # Sticky not_fully_idle=1 on an IDLE conversation with old transcript -> MUST stay IDLE (not sticky RUNNING!)
            ("d-orch", "Orchestrator", "Unread dot idle", old_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 1, 0, 10, '["file:///dev/VideoIdea"]'),
            # Top-level with SQLite IDLE & not_fully_idle=0, but transcript.jsonl written just now -> must promote to RUNNING
            ("d-video", "Video Dev", "Streaming", old_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 0, 0, 20, '["file:///dev/VideoIdea"]'),
            # Top-level with stale transcript -> stays IDLE
            ("d-web", "Web Dev", "Quiet", old_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 0, 0, 5, '["file:///dev/VideoIdea"]'),
            # Top-level with explicit SQLite RUNNING -> RUNNING
            ("d-tech", "Tech Support", "Executing", old_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "", "", 1, 0, 15, '["file:///dev/VideoIdea"]'),
            # External workspace conversation -> appears in workspaces list
            ("ext-pet", "Plugin Dev", "Pet work", old_iso, "CASCADE_RUN_STATUS_IDLE", "proj-other", "", "", 0, 0, 30, '["file:///dev/desktop_pet"]'),
        ],
    )
    con.commit()
    con.close()

    # Stale transcript for d-orch (60s ago, even with not_fully_idle=1 -> must stay IDLE)
    orch_dir = tmp_path / "d-orch" / ".system_generated" / "logs"
    orch_dir.mkdir(parents=True)
    orch_file = orch_dir / "transcript.jsonl"
    orch_file.write_text('{"input_tokens": 100, "output_tokens": 50}\n', encoding="utf-8")
    old_t = time.time() - 60.0
    os.utime(orch_file, (old_t, old_t))

    # Fresh transcript for d-video (now)
    fresh_dir = tmp_path / "d-video" / ".system_generated" / "logs"
    fresh_dir.mkdir(parents=True)
    (fresh_dir / "transcript.jsonl").write_text('{"input_tokens": 100, "output_tokens": 50}\n', encoding="utf-8")

    # Stale transcript for d-web (60s ago)
    stale_dir = tmp_path / "d-web" / ".system_generated" / "logs"
    stale_dir.mkdir(parents=True)
    stale_file = stale_dir / "transcript.jsonl"
    stale_file.write_text('{"input_tokens": 100, "output_tokens": 50}\n', encoding="utf-8")
    os.utime(stale_file, (old_t, old_t))

    snap = collect_office_snapshot(
        project_id="proj-1",
        ls_address="",
        csrf_token="",
        summaries_db_path=db_path,
        brain_dir=tmp_path,
    )
    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["orchestrator"]["runState"] == "IDLE"
    assert by_key["video-dev"]["runState"] == "RUNNING"
    assert by_key["tech-support"]["runState"] == "RUNNING"
    assert by_key["web-dev"]["runState"] == "IDLE"
    assert by_key["ext-ext-pet"]["workspaceName"] == "desktop_pet"

    ws_names = [w["name"] for w in snap["workspaces"]]
    assert "VideoIdea" in ws_names
    assert "desktop_pet" in ws_names
    assert ws_names[0] == "VideoIdea"


def test_finished_turn_and_dormant_swarm_reconcile_to_idle(tmp_path) -> None:
    """Verify Orchestrator / finished turns drop cleanly to IDLE (ACTIVE 0) even with fresh tail or stale DB."""
    import os
    import time

    db_path = tmp_path / "summaries_idle.db"
    con = sqlite3.connect(db_path)
    con.execute(
        """
        CREATE TABLE conversation_summaries (
            conversation_id text PRIMARY KEY,
            title text NOT NULL DEFAULT '',
            preview text NOT NULL DEFAULT '',
            last_modified_time datetime NOT NULL,
            status text NOT NULL DEFAULT '',
            project_id text NOT NULL DEFAULT '',
            agent_name text NOT NULL DEFAULT '',
            parent_conversation_id text NOT NULL DEFAULT '',
            not_fully_idle numeric NOT NULL DEFAULT 0,
            killed numeric NOT NULL DEFAULT 0,
            step_count integer NOT NULL DEFAULT 0,
            workspace_uris text NOT NULL DEFAULT ''
        )
        """
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    stale_iso = "2026-12-18 12:00:00+00:00"
    con.executemany(
        "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            # Case 1: Just finished turn 0.1s ago (DB=IDLE, transcript ends with terminal PLANNER_RESPONSE DONE)
            # -> MUST stay IDLE (never falsely promoted to RUNNING!)
            ("d-orch", "Orchestrator", "Turn ended", now_iso, "CASCADE_RUN_STATUS_IDLE", "proj-1", "", "", 0, 0, 335, '["file:///dev/VideoIdea"]'),
            # Case 2: Stale DB RUNNING even though transcript already wrote terminal PLANNER_RESPONSE DONE
            # -> MUST demote to IDLE!
            ("d-video", "Video Dev", "Stale running", stale_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "", "", 1, 0, 50, '["file:///dev/VideoIdea"]'),
            # Case 3: Dormant swarm coordinator/worker with stale DB RUNNING & parked wake_mode='mentions'
            # -> MUST demote to IDLE!
            ("d-web", "Web Dev", "Dormant swarm", stale_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "", "", 1, 0, 40, '["file:///dev/VideoIdea"]'),
            # Case 4: Genuinely active turn (DB=RUNNING, last transcript line has tool_calls=True)
            # -> MUST remain RUNNING!
            ("47358ded-72cd-475c-a393-992aaa87d1f9", "Plugin Dev", "Working hard", now_iso, "CASCADE_RUN_STATUS_RUNNING", "proj-1", "", "", 1, 0, 20, '["file:///dev/VideoIdea"]'),
        ],
    )
    con.commit()
    con.close()

    # Case 1 transcript: fresh mtime (now!), terminal PLANNER_RESPONSE DONE without tool_calls
    orch_logs = tmp_path / "d-orch" / ".system_generated" / "logs"
    orch_logs.mkdir(parents=True)
    (orch_logs / "transcript.jsonl").write_text(
        json.dumps({"step_index": 335, "type": "PLANNER_RESPONSE", "status": "DONE", "content": "Done!"}) + "\n",
        encoding="utf-8",
    )

    # Case 2 transcript: terminal PLANNER_RESPONSE DONE without tool_calls (older than now, >= stale_iso)
    vid_logs = tmp_path / "d-video" / ".system_generated" / "logs"
    vid_logs.mkdir(parents=True)
    vid_file = vid_logs / "transcript.jsonl"
    vid_file.write_text(
        json.dumps({"step_index": 50, "type": "PLANNER_RESPONSE", "status": "DONE", "content": "All set."}) + "\n",
        encoding="utf-8",
    )

    # Case 3: dormant swarm members.json with wake_mode="mentions" and stale transcript (>10s old)
    web_logs = tmp_path / "d-web" / ".system_generated" / "logs"
    web_logs.mkdir(parents=True)
    web_file = web_logs / "transcript.jsonl"
    web_file.write_text(
        json.dumps({"step_index": 40, "type": "GENERIC", "status": "DONE", "content": "swarm_wait"}) + "\n",
        encoding="utf-8",
    )
    old_t = time.time() - 120.0
    os.utime(web_file, (old_t, old_t))
    web_swarm = tmp_path / "d-web" / ".system_generated" / "swarm"
    web_swarm.mkdir(parents=True)
    (web_swarm / "members.json").write_text(
        json.dumps({"members": {"coordinator": {"conversation_id": "d-web", "wake_mode": "mentions", "killed": False}}}),
        encoding="utf-8",
    )

    # Case 4: genuinely active turn calling tools
    plug_logs = tmp_path / "47358ded-72cd-475c-a393-992aaa87d1f9" / ".system_generated" / "logs"
    plug_logs.mkdir(parents=True)
    (plug_logs / "transcript.jsonl").write_text(
        json.dumps({"step_index": 20, "type": "PLANNER_RESPONSE", "status": "DONE", "tool_calls": [{"name": "run_command"}]}) + "\n",
        encoding="utf-8",
    )

    snap = collect_office_snapshot(
        project_id="proj-1",
        ls_address="",
        csrf_token="",
        summaries_db_path=db_path,
        brain_dir=tmp_path,
    )
    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["orchestrator"]["runState"] == "IDLE"
    assert by_key["video-dev"]["runState"] == "IDLE"
    assert by_key["web-dev"]["runState"] == "IDLE"
    assert by_key["plugin-dev"]["runState"] == "RUNNING"
    assert snap["kpis"]["runningDepartments"] == 1


def test_subagent_summary_usage_and_top12_telemetry_cap(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Attach real summary + usage only on top 12 subagents sorted by updateTime desc; never fabricate."""
    top = [
        {
            "id": "dept-orch-subtest",
            "annotations": {"title": "Orchestrator"},
            "metadata": {"projectId": "proj-1"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": "2026-12-18T12:00:00Z", "summary": "Lead"},
        }
    ]
    # 15 subagents: newest 12 (idx 3..14) are returned; oldest 3 (idx 0..2) must NOT trigger transcript reads
    subagents = []
    for i in range(15):
        cid = f"sub-worker-{i:02d}"
        subagents.append(
            {
                "id": cid,
                "annotations": {"title": f"worker-{i:02d}"},
                "state": {
                    "runState": "RUN_STATE_IDLE",
                    "updateTime": f"2026-12-18T12:{i:02d}:00Z",
                    "summary": f"  Task summary #{i:02d} " + ("x" * 260),
                },
            }
        )

    # Create real transcript ONLY for worker-14 (newest, in top 12) and worker-00 (oldest, outside top 12)
    # Set file mtimes to match their chronological order so _reconcile_run_state keeps worker-00 oldest.
    import os

    for cid, inp, out, cache, mtime_iso in (
        ("sub-worker-14", 1200, 300, 4000, "2026-12-18T12:14:00+00:00"),
        ("sub-worker-00", 9999, 999, 9999, "2026-12-18T12:00:00+00:00"),
    ):
        log_dir = tmp_path / cid / ".system_generated" / "logs"
        log_dir.mkdir(parents=True)
        tf = log_dir / "transcript.jsonl"
        tf.write_text(
            json.dumps(
                {
                    "type": "PLANNER_RESPONSE",
                    "status": "DONE",
                    "input_tokens": inp,
                    "output_tokens": out,
                    "cache_read_tokens": cache,
                    "model": "gemini-4-neon-high",
                }
            )
            + "\n",
            encoding="utf-8",
        )
        ts = datetime.fromisoformat(mtime_iso).timestamp()
        os.utime(tf, (ts, ts))

    read_ids: list[str] = []
    orig_read_usage = collector_mod.read_transcript_usage

    def spy_read_usage(conversation_id, brain_dir=None):
        if conversation_id:
            read_ids.append(conversation_id)
        return orig_read_usage(conversation_id, brain_dir=brain_dir)

    monkeypatch.setattr(collector_mod, "read_transcript_usage", spy_read_usage)

    with httpx.Client(transport=_mock_transport(top, {"dept-orch-subtest": subagents})) as client:
        snap = collect_office_snapshot(
            project_id="proj-1",
            ls_address="localhost:9999",
            csrf_token="test-token",
            http_client=client,
            brain_dir=tmp_path,
        )

    by_key = {d["key"]: d for d in snap["departments"]}
    orch = by_key["orchestrator"]
    assert orch["totalSubagents"] == 15
    # v2.5.0 returns up to 36 historical subagents (for collapsible UI history) while capping transcript usage reads to top 12
    assert len(orch["subagents"]) == 15
    assert orch["subagents"][0]["id"] == "sub-worker-14"
    assert orch["subagents"][-1]["id"] == "sub-worker-00"

    # Top subagent has real usage + model + truncated 240-char summary + real transcriptPath
    first = orch["subagents"][0]
    assert first["model"] == "gemini-4-neon-high"
    assert len(first["summary"]) == 240
    assert first["summary"].startswith("Task summary #14")
    assert first["transcriptPath"] == str(
        tmp_path / "sub-worker-14" / ".system_generated" / "logs" / "transcript.jsonl"
    )
    assert first["usage"] == {
        "inputTokens": 1200,
        "outputTokens": 300,
        "cacheReadTokens": 4000,
        "totalTokens": 1500,
        "turns": 1,
        "model": "gemini-4-neon-high",
    }

    # Subagent without transcript has usage=None and transcriptPath=None (never fabricated)
    second = orch["subagents"][1]
    assert second["id"] == "sub-worker-13"
    assert second["usage"] is None
    assert second["transcriptPath"] is None
    assert second["summary"].startswith("Task summary #13")
    assert orch["transcriptPath"] is None

    # Hidden subagents outside top 12 were never parsed for token usage
    assert "sub-worker-00" not in read_ids
    assert "sub-worker-01" not in read_ids
    assert "sub-worker-02" not in read_ids
    assert "sub-worker-14" in read_ids


def test_probe_cache_and_swarm_parked_cache(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify _PROBE_CACHE avoids re-reading unchanged transcripts and invalidates on updates."""
    cid = "cid-cache-probe-1"
    _PROBE_CACHE.pop(cid, None)

    log_dir = tmp_path / cid / ".system_generated" / "logs"
    log_dir.mkdir(parents=True)
    transcript = log_dir / "transcript.jsonl"
    transcript.write_text(
        json.dumps({"step_index": 1, "type": "PLANNER_RESPONSE", "status": "DONE", "content": "Finished"}) + "\n",
        encoding="utf-8",
    )

    read_calls = 0
    orig_read_last = collector_mod._read_last_transcript_entry

    def spy_read_last(path):
        nonlocal read_calls
        read_calls += 1
        return orig_read_last(path)

    monkeypatch.setattr(collector_mod, "_read_last_transcript_entry", spy_read_last)

    now = datetime.now(timezone.utc)
    # Cold call reads transcript once and populates _PROBE_CACHE
    streaming1, terminal1, _, _, _ = _probe_transcript_activity(cid, tmp_path, now)
    assert streaming1 is False
    assert terminal1 is True
    assert read_calls == 1
    assert cid in _PROBE_CACHE
    assert len(_PROBE_CACHE[cid]) == 5
    assert _PROBE_CACHE[cid][4] is True

    # Warm call hits _PROBE_CACHE -> zero extra file reads
    streaming2, terminal2, _, _, _ = _probe_transcript_activity(cid, tmp_path, now)
    assert streaming2 is False
    assert terminal2 is True
    assert read_calls == 1

    # Appending a new active tool-call line changes size/mtime -> invalidates cache and re-reads
    with transcript.open("a", encoding="utf-8") as f:
        f.write(
            json.dumps(
                {
                    "step_index": 2,
                    "type": "PLANNER_RESPONSE",
                    "status": "DONE",
                    "tool_calls": [{"name": "read_file"}],
                }
            )
            + "\n"
        )
    streaming3, terminal3, _, _, _ = _probe_transcript_activity(cid, tmp_path, datetime.now(timezone.utc))
    assert streaming3 is True
    assert terminal3 is False
    assert read_calls == 2
    assert _PROBE_CACHE[cid][4] is False

    # Test _SWARM_PARKED_CACHE caching & invalidation
    swarm_dir = tmp_path / cid / ".system_generated" / "swarm"
    swarm_dir.mkdir(parents=True)
    members_file = swarm_dir / "members.json"
    members_file.write_text(
        json.dumps({"members": {"worker": {"conversation_id": cid, "wake_mode": "mentions", "killed": False}}}),
        encoding="utf-8",
    )
    _SWARM_PARKED_CACHE.clear()
    json_loads_calls = 0
    orig_loads = collector_mod.json.loads

    def spy_loads(s, *args, **kwargs):
        nonlocal json_loads_calls
        json_loads_calls += 1
        return orig_loads(s, *args, **kwargs)

    monkeypatch.setattr(collector_mod.json, "loads", spy_loads)

    assert _is_swarm_member_parked(cid, tmp_path) is True
    assert json_loads_calls == 1
    # Warm hit: no re-parse
    assert _is_swarm_member_parked(cid, tmp_path) is True
    assert json_loads_calls == 1

    # Mutate members.json -> active (wake_mode="") -> cache invalidates and returns False
    members_file.write_text(
        json.dumps({"members": {"worker": {"conversation_id": cid, "wake_mode": "", "killed": False}}}),
        encoding="utf-8",
    )
    assert _is_swarm_member_parked(cid, tmp_path) is False
    assert json_loads_calls == 2


@pytest.mark.parametrize(
    ("title", "expected_zone"),
    [
        ("VSCode Extension Packaging", "Plugin Workshop"),
        ("MCP Plugin Bridge", "Plugin Workshop"),
        ("Homepage Frontend Redesign", "Frontend Lab"),
        ("Marketing Site Revamp", "Frontend Lab"),
        ("Mini Arcade Runner", "Arcade Forge"),
        ("Boss Game Loop", "Arcade Forge"),
        ("Sprite Sheet Cleanup", "Art Atelier"),
        ("UI Art & Design Direction", "Art Atelier"),
        ("OP MV Storyboard Cut", "Studio Wing"),
        ("Media Pipeline Encoder", "Studio Wing"),
        ("Docker Deploy Support", "Ops & Infra"),
        ("Infra Ops Automation", "Ops & Infra"),
        ("Community PR Dispatch", "Comms Desk"),
        ("Mail & Chat Triage", "Comms Desk"),
        ("End-to-End QA Suite", "QA Lab"),
        ("Regression Test Harness", "QA Lab"),
        ("Architecture Docs & Plan", "Design Studio"),
    ],
)
def test_infer_dept_metadata_title_keywords(title: str, expected_zone: str) -> None:
    meta = _infer_dept_metadata(title, "SomeRepo", "  Real preview text\nwith details  ", is_external=True)
    assert meta["zhName"] == expected_zone
    assert meta["zone"] == expected_zone
    assert meta["role"] == "Real preview text with details"


def test_infer_dept_metadata_fallbacks_and_summary_handling() -> None:
    # No false-positive substring matches ("start" != "art", "improve" != "pr", "loops" != "ops")
    m_ws = _infer_dept_metadata("Start & Improve Loops", "MyCoolRepo", "", is_external=True)
    assert m_ws["zhName"] == "MyCoolRepo"
    assert m_ws["zone"] == "Workspace Lab"
    assert m_ws["role"] == "Active conversation in MyCoolRepo"

    # Fallback with empty workspace name uses Project Annex (internal) / Workspace Lab (external)
    m_internal = _infer_dept_metadata("Scratchpad", "", "   ", is_external=False)
    assert m_internal["zhName"] == "Project Annex"
    assert m_internal["zone"] == "Project Annex"
    assert "workspace" in m_internal["role"].lower()

    m_external = _infer_dept_metadata("Scratchpad", "Other", "N/A", is_external=True)
    assert m_external["zhName"] == "Workspace Lab"
    assert m_external["zone"] == "Workspace Lab"

    # Real preview text overrides generic fallback even when no keyword matches
    m_real = _infer_dept_metadata("Daily Sync", "Alpha", "Reviewing release checklist for v2.4", is_external=False)
    assert m_real["zhName"] == "Alpha"
    assert m_real["zone"] == "Project Annex"
    assert m_real["role"] == "Reviewing release checklist for v2.4"

    # Very long summary is trimmed cleanly to <= 140 chars with ellipsis
    long_summary = "A" * 200
    m_long = _infer_dept_metadata("Plugin Helper", "Alpha", long_summary, is_external=False)
    assert len(m_long["role"]) == 140
    assert m_long["role"].endswith("…")


def test_discovered_conversations_metadata_and_transcript_paths(tmp_path) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    top = [
        {
            "id": "extra-qa-1111",
            "annotations": {"title": "Smoke QA Runner"},
            "metadata": {"projectId": "proj-1", "workspaceId": "VideoIdea", "workspaceName": "VideoIdea"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "Verifying v2.4 parity"},
        },
        {
            "id": "ext-plain-2222",
            "annotations": {"title": "Weekly Notes"},
            "metadata": {"projectId": "other-proj", "workspaceId": "side_project", "workspaceName": "side_project"},
            "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": ""},
        },
    ]
    children = {
        "extra-qa-1111": [
            {
                "id": "sub-has-log",
                "annotations": {"title": "verifier"},
                "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "Checked logs"},
            },
            {
                "id": "sub-no-log",
                "annotations": {"title": "helper"},
                "state": {"runState": "RUN_STATE_IDLE", "updateTime": now_iso, "summary": "No log yet"},
            },
        ]
    }

    # Write real transcript.jsonl for extra-qa-1111 and sub-has-log only
    for cid in ("extra-qa-1111", "sub-has-log"):
        ldir = tmp_path / cid / ".system_generated" / "logs"
        ldir.mkdir(parents=True)
        (ldir / "transcript.jsonl").write_text(
            json.dumps({"type": "PLANNER_RESPONSE", "status": "DONE", "content": "ok"}) + "\n",
            encoding="utf-8",
        )

    with httpx.Client(transport=_mock_transport(top, children)) as client:
        snap = collect_office_snapshot(
            project_id="proj-1",
            ls_address="localhost:9999",
            csrf_token="test-token",
            http_client=client,
            brain_dir=tmp_path,
        )

    by_key = {d["key"]: d for d in snap["departments"]}
    qa_dept = by_key["extra-extra-qa"]
    assert qa_dept["zhName"] == "QA Lab"
    assert qa_dept["zone"] == "QA Lab"
    assert qa_dept["role"] == "Verifying v2.4 parity"
    assert qa_dept["transcriptPath"] == str(
        tmp_path / "extra-qa-1111" / ".system_generated" / "logs" / "transcript.jsonl"
    )
    subs_by_id = {s["id"]: s for s in qa_dept["subagents"]}
    assert subs_by_id["sub-has-log"]["transcriptPath"] == str(
        tmp_path / "sub-has-log" / ".system_generated" / "logs" / "transcript.jsonl"
    )
    assert subs_by_id["sub-no-log"]["transcriptPath"] is None

    ext_dept = by_key["ext-ext-plai"]
    assert ext_dept["zhName"] == "side_project"
    assert ext_dept["zone"] == "Workspace Lab"
    assert ext_dept["role"] == "Active conversation in side_project"
    assert ext_dept["transcriptPath"] is None


def test_model_inheritance_and_unlimited_active_subagents(tmp_path) -> None:
    """Active/current-batch subagents are never truncated and inherit parent model when absent."""
    now_iso = datetime.now(timezone.utc).isoformat()
    top = [
        {
            "id": "dept-orch-v25",
            "annotations": {"title": "Orchestrator"},
            "metadata": {"projectId": "proj-1"},
            "state": {"runState": "RUN_STATE_RUNNING", "updateTime": now_iso, "summary": "Swarm"},
        }
    ]
    # Parent has claude-opus-4-6 in transcript
    p_log = tmp_path / "dept-orch-v25" / ".system_generated" / "logs"
    p_log.mkdir(parents=True)
    (p_log / "transcript.jsonl").write_text(
        json.dumps({"step_index": 1, "model": "claude-opus-4-6", "input_tokens": 100, "output_tokens": 20}) + "\n",
        encoding="utf-8",
    )

    # 15 active subagents: #0 has gpt-5.3-codex, #1 has gemini-4-carbon-high, #2..#14 have no transcript (inherit parent!)
    subs = []
    for i in range(15):
        sid = f"sub-act-{i:02d}"
        subs.append(
            {
                "id": sid,
                "annotations": {"title": f"worker-{i:02d}"},
                "state": {"runState": "RUN_STATE_RUNNING", "updateTime": now_iso},
            }
        )
    for sid, mod in (("sub-act-00", "gpt-5.3-codex"), ("sub-act-01", "gemini-4-carbon-high")):
        s_log = tmp_path / sid / ".system_generated" / "logs"
        s_log.mkdir(parents=True)
        (s_log / "transcript.jsonl").write_text(
            json.dumps({"step_index": 1, "model": mod, "input_tokens": 50, "output_tokens": 10}) + "\n",
            encoding="utf-8",
        )

    with httpx.Client(transport=_mock_transport(top, {"dept-orch-v25": subs})) as client:
        snap = collect_office_snapshot(
            project_id="proj-1",
            ls_address="localhost:9999",
            csrf_token="tok",
            http_client=client,
            brain_dir=tmp_path,
        )

    orch = {d["key"]: d for d in snap["departments"]}["orchestrator"]
    assert orch["model"] == "claude-opus-4-6"
    assert len(orch["subagents"]) == 15  # NEVER truncated!
    assert all(s["isCurrentBatch"] is True for s in orch["subagents"])
    by_sid = {s["id"]: s for s in orch["subagents"]}
    assert by_sid["sub-act-00"]["model"] == "gpt-5.3-codex"
    assert by_sid["sub-act-01"]["model"] == "gemini-4-carbon-high"
    assert by_sid["sub-act-02"]["model"] == "claude-opus-4-6"  # inherited from parent!





