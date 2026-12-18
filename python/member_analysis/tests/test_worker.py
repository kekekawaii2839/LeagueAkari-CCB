import gzip
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
sys.path.insert(0, str(SRC))

from member_analysis.analysis import build_lane_gank_deaths_payload, detect_start_camp, frame_at  # noqa: E402
from member_analysis.worker import derive_game, identity_facts  # noqa: E402


ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]


def synthetic_summary(game_id=7):
    players = []
    for team_id, start in ((100, 1), (200, 6)):
        for offset, role in enumerate(ROLES):
            participant_id = start + offset
            target = team_id == 100
            players.append(
                {
                    "_target": target,
                    "_targetName": f"Member {offset + 1}#TEST" if target else None,
                    "participantId": participant_id,
                    "puuid": f"anon-{participant_id}",
                    "teamId": team_id,
                    "teamPosition": role,
                    "riotIdGameName": f"Participant{participant_id}",
                    "riotIdTagline": "TEST",
                    "championName": f"Champion{participant_id}",
                    "kills": 2 if target else 1,
                    "deaths": 1 if target else 2,
                    "assists": 3,
                    "goldEarned": 12000 if target else 10000,
                    "totalDamageDealtToChampions": 12000 if target else 9000,
                    "totalMinionsKilled": 150,
                    "neutralMinionsKilled": 10 if role == "JUNGLE" else 0,
                    "visionScore": 20,
                    "wardsPlaced": 5,
                    "wardsKilled": 2,
                    "visionWardsBoughtInGame": 1,
                    "totalDamageTaken": 8000,
                    "damageSelfMitigated": 3000,
                    "damageDealtToObjectives": 1500,
                    "damageDealtToTurrets": 500,
                    "totalHealsOnTeammates": 0,
                    "totalDamageShieldedOnTeammates": 0,
                    "timeCCingOthers": 5,
                    "firstBloodKill": False,
                    "firstBloodAssist": False,
                    "firstTowerKill": False,
                    "firstTowerAssist": False,
                    "win": target,
                    "challenges": {"soloKills": 0},
                }
            )
    return {
        "json": {
            "gameId": game_id,
            "gameCreation": 1700000000000,
            "gameDuration": 1800,
            "gameVersion": "26.1.2",
            "mapId": 11,
            "queueId": 420,
            "participants": players,
            "teams": [
                {"teamId": 100, "win": True, "objectives": {}},
                {"teamId": 200, "win": False, "objectives": {}},
            ],
        }
    }


def synthetic_details():
    frames = []
    for minute in range(31):
        participant_frames = {}
        for participant_id in range(1, 11):
            target = participant_id <= 5
            participant_frames[str(participant_id)] = {
                "participantId": participant_id,
                "totalGold": minute * (620 if target else 560),
                "xp": minute * (500 if target else 470),
                "level": min(18, max(1, minute + 1)),
                "minionsKilled": minute * 6,
                "jungleMinionsKilled": minute * 4 if participant_id in (2, 7) else 0,
                "position": {"x": 3830, "y": 7880}
                if participant_id == 2 and minute == 1
                else {"x": 4500, "y": 10500},
                "damageStats": {
                    "totalDamageDoneToChampions": minute * (240 if target else 190)
                },
            }
        events = []
        if minute == 2:
            events.append(
                {
                    "type": "CHAMPION_KILL",
                    "timestamp": 120000,
                    "killerId": 2,
                    "victimId": 6,
                    "assistingParticipantIds": [],
                    "position": {"x": 4000, "y": 11000},
                }
            )
        if minute == 5:
            events.extend(
                [
                    {
                        "type": "CHAMPION_KILL",
                        "timestamp": 300000,
                        "killerId": 1,
                        "victimId": 6,
                        "assistingParticipantIds": [2],
                        "position": {"x": 9800, "y": 4400},
                    },
                    {
                        "type": "ELITE_MONSTER_KILL",
                        "timestamp": 330000,
                        "killerId": 2,
                        "killerTeamId": 100,
                        "monsterType": "DRAGON",
                        "assistingParticipantIds": [1, 3],
                        "position": {"x": 9800, "y": 4400},
                    },
                ]
            )
        if minute == 8:
            events.extend(
                [
                    {
                        "type": "CHAMPION_KILL",
                        "timestamp": 480000,
                        "killerId": 6,
                        "victimId": 1,
                        "assistingParticipantIds": [7],
                        "position": {"x": 4500, "y": 10500},
                    },
                    {
                        "type": "BUILDING_KILL",
                        "timestamp": 520000,
                        "killerId": 6,
                        "teamId": 100,
                        "buildingType": "TOWER_BUILDING",
                        "towerType": "OUTER_TURRET",
                        "position": {"x": 4500, "y": 10500},
                    },
                ]
            )
        frames.append(
            {
                "timestamp": minute * 60000,
                "participantFrames": participant_frames,
                "events": events,
            }
        )
    return {"json": {"frames": frames}}


