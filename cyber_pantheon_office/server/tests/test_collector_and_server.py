"""Unit tests for Cyber Pantheon Office v2 collector and MCP App server."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone

import httpx
import pytest

from office_plugin.collector import collect_office_snapshot, read_transcript_usage
from office_plugin.server import (
    APP_ONLY_META,
    APP_URI,
    PANE_META,
    mcp,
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


def test_collector_maps_7_departments_subagents_and_filters(tmp_path) -> None:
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
    # 7 canonical + 1 external workspace conversation
    assert snap["kpis"]["totalDepartments"] == 8
    assert snap["kpis"]["runningDepartments"] == 1
    assert snap["kpis"]["activeSubagents"] == 1
    assert snap["kpis"]["totalSubagents"] == 3
    assert snap["kpis"]["recent24hSubagents"] == 2

    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["orchestrator"]["inWorkspace"] is True
    assert by_key["orchestrator"]["runState"] == "RUNNING"
    assert by_key["game-artist"]["zhName"] == "遊戲美術部"
    assert by_key["web-dev"]["runState"] == "OFFLINE"
    ext_depts = [d for d in snap["departments"] if not d["inWorkspace"]]
    assert len(ext_depts) == 1
    assert ext_depts[0]["name"] == "Pet Plugin Dev"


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
    assert snap["kpis"]["totalDepartments"] == 7
    assert snap["kpis"]["offlineDepartments"] == 7
    assert snap["kpis"]["runningDepartments"] == 0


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
    assert snap["connection"]["source"] == "local_sqlite"
    assert snap["kpis"]["totalDepartments"] == 7
    assert snap["kpis"]["totalInputTokens"] == 5000
    assert snap["kpis"]["totalOutputTokens"] == 400
    assert snap["kpis"]["totalCacheReadTokens"] == 20000

    by_key = {d["key"]: d for d in snap["departments"]}
    assert by_key["tech-support"]["stepCount"] == 350
    assert by_key["tech-support"]["usage"]["totalTokens"] == 5400
    assert by_key["orchestrator"]["usage"] is None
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


def test_tools_return_structured_content(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_snap = {
        "generatedAt": "2026-12-18T00:00:00+00:00",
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

