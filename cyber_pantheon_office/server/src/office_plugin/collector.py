"""Live collector querying Antigravity ConversationService or local read-only SQLite store.

Also parses real token telemetry (input_tokens, output_tokens, cache_read_tokens)
from Antigravity's local brain/<cid>/.system_generated/logs/transcript.jsonl files
with an (mtime_ns, size) cache so 5s live refreshes remain near-zero latency.
"""

from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

DEFAULT_PROJECT_ID = "28b946e3-0e54-430a-870d-d0ced3b6240c"
DEFAULT_WORKSPACE_NAME = "VideoIdea"
DEFAULT_SUMMARIES_DB = Path.home() / ".gemini" / "antigravity" / "conversation_summaries.db"
DEFAULT_BRAIN_DIR = Path.home() / ".gemini" / "antigravity" / "brain"
LIVE_ACTIVITY_WINDOW_S = 10.0

# In-memory cache: str(path) -> (mtime_ns, size, parsed_usage_or_none)
_USAGE_CACHE: dict[str, tuple[int, int, dict[str, Any] | None]] = {}

# Canonical Cyber Pantheon departments in floorplan order.
CANONICAL_DEPARTMENTS: list[dict[str, str]] = [
    {
        "key": "orchestrator",
        "name": "Orchestrator",
        "zhName": "總控中樞",
        "zone": "Command Bridge",
        "icon": "crown",
        "accent": "#fbbf24",
        "role": "Cross-department strategy, /swarm coordination & task routing",
    },
    {
        "key": "video-dev",
        "name": "Video Dev",
        "zhName": "影音製作部",
        "zone": "Studio Wing",
        "icon": "film",
        "accent": "#fb7299",
        "role": "MV storyboards, Google Flow video, Flow Music & EffectCraft",
    },
    {
        "key": "web-dev",
        "name": "Web Dev",
        "zhName": "網站開發部",
        "zone": "Frontend Lab",
        "icon": "globe",
        "accent": "#38bdf8",
        "role": "Official homepage, games.json catalog & GitHub Pages deployment",
    },
    {
        "key": "game-dev",
        "name": "Game Dev",
        "zhName": "遊戲研發部",
        "zone": "Arcade Forge",
        "icon": "gamepad",
        "accent": "#a78bfa",
        "role": "Interactive web mini-games & Cyber Pantheon playable experiences",
    },
    {
        "key": "game-artist",
        "name": "Game Artist",
        "zhName": "遊戲美術部",
        "zone": "Art Atelier",
        "icon": "palette",
        "accent": "#f472b6",
        "role": "Game character sprites, tilesets, UI art, animation sheets & visual direction",
        "fallbackConversationId": "b70398a6-265d-4a19-9746-384722bf4441",
    },
    {
        "key": "tech-support",
        "name": "Tech Support",
        "zhName": "技術基建部",
        "zone": "Ops & Infra",
        "icon": "wrench",
        "accent": "#34d399",
        "role": "Manager repo, Drive sync, Linux/EffectCraft ops & Antigravity plugins",
    },
    {
        "key": "chat-handler",
        "name": "Chat Handler",
        "zhName": "社群通訊部",
        "zone": "Comms Desk",
        "icon": "message",
        "accent": "#fb923c",
        "role": "Multi-platform PR, community dispatch & email/chat triage",
    },
]

_DEPT_LOOKUP: dict[str, dict[str, str]] = {
    d["name"].lower(): d for d in CANONICAL_DEPARTMENTS
}