class WorkerContractTest(unittest.TestCase):
    def test_sums_all_reported_ping_counters_without_zero_filling(self):
        summary = synthetic_summary()
        rows = summary["json"]["participants"]
        fields = (
            "allInPings", "assistMePings", "basicPings", "commandPings", "dangerPings",
            "enemyMissingPings", "enemyVisionPings", "getBackPings", "holdPings",
            "needVisionPings", "onMyWayPings", "pushPings", "retreatPings", "visionClearedPings",
        )
        for row in rows[:4]:
            row.update(dict.fromkeys(fields, 0))
        rows[0].update(dict(zip(fields, range(1, 15))))
        del rows[2]["allInPings"]
        rows[3]["retreatPings"] = False
        game = derive_game(summary, synthetic_details())
        self.assertEqual(
            {row["participantId"]: row["pings"] for row in game["players"]},
            {1: 105, 2: 0, 3: None, 4: None, 5: None},
        )
        by_id = {row["participantId"]: row["signalCounts"] for row in game["players"]}
        self.assertEqual(by_id[1], dict(zip(fields, range(1, 15))))
        self.assertEqual(by_id[2], dict.fromkeys(fields, 0))
        self.assertNotIn("allInPings", by_id[3])
        self.assertEqual(by_id[3]["assistMePings"], 0)
        self.assertNotIn("retreatPings", by_id[4])
        self.assertEqual(by_id[5], {})

    def test_identity_facts_bind_all_ten_and_derived_side_without_alias_authority(self):
        summary = synthetic_summary()
        payload = derive_game(summary, synthetic_details())
        facts = identity_facts(summary, payload)
        self.assertEqual([row["participantId"] for row in facts], list(range(1, 11)))
        self.assertEqual([row["puuid"] for row in facts], [f"anon-{i}" for i in range(1, 11)])
        self.assertNotIn("puuid", json.dumps(payload))
        for key, value in (("puuid", "anon-2"), ("participantId", 2), ("teamId", 200)):
            bad = synthetic_summary()
            bad["json"]["participants"][0][key] = value
            with self.assertRaises(ValueError):
                identity_facts(bad, payload)


    def test_fixed_minute_requires_observation_at_that_minute(self):
        before = {"timestamp": 840000}
        exact = {"timestamp": 900000}
        after = {"timestamp": 960000}
        self.assertIsNone(frame_at([before, after], 900000))
        self.assertIsNone(frame_at([before], 900000))
        self.assertIsNone(frame_at([], 900000))
        self.assertIs(frame_at([after, exact, before], 900000), exact)

    def test_fixed_minute_accepts_bounded_snapshot_delay(self):
        delayed = {"timestamp": 900323}
        exact = {"timestamp": 900000}
        self.assertIs(frame_at([delayed], 900000), delayed)
        self.assertIs(frame_at([delayed, exact], 900000), exact)
        self.assertIsNone(frame_at([{"timestamp": 901001}], 900000))
        self.assertIsNone(frame_at([{"timestamp": None}, {}], 900000))
        details = synthetic_details()
        for frame in details["json"]["frames"]:
            frame["timestamp"] += 323
        game = derive_game(synthetic_summary(), details)
        self.assertEqual(game["players"][0]["gd15"], 900)

    def test_records_lane_aligned_enemy_jungler_kills_by_timestamp(self):
        summary = synthetic_summary()["json"]["participants"]
        targets = {row["teamPosition"]: row for row in summary if row["_target"]}
        enemy_jungler = next(
            row for row in summary if not row["_target"] and row["teamPosition"] == "JUNGLE"
        )
        events = [
            # 3:00 belongs to the three-minute bucket.
            {"type": "CHAMPION_KILL", "timestamp": 180000, "killerId": 7, "victimId": 3,
             "assistingParticipantIds": [], "position": {"x": 7000, "y": 7000}},
            # 4:00 belongs to the four-minute bucket and assist involvement is retained.
            {"type": "CHAMPION_KILL", "timestamp": 240000, "killerId": 6, "victimId": 4,
             "assistingParticipantIds": [7], "position": {"x": 10500, "y": 4200}},
            # Wrong lane for the top laner.
            {"type": "CHAMPION_KILL", "timestamp": 300000, "killerId": 7, "victimId": 1,
             "assistingParticipantIds": [], "position": {"x": 10500, "y": 4200}},
            # Exact 14:00 boundary is outside the analysis window.
            {"type": "CHAMPION_KILL", "timestamp": 840000, "killerId": 7, "victimId": 1,
             "assistingParticipantIds": [], "position": {"x": 4200, "y": 10500}},
        ]
        result = build_lane_gank_deaths_payload(
            [{"timestamp": minute * 60000, "participantFrames": {}, "events": events if minute == 0 else []} for minute in range(15)],
            targets,
            enemy_jungler,
        )
        self.assertEqual(result["status"], "available")
        self.assertEqual([event["timestampSec"] for event in result["events"]], [180, 240])
        self.assertEqual([event["involvement"] for event in result["events"]], ["killer", "assist"])

    def test_marks_lane_gank_data_unavailable_without_enemy_jungler(self):
        result = build_lane_gank_deaths_payload(synthetic_details()["json"]["frames"], {}, None)
        self.assertEqual(
            result,
            {"methodVersion": 1, "status": "unavailable", "reason": "enemy-jungler-unresolved"},
        )

    def test_detects_all_six_start_camps_on_both_sides(self):
        expected = {
            (2100, 8400): ("gromp", "blue"),
            (8400, 2700): ("krugs", "blue"),
            (12720, 6480): ("gromp", "red"),
            (6420, 12180): ("krugs", "red"),
        }
        for (x, y), (camp, side) in expected.items():
            with self.subTest(camp=camp, side=side):
                detected = detect_start_camp({"x": x, "y": y})
                self.assertIsNotNone(detected)
                self.assertEqual((detected["camp"], detected["side"]), (camp, side))

    def test_derives_fixed_five_stack_and_timeline_metrics(self):
        game = derive_game(synthetic_summary(), synthetic_details())
        self.assertEqual(game["gameId"], 7)
        self.assertEqual(len(game["players"]), 5)
        self.assertEqual([row["participantId"] for row in game["players"]], [1, 2, 3, 4, 5])
        self.assertEqual({row["player"] for row in game["players"]}, {
            f"Member {index}#TEST" for index in range(1, 6)
        })
        self.assertGreater(game["gold20Diff"], 0)
        self.assertEqual(game["gold20Diff"], 6000)
        self.assertEqual(game["players"][0]["gd10"], 600)
        self.assertEqual(game["players"][0]["gd15"], 900)
        self.assertEqual(game["players"][0]["csd15"], 0)
        self.assertEqual(game["players"][0]["xpd15"], 450)
        self.assertEqual(game["players"][0]["damageDiff15"], 750)
        self.assertEqual(game["players"][0]["soloDiff15"], 0)
        self.assertEqual(game["upperGold15"], 2700)
        self.assertEqual(game["botGold15"], 1800)
        self.assertEqual(game["dragon15Diff"], 1)
        self.assertEqual(game["tower20Diff"], -1)
        self.assertEqual(game["eventDecision"]["killEpisodes"], 2)
        self.assertEqual(game["eventDecision"]["convertedKillEpisodes"], 1)
        self.assertEqual(game["eventDecision"]["deathEpisodes"], 1)
        self.assertEqual(game["eventDecision"]["highCostDeathEpisodes"], 1)
        self.assertEqual(game["eventDecision"]["deathCostTowers"], 1)
        self.assertIsNotNone(game["jungle"])
        self.assertEqual(game["jungle"]["startCamp"], "blue")
        self.assertEqual(game["jungle"]["dragons"], 1)
        self.assertTrue(game["jungle"]["gotFirstDragon"])
        # With a configured jungler, the team's own record agrees with the jungler's.
        self.assertEqual(
            (game["teamMetrics"]["firstDragon"], game["teamMetrics"]["voidgrubs"], game["teamMetrics"]["heralds"]),
            (game["jungle"]["gotFirstDragon"], game["jungle"]["voidgrubs"], game["jungle"]["heralds"]),
        )
        self.assertEqual(game["laneGankDeaths"]["status"], "available")
        self.assertEqual(len(game["laneGankDeaths"]["events"]), 1)
        self.assertEqual(game["laneGankDeaths"]["events"][0]["timestampSec"], 480)
        self.assertNotIn("token", json.dumps(game).lower())

    def test_missing_raw_stats_are_not_zero_and_team_share_requires_all_five(self):
        summary = synthetic_summary()
        row = summary["json"]["participants"][0]
        del row["totalDamageDealtToChampions"]
        del row["totalDamageShieldedOnTeammates"]
        del row["challenges"]
        game = derive_game(summary, synthetic_details())
        self.assertIsNone(game["players"][0]["damage"])
        self.assertIsNone(game["players"][0]["shieldTeammates"])
        self.assertIsNone(game["players"][0]["soloKills"])
        self.assertTrue(all(player["damageShare"] is None for player in game["players"]))
        self.assertEqual(game["players"][1]["damage"], 12000)
        self.assertEqual(game["players"][1]["shieldTeammates"], 0)
        row["totalDamageDealtToChampions"] = 0
        game = derive_game(summary, synthetic_details())
        self.assertEqual(game["players"][0]["damage"], 0)
        self.assertEqual(game["players"][0]["damageShare"], 0)

    def test_missing_snapshots_and_components_do_not_become_partial_sums(self):
        details = synthetic_details()
        frames = details["json"]["frames"]
        frames[:] = [frame for frame in frames if frame["timestamp"] != 1200000]
        game = derive_game(synthetic_summary(), details)
        self.assertIsNone(game["gold20Diff"])
        self.assertEqual(game["upperGold15"], 2700)
        self.assertEqual(game["dragon15Diff"], 1)
        self.assertIsNone(game["eventDecision"])
        self.assertIsNone(game["tower20Diff"])
        details = synthetic_details()
        frame = details["json"]["frames"][15]
        del frame["participantFrames"]["1"]["totalGold"]
        game = derive_game(synthetic_summary(), details)
        self.assertIsNone(game["players"][0]["gd15"])
        self.assertIsNone(game["upperGold15"])
        self.assertEqual(game["botGold15"], 1800)
        self.assertEqual(game["players"][0]["damageDiff15"], 750)

    def test_empty_and_single_frame_are_unavailable_not_no_events(self):
        for frames in ([], synthetic_details()["json"]["frames"][:1]):
            game = derive_game(synthetic_summary(), {"frames": frames})
            self.assertIsNone(game["gold20Diff"])
            self.assertIsNone(game["dragon15Diff"])
            self.assertIsNone(game["eventDecision"])
            self.assertEqual(game["laneGankDeaths"]["status"], "unavailable")
            self.assertIsNone(game["jungle"]["level3Gank"])
            self.assertIsNone(game["jungle"]["dragons"])
            self.assertEqual(game["players"][0]["damage"], 12000)

    def test_complete_zero_events_are_valid_and_gaps_are_window_specific(self):
        details = synthetic_details()
        for frame in details["json"]["frames"]:
            frame["events"] = []
        game = derive_game(synthetic_summary(), details)
        self.assertEqual(game["eventDecision"]["deathCostPoints"], 0)
        self.assertEqual(game["laneGankDeaths"]["status"], "available")
        self.assertEqual(game["laneGankDeaths"]["events"], [])
        self.assertEqual(game["dragon15Diff"], 0)
        details["json"]["frames"].pop(25)
        game = derive_game(synthetic_summary(), details)
        self.assertIsNone(game["eventDecision"])
        self.assertEqual(game["dragon15Diff"], 0)
        self.assertEqual(game["laneGankDeaths"]["status"], "available")

    def test_missing_required_summary_stat_is_explicitly_rejected(self):
        summary = synthetic_summary()
        del summary["json"]["participants"][0]["kills"]
        with self.assertRaisesRegex(ValueError, "required summary statistic unavailable"):
            derive_game(summary, synthetic_details())

    def test_partial_teams_keep_full_team_denominators_and_no_untracked_member_rows(self):
        for count in (3, 4):
            with self.subTest(count=count):
                summary = synthetic_summary()
                allies = summary["json"]["participants"][:5]
                for ally in allies[count:]:
                    ally["_target"] = False
                allies[-1]["kills"] = 10
                allies[-1]["goldEarned"] = 24000
                allies[-1]["totalDamageDealtToChampions"] = 24000
                game = derive_game(summary, synthetic_details())
                self.assertEqual(game["sameTeamMemberCount"], count)
                self.assertEqual(len(game["players"]), count)
                self.assertEqual(game["players"][0]["teamKills"], 18)
                self.assertAlmostEqual(game["players"][0]["kp"], 5 / 18)
                self.assertAlmostEqual(game["players"][0]["goldShare"], 1 / 6)
                self.assertAlmostEqual(game["players"][0]["damageShare"], 1 / 6)
                self.assertEqual(game["upperGold15"], 2700)
                self.assertEqual(game["botGold15"], 1800)
                self.assertEqual(len(identity_facts(summary, game)), 10)
                del allies[-1]["totalDamageDealtToChampions"]
                self.assertIsNone(derive_game(summary, synthetic_details())["players"][0]["damageShare"])

    def test_rejects_fewer_than_three_configured_members(self):
        summary = synthetic_summary()
        for row in summary["json"]["participants"][2:5]:
            row["_target"] = False
        with self.assertRaisesRegex(ValueError, "three to five configured members"):
            derive_game(summary, synthetic_details())

    def test_untracked_jungler_still_yields_team_objective_ownership(self):
        summary = synthetic_summary()
        jungler = summary["json"]["participants"][1]
        jungler["_target"], jungler["_targetName"] = False, None
        details = synthetic_details()
        # The allied jungler (participant 2, not a configured member) takes the grubs and the herald;
        # the synthetic timeline already has them taking the first dragon.
        details["json"]["frames"][6]["events"].extend(
            {"type": "ELITE_MONSTER_KILL", "timestamp": 345000 + index * 1000, "killerId": 2,
             "monsterType": "HORDE", "position": {"x": 4800, "y": 10200}}
            for index in range(3)
        )
        details["json"]["frames"][15]["events"].append(
            {"type": "ELITE_MONSTER_KILL", "timestamp": 880000, "killerId": 2,
             "monsterType": "RIFTHERALD", "position": {"x": 4800, "y": 10200}}
        )
        expected = {"firstDragon": True, "voidgrubs": 3, "heralds": 1}
        game = derive_game(summary, details)
        self.assertEqual(game["sameTeamMemberCount"], 4)
        self.assertNotIn("JUNGLE", [row["role"] for row in game["players"]])
        self.assertIsNone(game["jungle"])
        self.assertEqual({key: game["teamMetrics"][key] for key in expected}, expected)
        # Through the worker process into the staged analysis database.
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name, value in (("summary", summary), ("details", details)):
                (root / f"{name}.json.gz").write_bytes(gzip.compress(json.dumps(value).encode(), mtime=0))
            (root / "manifest.json").write_text(json.dumps({"items": [{
                "serverId": "TEST", "gameId": 7, "checksum": "synthetic-checksum",
                "summaryPath": "summary.json.gz", "detailsPath": "details.json.gz",
            }]}), encoding="utf-8")
            result = subprocess.run(
                [sys.executable, "-I", str(SRC / "member_analysis" / "worker.py"),
                 "--job-id", "job", "--data-root", str(root), "--manifest", "manifest.json",
                 "--staging", "next.sqlite3", "--current", "current.sqlite3",
                 "--checkpoint", "jobs/checkpoint.json"],
                capture_output=True, text=True, timeout=20,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            with closing(sqlite3.connect(root / "next.sqlite3")) as database:
                staged = json.loads(database.execute("SELECT payload_json FROM derived_games").fetchone()[0])
        self.assertIsNone(staged["jungle"])
        self.assertEqual({key: staged["teamMetrics"][key] for key in expected}, expected)

    def test_refresh_reuses_only_verified_identical_derivations(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            summary = synthetic_summary()
            summary_path = root / "summary.json.gz"
            details_path = root / "details.json.gz"
            summary_path.write_bytes(gzip.compress(json.dumps(summary).encode(), mtime=0))
            details = synthetic_details()
            details_path.write_bytes(gzip.compress(json.dumps(details).encode(), mtime=0))
            (root / "manifest.json").write_text(json.dumps({"items": [{
                "serverId": "TEST", "gameId": 7, "checksum": "same-source-checksum",
                "summaryPath": summary_path.name, "detailsPath": details_path.name,
            }]}), encoding="utf-8")
            current = root / "current.sqlite3"
            staging = root / "next.sqlite3"
            command = [sys.executable, "-I", str(SRC / "member_analysis" / "worker.py"),
                       "--job-id", "job", "--data-root", str(root), "--manifest", "manifest.json",
                       "--staging", staging.name, "--current", current.name,
                       "--checkpoint", "jobs/checkpoint.json"]

            def run():
                result = subprocess.run(command, capture_output=True, text=True, timeout=20)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                with closing(sqlite3.connect(staging)) as database:
                    payload = database.execute("SELECT payload_json FROM derived_games").fetchone()[0]
                    facts = database.execute("SELECT * FROM game_identity_facts").fetchone()
                return json.loads(result.stdout.splitlines()[-1])["reused"], payload, facts

            count, original, original_facts = run()
            self.assertEqual(count, 0)
            staging.replace(current)
            self.assertEqual(run()[0], 0)  # unverified candidate
            with closing(sqlite3.connect(current)) as database, database:
                database.execute("UPDATE metadata SET value='verified-v1' WHERE key='identity_facts_state'")
            self.assertEqual(run(), (1, original, original_facts))
            self.assertEqual(json.loads((root / "jobs/checkpoint.json").read_text())["processed"], 1)

            summary["json"]["participants"][0]["_targetName"] = "Renamed#TEST"
            summary_path.write_bytes(gzip.compress(json.dumps(summary).encode(), mtime=0))
            count, renamed, _ = run()
            self.assertEqual(count, 0)
            self.assertNotEqual(renamed, original)
            staging.replace(current)
            with closing(sqlite3.connect(current)) as database, database:
                database.execute("UPDATE metadata SET value='verified-v1' WHERE key='identity_facts_state'")
            details_path.write_bytes(gzip.compress(b'{"json":{"frames":[]}}', mtime=0))
            self.assertEqual(run()[0], 0)
            details_path.write_bytes(gzip.compress(json.dumps(details).encode(), mtime=0))
            self.assertEqual(run()[0], 1)

            with closing(sqlite3.connect(current)) as database, database:
                database.execute("UPDATE derived_games SET payload_json='{}'")
            self.assertEqual(run()[:2], (0, renamed))
            with closing(sqlite3.connect(current)) as database, database:
                database.execute("UPDATE derived_games SET payload_json=?", (renamed,))
                database.execute("UPDATE metadata SET value='old-code' WHERE key='derivation_cache_key'")
            self.assertEqual(run()[0], 0)

    def test_processes_manifest_and_stages_sqlite(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw = root / "raw" / "TEST" / "7"
            raw.mkdir(parents=True)
            for name, payload in (
                ("summary", synthetic_summary()),
                ("details", synthetic_details()),
            ):
                with gzip.open(raw / f"{name}.json.gz", "wt", encoding="utf-8") as handle:
                    json.dump(payload, handle)
            manifest = {
                "audit": {
                    "requestedMembers": 5, "resolvedMembers": 5,
                    "memberScans": [
                        {"member": index + 1, "status": "RESOLVED", "historyGames": 1,
                         "pages": 1, "stopReason": "source-exhausted"}
                        for index in range(5)
                    ],
                    "targetHistoryDepth": 100, "scanLimitPerMember": 2000,
                    "collectionStopReason": "source-exhausted", "sourceUnion": 1,
                    "sourceIntersection": 1, "fivePresent": 1, "fiveSameTeam": 1,
                    "mapEligible": 1, "queueEligible": 1, "targetSelected": 1,
                    "roleEligible": 1,
                    "detailSucceeded": 1, "detailFetched": 1, "cacheHits": 0,
                    "rawCatalog": 1, "workerReceived": 0, "stagingGames": 0,
                    "publishedGames": 0,
                    "accountBindingFingerprint": "a" * 64,
                    "accountConflicts": 2,
                },
                "items": [
                    {
                        "serverId": "TEST",
                        "gameId": 7,
                        "checksum": "abc",
                        "accountAliases": {"1": "Alternate#TEST"},
                        "summaryPath": "raw/TEST/7/summary.json.gz",
                        "detailsPath": "raw/TEST/7/details.json.gz",
                    }
                ]
            }
            (root / "jobs" / "job").mkdir(parents=True)
            (root / "jobs" / "job" / "manifest.json").write_text(
                json.dumps(manifest), encoding="utf-8"
            )
            executable = os.environ.get("MEMBER_ANALYSIS_WORKER_EXECUTABLE")
            command = (
                [executable]
                if executable
                else [sys.executable, "-I", str(SRC / "member_analysis" / "worker.py")]
            ) + [
                "--job-id", "job", "--data-root", str(root),
                "--manifest", "jobs/job/manifest.json",
                "--staging", "db/analysis.next.sqlite3",
                "--current", "db/analysis.sqlite3",
                "--checkpoint", "jobs/job/checkpoint.json",
                "--account-bindings",
            ]
            result = subprocess.run(command, capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            messages = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertEqual(messages[-1]["status"], "completed")
            database = sqlite3.connect(root / "db" / "analysis.next.sqlite3")
            self.assertEqual(database.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            payload = json.loads(
                database.execute("SELECT payload_json FROM derived_games").fetchone()[0]
            )
            self.assertEqual(len(payload["players"]), 5)
            self.assertEqual(payload["players"][0]["player"], "Member 1#TEST")
            self.assertNotIn("accountRiotId", payload["players"][0])
            self.assertEqual(json.loads(database.execute(
                "SELECT value FROM metadata WHERE key='account_aliases_v1:TEST:7'"
            ).fetchone()[0]), {"1": "Alternate#TEST"})
            self.assertEqual(json.loads(database.execute(
                "SELECT value FROM metadata WHERE key='account_bindings_v1'"
            ).fetchone()[0]), {"accountBindingFingerprint": "a" * 64, "accountConflicts": 2})
            facts = database.execute("SELECT source_checksum,summary_digest,method_version,payload_json FROM game_identity_facts").fetchone()
            self.assertEqual(facts[2], 1)
            self.assertEqual(len(facts[1]), 64)
            self.assertEqual(len(json.loads(facts[3])), 10)
            self.assertEqual(database.execute("SELECT value FROM metadata WHERE key='identity_facts_state'").fetchone()[0], "candidate-v1")
            self.assertEqual(database.execute("SELECT value FROM metadata WHERE key='identity_facts_count'").fetchone()[0], "1")
            audit = json.loads(database.execute(
                "SELECT value FROM metadata WHERE key='collection_audit'"
            ).fetchone()[0])
            self.assertNotIn("accountBindingFingerprint", audit)
            self.assertEqual(
                (audit["rawCatalog"], audit["workerReceived"], audit["stagingGames"], audit["publishedGames"]),
                (1, 1, 1, 1),
            )
            database.close()
            self.assertFalse((root / "db" / "analysis.sqlite3").exists())

    def test_raw_cache_recovery_and_failure_do_not_modify_published_analysis(self):
        with tempfile.TemporaryDirectory(prefix="akari-g2-recovery-") as directory:
            root = Path(directory)
            (root / "raw").mkdir()
            (root / "jobs").mkdir()
            (root / "db").mkdir()
            current = root / "db/current.sqlite3"
            # Disposable synthetic previous generation; worker never opens it.
            old_bytes = b"synthetic previous published generation"
            current.write_bytes(old_bytes)
            command = [sys.executable, "-I", str(SRC / "member_analysis/worker.py"),
                       "--job-id", "recovery", "--data-root", str(root),
                       "--manifest", "jobs/manifest.json", "--staging", "db/next.sqlite3",
                       "--current", "db/current.sqlite3", "--checkpoint", "jobs/checkpoint.json"]
            def write_raw(summary, details):
                for name, value in (("summary", summary), ("details", details)):
                    with gzip.open(root / f"raw/{name}.gz", "wt", encoding="utf-8") as handle:
                        json.dump(value, handle)
                (root / "jobs/manifest.json").write_text(json.dumps({"items": [{
                    "serverId": "SYNTHETIC", "gameId": 7, "checksum": "synthetic",
                    "summaryPath": "raw/summary.gz", "detailsPath": "raw/details.gz"}]}), encoding="utf-8")
            for details, complete in ((synthetic_details(), True), ({"frames": []}, False)):
                write_raw(synthetic_summary(), details)
                result = subprocess.run(command, capture_output=True, text=True, timeout=20)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                database = sqlite3.connect(root / "db/next.sqlite3")
                try:
                    self.assertEqual(database.execute("SELECT value FROM metadata WHERE key='derivation_version'").fetchone()[0], "5")
                    game = json.loads(database.execute("SELECT payload_json FROM derived_games").fetchone()[0])
                finally:
                    database.close()
                self.assertEqual(game["players"][0]["damage"], 12000)
                self.assertEqual(game["gold20Diff"] is not None, complete)
                self.assertEqual(game["eventDecision"] is not None, complete)
                self.assertEqual(current.read_bytes(), old_bytes)
            bad = synthetic_summary()
            del bad["json"]["participants"][0]["kills"]
            write_raw(bad, synthetic_details())
            for has_previous in (True, False):
                if not has_previous:
                    current.unlink()
                result = subprocess.run(command, capture_output=True, text=True, timeout=20)
                self.assertEqual(result.returncode, 1)
                messages = [json.loads(line) for line in result.stdout.splitlines()]
                self.assertEqual(messages[-1]["code"], "SUMMARY_STAT_UNAVAILABLE")
                self.assertEqual(current.read_bytes() if current.exists() else None,
                                 old_bytes if has_previous else None)
            # Cleared raw cache cannot be reconstructed from derived facts.
            (root / "raw/summary.gz").unlink()
            result = subprocess.run(command, capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, 1)
            self.assertFalse(current.exists())


if __name__ == "__main__":
    unittest.main()
