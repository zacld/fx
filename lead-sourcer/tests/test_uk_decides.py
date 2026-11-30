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

    def test_sister_companies_of_the_groups_he_rates_come_first(self):
        d = tempfile.mkdtemp()
        paths = {k: os.path.join(d, f"{k}.zip") for k in ("lei2", "rr", "repex")}
        def zipped(path, text):
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("data.csv", text)
        head = ("LEI,Entity.LegalName,Entity.LegalAddress.Country,Entity.RegistrationAuthority.RegistrationAuthorityID,"
                "Entity.RegistrationAuthority.RegistrationAuthorityEntityID,Entity.EntityStatus,Registration.RegistrationStatus\n")
        zipped(paths["lei2"], head
               + "P1,ACME HOLDINGS K.K.,JP,RA000400,X1,ACTIVE,ISSUED\n"          # the group of a lead he rates (by its LEI)
               + "P2,ZEBRA GROUP AG,DE,RA000400,X2,ACTIVE,ISSUED\n"             # a group named as an owner (by name)
               + "P3,OTHER CORP INC,US,RA000400,X3,ACTIVE,ISSUED\n"
               + "G1,ACME UK LIMITED,GB,RA000585,2222222,ACTIVE,ISSUED\n"       # tracked: his good lead
               + "S1,ACME PARTS UK LIMITED,GB,RA000585,3333333,ACTIVE,ISSUED\n"  # its sister company
               + "S2,ZEBRA EUROPE LIMITED,GB,RA000585,4444444,ACTIVE,LAPSED\n"   # a sister by the owner's name
               + "N1,AARDVARK UK LIMITED,GB,RA000585,5555555,ACTIVE,ISSUED\n")   # another group: after them
        zipped(paths["rr"], "Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n"
               "G1,P1,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nS1,P1,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n"
               "S2,P2,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nN1,P3,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n")
        zipped(paths["repex"], "LEI,ExceptionCategory,ExceptionReason\n")
        seeds = {"numbers": ["02222222"], "names": ["Zebra Group A.G."]}
        _, finds = gleif.owners_and_finds(paths, {"02222222"}, finds_max=10, seeds=seeds)
        self.assertEqual([(f["company_number"], f["sibling"]) for f in finds],
                         [("03333333", True), ("04444444", True), ("05555555", False)])   # sisters first, lapsed or not
        rows = gleif.discoveries(finds, "2026-11-30")["rows"]
        self.assertEqual(rows[0]["discovered_by"], "LEI register: sister company of a lead you rate — UK arm of ACME HOLDINGS K.K. (Japan)")
        self.assertEqual([r["filed_fx_score"] for r in rows], [60, 60, 50])
        _, plain = gleif.owners_and_finds(paths, {"02222222"}, finds_max=10)   # no seeds: as before
        self.assertEqual([f["company_number"] for f in plain], ["05555555", "03333333", "04444444"])
        self.assertFalse(any(f["sibling"] for f in plain))

    def test_group_key(self):
        self.assertEqual(gleif.group_key("Acme Holdings K.K."), gleif.group_key("ACME HOLDINGS KK"))
        self.assertEqual(gleif.group_key("Kumo Seiki Group Holdings, Ltd."), "KUMO SEIKI")
        self.assertEqual(gleif.group_key("ABC Group Ltd"), "")   # too short to match safely

    def test_lei_finds_never_read_go_first(self):
        import main
        q = lambda n: ({"id": "x"}, {"company_number": n}, None)
        ranked = [q("F1"), q("L1"), q("F2"), q("L2"), q("L3")]
        via = {"L1": {"source": "lei_register", "by": "LEI register: sister company of a lead you rate — UK arm of X"},
               "L2": {"source": "lei_register", "by": "LEI register: UK arm of Y"}, "L3": {"source": "lei_register", "by": "z"},
               "F1": {"source": "job_advert", "by": "job advert"}}
        order, unread, front = main.new_first(ranked, via, known=lambda n: n == "L2", cap=1)
        self.assertEqual([x[1]["company_number"] for x in order], ["L1", "F1", "F2", "L2", "L3"])   # only the unread, up to the cap
        self.assertEqual((unread, [x[1]["company_number"] for x in front]), (2, ["L1"]))
        same, _, none = main.new_first(ranked, via, known=lambda n: True)
        self.assertEqual((same, none), (ranked, []))


if __name__ == "__main__":
    unittest.main()
