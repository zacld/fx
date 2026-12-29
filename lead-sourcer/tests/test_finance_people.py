"""The Mail list's finance decision makers (tools/finance_people.py) — made-up people, no network."""

import os
import sys
import unittest
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))

import finance_people as fp  # noqa: E402


def officer(name, role="Director", occupation="", appointed="2020-01-01"):
    return {"name": name, "role": role, "occupation": occupation, "appointed_on": appointed}


class TestFinancePeople(unittest.TestCase):
    def test_mail_list_newest_first_and_due(self):
        lists = {"01": {"list": "post", "at": "2026-12-01"}, "02": {"list": "call", "at": "2026-12-10"}, "03": {"list": "post", "at": "2026-12-12"}}
        self.assertEqual(fp.mail_list(lists), ["03", "01"])
        today = date(2026, 12, 15)
        self.assertTrue(fp.due(None, today))
        self.assertFalse(fp.due({"checked": "2026-12-01"}, today))
        self.assertTrue(fp.due({"checked": "2026-10-01"}, today))

    def test_new_fd_alerts_without_a_name_are_looked_up_too(self):
        # 29 Dec 2026: the New FD & PE tab names the new FD; a headline or an advert names no one, so the lookup runs
        today = date(2026, 12, 29)
        alerts = {"items": [
            {"company_number": "00000001", "kind": "news_fd", "at": "2026-12-20"},
            {"company_number": "00000002", "kind": "hiring_fd", "at": "2026-12-27"},
            {"company_number": "00000003", "kind": "new_fd", "at": "2026-12-26", "person": "Sam Whitfield"},   # named already
            {"company_number": "00000004", "kind": "news_fd", "at": "2026-09-01"},   # too old
            {"company_number": "00000005", "kind": "news_fd", "at": "2026-12-28"},   # not on the lists
            {"company_number": "00000001", "kind": "news_pe", "at": "2026-12-28"},
        ]}
        tracked = {n: f"ACME {n} LIMITED" for n in ("00000001", "00000002", "00000003", "00000004")}
        self.assertEqual(fp.fd_companies(alerts, tracked, today), ["00000002", "00000001"])

    def test_named_fd_first_then_secretary_and_md_as_fallbacks(self):
        officers = [officer("Sam Whitfield", occupation="Managing Director"), officer("Jo Bloggs", occupation="Finance Director"),
                    officer("Alex Doe", role="Company Secretary")]
        got = fp.decision_makers("01234567", officers, [], {"website": "", "people": []}, [])
        self.assertEqual(got["best"]["name"], "Jo Bloggs")
        self.assertEqual(got["best"]["confidence"], "Confirmed")   # a finance occupation on the register
        names = [p["name"] for p in got["people"]]
        self.assertEqual(names[0], "Jo Bloggs")
        self.assertIn("Alex Doe", names)
        self.assertIn("Sam Whitfield", names)
        self.assertTrue(all(p["source"] for p in got["people"]))

    def test_website_names_the_fd_when_the_register_does_not(self):
        officers = [officer("Sam Whitfield", occupation="Director")]
        site = {"website": "https://acme.example/", "people": [{"name": "Jo Bloggs", "title": "Chief Financial Officer"}]}
        got = fp.decision_makers("01234567", officers, [{"occupation": "Finance Director", "resigned_on": "2024-03-01"}], site, [])
        self.assertEqual(got["best"]["name"], "Jo Bloggs")
        self.assertTrue(got["best"]["source"].startswith("company website"))
        self.assertEqual(got["best"]["url"], "https://acme.example/")
        self.assertEqual(got["clues"], ["Finance Director until 2024-03-01"])

    def test_nothing_named_gives_no_best_but_the_fallback(self):
        got = fp.decision_makers("01234567", [officer("Sam Whitfield", occupation="Director")], [], {"website": "", "people": []}, [])
        self.assertIsNone(got["best"])
        self.assertEqual([p["name"] for p in got["people"]], ["Sam Whitfield"])


if __name__ == "__main__":
    unittest.main()
