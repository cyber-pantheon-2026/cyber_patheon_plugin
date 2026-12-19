"""Live collector querying Antigravity ConversationService or local read-only SQLite store.

Also parses real token telemetry (input_tokens, output_tokens, cache_read_tokens)
from Antigravity's local brain/<cid>/.system_generated/logs/transcript.jsonl files
with an (mtime_ns, size) cache so 5s live refreshes remain near-zero latency.
"""

from __future__ import annotations

import json
import os
import re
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
RECENT_BATCH_WINDOW_S = 1800.0  # 30 minutes counts as current active/recent work batch
MAX_HISTORICAL_SUBAGENTS = 36   # Cap ancient idle history per room (active/current batch are NEVER capped)


def _read_plugin_version() -> str:
    """Read plugin version from plugin.json (single source of truth)."""
    candidates: list[Path] = []
    app_html = os.environ.get("OFFICE_APP_HTML")
    if app_html:
        candidates.append(Path(app_html).resolve().parent.parent / "plugin.json")
    cur = Path(__file__).resolve()
    for parent in list(cur.parents)[:8]:
        candidates.append(parent / "plugin.json")
    for manifest_path in candidates:
        if not manifest_path.is_file():
            continue
        try:
            data = json.loads(manifest_path.read_text(encoding="utf-8"))
            ver = str(data.get("version") or "").strip()
            if ver:
                return ver
        except (OSError, json.JSONDecodeError):
            continue
    return "2.5.0"


PLUGIN_VERSION = _read_plugin_version()

# In-memory cache: str(path) -> (mtime_ns, size, parsed_usage_or_none)
_USAGE_CACHE: dict[str, tuple[int, int, dict[str, Any] | None]] = {}
# In-memory cache: str(path) -> (mtime_ns, size, last_model_or_none)
_MODEL_CACHE: dict[str, tuple[int, int, str | None]] = {}
# In-memory cache: str(members_path) -> (mtime_ns, size, active_member_ids, member_models_by_cid)
_SWARM_ROSTER_CACHE: dict[str, tuple[int, int, frozenset[str], dict[str, str]]] = {}

# In-memory cache: conversation_id -> (t_mtime_ns, t_size, tf_mtime_ns, steps_mtime_ns, is_terminal_turn_end)
_PROBE_CACHE: dict[
    str, tuple[int | None, int | None, int | None, int | None, bool]
] = {}

# In-memory cache: (str(members_path), mtime_ns, size) -> frozenset of parked conversation_ids
_SWARM_PARKED_CACHE: dict[tuple[str, int, int], frozenset[str]] = {}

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
        "role": "Manager repo, Drive sync, Linux/EffectCraft ops & dev tooling",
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
    {
        "key": "plugin-dev",
        "name": "Plugin Dev",
        "zhName": "插件研發部",
        "zone": "Plugin Workshop",
        "icon": "puzzle",
        "accent": "#22d3ee",
        "role": "Antigravity MCP App plugins, desktop pets & UI extensions",
        "fallbackConversationId": "47358ded-72cd-475c-a393-992aaa87d1f9",
    },
]

_DEPT_LOOKUP: dict[str, dict[str, str]] = {
    d["name"].lower(): d for d in CANONICAL_DEPARTMENTS
}

