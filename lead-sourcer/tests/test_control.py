"""Where finance decisions sit (sourcer/control.py) — no network."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sourcer import control  # noqa: E402


class TestControlClues(unittest.TestCase):
    def kinds(self, text):
        return [(c["side"], c["kind"]) for c in control.text_clues(text)]

    def test_run_from_abroad(self):
        text = ("Financial risk management. The company's treasury activities are managed centrally by the ultimate parent "
                "undertaking. The company participates in a group cash pooling arrangement. Amounts owed to the parent company "
                "are unsecured and repayable on demand. The directors have received a letter of support from the ultimate parent.")
        kinds = self.kinds(text)
        for k in ("group_treasury", "cash_pool", "owed_to_parent", "parent_support"):
            self.assertIn(("abroad", k), kinds)

    def test_parent_takes_the_currency(self):
        # a UK arm invoiced in sterling at a rate the group sets carries no FX of its own (12 Dec 2026 spot check)
        text = ("Foreign exchange risk. The company is exposed to exchange rate fluctuations on purchases from its parent company. "
                "This is managed at group level where an annual euro-sterling exchange rate is set at the start of each year with "
                "the company then being invoiced in sterling.")
        self.assertIn(("abroad", "fx_by_group"), self.kinds(text))
        # its own hedging, in its own words — even under its own name — is the UK's
        self.assertEqual(self.kinds("Acme Machines UK mitigates currency risk through the use of forward contracts."), [("uk", "own_fx_policy")])
        self.assertEqual(self.kinds("the acme group uk mitigates currency risk through forwards."), [])   # not a name: lower case

    def test_listed_parent(self):
        text = ("The ultimate parent undertaking is Acme Hygiene NV which prepares group accounts and is incorporated in Belgium, "
                "with its shares listed on the Euronext Brussels stock exchange.")
        self.assertIn(("abroad", "listed_parent"), self.kinds(text))
        self.assertEqual(self.kinds("Our customers include companies listed on the London Stock Exchange."), [])

    def test_decided_here(self):
        text = "During the year the company renewed its revolving credit facility with HSBC UK Bank plc for a further three years."
        self.assertEqual(self.kinds(text), [("uk", "own_rcf")])
        self.assertEqual(self.kinds("The group's revolving credit facility is held by the parent company in Germany."), [])

    def test_policy_text_and_fields(self):
        self.assertEqual(self.kinds("Accounting policies: cash pooling is defined as the netting of balances under IFRS 9."), [])
        ev = control.text_evidence("Foreign exchange risk is managed centrally by the group treasury in Paris.")
        self.assertTrue(ev["control_clues"].startswith("abroad|fx_by_group|"))
        self.assertEqual(control.text_evidence("Nothing here.")["control_clues"], "")

    def test_board(self):
        self.assertEqual(control.board_line([{"country_of_residence": "England"}, {"country_of_residence": "Netherlands"},
                                             {"country_of_residence": "United Kingdom"}, {}]), "2 of 3 directors live in the UK")
        self.assertEqual(control.board_line([]), "")


class TestUltimateParent(unittest.TestCase):
    def test_reads_the_top_owner_and_country(self):
        got = control.ultimate_parent("The company's immediate parent is Acme Group Limited, a company registered in England. "
                                      "The ultimate parent company is Acme Inc., incorporated in the United States of America.")
        self.assertEqual((got["ultimate_parent"], got["ultimate_parent_country"]), ("Acme Inc.", "United States of America"))
        got = control.ultimate_parent("The ultimate parent undertaking and controlling party is Acme Holding GmbH, a company incorporated in Germany.")
        self.assertEqual(got["ultimate_parent_country"], "Germany")
        self.assertEqual(control.ultimate_parent("The ultimate controlling party is Mr J Smith.")["ultimate_parent"], "")
        self.assertIn("ultimate_parent", control.text_evidence("nothing"))

    def test_named_without_a_country(self):
        up = lambda t: control.ultimate_parent(t)
        got = up("The company's ultimate parent undertaking and controlling party is Acme Holdings Limited.")
        self.assertEqual((got["ultimate_parent"], got["ultimate_parent_country"]), ("Acme Holdings Limited", ""))
        self.assertEqual(up("The parent company is Kestrel Foods Limited.")["ultimate_parent"], "Kestrel Foods Limited")
        self.assertEqual(up("The ultimate parent company is Acme (UK) Group Holdings Ltd.")["ultimate_parent"],
                         "Acme (UK) Group Holdings Ltd")
        # an ultimate parent named without its country beats an immediate one with it
        got = up("The immediate parent undertaking is Acme UK Holdings Limited, registered in England. "
                 "The ultimate parent undertaking is Acme Corporation.")
        self.assertEqual(got["ultimate_parent"], "Acme Corporation")

    def test_a_subsidiary_of(self):
        up = lambda t: control.ultimate_parent(t)
        got = up("The company is a wholly owned subsidiary of Falcon Topco Limited, a company incorporated in Jersey.")
        self.assertEqual((got["ultimate_parent"], got["ultimate_parent_country"]), ("Falcon Topco Limited", "Jersey"))
        got = up("The Company is a wholly-owned subsidiary of Acme GmbH and has taken advantage of the exemption under "
                 "FRS 102 paragraph 33.1A not to disclose transactions with other group members.")
        self.assertEqual(got["ultimate_parent"], "Acme GmbH")

    def test_never_a_person_or_the_group(self):
        for t in ("The ultimate controlling party is Mr J Smith.", "The ultimate controlling party is the Smith family.",
                  "The ultimate controlling party is J Smith and K Smith.",
                  "The directors consider that there is no ultimate controlling party.",
                  "The exemption covers transactions with wholly owned subsidiaries of the group.",
                  "Beta Trading Ltd became a subsidiary of the company in the year.",
                  "Ultimate parent company means the entity that controls the group."):
            self.assertEqual(control.ultimate_parent(t)["ultimate_parent"], "", t)


if __name__ == "__main__":
    unittest.main()
