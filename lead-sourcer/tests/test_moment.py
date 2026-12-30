"""Offline stream replays. Fixed synthetic wire records only, no live credentials or people."""
import io
import json
import unittest
from contextlib import redirect_stdout
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from tools import ch_alerts as ch

DAY = date(2026, 12, 13)
TRACKED = {"00000011": "ACME EXAMPLE TRADING LIMITED"}
WIRE = (Path(__file__).parent / "fixtures/moment_stream.ndjson").read_bytes()
RECORDS = [json.loads(line) for line in WIRE.splitlines() if line]


def error(code, wait=""):
    return HTTPError("https://example.invalid/", code, "", {"Retry-After": wait}, None)


class Replay(unittest.TestCase):
    def replay(self, chunks, seconds=30, **kwargs):
        self.urls, self.sleeps = [], []
        responses = iter(chunks)

        def open_sample(request, timeout):
            self.urls.append(request.full_url)
            value = next(responses)
            if isinstance(value, Exception):
                raise value
            return io.BytesIO(value)

        with patch.object(ch, "datetime", wraps=datetime) as dates:
            dates.now.return_value = datetime(2026, 12, 13, 12, tzinfo=timezone.utc)
            return ch.read_stream("/officers", "dummy", 100, seconds, opener=open_sample,
                                  sleep=self.sleeps.append, clock=lambda: sum(self.sleeps), **kwargs)

    def test_heartbeat_resume_and_replay(self):
        # Force a disconnect after the first complete record, then replay that record.
        first = WIRE.splitlines(keepends=True)[0]
        events, last, why = self.replay([first + b"\n", WIRE, error(503)])
        self.assertEqual(len(events), 4)
        self.assertEqual((last, why), (104, "HTTP 503"))
        self.assertEqual([url.split("=")[-1] for url in self.urls], ["100", "101", "104"])
        alerts = [ch.classify(e, TRACKED, DAY) for e in events]
        self.assertEqual([a["kind"] for a in alerts], ["new_fd", "new_charge", "new_owner", "accounts_filed"])
        self.assertEqual([a["at"] for a in alerts], ["2026-12-12", "2026-12-11", "2026-12-10", "2026-12-09"])
        self.assertTrue(alerts[1]["url"].endswith("/charges/def"))
        self.assertEqual(len(ch.merge_alerts(alerts, alerts)), 4)

    def test_no_retry_on_refusal_and_no_cursor_loss(self):
        for code in (401, 403):
            self.assertEqual(self.replay([error(code)]), ([], 100, f"HTTP {code}"))
            self.assertFalse(self.sleeps)
        self.assertEqual(self.replay([b"\n{bad\n" + WIRE], 4), ([], 100, "invalid record"))
        self.assertEqual(self.replay([b"\n"], 4), ([], 100, "disconnected"))

    def test_limits_and_transient_failures(self):
        for code, header, wait in [(429, "2", 60), (429, "85", 85), (503, "", 10)]:
            self.replay([error(code, header), error(403)], 120)
            self.assertEqual(self.sleeps, [wait])
        state = {}
        self.assertEqual(self.replay([error(429)], throttle=state), ([], 100, "HTTP 429"))
        self.assertGreater(state["retry_at"], 0)
        with redirect_stdout(io.StringIO()):
            _, report = ch.scan_streams("dummy", state, TRACKED, DAY, 1, reader=lambda *a, **kw: self.fail("cooldown"))
        self.assertTrue(all("429" in item["reason"] for item in report.values()))
        self.replay([TimeoutError(), error(403)])
        self.assertEqual(self.sleeps, [5])
        edge = WIRE.replace(b"10:15:00", b"12:00:00")
        events, point, reason = self.replay([error(416), edge])
        self.assertEqual((len(events), point, reason), (1, 101, "HTTP 416 gap"))
        self.assertNotIn("timepoint", self.urls[-1])

    def test_missing_or_refused_key_and_per_feed_counts(self):
        def read(path, key, point, seconds, throttle, consume):
            self.assertEqual(point, 99)
            consume(RECORDS[0])
            return [], 101, "caught up"
        state = dict.fromkeys(ch.STREAMS, 99)
        with redirect_stdout(io.StringIO()) as log:
            for key, reason in [("", "missing"), ("x", "HTTP 401")]:
                _, report = ch.scan_streams(key, state, TRACKED, DAY, 20,
                                            reader=lambda *a, **kw: ([], 99, "HTTP 401"))
                self.assertTrue(all(reason in s["reason"] and not s["events"] for s in report.values()))
            _, report = ch.scan_streams("x", state, TRACKED, DAY, 20, reader=read)
        self.assertTrue(all(s["events"] == 1 for s in report.values()))
        self.assertEqual(set(state.values()), {101})
        self.assertNotIn(TRACKED["00000011"], log.getvalue())