# Keyword rules for auto-inferring subtitle (zhName), zone, and fallback role
# for dynamically discovered non-canonical workspace & external conversations.
_INFER_RULES: tuple[tuple[re.Pattern[str], str, str], ...] = (
    (
        re.compile(
            r"\b(?:plugin|plugins|extension|extensions|addon|mcp|vsix)\b|插件|擴充",
            re.IGNORECASE,
        ),
        "Plugin Workshop",
        "Plugin, extension & tooling development",
    ),
    (
        re.compile(
            r"\b(?:art|artist|design|sprite|sprites|pixel|tileset|illustration|shader|blender)\b|美術|繪圖",
            re.IGNORECASE,
        ),
        "Art Atelier",
        "Visual design, sprites, art direction & assets",
    ),
    (
        re.compile(
            r"\b(?:game|games|arcade|minigame|playable)\b|遊戲",
            re.IGNORECASE,
        ),
        "Arcade Forge",
        "Interactive game mechanics & playable experiences",
    ),
    (
        re.compile(
            r"\b(?:video|mv|media|film|music|audio|storyboard|effectcraft)\b|影音|影片",
            re.IGNORECASE,
        ),
        "Studio Wing",
        "Video, audio, storyboard & media production",
    ),
    (
        re.compile(
            r"\b(?:web|frontend|site|website|homepage|webapp|react|vue)\b|網站|前端",
            re.IGNORECASE,
        ),
        "Frontend Lab",
        "Web frontend, UI & site engineering",
    ),
    (
        re.compile(
            r"\b(?:ops|infra|infrastructure|support|deploy|deployment|devops|docker|backend|api)\b|維運|基建",
            re.IGNORECASE,
        ),
        "Ops & Infra",
        "Infrastructure, backend services, deployment & ops",
    ),
    (
        re.compile(
            r"\b(?:chat|comms|pr|mail|email|social|community|discord|bot)\b|社群|通訊",
            re.IGNORECASE,
        ),
        "Comms Desk",
        "Community communications, PR & messaging workflows",
    ),
    (
        re.compile(
            r"\b(?:test|tests|testing|qa|verify|verification|audit|benchmark)\b|測試",
            re.IGNORECASE,
        ),
        "QA Lab",
        "Testing, QA verification & diagnostics",
    ),
    (
        re.compile(
            r"\b(?:docs|doc|documentation|plan|planning|roadmap|spec|wiki|readme)\b|文件|規劃",
            re.IGNORECASE,
        ),
        "Design Studio",
        "Documentation, planning & technical specifications",
    ),
    (
        re.compile(
            r"\b(?:orchestrator|coordinator|swarm)\b|總控",
            re.IGNORECASE,
        ),
        "Command Bridge",
        "Cross-project coordination & task orchestration",
    ),
)

_BOILERPLATE_SUMMARIES = frozenset(
    {
        "no active conversation found",
        "waiting for antigravity telemetry",
        "n/a",
        "none",
        "null",
    }
)


def _infer_dept_metadata(
    title: str,
    workspace_name: str,
    summary: str,
    *,
    is_external: bool,
) -> dict[str, str]:
    """Infer sensible subtitle (zhName), zone, and description (role) for discovered chats."""
    # Split camelCase & punctuation separators so word-boundary regex matches cleanly
    norm_title = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", title or "")
    norm_title = re.sub(r"[_\-/.,:]+", " ", norm_title).strip()

    ws_clean = (workspace_name or "").strip()
    if ws_clean.lower() == "other":
        ws_clean = ""

    default_zone = "Workspace Lab" if is_external else "Project Annex"
    inferred_sub: str | None = None
    inferred_zone: str | None = None
    fallback_role: str | None = None

    for pattern, label, role_hint in _INFER_RULES:
        if pattern.search(norm_title):
            inferred_sub = label
            inferred_zone = label
            fallback_role = role_hint
            break

    if inferred_sub is None:
        inferred_sub = ws_clean or default_zone
        inferred_zone = default_zone
        if ws_clean:
            fallback_role = f"Active conversation in {ws_clean}"
        else:
            fallback_role = (
                "Active external workspace conversation"
                if is_external
                else "Additional project workspace conversation"
            )

    clean_summary = " ".join((summary or "").split()).strip()
    is_meaningful_summary = (
        len(clean_summary) >= 3
        and clean_summary.lower() not in _BOILERPLATE_SUMMARIES
        and any(ch.isalnum() for ch in clean_summary)
    )
    if is_meaningful_summary:
        role = (
            f"{clean_summary[:139].rstrip()}…"
            if len(clean_summary) > 140
            else clean_summary
        )
    else:
        role = fallback_role

    return {
        "zhName": inferred_sub,
        "zone": inferred_zone,
        "role": role,
    }


