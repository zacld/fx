"""Going abroad: what the accounts say the company has just set up abroad, or plans to (sourcer/fx_notes.py)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sourcer import fx_notes  # noqa: E402


def read(sentence):
    return [(x["country"], x["code"], x["what"]) for x in fx_notes.expansion_items(sentence, 4)]


class TestGoingAbroad(unittest.TestCase):
    def test_launched_only_when_the_company_launched(self):
        # the first live run's false hits (16 Dec 2026): a TV format and a brand launched abroad, not the company
        self.assertEqual(read("New comedy gameshow format Example Show launched in France on a national channel after "
                              "deals were signed for three new international licences in 2026."), [])
        self.assertEqual(read("As the brand launched nationally in Japan in 2026, a series of new collaborations developed."), [])
        self.assertEqual(read("In 2026 the Group launched in Spain, opening a sales office in Madrid."),
                         [("Spain", "EUR", "entered the market")])

    def test_reads_a_new_setup_abroad(self):
        self.assertEqual(read("During the year the company incorporated a new subsidiary, Acme GmbH, in Germany."),
                         [("Germany", "EUR", "new subsidiary")])
        self.assertEqual(read("In March 2026 the group opened its first office in the US to serve its customers."),
                         [("United States", "USD", "new office or site")])
        self.assertEqual(read("The company expanded its operations into the Netherlands during the year."),
                         [("Netherlands", "EUR", "entered the market")])
        self.assertEqual(read("Since the year end the company has set up a sales office in Dubai."),
                         [("Dubai", "AED", "new office or site")])
        self.assertEqual(read("After the year end the group acquired a distribution business in Ireland."),
                         [("Ireland", "EUR", "bought a business there")])
        self.assertEqual(read("During the year the group set up a new subsidiary in Poland and opened an office in the UAE."),
                         [("Poland", "PLN", "new subsidiary"), ("UAE", "AED", "new office or site")])

    def test_reads_what_real_accounts_said(self):   # the sample run of 16 Dec 2026 missed these two
        self.assertEqual(read("Acme Polska Sp. z o.o. has been set up in a special economic zone in Poland."),
                         [("Poland", "PLN", "new subsidiary")])
        self.assertEqual(read("In 2025 we explored a number of routes to expand the business, and this resulted in the "
                              "acquisition of Example GmbH in Germany who market their products under their own brand."),
                         [("Germany", "EUR", "bought a business there")])
        self.assertEqual(read("Acme Inc was incorporated in the USA in 1998."), [])
        self.assertEqual(read("Post balance sheet events: the company agreed to be acquired by Example HoldCo, LLC, a firm based in the USA."), [])
        self.assertEqual(read("In 2025 the group completed the purchase of the entire share capital of Acme B.V., based in the Netherlands."),
                         [("Netherlands", "EUR", "bought a business there")])
        self.assertEqual(read("Acme GmbH and Acme PTY Limited are near dormant subsidiaries in Germany and Australia respectively."), [])

    def test_reads_a_plan(self):
        self.assertEqual(read("The directors plan to open a warehouse in Spain in 2027."), [("Spain", "EUR", "plans to set up there")])
        self.assertEqual(read("The group intends to expand into the United States over the next two years."),
                         [("United States", "USD", "plans to set up there")])

    def test_never_an_old_closed_listed_or_home_setup(self):
        for s in ["Acme Inc, a subsidiary company incorporated in the USA, is wholly owned.",   # the subsidiaries note
                  "The group established a subsidiary in France in 2009.",                     # old
                  "The company has no plans to open an office in Germany.",
                  "During the year the company closed its office in France.",
                  "Many of us expanded into new roles in the year.",                           # "us", not the US
                  "The company was incorporated in England and Wales.",
                  "Subsidiaries are entities controlled by the group, including those incorporated in Germany.",
                  "Sales in Germany grew by 12% during the year.",
                  "We will continue to invest in our people in Germany.",
                  "The company opened a new warehouse in Leeds during the year, serving customers in France."]:
            self.assertEqual(read(s), [], s)

    def test_columns_and_reader(self):
        pages = ["Strategic report\n\nDuring the year the company incorporated a new subsidiary, Acme GmbH, in Germany. "
                 "The directors plan to open an office in Canada next year."]
        facts = fx_notes.read(pages)
        cols = fx_notes.columns(facts, "ACME LIMITED", "https://example.org/accounts")
        self.assertEqual(cols["expanding_abroad"], "Germany (EUR): new subsidiary · Canada (CAD): plans to set up there")
        self.assertIn("incorporated a new subsidiary", cols["expanding_abroad_evidence"])
        self.assertIn("expanding_abroad", fx_notes.COLUMNS)



class TestGoingAbroadScan(unittest.TestCase):
    def test_queue_best_first_once_and_rereads_newer_accounts(self):
        from datetime import date
        from tools import going_abroad as ga
        today = date(2026, 12, 16)
        cache = {"01": {"read": "2026-12-01", "filed": "2026-06-01"}, "02": {"read": "2026-12-01", "filed": "2026-06-01"},
                 "03": {"read": "2026-01-01"}}
        cands = ["01", {"n": "02", "filed": "2026-11-30"}, "03", "04", "04"]
        self.assertEqual([n for n, _ in ga.queue_of(cands, cache, today)], ["02", "03", "04"])
        # a find made by an older rule is read again; one made by this rule is not
        old = {"read": "2026-12-15", "filed": "2026-06-01", "expanding_abroad": "France (EUR): entered the market"}
        self.assertTrue(ga.due(old, today))
        self.assertFalse(ga.due({**old, "v": ga.READER}, today))

    def test_a_scheme_growing_abroad_is_not_a_move(self):
        # the hourly scan's first day (16 Dec 2026): a sourcing programme grew in India; the company didn't move there
        self.assertEqual(read("A key area of progress in 2025 and continuing into 2026 is the expansion of our farm level "
                              "sustainability programme in India, which supported 3,840 farms."), [])
        self.assertEqual(read("During the year the Group expanded into Germany with a new sales team."),
                         [("Germany", "EUR", "entered the market")])

    def test_a_list_date_ahead_of_the_filing_is_not_read_every_hour(self):
        import json, os, sys, tempfile
        from datetime import date
        from unittest import mock
        from tools import going_abroad as ga
        def pages(n, key, max_pages):   # the filing read is dated before the Accounts list's date
            return (["During the year the group opened a new office in Singapore."], "pdf", "https://example.org/" + n, "2026-11-01")
        with tempfile.TemporaryDirectory() as d:
            cands, out = os.path.join(d, "c.json"), os.path.join(d, "o.json")
            json.dump([{"n": "01", "filed": "2026-12-01"}], open(cands, "w"))
            with mock.patch.object(ga, "accounts_pages", pages), \
                    mock.patch.object(ga.companies_house, "get_api_key", return_value="k"), \
                    mock.patch.object(ga.pdf, "available", return_value=True), \
                    mock.patch.object(sys, "argv", ["going_abroad.py", "--candidates", cands, "--out", out]):
                ga.main()
            cache = json.load(open(out))["companies"]
        self.assertEqual(ga.queue_of([{"n": "01", "filed": "2026-12-01"}], cache, date.today()), [])
        self.assertEqual(len(ga.queue_of([{"n": "01", "filed": "2027-06-01"}], cache, date.today())), 1)   # newer accounts

    def test_a_slow_company_is_left_and_the_run_still_saves(self):
        import json, os, sys, tempfile, time
        from unittest import mock
        from tools import going_abroad as ga
        def pages(n, key, max_pages):
            if n == "01":
                time.sleep(5)
            return (["During the year the group opened a new office in Singapore."], "pdf", "https://example.org/" + n, "2026-12-01")
        with tempfile.TemporaryDirectory() as d:
            cands, out = os.path.join(d, "c.json"), os.path.join(d, "o.json")
            json.dump(["01", "02"], open(cands, "w"))
            with mock.patch.object(ga, "COMPANY_SECONDS", 1), mock.patch.object(ga, "accounts_pages", pages), \
                    mock.patch.object(ga.companies_house, "get_api_key", return_value="k"), \
                    mock.patch.object(ga.pdf, "available", return_value=True), \
                    mock.patch.object(sys, "argv", ["going_abroad.py", "--candidates", cands, "--out", out]):
                ga.main()
            got = json.load(open(out))["companies"]
        self.assertEqual(sorted(got), ["02"])   # 01 left for the next run, 02 read and saved
        self.assertEqual(got["02"]["v"], ga.READER)

    def test_read_one(self):
        from tools import going_abroad as ga
        got = ga.read_one(["Strategic report\n\nDuring the year the group opened a new office in Singapore."], "https://example.org/a")
        self.assertEqual(got["expanding_abroad"], "Singapore (SGD): new office or site")
        self.assertIn("Singapore", got["evidence"])
        self.assertEqual(ga.read_one(["Turnover rose in the year."], ""), {})


if __name__ == "__main__":
    unittest.main()