def _parse_iso(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        normalized = ts.strip().replace(" ", "T").replace("Z", "+00:00")
        if "." in normalized:
            head, tail = normalized.split(".", 1)
            tz_pos = max(tail.find("+"), tail.find("-"))
            if tz_pos != -1:
                frac = tail[:tz_pos][:6].ljust(6, "0")
                normalized = f"{head}.{frac}{tail[tz_pos:]}"
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _to_iso_z(ts: str | None) -> str | None:
    dt = _parse_iso(ts)
    if dt is None:
        return ts or None
    return dt.astimezone(timezone.utc).isoformat()


def _normalize_run_state(raw: str | None) -> str:
    if not raw:
        return "OFFLINE"
    upper = raw.upper()
    if "RUNNING" in upper:
        return "RUNNING"
    if "CANCELLING" in upper:
        return "CANCELLING"
    if "IDLE" in upper:
        return "IDLE"
    return upper.replace("RUN_STATE_", "").replace("CASCADE_RUN_STATUS_", "")


def _conversation_label(conv: dict[str, Any]) -> str:
    agent_name = (conv.get("agentName") or "").strip()
    if agent_name:
        return agent_name
    annotations = conv.get("annotations") or {}
    state = conv.get("state") or {}
    title = (annotations.get("title") or "").strip()
    if title:
        return title
    summary = (state.get("summary") or "").strip()
    if summary:
        return summary[:80]
    cid = conv.get("id") or ""
    return f"Worker {cid[:8]}" if cid else "Subagent"


def read_transcript_usage(
    conversation_id: str | None,
    brain_dir: Path | None = None,
) -> dict[str, Any] | None:
    """Parse real token usage from local transcript.jsonl. Never fabricates numbers."""
    if not conversation_id:
        return None
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    transcript = base / conversation_id / ".system_generated" / "logs" / "transcript.jsonl"
    try:
        st = transcript.stat()
    except OSError:
        return None

    cache_key = str(transcript)
    cached = _USAGE_CACHE.get(cache_key)
    if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
        return cached[2]

    inp = 0
    out = 0
    cache_read = 0
    turns = 0
    last_model = ""
    try:
        with transcript.open("r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if '"input_tokens"' not in line and '"output_tokens"' not in line:
                    continue
                try:
                    obj = json.loads(line)
                except json.JSONDecodeError:
                    continue
                it = obj.get("input_tokens")
                ot = obj.get("output_tokens")
                ct = obj.get("cache_read_tokens")
                if isinstance(it, int) or isinstance(ot, int):
                    turns += 1
                    inp += int(it or 0)
                    out += int(ot or 0)
                    cache_read += int(ct or 0)
                    if obj.get("model"):
                        last_model = str(obj["model"])
    except OSError:
        return None

    result: dict[str, Any] | None = None
    if turns > 0:
        result = {
            "inputTokens": inp,
            "outputTokens": out,
            "cacheReadTokens": cache_read,
            "totalTokens": inp + out,
            "turns": turns,
            "model": last_model or None,
        }
    _USAGE_CACHE[cache_key] = (st.st_mtime_ns, st.st_size, result)
    return result


def _post_conversation_service(
    client: httpx.Client,
    ls_address: str,
    csrf_token: str,
    method: str,
    payload: dict[str, Any],
) -> dict[str, Any]:
    url = f"http://{ls_address}/product.v1.ConversationService/{method}"
    headers = {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
    }
    if csrf_token:
        headers["x-antigravity-csrf-token"] = csrf_token
    resp = client.post(url, json=payload, headers=headers)
    resp.raise_for_status()
    return resp.json()


def _list_all_children_http(
    client: httpx.Client,
    ls_address: str,
    csrf_token: str,
    parent_id: str,
    max_pages: int = 3,
) -> list[dict[str, Any]]:
    children: list[dict[str, Any]] = []
    page_token = ""
    for _ in range(max_pages):
        body: dict[str, Any] = {
            "parentConversationId": parent_id,
            "pageSize": 100,
            "includeArchived": False,
        }
        if page_token:
            body["pageToken"] = page_token
        data = _post_conversation_service(
            client, ls_address, csrf_token, "ListConversations", body
        )
        batch = data.get("conversations") or []
        children.extend(batch)
        page_token = data.get("nextPageToken") or ""
        if not page_token or not batch:
            break
    return children


def _parse_workspace_info(workspace_uris_raw: str | None) -> tuple[str, str]:
    """Extract (workspaceId, workspaceName) from SQLite workspace_uris JSON string."""
    if not workspace_uris_raw:
        return "", ""
    uris: list[str] = []
    try:
        parsed = json.loads(workspace_uris_raw)
        if isinstance(parsed, list):
            uris = [str(u) for u in parsed if u]
        elif isinstance(parsed, str) and parsed:
            uris = [parsed]
    except json.JSONDecodeError:
        if workspace_uris_raw.strip():
            uris = [workspace_uris_raw.strip()]
    if not uris:
        return "", ""
    first = uris[0].strip()
    path_str = first[7:] if first.startswith("file://") else first
    path_str = path_str.rstrip("/")
    name = Path(path_str).name if path_str else first
    if not name:
        name = first
    return name, name


def _probe_live_activity(
    conversation_id: str | None,
    brain_dir: Path | None,
    now: datetime,
    window_s: float = LIVE_ACTIVITY_WINDOW_S,
) -> tuple[bool, datetime | None]:
    """Detect active disk writes (transcript/steps) so RUNNING updates even if SQLite WAL lags."""
    if not conversation_id:
        return False, None
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    sysgen = base / conversation_id / ".system_generated"
    candidates = (
        sysgen / "logs" / "transcript.jsonl",
        sysgen / "logs" / "transcript_full.jsonl",
        sysgen / "steps",
    )
    latest_mtime: float | None = None
    for p in candidates:
        try:
            mt = p.stat().st_mtime
            if latest_mtime is None or mt > latest_mtime:
                latest_mtime = mt
        except OSError:
            continue
    if latest_mtime is None:
        return False, None
    latest_dt = datetime.fromtimestamp(latest_mtime, tz=timezone.utc)
    age_s = (now - latest_dt).total_seconds()
    return (0.0 <= age_s <= window_s or age_s < 0.0), latest_dt


def _load_from_local_sqlite(
    db_path: Path,
) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    """Read top-level & child conversations from Antigravity's read-only summaries DB."""
    if not db_path.is_file():
        raise FileNotFoundError(f"Local conversation summaries DB not found: {db_path}")

    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=2.0)
    try:
        cols = {
            row[1]
            for row in con.execute("PRAGMA table_info(conversation_summaries)").fetchall()
        }
        has_step_count = "step_count" in cols
        has_ws_uris = "workspace_uris" in cols
        step_sel = "step_count" if has_step_count else "NULL"
        ws_sel = "workspace_uris" if has_ws_uris else "''"
        rows = con.execute(
            f"""
            SELECT
                conversation_id,
                title,
                preview,
                last_modified_time,
                status,
                project_id,
                agent_name,
                parent_conversation_id,
                not_fully_idle,
                killed,
                {step_sel},
                {ws_sel}
            FROM conversation_summaries
            WHERE killed = 0
            ORDER BY last_modified_time DESC
            """
        ).fetchall()
    finally:
        con.close()

    top_convs: list[dict[str, Any]] = []
    children_by_parent: dict[str, list[dict[str, Any]]] = {}

    for (
        cid,
        title,
        preview,
        last_mod,
        status,
        proj_id,
        agent_name,
        parent_id,
        not_fully_idle,
        _killed,
        step_count,
        ws_uris,
    ) in rows:
        # Do NOT promote IDLE -> RUNNING based on `not_fully_idle` because Antigravity
        # keeps `not_fully_idle=1` for unread pink dots / dormant swarm boards after a turn ends.
        # Live turns are detected via exact `status` plus `_probe_live_activity()` mtime checks.
        raw_status = status or ""
        ws_id, ws_name = _parse_workspace_info(ws_uris)
        conv_obj: dict[str, Any] = {
            "id": cid,
            "agentName": agent_name or "",
            "stepCount": int(step_count) if isinstance(step_count, int) else None,
            "annotations": {"title": title or ""},
            "metadata": {
                "projectId": proj_id or "",
                "parentConversationId": parent_id or "",
                "workspaceId": ws_id,
                "workspaceName": ws_name,
            },
            "state": {
                "summary": preview or "",
                "runState": raw_status,
                "updateTime": _to_iso_z(str(last_mod) if last_mod is not None else None),
            },
        }
        if parent_id:
            children_by_parent.setdefault(parent_id, []).append(conv_obj)
        else:
            top_convs.append(conv_obj)

    return top_convs, children_by_parent


def _assemble_snapshot(
    top_convs: list[dict[str, Any]],
    get_children: Any,
    resolved_project: str,
    connection_info: dict[str, Any],
    now: datetime,
    brain_dir: Path | None = None,
) -> dict[str, Any]:
    cutoff_24h = now - timedelta(hours=24)

    by_title: dict[str, dict[str, Any]] = {}
    by_id: dict[str, dict[str, Any]] = {}
    workspace_extras: list[dict[str, Any]] = []
    external_extras: list[dict[str, Any]] = []
    canonical_names = set(_DEPT_LOOKUP.keys())
    canonical_fallback_ids = {
        d["fallbackConversationId"]
        for d in CANONICAL_DEPARTMENTS
        if d.get("fallbackConversationId")
    }

    for conv in top_convs:
        cid = conv.get("id") or ""
        if cid:
            by_id[cid] = conv
        annotations = conv.get("annotations") or {}
        metadata = conv.get("metadata") or {}
        title = (annotations.get("title") or "").strip()
        key_lower = title.lower()
        if key_lower in canonical_names:
            prev = by_title.get(key_lower)
            if prev is None:
                by_title[key_lower] = conv
            else:
                prev_proj = (prev.get("metadata") or {}).get("projectId")
                cur_proj = metadata.get("projectId")
                if cur_proj == resolved_project and prev_proj != resolved_project:
                    by_title[key_lower] = conv
        elif cid in canonical_fallback_ids:
            continue
        elif metadata.get("projectId") == resolved_project:
            workspace_extras.append(conv)
        else:
            external_extras.append(conv)

    departments: list[dict[str, Any]] = []
    timeline_events: list[dict[str, Any]] = []
    status_counts = {"RUNNING": 0, "IDLE": 0, "CANCELLING": 0, "OFFLINE": 0}
    total_active_subagents = 0
    total_subagents = 0
    total_recent_24h = 0
    org_input_tokens = 0
    org_output_tokens = 0
    org_cache_tokens = 0

    def _build_dept_record(
        meta: dict[str, str],
        conv: dict[str, Any] | None,
        *,
        is_canonical: bool,
    ) -> dict[str, Any]:
        nonlocal total_active_subagents, total_subagents, total_recent_24h
        nonlocal org_input_tokens, org_output_tokens, org_cache_tokens
        if conv is None:
            status_counts["OFFLINE"] += 1
            ws_default = DEFAULT_WORKSPACE_NAME if is_canonical else ""
            return {
                **meta,
                "conversationId": None,
                "projectId": resolved_project if is_canonical else "",
                "workspaceId": ws_default,
                "workspaceName": ws_default,
                "inWorkspace": is_canonical,
                "isCanonical": is_canonical,
                "runState": "OFFLINE",
                "rawRunState": "",
                "updateTime": None,
                "summary": "No active conversation found",
                "stepCount": None,
                "usage": None,
                "activeSubagents": 0,
                "totalSubagents": 0,
                "recent24hSubagents": 0,
                "subagents": [],
            }

        cid = conv.get("id") or ""
        metadata = conv.get("metadata") or {}
        conv_proj = metadata.get("projectId") or ""
        in_workspace = bool(is_canonical or conv_proj == resolved_project)
        ws_id = (metadata.get("workspaceId") or "").strip() or (
            DEFAULT_WORKSPACE_NAME if in_workspace else (conv_proj[:8] if conv_proj else "Other")
        )
        ws_name = (metadata.get("workspaceName") or "").strip() or ws_id
        state = conv.get("state") or {}
        run_state = _normalize_run_state(state.get("runState"))
        update_time = _to_iso_z(
            state.get("updateTime") or metadata.get("createTime")
        )
        # Live filesystem activity probe: catches RUNNING immediately even when SQLite WAL lags
        is_live_writing, live_dt = _probe_live_activity(cid, brain_dir, now)
        if live_dt is not None:
            upd_dt = _parse_iso(update_time)
            if upd_dt is None or live_dt > upd_dt:
                update_time = live_dt.isoformat()
        if is_live_writing and run_state == "IDLE":
            run_state = "RUNNING"
        status_counts[run_state] = status_counts.get(run_state, 0) + 1
        summary = (state.get("summary") or "").strip()
        step_count = conv.get("stepCount")
        usage = read_transcript_usage(cid, brain_dir=brain_dir)
        if usage:
            org_input_tokens += usage["inputTokens"]
            org_output_tokens += usage["outputTokens"]
            org_cache_tokens += usage["cacheReadTokens"]

        children = get_children(cid)
        active_cnt = 0
        recent_24h_cnt = 0
        subagent_list: list[dict[str, Any]] = []

        for ch in children:
            ch_id = ch.get("id") or ""
            ch_state = ch.get("state") or {}
            ch_run = _normalize_run_state(ch_state.get("runState"))
            ch_upd = _to_iso_z(
                ch_state.get("updateTime") or (ch.get("metadata") or {}).get("createTime")
            )
            ch_live, ch_live_dt = _probe_live_activity(ch_id, brain_dir, now)
            if ch_live_dt is not None:
                ch_upd_dt = _parse_iso(ch_upd)
                if ch_upd_dt is None or ch_live_dt > ch_upd_dt:
                    ch_upd = ch_live_dt.isoformat()
            if ch_live and ch_run == "IDLE":
                ch_run = "RUNNING"
            ch_dt = _parse_iso(ch_upd)
            if ch_run in ("RUNNING", "CANCELLING"):
                active_cnt += 1
            if ch_dt and ch_dt >= cutoff_24h:
                recent_24h_cnt += 1
            subagent_list.append(
                {
                    "id": ch_id,
                    "shortId": ch_id[:8],
                    "label": _conversation_label(ch),
                    "runState": ch_run,
                    "updateTime": ch_upd,
                    "stepCount": ch.get("stepCount"),
                }
            )

        subagent_list.sort(key=lambda x: x.get("updateTime") or "", reverse=True)

        total_active_subagents += active_cnt
        total_subagents += len(children)
        total_recent_24h += recent_24h_cnt

        if update_time:
            timeline_events.append(
                {
                    "id": cid,
                    "kind": "department",
                    "departmentKey": meta["key"],
                    "departmentName": meta["name"],
                    "accent": meta["accent"],
                    "label": f"{meta['name']} ({meta['zhName']})",
                    "runState": run_state,
                    "updateTime": update_time,
                }
            )
        for sub in subagent_list[:4]:
            if sub.get("updateTime"):
                timeline_events.append(
                    {
                        "id": sub["id"],
                        "kind": "subagent",
                        "departmentKey": meta["key"],
                        "departmentName": meta["name"],
                        "accent": meta["accent"],
                        "label": f"{meta['name']} · {sub['label']}",
                        "runState": sub["runState"],
                        "updateTime": sub["updateTime"],
                    }
                )

        return {
            **meta,
            "conversationId": cid,
            "projectId": conv_proj,
            "workspaceId": ws_id,
            "workspaceName": ws_name,
            "inWorkspace": in_workspace,
            "isCanonical": is_canonical,
            "runState": run_state,
            "rawRunState": state.get("runState") or "",
            "updateTime": update_time,
            "summary": summary[:240],
            "stepCount": step_count,
            "usage": usage,
            "activeSubagents": active_cnt,
            "totalSubagents": len(children),
            "recent24hSubagents": recent_24h_cnt,
            "subagents": subagent_list[:12],
        }

    for meta in CANONICAL_DEPARTMENTS:
        matched = by_title.get(meta["name"].lower())
        if matched is None and meta.get("fallbackConversationId"):
            matched = by_id.get(meta["fallbackConversationId"])
        clean_meta = {k: v for k, v in meta.items() if k != "fallbackConversationId"}
        departments.append(_build_dept_record(clean_meta, matched, is_canonical=True))

    for extra in workspace_extras[:4]:
        label = _conversation_label(extra)
        slug = (extra.get("id") or "extra")[:8]
        extra_meta = {
            "key": f"extra-{slug}",
            "name": label[:32],
            "zhName": "專案協作",
            "zone": "Project Annex",
            "icon": "sparkles",
            "accent": "#c084fc",
            "role": "Additional active Cyber Pantheon workspace conversation",
        }
        departments.append(_build_dept_record(extra_meta, extra, is_canonical=False))

    # Include up to 12 most recent other-workspace conversations so workspace dropdown covers all active repos.
    for ext in external_extras[:12]:
        label = _conversation_label(ext)
        slug = (ext.get("id") or "ext")[:8]
        ext_meta = {
            "key": f"ext-{slug}",
            "name": label[:32],
            "zhName": "外部專案",
            "zone": "External Lab",
            "icon": "sparkles",
            "accent": "#94a3b8",
            "role": "Conversation from another Antigravity workspace",
        }
        departments.append(_build_dept_record(ext_meta, ext, is_canonical=False))

    timeline_events.sort(key=lambda e: e.get("updateTime") or "", reverse=True)

    # Aggregate detected workspaces for the press-and-hold Workspace Dropdown
    ws_map: dict[str, dict[str, Any]] = {}
    for d in departments:
        wid = d.get("workspaceId") or DEFAULT_WORKSPACE_NAME
        wname = d.get("workspaceName") or wid
        entry = ws_map.setdefault(
            wid,
            {
                "id": wid,
                "name": wname,
                "count": 0,
                "runningCount": 0,
                "isPrimary": bool(d.get("inWorkspace")),
            },
        )
        entry["count"] += 1
        if d.get("runState") in ("RUNNING", "CANCELLING") or (d.get("activeSubagents") or 0) > 0:
            entry["runningCount"] += 1
        if d.get("inWorkspace"):
            entry["isPrimary"] = True
    workspaces = sorted(
        ws_map.values(),
        key=lambda w: (not w["isPrimary"], -w["count"], w["name"].lower()),
    )

    total_depts = len(departments)
    running_depts = status_counts.get("RUNNING", 0) + status_counts.get("CANCELLING", 0)
    online_depts = total_depts - status_counts.get("OFFLINE", 0)

    return {
        "generatedAt": now.isoformat(),
        "projectId": resolved_project,
        "workspaces": workspaces,
        "connection": connection_info,
        "kpis": {
            "totalDepartments": total_depts,
            "runningDepartments": running_depts,
            "idleDepartments": status_counts.get("IDLE", 0),
            "offlineDepartments": status_counts.get("OFFLINE", 0),
            "onlineDepartments": online_depts,
            "activeSubagents": total_active_subagents,
            "totalSubagents": total_subagents,
            "recent24hSubagents": total_recent_24h,
            "totalInputTokens": org_input_tokens,
            "totalOutputTokens": org_output_tokens,
            "totalCacheReadTokens": org_cache_tokens,
        },
        "statusBreakdown": status_counts,
        "departments": departments,
        "subagentDistribution": [
            {
                "key": d["key"],
                "name": d["name"],
                "zhName": d["zhName"],
                "accent": d["accent"],
                "active": d["activeSubagents"],
                "total": d["totalSubagents"],
                "recent24h": d["recent24hSubagents"],
                "runState": d["runState"],
                "inWorkspace": d["inWorkspace"],
            }
            for d in departments
        ],
        "activityTimeline": timeline_events[:15],
    }


def collect_office_snapshot(
    project_id: str | None = None,
    ls_address: str | None = None,
    csrf_token: str | None = None,
    http_client: httpx.Client | None = None,
    summaries_db_path: Path | None = None,
    brain_dir: Path | None = None,
) -> dict[str, Any]:
    """Fetch live Cyber Pantheon department & subagent telemetry."""
    resolved_addr = (
        ls_address
        if ls_address is not None
        else os.environ.get("ANTIGRAVITY_LS_ADDRESS", "")
    ).strip()
    resolved_csrf = (
        csrf_token
        if csrf_token is not None
        else os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "")
    )
    resolved_project = (
        project_id
        or os.environ.get("ANTIGRAVITY_PROJECT_ID")
        or DEFAULT_PROJECT_ID
    )
    db_path = (
        summaries_db_path
        if summaries_db_path is not None
        else Path(os.environ.get("ANTIGRAVITY_SUMMARIES_DB", str(DEFAULT_SUMMARIES_DB)))
    )
    resolved_brain = (
        brain_dir
        if brain_dir is not None
        else Path(os.environ.get("ANTIGRAVITY_BRAIN_DIR", str(DEFAULT_BRAIN_DIR)))
    )

    now = datetime.now(timezone.utc)
    http_error: str | None = None

    if resolved_addr:
        close_client = http_client is None
        client = http_client or httpx.Client(timeout=4.0)
        try:
            top_resp = _post_conversation_service(
                client,
                resolved_addr,
                resolved_csrf,
                "ListConversations",
                {"pageSize": 100, "includeArchived": False},
            )
            top_convs: list[dict[str, Any]] = top_resp.get("conversations") or []
            return _assemble_snapshot(
                top_convs=top_convs,
                get_children=lambda pid: _list_all_children_http(
                    client, resolved_addr, resolved_csrf, pid
                ),
                resolved_project=resolved_project,
                connection_info={
                    "connected": True,
                    "source": "conversation_service",
                    "lsAddress": resolved_addr,
                    "error": None,
                },
                now=now,
                brain_dir=resolved_brain,
            )
        except Exception as exc:  # noqa: BLE001
            http_error = str(exc)
        finally:
            if close_client:
                client.close()

    try:
        top_convs, children_by_parent = _load_from_local_sqlite(db_path)
        return _assemble_snapshot(
            top_convs=top_convs,
            get_children=lambda pid: children_by_parent.get(pid, []),
            resolved_project=resolved_project,
            connection_info={
                "connected": True,
                "source": "local_sqlite",
                "lsAddress": f"local:{db_path.name}",
                "error": None,
            },
            now=now,
            brain_dir=resolved_brain,
        )
    except Exception as db_exc:  # noqa: BLE001
        combined = f"HTTP({http_error}) / LocalDB({db_exc})" if http_error else str(db_exc)
        return _offline_snapshot(resolved_addr or str(db_path), combined, now)