def _resolve_transcript_path(
    conversation_id: str | None,
    brain_dir: Path | None = None,
) -> str | None:
    """Return path to local transcript.jsonl if it exists on disk, else None."""
    if not conversation_id:
        return None
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    transcript_path = base / conversation_id / ".system_generated" / "logs" / "transcript.jsonl"
    return str(transcript_path) if transcript_path.is_file() else None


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
                if (
                    '"input_tokens"' not in line
                    and '"output_tokens"' not in line
                    and '"model"' not in line
                ):
                    continue
                try:
                    obj = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if obj.get("model"):
                    last_model = str(obj["model"]).strip()
                it = obj.get("input_tokens")
                ot = obj.get("output_tokens")
                ct = obj.get("cache_read_tokens")
                if isinstance(it, int) or isinstance(ot, int):
                    turns += 1
                    inp += int(it or 0)
                    out += int(ot or 0)
                    cache_read += int(ct or 0)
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
    _MODEL_CACHE[cache_key] = (st.st_mtime_ns, st.st_size, last_model or None)
    return result


def _read_transcript_model(
    conversation_id: str | None,
    brain_dir: Path | None = None,
) -> str | None:
    """Return latest model string seen in transcript.jsonl (cached alongside usage)."""
    if not conversation_id:
        return None
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    transcript = base / conversation_id / ".system_generated" / "logs" / "transcript.jsonl"
    try:
        st = transcript.stat()
    except OSError:
        return None
    cache_key = str(transcript)
    cached = _MODEL_CACHE.get(cache_key)
    if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
        return cached[2]
    read_transcript_usage(conversation_id, brain_dir=brain_dir)
    cached2 = _MODEL_CACHE.get(cache_key)
    return cached2[2] if cached2 else None


def _load_swarm_roster(
    conversation_id: str | None,
    brain_dir: Path | None = None,
) -> tuple[frozenset[str], dict[str, str]]:
    """Return (non_killed_member_cids, model_by_cid) from swarm/members.json with mtime+size cache."""
    if not conversation_id:
        return frozenset(), {}
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    mp = base / conversation_id / ".system_generated" / "swarm" / "members.json"
    try:
        st = mp.stat()
    except OSError:
        return frozenset(), {}
    key = str(mp)
    cached = _SWARM_ROSTER_CACHE.get(key)
    if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
        return cached[2], cached[3]
    active_ids: set[str] = set()
    models: dict[str, str] = {}
    try:
        data = json.loads(mp.read_text(encoding="utf-8", errors="ignore"))
        members = data.get("members")
        if isinstance(members, dict):
            for m in members.values():
                if not isinstance(m, dict):
                    continue
                mcid = str(m.get("conversation_id") or "").strip()
                if not mcid:
                    continue
                if not m.get("killed"):
                    active_ids.add(mcid)
                mod = str(m.get("applied_model") or m.get("model") or m.get("desired_model") or "").strip()
                if mod:
                    models[mcid] = mod
    except (OSError, json.JSONDecodeError):
        return frozenset(), {}
    res_ids = frozenset(active_ids)
    _SWARM_ROSTER_CACHE[key] = (st.st_mtime_ns, st.st_size, res_ids, models)
    return res_ids, models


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


def _read_last_transcript_entry(transcript_path: Path) -> dict[str, Any] | None:
    """Fast reverse-seek reader returning the last valid JSON line in transcript.jsonl."""
    try:
        size = transcript_path.stat().st_size
    except OSError:
        return None
    if size <= 0:
        return None

    for chunk_size in (16_384, 131_072):
        read_len = min(size, chunk_size)
        try:
            with transcript_path.open("rb") as f:
                f.seek(size - read_len)
                raw = f.read(read_len)
        except OSError:
            return None
        lines = raw.decode("utf-8", errors="ignore").splitlines()
        # Skip potentially truncated first line if we did not read from offset 0
        start_idx = 1 if (read_len < size and len(lines) > 1) else 0
        for line in reversed(lines[start_idx:]):
            s = line.strip()
            if not s or not s.startswith("{"):
                continue
            try:
                obj = json.loads(s)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict):
                return obj
        if read_len >= size:
            break
    return None


