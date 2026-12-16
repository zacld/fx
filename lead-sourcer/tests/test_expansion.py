"""Going abroad: what the accounts say the company has just set up abroad, or plans to (sourcer/fx_notes.py)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from sourcer import fx_notes  # noqa: E402


def read(sentence):
    return [(x["country"], x["code"], x["what"]) for x in fx_notes.expansion_items(sentence, 4)]


class TestGoingAbroad(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
