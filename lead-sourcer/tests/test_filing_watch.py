"""Replay made-up Companies House responses without network or store access."""
from datetime import datetime, timezone
from pathlib import Path
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from tools import filing_watch as fw

NOW = datetime(2026, 12, 13, 12, tzinfo=timezone.utc)
NUMBER = "00000011"
TRACKED = {NUMBER: "Acme Example Imports Limited"}
PLAN = {"priority": [NUMBER], "ranked": [NUMBER]}


class Replay:
    refusals = calls = 0

    def __init__(self):
        self.data = json.loads((Path(__file__).parent / "fixtures/filing_watch.json").read_text())
        self.paths = []

    def __call__(self, path):
        self.calls += 1
        resource = path.split("?", 1)[0].removeprefix("/company/00000011/")
        self.paths.append(resource)
        return self.data[resource]


class TestWatch(unittest.TestCase):
    def setUp(self):
        self.api = Replay()
        self.state = {}

    def scan(self, existing=()):
        return fw.watch(TRACKED, PLAN, self.state, existing, self.api, NOW)

    def test_no_stream_key_and_one_officer_lookup(self):
        items, report = self.scan()
        self.assertEqual(report["checked"], 1)
        self.assertEqual(report["filings"], 10)
        self.assertEqual(self.api.paths.count("officers"), 1)
        self.assertEqual(self.api.paths.count("persons-with-significant-control"), 1)
        self.assertIn("charges/credit1", self.api.paths)
        self.assertCountEqual([a["kind"] for a in items], [
            "new_fd", "new_director", "fd_left", "new_charge", "new_owner_individual", "new_owner_pe", "psc_changed",
            "owner_left", "accounts_filed", "shares_allotted"])
        fd = items[0]
        self.assertEqual((fd["id"], fd["at"]), ("filing-history:tx11", "2026-12-13"))
        self.assertIn("/filing-history/tx11/document?", fd["url"])
        # named from the register, for the page's LinkedIn search (29 Dec 2026); the log prints counts only
        self.assertEqual((fd["person"], fd["detail"]), ("Mx Example", "Mx Example (Chief Financial Officer)"))
        self.assertEqual(fd["based"], "United Kingdom")   # where they live: a UK-run sign (29 Dec 2026)
        left = next(a for a in items if a["kind"] == "fd_left")
        self.assertEqual(left["person"], "Jo Example")
        self.assertTrue(all(a["tracked"] and a["company_number"] == NUMBER for a in items))

    def test_replay_after_checkpoint_and_no_repeat_lookups(self):
        first, _ = self.scan()
        self.assertEqual(self.state["companies"][NUMBER]["cursor"], "tx11")
        self.api.paths.clear()
        replayed, _ = self.scan()  # first upload failed
        self.assertEqual(first, replayed)
        self.assertEqual(self.api.paths, ["filing-history"])
        published, report = self.scan(replayed)
        self.assertEqual(first, published)
        self.assertEqual(self.state["pending"], [])
        self.assertEqual((report["filings"], report["found"]), (0, {}))

    def test_merge_both_orders(self):
        items, _ = self.scan()
        for section, kind, resource in [("officers", "company-officers", "role1"),
                                         ("charges", "company-charges", "credit1"),
                                         ("persons-with-significant-control", "company-psc", "psc2")]:
            row = self.api.data[section]["items"][-1 if resource == "psc2" else 0]
            event = {"resource_kind": kind, "resource_id": resource, "resource_uri": row["links"]["self"],
                     "data": {**row, **(self.api.data["charges/credit1"] if section == "charges" else {})}}
            streamed = fw.alerts.classify(event, TRACKED, NOW.date())
            self.assertIsNotNone(streamed)
            self.assertEqual(fw.alerts.merge_alerts(items, [streamed]), items)
            self.assertEqual(fw.alerts.merge_alerts([streamed], items), items)

    def test_confirmed_stream_appointment_survives_an_empty_occupation(self):
        self.api.data["officers"]["items"][0]["occupation"] = ""
        items, _ = self.scan()
        confirmed = {"id": "company-officers:role1", "kind": "new_fd", "title": "New CFO", "detail": "", "hot": True}
        for a, b in (([confirmed], items), (items, [confirmed])):
            merged = fw.alerts.merge_alerts(a, b)
            self.assertEqual(len(merged), len(items))
            self.assertEqual(merged[0]["kind"], "new_fd")
            self.assertIn("tx11/document?", merged[0]["url"])

    def test_ambiguous_or_non_finance_records(self):
        officers = self.api.data["officers"]["items"]
        officers[0]["occupation"] = "Deputy CFO"
        officers[2]["occupation"] = "Operations Director"
        self.api.data["charges/credit1"]["persons_entitled"][0]["name"] = "Example Components Ltd"
        _, report = self.scan()
        for kind in ("new_fd", "fd_left", "new_charge"):
            self.assertNotIn(kind, report["found"])
        officers.append(dict(officers[0]))
        self.state.clear()
        _, report = self.scan()
        self.assertEqual((report["errors"], report["waiting"]), (1, 1))
        self.assertNotIn("cursor", self.state["companies"][NUMBER])

    def test_charge_variants_and_secretary(self):
        self.api.data["officers"]["items"][1]["occupation"] = "CFO"
        row = self.api.data["charges/credit1"]
        row["particulars"] = {"description": "Foreign exchange contracts"}
        _, report = self.scan()
        self.assertEqual(report["found"]["fx_charge"], 1)
        self.assertEqual(report["found"]["new_fd"], 2)
        self.state.clear()
        row.pop("particulars")
        self.api.data["charges"]["items"].append({"status": "fully-satisfied", "satisfied_on": "2026-12-04",
            "classification": {"description": "Debenture"}, "persons_entitled": [{"name": "Example Prior Bank Ltd"}]})
        _, report = self.scan()
        self.assertEqual(report["found"]["bank_switch"], 1)

    def test_all_pages_to_cursor_and_old_bootstrap(self):
        data = self.api.data["filing-history"]["items"]
        pages = iter([{"items": data[:2], "total_count": 11}, {"items": data[2:], "total_count": 11}])
        self.assertEqual(fw.new_filings(lambda _: next(pages), "", "tx07", NOW.date()), ("tx11", data[:4]))
        self.assertEqual(fw.new_filings(self.api, "/company/00000011", None, NOW.date()), ("tx11", data[:-1]))
        self.assertEqual(fw.new_filings(lambda _: {"items": data[-1:]}, "", None, NOW.date()), ("tx01", []))

    def test_same_day_charges_use_identifiers_first(self):
        self.api.data["charges"]["items"].insert(0, {"delivered_on": "2026-12-11",
            "charge_code": "000000110002", "links": {"self": "/company/00000011/charges/credit2"}})
        _, report = self.scan()
        self.assertEqual(report["found"]["new_charge"], 1)
        self.assertNotIn("charges/credit2", self.api.paths)

    def test_upgrade_stream_link_for_shares_and_regular_corporate_owner(self):
        self.api.data["persons-with-significant-control"]["items"][1]["name"] = "Example Trading Limited"
        self.api.data["filing-history"]["items"][5]["description_values"]["corporate_name"] = "Example Trading Limited"
        items, report = self.scan([{"id": "filing-history:tx02", "kind": "shares_allotted", "url": "/filing-history"}])
        self.assertEqual(report["found"]["new_owner"], 1)
        shares = [a for a in items if a["kind"] == "shares_allotted"]
        self.assertEqual(len(shares), 1)
        self.assertIn("tx02/document?", shares[0]["url"])

    def test_budget_and_refusals_leave_cursor_intact(self):
        for code in (401, 403, 429):
            state = {"companies": {NUMBER: {"cursor": "tx05"}}}
            def refused(req, timeout):
                raise HTTPError(req.full_url, code, "", {"Retry-After": "600"}, None)
            with patch.object(fw.ch, "_throttle") as throttle:
                client = fw.Client("test", 30, state, refused)
                _, report = fw.watch(TRACKED, PLAN, state, [], client, NOW)
                self.assertEqual((report["refusals"], report["waiting"]), (1, 1))
                if code == 429:
                    with self.assertRaisesRegex(fw.StopRun, "cooldown"):
                        client("/company/00000011/filing-history")
                throttle.assert_called_once()
                self.assertEqual(state["companies"][NUMBER]["cursor"], "tx05")
        with self.assertRaisesRegex(fw.StopRun, "time budget"):
            fw.Client("test", 0, {}, lambda *_: self.fail())("/")

    def test_rotation(self):
        tracked = [str(i) for i in range(3000 + 56)]
        plan = {"priority": ["3055", "0", "0"], "ranked": tracked}
        seen = {}
        for i in range(56):
            now = NOW.timestamp() + i * 10800
            queue = fw.schedule(tracked, plan, seen, now)
            self.assertEqual(set(queue[:2]), {"0", "3055"})
            self.assertEqual(len(set(queue)), len(queue))
            self.assertLessEqual(len(queue), 378)
            seen.update({n: {"checked": now} for n in queue})
            if i == 7:
                self.assertTrue(set(tracked[:3000]).issubset(seen))
        self.assertEqual(len(seen), len(tracked))