def _load_parked_swarm_members(members_path: Path) -> frozenset[str]:
    """Read and cache parked/killed conversation IDs from swarm members.json by (path, mtime_ns, size)."""
    try:
        st = members_path.stat()
    except OSError:
        return frozenset()
    mp_str = str(members_path)
    cache_key = (mp_str, st.st_mtime_ns, st.st_size)
    cached = _SWARM_PARKED_CACHE.get(cache_key)
    if cached is not None:
        return cached
    try:
        data = json.loads(members_path.read_text(encoding="utf-8", errors="ignore"))
    except (OSError, json.JSONDecodeError):
        return frozenset()
    parked: set[str] = set()
    members = data.get("members")
    if isinstance(members, dict):
        for m in members.values():
            if not isinstance(m, dict):
                continue
            cid = m.get("conversation_id")
            if not cid:
                continue
            if m.get("killed"):
                parked.add(str(cid))
            else:
                wake_mode = str(m.get("wake_mode") or "").lower()
                if wake_mode in ("mentions", "anything", "waiting", "idle"):
                    parked.add(str(cid))
    result = frozenset(parked)
    for old_key in [k for k in _SWARM_PARKED_CACHE if k[0] == mp_str]:
        del _SWARM_PARKED_CACHE[old_key]
    _SWARM_PARKED_CACHE[cache_key] = result
    return result


def _is_swarm_member_parked(
    conversation_id: str,
    brain_dir: Path,
    parent_conversation_id: str | None = None,
) -> bool:
    """Return True when swarm members.json shows this conversation parked/waiting on the board."""
    candidate_dirs = [brain_dir / conversation_id]
    if parent_conversation_id:
        candidate_dirs.append(brain_dir / parent_conversation_id)
    for d in candidate_dirs:
        mp = d / ".system_generated" / "swarm" / "members.json"
        if conversation_id in _load_parked_swarm_members(mp):
            return True
    return False


def _probe_live_activity(
    conversation_id: str | None,
    brain_dir: Path | None,
    now: datetime,
    window_s: float = LIVE_ACTIVITY_WINDOW_S,
) -> tuple[bool, datetime | None]:
    """Detect active non-terminal disk writes (transcript/steps) so RUNNING updates despite WAL lag."""
    is_streaming, _is_terminal, latest_dt, _transcript_dt, _age_s = _probe_transcript_activity(
        conversation_id, brain_dir, now, window_s=window_s
    )
    return is_streaming, latest_dt


