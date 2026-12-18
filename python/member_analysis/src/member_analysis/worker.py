from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import marshal
import os
import sqlite3
import sys
import time
import threading
from contextlib import closing, nullcontext
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

try:
    from member_analysis.analysis import RequiredSummaryStatisticUnavailable, derive_game
    from member_analysis.opgg import OpggLaneKillClient, enrich_games
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from analysis import RequiredSummaryStatisticUnavailable, derive_game
    from opgg import OpggLaneKillClient, enrich_games


def emit(kind: str, **payload: Any) -> None:
    print(json.dumps({"type": kind, **payload}, separators=(",", ":")), flush=True)


def utc_now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def safe_child(root: Path, value: str) -> Path:
    candidate = (root / value).resolve()
    if candidate != root and root not in candidate.parents:
        raise ValueError("path escapes data root")
    return candidate


_cancel_event = threading.Event()


def _listen_for_cancel() -> None:
    for line in sys.stdin:
        try:
            if json.loads(line).get("type") == "cancel":
                _cancel_event.set()
                return
        except (json.JSONDecodeError, AttributeError):
            continue


def cancelled() -> bool:
    return _cancel_event.is_set()


def read_gzip_json(compressed: bytes) -> dict[str, Any]:
    value = json.loads(gzip.decompress(compressed).decode("utf-8"))
    if not isinstance(value, dict):
        raise ValueError("raw match must be an object")
    return value


def derivation_cache_key() -> str | None:
    # The full analysis module contains the derivation and all its rules. If
    # this runtime cannot fingerprint it (e.g. some frozen loaders), rederive.
    module = sys.modules[derive_game.__module__]
    try:
        loader = module.__loader__
        source = getattr(loader, "get_source", lambda _: None)(module.__name__)
        if source is not None:
            revision = source.encode("utf-8")
        else:
            code = loader.get_code(module.__name__)
            if code is None:
                return None
            revision = marshal.dumps(code)
        version = f"member-analysis-input-v1:{sys.implementation.cache_tag}\0".encode()
        return hashlib.sha256(version + revision).hexdigest()
    except (AttributeError, ImportError, OSError):
        pass
    return None


def open_derivation_cache(current: Path, cache_key: str | None) -> sqlite3.Connection | None:
    if cache_key is None or not current.is_file():
        return None
    previous = None
    try:
        previous = sqlite3.connect(current.as_uri() + "?mode=ro", uri=True, timeout=0)
        markers = dict(previous.execute(
            "SELECT key,value FROM metadata WHERE key IN ('identity_facts_state','derivation_cache_key')"
        ))
        if markers == {"identity_facts_state": "verified-v1", "derivation_cache_key": cache_key}:
            previous.execute("SELECT input_digest,payload_digest FROM derivation_input_cache LIMIT 0")
            return previous
    except sqlite3.Error:
        pass
    if previous is not None:
        previous.close()
    return None


def cached_derivation(previous: sqlite3.Connection | None, item: dict[str, Any],
                      input_digest: str | None) -> dict[str, Any] | None:
    if previous is None or input_digest is None:
        return None
    try:
        row = previous.execute(
            "SELECT g.payload_json,c.payload_digest FROM derived_games g JOIN derivation_input_cache c "
            "USING(server_id,game_id) WHERE g.server_id=? AND g.game_id=? AND g.checksum=? AND c.input_digest=?",
            (item["serverId"], item["gameId"], item["checksum"], input_digest),
        ).fetchone()
        if row and isinstance(row[0], str) and hashlib.sha256(row[0].encode("utf-8")).hexdigest() == row[1]:
            payload = json.loads(row[0])
            if isinstance(payload, dict):
                return payload
    except (sqlite3.Error, ValueError):
        # A stale, incompatible or unreadable cache is never required to refresh.
        pass
    return None


