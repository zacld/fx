"""GLEIF ownership (sourcer/gleif.py) on small made-up files — no network."""

import io
import os
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sourcer import gleif  # noqa: E402


def zipped(path, text):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("data.csv", text)


class TestGleif(unittest.TestCase):
    def test_direct_chain_and_cycle(self):
        links = {"a": {"direct": "b"}, "b": {"ultimate": "c"}}
        self.assertEqual(gleif.resolve_top(links, "a"), "c")
        links["c"] = {"direct": "a"}
        self.assertEqual(gleif.resolve_top(links, "a"), "")

    def test_owners_from_the_three_files(self):
        d = tempfile.mkdtemp()
        paths = {k: os.path.join(d, f"{k}.zip") for k in ("lei2", "rr", "repex")}
        zipped(paths["lei2"], 'LEI,Entity.LegalName,Entity.LegalAddress.Country,Entity.RegistrationAuthority.RegistrationAuthorityID,'
                              'Entity.RegistrationAuthority.RegistrationAuthorityEntityID\n'
                              'L1,ACME LIMITED,GB,RA000585,1234567\n'
                              'L2,ACME HOLDING GMBH,DE,RA000100,HRB1\n'
                              'L3,BRICKS LIMITED,GB,RA000585,SC123456\n'
                              'L4,OTHER LIMITED,GB,RA000585,07654321\n')
        zipped(paths["rr"], 'Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n'
                            'L1,L2,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nL1,L2,IS_DIRECTLY_CONSOLIDATED_BY,ACTIVE\n')
        zipped(paths["repex"], 'LEI,ExceptionCategory,ExceptionReason\nL3,ULTIMATE_ACCOUNTING_CONSOLIDATION_PARENT,NATURAL_PERSONS\n')
        out = gleif.owners(paths, {"01234567", "SC123456"})
        self.assertEqual(set(out), {"01234567", "SC123456"})   # OTHER isn't tracked
        self.assertEqual((out["01234567"]["ultimate"], out["01234567"]["ultimate_country"], out["01234567"]["uk"]),
                         ("ACME HOLDING GMBH", "Germany", False))
        self.assertEqual((out["SC123456"]["exception"], out["SC123456"]["uk"]), ("owned by individuals (no parent company)", None))

    def test_parent_check_size_countries_top_owner_and_found_by_name(self):
        # made-up groups: a family group in Italy (no LEI on the UK arm: found by the register's owner name), and a big
        # group whose top no one controls
        d = tempfile.mkdtemp()
        paths = {k: os.path.join(d, f"{k}.zip") for k in ("lei2", "rr", "repex")}
        zipped(paths["lei2"], 'LEI,Entity.LegalName,Entity.LegalAddress.Country,Entity.RegistrationAuthority.RegistrationAuthorityID,'
                              'Entity.RegistrationAuthority.RegistrationAuthorityEntityID,Entity.EntityStatus\n'
                              'P1,ACME MACCHINE S.P.A.,IT,RA000407,X1,ACTIVE\n'
                              'C1,ACME MACCHINE FRANCE SAS,FR,RA000189,X2,ACTIVE\n'
                              'B0,BIGCHEM SE,DE,RA000100,X3,ACTIVE\n'
                              'B1,BIGCHEM UK LIMITED,GB,RA000585,7000001,ACTIVE\n'
                              'B2,BIGCHEM US INC,US,RA000001,X4,ACTIVE\n'
                              'B3,BIGCHEM ASIA PTE,SG,RA000002,X5,ACTIVE\n')
        zipped(paths["rr"], 'Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n'
                            'C1,P1,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n'
                            'B1,B0,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nB2,B0,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\nB3,B0,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n')
        zipped(paths["repex"], 'LEI,ExceptionCategory,ExceptionReason\n'
                               'P1,ULTIMATE_ACCOUNTING_CONSOLIDATION_PARENT,NATURAL_PERSONS\n'
                               'B0,ULTIMATE_ACCOUNTING_CONSOLIDATION_PARENT,NO_KNOWN_PERSON\n')
        out, _ = gleif.owners_and_finds(paths, {"09000001", "07000001"}, abroad={"09000001": "Acme Macchine S.p.A. (Italy)"})
        self.assertEqual(out["09000001"]["parent_found_by"], "name")
        self.assertEqual((out["09000001"]["ultimate"], out["09000001"]["top_owner"], out["09000001"]["group_size"], out["09000001"]["group_countries"]),
                         ("ACME MACCHINE S.P.A.", "individuals", 2, 2))
        self.assertEqual((out["07000001"]["top_owner"], out["07000001"]["group_size"], out["07000001"]["group_countries"]),
                         ("no controlling owner", 4, 4))
        self.assertEqual(out["07000001"]["top_lei"], "B0")
        self.assertEqual(out["09000001"]["top_name"], "ACME MACCHINE S.P.A.")
        self.assertEqual(gleif.country_code("The Netherlands"), "NL")
        self.assertEqual(gleif.country_code("Republic of Ireland"), "IE")

    def test_name_matches_in_one_group_are_not_ambiguous(self):
        # made-up: a family's operating company and its holding company (same group key, same country) are one group;
        # two unrelated companies with that key are not
        d = tempfile.mkdtemp()
        paths = {k: os.path.join(d, f"{k}.zip") for k in ("lei2", "rr", "repex")}
        head = ('LEI,Entity.LegalName,Entity.LegalAddress.Country,Entity.RegistrationAuthority.RegistrationAuthorityID,'
                'Entity.RegistrationAuthority.RegistrationAuthorityEntityID,Entity.EntityStatus\n')
        zipped(paths["lei2"], head + 'H1,ACME HOLDING S.P.A.,IT,RA1,X1,ACTIVE\nO1,ACME S.P.A.,IT,RA1,X2,ACTIVE\n')
        zipped(paths["rr"], 'Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n'
                            'O1,H1,IS_ULTIMATELY_CONSOLIDATED_BY,ACTIVE\n')
        zipped(paths["repex"], 'LEI,ExceptionCategory,ExceptionReason\nH1,ULTIMATE_ACCOUNTING_CONSOLIDATION_PARENT,NATURAL_PERSONS\n')
        out, _ = gleif.owners_and_finds(paths, {"09000001"}, abroad={"09000001": "Acme S.p.A. (Italy)"})
        self.assertEqual((out["09000001"]["top_name"], out["09000001"]["top_owner"]), ("ACME HOLDING S.P.A.", "individuals"))
        zipped(paths["lei2"], head + 'H1,ACME HOLDING S.P.A.,IT,RA1,X1,ACTIVE\nO2,ACME S.P.A.,IT,RA1,X3,ACTIVE\n')
        zipped(paths["rr"], 'Relationship.StartNode.NodeID,Relationship.EndNode.NodeID,Relationship.RelationshipType,Relationship.RelationshipStatus\n')
        out, _ = gleif.owners_and_finds(paths, {"09000001"}, abroad={"09000001": "Acme S.p.A. (Italy)"})
        self.assertNotIn("09000001", out)   # two unrelated groups: no answer

    def test_numbers(self):
        self.assertEqual(gleif.normalise_number("1234567"), "01234567")
        self.assertEqual(gleif.normalise_number("SC12345"), "SC012345")
        self.assertEqual(gleif.normalise_number("oc 300001"), "OC300001")


if __name__ == "__main__":
    unittest.main()
