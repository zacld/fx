"""The UK arms' accounts read (tools/arm_clues.py) — no network."""

import os
import sys
import unittest
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import arm_clues  # noqa: E402
from sourcer import control  # noqa: E402


class TestArmClues(unittest.TestCase):
    def test_queue_best_first_once_and_skips_fresh_reads(self):
        today = date(2026, 12, 13)
        cache = {"02": {"read": "2026-12-01"}, "03": {"read": "2026-01-01"}}
        self.assertEqual(arm_clues.queue_of(["01", "02", "03", "01", 7], cache, today), ["01", "03"])

    def test_reads_what_the_hand_check_found(self):
        # made-up accounts sentences of the kinds the 12 Dec 2026 spot check found on pages the finder never read
        pool = "Creditors: cash pooling 183,937. The company participates in the group cash pooling arrangement."
        rate = ("Foreign exchange risk. This is managed at group level where an annual euro-sterling exchange rate is set at the "
                "start of each year with the company then being invoiced in sterling.")
        parent = "Purchases in euros are covered by forward currency contracts in which the Company's ultimate parent is the counterparty."
        own = "Acme Machines UK mitigates currency risk through the use of foreign exchange forward contracts."
        self.assertIn("abroad|cash_pool|", arm_clues.read_one(pool))
        self.assertIn("abroad|fx_by_group|", arm_clues.read_one(rate))
        self.assertIn("abroad|fx_by_group|", arm_clues.read_one(parent))
        self.assertTrue(arm_clues.read_one(own).startswith("uk|own_fx_policy|"))
        self.assertEqual(arm_clues.read_one(""), "")

    def test_merge_clues_each_kind_once_abroad_first(self):
        a = "uk|own_fx_policy|We hedge."
        b = "abroad|cash_pool|A cash pool. ‖ uk|own_fx_policy|Again."
        self.assertEqual(control.merge_clues(a, b), "abroad|cash_pool|A cash pool. ‖ uk|own_fx_policy|We hedge.")
        self.assertEqual(control.merge_clues("", ""), "")


if __name__ == "__main__":
    unittest.main()