def _probe_transcript_activity(
    conversation_id: str | None,
    brain_dir: Path | None,
    now: datetime,
    window_s: float = LIVE_ACTIVITY_WINDOW_S,
) -> tuple[bool, bool, datetime | None, datetime | None, float | None]:
    """Inspect transcript.jsonl tail & mtimes to distinguish live turns from finished turns.

    Uses _PROBE_CACHE keyed by conversation_id -> (t_mtime_ns, t_size, tf_mtime_ns,
    steps_mtime_ns, is_terminal_turn_end) so warm refreshes skip file reads when unchanged.

    Returns:
        (is_actively_streaming, is_terminal_turn_end, latest_dt, transcript_dt, age_s)
    """
    if not conversation_id:
        return False, False, None, None, None
    base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
    sysgen = base / conversation_id / ".system_generated"
    transcript_path = sysgen / "logs" / "transcript.jsonl"
    transcript_full_path = sysgen / "logs" / "transcript_full.jsonl"
    steps_dir = sysgen / "steps"

    t_mtime_ns: int | None = None
    t_size: int | None = None
    transcript_mtime: float | None = None
    tf_mtime_ns: int | None = None
    steps_mtime_ns: int | None = None
    steps_mtime: float | None = None
    latest_mtime: float | None = None

    try:
        st = transcript_path.stat()
        t_mtime_ns = st.st_mtime_ns
        t_size = st.st_size
        transcript_mtime = st.st_mtime
        latest_mtime = transcript_mtime
    except OSError:
        pass

    try:
        st = transcript_full_path.stat()
        tf_mtime_ns = st.st_mtime_ns
        mt = st.st_mtime
        if latest_mtime is None or mt > latest_mtime:
            latest_mtime = mt
    except OSError:
        pass

    try:
        st = steps_dir.stat()
        steps_mtime_ns = st.st_mtime_ns
        steps_mtime = st.st_mtime
        if latest_mtime is None or steps_mtime > latest_mtime:
            latest_mtime = steps_mtime
    except OSError:
        pass

    if latest_mtime is None:
        return False, False, None, None, None

    latest_dt = datetime.fromtimestamp(latest_mtime, tz=timezone.utc)
    transcript_dt = (
        datetime.fromtimestamp(transcript_mtime, tz=timezone.utc)
        if transcript_mtime is not None
        else None
    )
    age_s = (now - latest_dt).total_seconds()

    cached = _PROBE_CACHE.get(conversation_id)
    if (
        cached is not None
        and cached[0] == t_mtime_ns
        and cached[1] == t_size
        and cached[2] == tf_mtime_ns
        and cached[3] == steps_mtime_ns
    ):
        is_terminal_turn_end = cached[4]
    else:
        is_terminal_turn_end = False
        if transcript_mtime is not None:
            last_entry = _read_last_transcript_entry(transcript_path)
            if isinstance(last_entry, dict):
                entry_type = str(last_entry.get("type") or "").upper()
                entry_status = str(last_entry.get("status") or "").upper()
                has_tool_calls = bool(last_entry.get("tool_calls"))
                steps_started_after = (
                    steps_mtime is not None and steps_mtime > transcript_mtime + 1.0
                )
                if (
                    entry_type == "PLANNER_RESPONSE"
                    and entry_status == "DONE"
                    and not has_tool_calls
                    and not steps_started_after
                ):
                    is_terminal_turn_end = True
        _PROBE_CACHE[conversation_id] = (
            t_mtime_ns,
            t_size,
            tf_mtime_ns,
            steps_mtime_ns,
            is_terminal_turn_end,
        )

    is_within_window = age_s <= window_s
    is_actively_streaming = is_within_window and not is_terminal_turn_end
    return is_actively_streaming, is_terminal_turn_end, latest_dt, transcript_dt, age_s


