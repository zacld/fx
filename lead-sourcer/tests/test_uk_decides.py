"""Owned abroad but run from the UK (29 Nov 2026): the accounts' signs the UK company runs its own money, a natural
hedge stated with its limits, a new owner within 24 months, and UK arms of foreign groups from the LEI register.
Made-up text and companies only."""
import os
import sys
import tempfile
import unittest
import zipfile
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sourcer import control, gleif, incumbent, triggers  # noqa: E402

ACCOUNTS = ("Company information. Bankers HSBC UK Bank plc, 1 High Street, Carlisle. Strategic report. Foreign exchange "
            "fluctuations – the company's principal foreign currency exposure arises from trading with overseas customers "
            "and suppliers. The company achieves a natural hedge of a large proportion of its exposure by both sales and "
            "purchases being in the same currency (US dollars), however, some exposure does still remain. Key management "
            "personnel comprise the executive directors as well as members of the senior management board. The ultimate "
            "parent undertaking is Acme Holdings KK, a company incorporated in Japan.")


class UkDecidesTest(unittest.TestCase):
    def test_the_accounts_signs_it_runs_its_own_money(self):
        kinds = {c["kind"]: c["side"] for c in control.text_clues(ACCOUNTS)}
        self.assertEqual(kinds, {"own_fx_policy": "uk", "uk_bankers": "uk", "uk_management": "uk"})
        # the group's or parent's currency handling isn't the company's own
        self.assertNotIn("own_fx_policy", {c["kind"] for c in control.text_clues(
            "The company manages its foreign currency exposure through the group's central treasury.")})

    def test_a_natural_hedge_with_limits_is_only_partly_one(self):
        self.assertEqual(incumbent.text_evidence(ACCOUNTS)["fx_policy"]["policy"], "Partly naturally hedged")
        self.assertEqual(incumbent.text_evidence("The company is naturally hedged as its sales and purchases are both in "
                                                 "euros.")["fx_policy"]["policy"], "Natural hedge")

    def test_a_new_owner_counts_for_24_months(self):
        owners = [{"name": "ACME HOLDINGS KK", "kind": "corporate", "notified_on": "2025-03-27", "ceased_on": ""}]
        self.assertTrue(any(l.startswith("new owner ACME HOLDINGS KK (2025-03)")
                            for l in triggers.find(owners, [], [], today=date(2026, 11, 29))))
        self.assertFalse(any(l.startswith("new owner") for l in triggers.find(owners, [], [], today=date(2027, 4, 1))))

    def test_uk_arms_of_foreign_groups_from_the_lei_register(self):
        d = tempfile.mkdtemp()
        paths = {k: os.path.join(d, f"{k}.zip") for k in ("lei2", "rr", "repex")}
        def zipped(path, text):
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("data.csv", text)
        zipped(paths["lei2"], "LEI,Entity.LegalName,Entity.LegalAddress.Country,Entity.RegistrationAuthority.RegistrationAuthorityID,"
                              "Entity.RegistrationAuthority.RegistrationAuthorityEntityID,Entity.EntityStatus,Registration.RegistrationStatus\n"
                              "L1,ACME EUROPE LIMITED,GB,RA000585,1234567,ACTIVE,ISSUED\n"
                              "L2,ACME HOLDINGS KK,JP,RA000400,X1,ACTIVE,ISSUED\n"
                              "L3,BRICKS UK LIMITED,GB,RA000585,7654321,ACTIVE,LAPSED\n"
                              "L4,BRICKS GROUP LIMITED,GB,RA000585,1111111,ACTIVE,ISSUED\n"
                              "L5,TRACKED LIMITED,GB,RA000585,2222222,ACTIVE,ISSUED\n"
                              "L6,OLD ARM LIMITED,GB,RA000585,3333333,INACTIVE,ISSUED\n")
        zipped(paths["rr"], "Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n"
                            "L1,L2,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nL3,L4,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n"
                            "L5,L2,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nL6,L2,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n")
        zipped(paths["repex"], "LEI,ExceptionCategory,ExceptionReason\n")
        out, finds = gleif.owners_and_finds(paths, {"02222222"}, finds_max=10)
        self.assertEqual(out["02222222"]["ultimate_country"], "Japan")   # tracked: its owner, as before
        # untracked, owned from abroad, active: the find (a UK-owned one, the tracked one and an inactive one aren't)
        self.assertEqual([(f["company_number"], f["parent"], f["parent_country"], f["lei_status"]) for f in finds],
                         [("01234567", "ACME HOLDINGS KK", "Japan", "ISSUED")])
        rows = gleif.discoveries(finds, "2026-11-29")["rows"]
        self.assertEqual(rows[0]["discovered_by"], "LEI register: UK arm of ACME HOLDINGS KK (Japan)")
        self.assertEqual((rows[0]["source"], rows[0]["filed_fx_score"]), ("lei_register", 50))


if __name__ == "__main__":
    unittest.main()
