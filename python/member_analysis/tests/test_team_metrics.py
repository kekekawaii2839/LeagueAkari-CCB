import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from member_analysis.analysis import build_bans, build_team_metrics


class TeamMetricsTest(unittest.TestCase):
    def source(self):
        return {"gameDuration": 1800, "participants": [{"participantId": i, "teamId": 100 if i < 6 else 200, "kills": 2} for i in range(1, 11)]}

    def test_missing_timeline_is_not_zero(self):
        result = build_team_metrics(self.source(), [], 100)
        self.assertEqual(result["totalKills"], 20)
        self.assertIsNone(result["dragons"])
        self.assertIsNone(result["firstTowerTime"])

    def test_complete_events_separate_elder_and_structure_owner(self):
        frames = [{"timestamp": i * 60000, "events": []} for i in range(31)]
        frames[10]["events"] = [
            {"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "monsterSubType": "FIRE_DRAGON", "killerId": 2, "timestamp": 600000},
            {"type": "BUILDING_KILL", "buildingType": "TOWER_BUILDING", "teamId": 200, "timestamp": 601000},
            {"type": "DRAGON_SOUL_GIVEN", "teamId": 100, "timestamp": 602000},
            {"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "monsterSubType": "ELDER_DRAGON", "killerTeamId": 100, "timestamp": 603000},
        ]
        result = build_team_metrics(self.source(), frames, 100)
        self.assertEqual(result, {"totalKills": 20, "firstDragonTime": 600, "firstTowerTime": 601, "dragons": 1, "barons": 0, "dragonSouls": 1, "elderDragons": 1, "goldDiffEnd": None, "firstDragon": True, "voidgrubs": 0, "heralds": 0})

    def test_objective_ownership_belongs_to_the_team_not_a_tracked_jungler(self):
        frames = [{"timestamp": i * 60000, "events": []} for i in range(31)]
        frames[6]["events"] = [
            # Taken by allied participants 1 and 3 and by the team id alone: no jungler involved.
            {"type": "ELITE_MONSTER_KILL", "monsterType": "HORDE", "killerId": 1, "timestamp": 360000},
            {"type": "ELITE_MONSTER_KILL", "monsterType": "HORDE", "killerId": 3, "timestamp": 361000},
            {"type": "ELITE_MONSTER_KILL", "monsterType": "HORDE", "killerTeamId": 100, "timestamp": 362000},
            {"type": "ELITE_MONSTER_KILL", "monsterType": "HORDE", "killerId": 7, "timestamp": 363000},
        ]
        frames[7]["events"] = [
            {"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "monsterSubType": "WATER_DRAGON", "killerId": 8, "timestamp": 420000},
        ]
        frames[9]["events"] = [
            {"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "monsterSubType": "FIRE_DRAGON", "killerId": 4, "timestamp": 540000},
        ]
        frames[15]["events"] = [
            {"type": "ELITE_MONSTER_KILL", "monsterType": "RIFTHERALD", "killerId": 5, "timestamp": 900000},
        ]
        ours = build_team_metrics(self.source(), frames, 100)
        self.assertEqual((ours["firstDragon"], ours["voidgrubs"], ours["heralds"]), (False, 3, 1))
        theirs = build_team_metrics(self.source(), frames, 200)
        self.assertEqual((theirs["firstDragon"], theirs["voidgrubs"], theirs["heralds"]), (True, 1, 0))

    def test_objective_ownership_is_unknown_not_zero(self):
        # No complete event chain: the counts are unknown, not zero.
        result = build_team_metrics(self.source(), [], 100)
        self.assertEqual((result["firstDragon"], result["voidgrubs"], result["heralds"]), (None, None, None))
        frames = [{"timestamp": i * 60000, "events": []} for i in range(31)]
        # A complete game without any dragon has no first dragon to own; zero grubs/heralds are real.
        result = build_team_metrics(self.source(), frames, 100)
        self.assertEqual((result["firstDragon"], result["voidgrubs"], result["heralds"]), (None, 0, 0))
        # The first dragon's taker cannot be resolved: its ownership is unknown, not the next dragon's.
        frames[5]["events"] = [{"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "killerId": 0, "timestamp": 300000}]
        frames[9]["events"] = [{"type": "ELITE_MONSTER_KILL", "monsterType": "DRAGON", "killerId": 2, "timestamp": 540000}]
        result = build_team_metrics(self.source(), frames, 100)
        self.assertIsNone(result["firstDragon"])
        self.assertEqual(result["dragons"], 1)

    def test_end_gold_difference_needs_all_ten_players(self):
        source = self.source()
        for row in source["participants"]:
            row["goldEarned"] = 12000 if row["teamId"] == 100 else 11000
        # Summary-only: available without any timeline, signed from the target team's side.
        self.assertEqual(build_team_metrics(source, [], 100)["goldDiffEnd"], 5000)
        self.assertEqual(build_team_metrics(source, [], 200)["goldDiffEnd"], -5000)
        source["participants"][7]["goldEarned"] = 0
        self.assertEqual(build_team_metrics(source, [], 100)["goldDiffEnd"], 16000)
        del source["participants"][7]["goldEarned"]
        self.assertIsNone(build_team_metrics(source, [], 100)["goldDiffEnd"])
        self.assertIsNone(build_team_metrics({"participants": source["participants"][:9]}, [], 100)["goldDiffEnd"])

    def test_bans_distinguish_empty_from_missing(self):
        self.assertEqual(build_bans({"teams": [{"teamId": 100, "bans": [{"championId": -1}, {"championId": 12}]}]}, 100), {"own": [12], "enemy": None})
        self.assertEqual(build_bans({"teams": [{"teamId": 100, "bans": []}]}, 100), {"own": [], "enemy": None})


if __name__ == "__main__":
    unittest.main()