def _offline_snapshot(ls_address: str, error: str, now: datetime) -> dict[str, Any]:
    departments = [
        {
            **{k: v for k, v in meta.items() if k != "fallbackConversationId"},
            "conversationId": None,
            "projectId": DEFAULT_PROJECT_ID,
            "workspaceId": DEFAULT_WORKSPACE_NAME,
            "workspaceName": DEFAULT_WORKSPACE_NAME,
            "inWorkspace": True,
            "isCanonical": True,
            "runState": "OFFLINE",
            "rawRunState": "",
            "updateTime": None,
            "summary": "Waiting for Antigravity telemetry",
            "stepCount": None,
            "usage": None,
            "activeSubagents": 0,
            "totalSubagents": 0,
            "recent24hSubagents": 0,
            "subagents": [],
        }
        for meta in CANONICAL_DEPARTMENTS
    ]
    return {
        "generatedAt": now.isoformat(),
        "projectId": DEFAULT_PROJECT_ID,
        "workspaces": [
            {
                "id": DEFAULT_WORKSPACE_NAME,
                "name": DEFAULT_WORKSPACE_NAME,
                "count": len(departments),
                "runningCount": 0,
                "isPrimary": True,
            }
        ],
        "connection": {
            "connected": False,
            "source": "offline",
            "lsAddress": ls_address,
            "error": error,
        },
        "kpis": {
            "totalDepartments": len(departments),
            "runningDepartments": 0,
            "idleDepartments": 0,
            "offlineDepartments": len(departments),
            "onlineDepartments": 0,
            "activeSubagents": 0,
            "totalSubagents": 0,
            "recent24hSubagents": 0,
            "totalInputTokens": 0,
            "totalOutputTokens": 0,
            "totalCacheReadTokens": 0,
        },
        "statusBreakdown": {
            "RUNNING": 0,
            "IDLE": 0,
            "CANCELLING": 0,
            "OFFLINE": len(departments),
        },
        "departments": departments,
        "subagentDistribution": [
            {
                "key": d["key"],
                "name": d["name"],
                "zhName": d["zhName"],
                "accent": d["accent"],
                "active": 0,
                "total": 0,
                "recent24h": 0,
                "runState": "OFFLINE",
                "inWorkspace": True,
            }
            for d in departments
        ],
        "activityTimeline": [],
    }