def identity_facts(summary: dict[str, Any], payload: dict[str, Any]) -> list[dict[str, Any]]:
    value = summary.get("json", summary)
    actors = value.get("participants")
    if not isinstance(actors, list) or len(actors) != 10 or value.get("gameId") != payload.get("gameId"):
        raise ValueError("invalid identity facts")
    facts = []
    for actor in actors:
        pid, team, puuid = actor.get("participantId"), actor.get("teamId"), actor.get("puuid")
        if type(pid) is not int or not 1 <= pid <= 10 or type(team) is not int or team not in (100, 200) or not isinstance(puuid, str) or not puuid or puuid == "00000000-0000-0000-0000-000000000000":
            raise ValueError("invalid identity facts")
        icon = actor.get("profileIcon")
        facts.append({"participantId": pid, "teamId": team, "puuid": puuid,
                      "profileIconId": icon if type(icon) is int and 0 <= icon <= 9007199254740991 else None})
    own_team = 100 if payload.get("side") == "Blue" else 200
    own = {fact["participantId"] for fact in facts if fact["teamId"] == own_team}
    players = payload.get("players", [])
    count = payload.get("sameTeamMemberCount", 5)
    tracked = {actor["participantId"] for actor in actors if actor.get("_target")}
    if (len({fact["participantId"] for fact in facts}) != 10
        or len({fact["puuid"] for fact in facts}) != 10
        or sum(fact["teamId"] == 100 for fact in facts) != 5
        or count not in (3, 4, 5) or len(players) != count or len(tracked) != count
        or {player.get("participantId") for player in players} != tracked or not tracked <= own
        or len({player.get("player") for player in players}) != count):
        raise ValueError("invalid identity facts")
    return sorted(facts, key=lambda fact: fact["participantId"])