def _reconcile_run_state(
    raw_state: str | None,
    update_time: str | None,
    conversation_id: str | None,
    brain_dir: Path | None,
    now: datetime,
    parent_conversation_id: str | None = None,
) -> tuple[str, str | None]:
    """Reconcile DB/RPC run state with transcript tail & swarm state.

    - Promotes IDLE -> RUNNING when active non-terminal writes happened within LIVE_ACTIVITY_WINDOW_S.
    - Never promotes a finished turn (terminal PLANNER_RESPONSE DONE with no tool_calls) to RUNNING.
    - Demotes stale RUNNING -> IDLE when transcript already ended with a terminal PLANNER_RESPONSE
      (and DB update_time did not jump ahead for a brand-new turn), or when a dormant swarm member
      is explicitly parked in members.json with no recent writes.
    """
    run_state = _normalize_run_state(raw_state)
    orig_upd_dt = _parse_iso(update_time)
    resolved_update_time = update_time

    (
        is_streaming,
        is_terminal,
        latest_dt,
        transcript_dt,
        age_s,
    ) = _probe_transcript_activity(conversation_id, brain_dir, now)

    if latest_dt is not None:
        if orig_upd_dt is None or latest_dt > orig_upd_dt:
            resolved_update_time = latest_dt.isoformat()

    if run_state == "IDLE" and is_streaming:
        run_state = "RUNNING"
    elif run_state == "RUNNING":
        if is_terminal and transcript_dt is not None:
            # Only trust DB RUNNING if DB recorded a brand-new turn strictly after transcript finished
            new_turn_started = (
                orig_upd_dt is not None
                and orig_upd_dt > transcript_dt + timedelta(seconds=2.0)
            )
            if not new_turn_started:
                run_state = "IDLE"
        elif (
            conversation_id
            and not is_streaming
            and age_s is not None
            and age_s > LIVE_ACTIVITY_WINDOW_S
        ):
            base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
            if _is_swarm_member_parked(
                conversation_id, base, parent_conversation_id=parent_conversation_id
            ):
                run_state = "IDLE"

    return run_state, resolved_update_time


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
        d["fallbackConversationId"]: d["name"].lower()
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
        cur_proj = metadata.get("projectId") or ""

        if cid in canonical_fallback_ids:
            fb_key = canonical_fallback_ids[cid]
            if fb_key not in by_title:
                by_title[fb_key] = conv
            continue

        if key_lower in canonical_names:
            # Only bind a canonical Cyber Pantheon department if it belongs to the target project
            # (or has no projectId). Same-titled chats in other workspaces stay in external_extras.
            if cur_proj == resolved_project or not cur_proj:
                prev = by_title.get(key_lower)
                if prev is None:
                    by_title[key_lower] = conv
                else:
                    prev_proj = (prev.get("metadata") or {}).get("projectId") or ""
                    if cur_proj == resolved_project and prev_proj != resolved_project:
                        by_title[key_lower] = conv
                    elif cur_proj == resolved_project:
                        workspace_extras.append(conv)
            else:
                external_extras.append(conv)
        elif cur_proj == resolved_project:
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
                "transcriptPath": None,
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
                "model": None,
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
        raw_update_time = _to_iso_z(
            state.get("updateTime") or metadata.get("createTime")
        )
        # Reconcile DB/RPC state with live transcript tail & swarm wait status
        run_state, update_time = _reconcile_run_state(
            state.get("runState"),
            raw_update_time,
            cid,
            brain_dir,
            now,
        )
        status_counts[run_state] = status_counts.get(run_state, 0) + 1
        summary = (state.get("summary") or "").strip()
        step_count = conv.get("stepCount")
        usage = read_transcript_usage(cid, brain_dir=brain_dir)
        swarm_active_ids, swarm_models = _load_swarm_roster(cid, brain_dir=brain_dir)
        dept_model = (
            (usage.get("model") if usage else None)
            or _read_transcript_model(cid, brain_dir=brain_dir)
            or swarm_models.get(cid)
            or None
        )
        if usage:
            org_input_tokens += usage["inputTokens"]
            org_output_tokens += usage["outputTokens"]
            org_cache_tokens += usage["cacheReadTokens"]

        children = get_children(cid)
        active_cnt = 0
        recent_24h_cnt = 0
        cutoff_batch = now - timedelta(seconds=RECENT_BATCH_WINDOW_S)
        subagent_list: list[dict[str, Any]] = []

        for ch in children:
            ch_id = ch.get("id") or ""
            ch_state = ch.get("state") or {}
            ch_raw_upd = _to_iso_z(
                ch_state.get("updateTime") or (ch.get("metadata") or {}).get("createTime")
            )
            ch_run, ch_upd = _reconcile_run_state(
                ch_state.get("runState"),
                ch_raw_upd,
                ch_id,
                brain_dir,
                now,
                parent_conversation_id=cid,
            )
            ch_dt = _parse_iso(ch_upd)
            is_active = ch_run in ("RUNNING", "CANCELLING")
            if is_active:
                active_cnt += 1
            if ch_dt and ch_dt >= cutoff_24h:
                recent_24h_cnt += 1
            is_current_batch = bool(
                is_active
                or (ch_id in swarm_active_ids)
                or (ch_dt is not None and ch_dt >= cutoff_batch)
            )
            subagent_list.append(
                {
                    "id": ch_id,
                    "shortId": ch_id[:8],
                    "label": _conversation_label(ch),
                    "runState": ch_run,
                    "updateTime": ch_upd,
                    "stepCount": ch.get("stepCount"),
                    "summary": (ch_state.get("summary") or "").strip()[:240],
                    "isCurrentBatch": is_current_batch,
                }
            )

        # Sort active first, then current batch, then newest updateTime
        subagent_list.sort(
            key=lambda x: (
                x.get("runState") in ("RUNNING", "CANCELLING"),
                bool(x.get("isCurrentBatch")),
                x.get("updateTime") or "",
            ),
            reverse=True,
        )
        # Never truncate active or current-batch subagents; cap only ancient idle history
        current_subs = [s for s in subagent_list if s.get("isCurrentBatch")]
        hist_subs = [s for s in subagent_list if not s.get("isCurrentBatch")]
        top_subagents = current_subs + hist_subs[:MAX_HISTORICAL_SUBAGENTS]

        base = brain_dir if brain_dir is not None else DEFAULT_BRAIN_DIR
        dept_transcript_path = _resolve_transcript_path(cid, base)
        # Attach usage/model/transcriptPath for all current-batch + top 12 historical (all mtime+size cached)
        usage_budget = max(len(current_subs) + 12, 12)
        for idx, sub in enumerate(top_subagents):
            sub_id = sub["id"]
            sub_usage = (
                read_transcript_usage(sub_id, brain_dir=brain_dir)
                if idx < usage_budget
                else None
            )
            sub_model = (
                (sub_usage.get("model") if sub_usage else None)
                or (_read_transcript_model(sub_id, brain_dir=brain_dir) if idx < usage_budget else None)
                or swarm_models.get(sub_id)
                or dept_model
            )
            sub["usage"] = sub_usage
            sub["model"] = sub_model
            sub["transcriptPath"] = _resolve_transcript_path(sub_id, base)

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
        for sub in top_subagents[:4]:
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
            "transcriptPath": dept_transcript_path,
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
            "model": dept_model,
            "usage": usage,
            "activeSubagents": active_cnt,
            "totalSubagents": len(children),
            "recent24hSubagents": recent_24h_cnt,
            "subagents": top_subagents,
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
        extra_meta_obj = extra.get("metadata") or {}
        extra_ws_name = (
            extra_meta_obj.get("workspaceName")
            or extra_meta_obj.get("workspaceId")
            or DEFAULT_WORKSPACE_NAME
        ).strip()
        extra_summary = ((extra.get("state") or {}).get("summary") or "").strip()
        inferred = _infer_dept_metadata(
            label, extra_ws_name, extra_summary, is_external=False
        )
        extra_meta = {
            "key": f"extra-{slug}",
            "name": label[:32],
            "zhName": inferred["zhName"],
            "zone": inferred["zone"],
            "icon": "sparkles",
            "accent": "#c084fc",
            "role": inferred["role"],
        }
        departments.append(_build_dept_record(extra_meta, extra, is_canonical=False))

    # Include up to 12 most recent other-workspace conversations so workspace dropdown covers all active repos.
    for ext in external_extras[:12]:
        label = _conversation_label(ext)
        slug = (ext.get("id") or "ext")[:8]
        ext_meta_obj = ext.get("metadata") or {}
        ext_ws_name = (
            ext_meta_obj.get("workspaceName")
            or ext_meta_obj.get("workspaceId")
            or ""
        ).strip()
        ext_summary = ((ext.get("state") or {}).get("summary") or "").strip()
        inferred = _infer_dept_metadata(
            label, ext_ws_name, ext_summary, is_external=True
        )
        ext_meta = {
            "key": f"ext-{slug}",
            "name": label[:32],
            "zhName": inferred["zhName"],
            "zone": inferred["zone"],
            "icon": "sparkles",
            "accent": "#94a3b8",
            "role": inferred["role"],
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
        "pluginVersion": PLUGIN_VERSION,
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
            "transcriptPath": None,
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
            "model": None,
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
        "pluginVersion": PLUGIN_VERSION,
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
