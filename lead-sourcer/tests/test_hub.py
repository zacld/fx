"""sourcer/hub.py: a UK company's regional role and treasury run here, from its accounts' own words (made-up text)."""
import unittest

from sourcer import hub


def roles(text):
    return [r["role"] for r in hub.text_evidence(text)["regional_roles"]]


class RegionalRoleTest(unittest.TestCase):
    def test_finds_a_regional_role_in_the_uk(self):
        self.assertEqual(roles("The Company acts as the European headquarters for the Acme group and supplies customers "
                               "across 40 countries."), ["European headquarters"])
        self.assertEqual(roles("Its spare parts and service centre in Carlisle supports customers throughout Europe, the "
                               "Middle East and Africa."), ["Spare parts / service hub"])
        self.assertEqual(roles("During the year we opened a shared services centre in Leeds serving the group's European "
                               "businesses."), ["Shared services centre"])
        self.assertEqual(roles("The company is responsible for the group's sales and service across EMEA."),
                         ["Runs sales or service across a region"])

    def test_finds_money_run_here(self):
        self.assertEqual(roles("The Company manages treasury and foreign exchange on behalf of the group's subsidiaries."),
                         ["Runs group treasury"])
        self.assertEqual(roles("Intercompany settlements with fellow subsidiaries are made monthly in euro and US dollars."),
                         ["Intercompany settlements"])

    def test_leaves_out_someone_elses_role_and_policy_wording(self):
        self.assertEqual(roles("The ultimate parent company is Acme Inc, whose global headquarters is in Denver."), [])
        self.assertEqual(roles("The group's European headquarters is located in Munich."), [])
        self.assertEqual(roles("Foreign exchange risk is managed centrally by the parent's group treasury function."), [])
        self.assertEqual(roles("Foreign currency transactions are translated in accordance with the group's shared "
                               "services policy."), [])

    def test_columns(self):
        facts = hub.text_evidence("The Company acts as the European headquarters for the group. The Company manages "
                                  "treasury and foreign exchange on behalf of the group's subsidiaries.")
        cols = hub.columns(facts, "https://example.test/accounts", "accounts 2025")
        self.assertEqual(cols["regional_role"], "European headquarters | Runs group treasury")
        self.assertEqual(cols["regional_role_kind"], "treasury hub")
        self.assertIn("(accounts 2025)", cols["regional_role_evidence"])
        self.assertEqual(hub.columns({}, "x")["regional_role"], "")


if __name__ == "__main__":
    unittest.main()