def run(args: argparse.Namespace) -> int:
    threading.Thread(target=_listen_for_cancel, daemon=True).start()
    root = Path(args.data_root).resolve()
    manifest_path = safe_child(root, args.manifest)
    staging = safe_child(root, args.staging)
    current = safe_child(root, args.current)
    checkpoint = safe_child(root, args.checkpoint)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if staging.exists():
        staging.unlink()
    staging.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(staging)
    schema = Path(__file__).with_name("schema.sql").read_text(encoding="utf-8")
    connection.executescript(schema)
    items = manifest.get("items", [])
    audit = manifest.get("audit", {})
    fingerprint = audit.pop("accountBindingFingerprint", None)
    conflicts = audit.pop("accountConflicts", None)
    if getattr(args, "account_bindings", False) != (fingerprint is not None):
        raise ValueError("account binding manifest mismatch")
    if fingerprint is not None:
        connection.execute(
            "INSERT INTO metadata(key,value) VALUES('account_bindings_v1',?)",
            (json.dumps({"accountBindingFingerprint": fingerprint, "accountConflicts": conflicts}),),
        )
    cache_key = None if args.opgg_enabled else derivation_cache_key()
    if cache_key is not None:
        connection.execute("INSERT INTO metadata VALUES('derivation_cache_key',?)", (cache_key,))
    derived: list[tuple[dict[str, Any], dict[str, Any], dict[str, Any], str, str | None]] = []
    emit("ready", jobId=args.job_id, total=len(items))
    previous = open_derivation_cache(current, cache_key)
    checkpoint.parent.mkdir(parents=True, exist_ok=True)
    next_checkpoint = 0.0
    reused = 0
    with closing(previous) if previous is not None else nullcontext():
        for index, item in enumerate(items):
            if cancelled():
                connection.rollback()
                connection.close()
                emit("result", status="cancelled", processed=index)
                return 2
            summary_bytes = safe_child(root, item["summaryPath"]).read_bytes()
            summary = read_gzip_json(summary_bytes)
            summary_digest = hashlib.sha256(summary_bytes).hexdigest()
            details_bytes = safe_child(root, item["detailsPath"]).read_bytes()
            input_digest = None if cache_key is None else (
                summary_digest + hashlib.sha256(details_bytes).hexdigest()
            )
            payload = cached_derivation(previous, item, input_digest)
            if payload is None:
                payload = derive_game(summary, read_gzip_json(details_bytes))
            else:
                reused += 1
            derived.append((item, payload, summary, summary_digest, input_digest))
            now = time.monotonic()
            if now >= next_checkpoint or index + 1 == len(items):
                checkpoint.write_text(json.dumps({"jobId": args.job_id, "processed": index + 1}), encoding="utf-8")
                emit("progress", stage="analyzing", processed=index + 1, total=len(items))
                next_checkpoint = now + 0.25
    opgg_stats = {"requested": 0, "resolved": 0}
    if args.opgg_enabled and not cancelled():
        opgg_stats = enrich_games(
            [(payload, summary) for _, payload, summary, _, _ in derived],
            OpggLaneKillClient(root / "opgg" / "lane-kill-cache.json"),
            cancelled,
        )
    if cancelled():
        connection.rollback()
        connection.close()
        emit("result", status="cancelled", processed=len(derived))
        return 2
    for item, payload, summary, summary_digest, input_digest in derived:
        if fingerprint is not None:
            # Add provenance beside, not inside, the v5 payload. Older readers
            # can still read the metrics and ignore these optional records.
            aliases = item.get("accountAliases", {})
            if aliases:
                slots = {str(player["participantId"]) for player in payload["players"]}
                if not isinstance(aliases, dict) or not all(
                    slot in slots and isinstance(name, str) and 1 <= len(name.strip()) <= 129
                    for slot, name in aliases.items()
                ):
                    raise ValueError("invalid account attribution")
                connection.execute(
                    "INSERT INTO metadata(key,value) VALUES(?,?)",
                    (f"account_aliases_v1:{item['serverId']}:{item['gameId']}", json.dumps(aliases)),
                )
        payload_json = json.dumps(payload, separators=(",", ":"))
        connection.execute(
            "INSERT INTO derived_games(server_id,game_id,checksum,payload_json,updated_at) VALUES(?,?,?,?,?) "
            "ON CONFLICT(server_id,game_id) DO UPDATE SET checksum=excluded.checksum,payload_json=excluded.payload_json,updated_at=excluded.updated_at",
            (item["serverId"], item["gameId"], item["checksum"], payload_json, utc_now()),
        )
        # Same transaction as metrics. Main must still verify raw safety and the
        # JavaScript checksum: Python JSON serialization is not interchangeable.
        connection.execute(
            "INSERT INTO game_identity_facts VALUES(?,?,?,?,?,?)",
            (item["serverId"], item["gameId"], item["checksum"], summary_digest, 1,
             json.dumps(identity_facts(summary, payload), separators=(",", ":"))),
        )
        if input_digest is not None:
            connection.execute(
                "INSERT INTO derivation_input_cache VALUES(?,?,?,?)",
                (item["serverId"], item["gameId"], input_digest,
                 hashlib.sha256(payload_json.encode("utf-8")).hexdigest()),
            )
    connection.execute("INSERT OR REPLACE INTO metadata VALUES('identity_facts_state','candidate-v1')")
    connection.execute("INSERT OR REPLACE INTO metadata VALUES('identity_facts_count',?)", (str(len(derived)),))
    connection.execute("INSERT OR REPLACE INTO metadata(key,value) VALUES('generated_at',?)", (utc_now(),))
    connection.execute(
        "INSERT OR REPLACE INTO metadata(key,value) VALUES('source','SGP 对局历史与详情')"
    )
    derivation_version = "6" if audit.get("sameTeamScopeVersion") == 1 or any(
        "sameTeamMemberCount" in payload for _, payload, _, _, _ in derived
    ) else "5"
    connection.execute("INSERT OR REPLACE INTO metadata(key,value) VALUES('derivation_version',?)", (derivation_version,))
    connection.commit()
    integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
    count = connection.execute("SELECT COUNT(*) FROM derived_games").fetchone()[0]
    audit.update({
        "workerReceived": len(items),
        "stagingGames": count,
        "publishedGames": count,
        "opggEnabled": bool(args.opgg_enabled),
        "opggMatchups": opgg_stats["requested"],
        "opggResolved": opgg_stats["resolved"],
    })
    connection.execute(
        "INSERT OR REPLACE INTO metadata(key,value) VALUES('collection_audit',?)",
        (json.dumps(audit, separators=(",", ":")),),
    )
    connection.commit()
    connection.close()
    if integrity != "ok":
        raise RuntimeError("staging integrity check failed")
    emit("result", status="completed", processed=len(items), gameCount=count,
         reused=reused, staging=args.staging)
    return 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--job-id", required=True)
    parser.add_argument("--data-root", required=True)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--staging", required=True)
    parser.add_argument("--current", required=True)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--opgg-enabled", action="store_true")
    parser.add_argument("--account-bindings", action="store_true")
    args = parser.parse_args()
    try:
        raise SystemExit(run(args))
    except RequiredSummaryStatisticUnavailable:
        emit("error", code="SUMMARY_STAT_UNAVAILABLE", message="Required match summary statistics unavailable")
        raise SystemExit(1) from None
    except Exception as error:
        emit("error", code="WORKER_FAILED", message=str(error)[:240])
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