class Precision(unittest.TestCase):
    def change(self, i, **fields):
        ev = RECORDS[i]
        return ch.classify({**ev, "data": {**ev["data"], **fields}}, TRACKED, DAY)

    def test_finance_title_is_required(self):
        for title in ("Director", "Financial adviser", "Deputy CFO", "Treasurer"):
            self.assertEqual(self.change(0, occupation=title)["kind"], "new_director")
        for title in ("CFO", "FD", "Finance Director", "Director of Finance"):
            self.assertEqual(self.change(0, occupation=title)["kind"], "new_fd")
        self.assertEqual(self.change(0, officer_role="secretary")["kind"], "new_director")
        # where the new FD lives, from the register (29 Dec 2026): a UK-run sign on the New FD & PE tab
        self.assertEqual(self.change(0, occupation="CFO", country_of_residence="ENGLAND")["based"], "England")
        self.assertNotIn("based", self.change(0, occupation="CFO", officer_role="secretary", country_of_residence="ENGLAND"))
        self.assertEqual(self.change(0, resigned_on="2026-12-11")["kind"], "director_left")

    def test_owner_and_creditor_checks(self):
        self.assertIsNone(self.change(1, persons_entitled=[{"name": "Acme Example Supplies Limited"}]))
        self.assertIsNone(self.change(1, persons_entitled=[]))
        self.assertIsNone(self.change(2, ceased_on="2026-12-09"))
        self.assertIsNone(self.change(2, kind="persons-with-significant-control-statement"))
        self.assertEqual(self.change(2, kind="individual-person-with-significant-control")["detail"], "")
        self.assertIsNone(ch.classify({**RECORDS[2], "event": {"type": "deleted"}}, TRACKED, DAY))
        # a company not on the lists (30 Dec 2026): only a new finance director is kept, as a find for the finder
        found = ch.classify(RECORDS[0], {}, DAY)
        self.assertEqual((found["kind"], found["tracked"]), ("new_fd", False))
        ev = RECORDS[0]
        for fields in ({"occupation": "Director"}, {"occupation": "Deputy CFO"}, {"resigned_on": "2026-12-11"}, {"officer_role": "secretary"}):
            self.assertIsNone(ch.classify({**ev, "data": {**ev["data"], **fields}}, {}, DAY))
        self.assertIsNone(ch.classify(RECORDS[1], {}, DAY))   # an ordinary charge, an owner: still the lists only
        self.assertIsNone(ch.classify(RECORDS[2], {}, DAY))

    def test_role_confirmation_requires_same_person_and_title(self):
        alert = self.change(0, name="EXAMPLE, Alex", occupation="")
        for person, role, expected in (("Sam Example", "Finance Director", "new_director"),
                                       ("Alex Example", "Treasurer", "new_director"),
                                       ("Alex Example", "CFO", "new_fd")):
            item = {"name": person, "title": role, "date": DAY.isoformat(), "note": ""}
            with patch.object(ch.news, "appointments", return_value=[item]):
                self.assertEqual(ch.confirm_fd(alert, today=DAY)["kind"], expected)

    def test_advert_refresh(self):
        a = {"id": "ad", "kind": "hiring", "at": "2026-10-10"}
        b = {**a, "at": "2026-12-10"}
        self.assertEqual(ch.merge_alerts([a], [b, a]), [b])

    def test_news_requires_appointment_or_deal(self):
        for title in ("Acme Example seeks new CFO", "Acme Example appoints deputy CFO",
                      "PE-backed Acme Example opens warehouse", "Acme Example secures £5m contract"):
            self.assertNotIn(ch.headline_kind(title), ("news_fd", "news_pe", "news_funding"))
        self.assertEqual(ch.headline_kind("Acme Example appoints CFO"), "news_fd")
        self.assertEqual(ch.headline_kind("Acme Example completes refinancing"), "news_refinance")
        self.assertFalse(ch.headline_kind("Acme Example considers refinancing"))

    def test_treasury_ad_survives_other_jobs_but_requires_a_date(self):
        ads = [{"employer": TRACKED["00000011"], "title": title, "link": "https://example.invalid/" + str(i),
                "date": day} for i, (title, day) in enumerate([
                    ("Treasury Director", ""), ("Export Coordinator", "2026-12-12"),
                    ("Treasury Manager", "2026-12-11"), ("Treasury Analyst", "2026-12-09")])]
        alerts, _ = ch.job_signals(TRACKED, "", ads, today=DAY)
        self.assertEqual([a["url"].split("/")[-1] for a in alerts], ["1", "2"])


class FdFinds(unittest.TestCase):
    def test_new_fds_outside_the_lists_are_capped(self):
        out = [{"id": f"o{i}", "kind": "new_fd", "company_number": f"9{i:07d}", "at": f"2026-12-{(i % 28) + 1:02d}"} for i in range(ch.FD_FINDS_MAX + 5)]
        mine = [{"id": "m", "kind": "new_fd", "company_number": "00000011", "at": "2026-11-01"}]
        kept = ch.keep_fd_finds(ch.merge_alerts([], out + mine), TRACKED)
        self.assertEqual(sum(a["company_number"] != "00000011" for a in kept), ch.FD_FINDS_MAX)
        self.assertIn("m", {a["id"] for a in kept})

