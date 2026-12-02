import { describe, expect, it } from "vitest";
import { glance } from "./glance.js";

describe("the company page at a glance (Zac, 2 Dec 2026: bank, currencies, turnover, FX hit — concise, at the top)", () => {
  it("gives each key fact one line with its year, and says 'not found' rather than guessing", () => {
    const r = { company_number: "01234567", company_name: "ACME TRADING LIMITED", main_bank: "Barclays Bank UK PLC",
      turnover_gbp: "45000000", turnover_period_end: "2025-12-31", fx_gain_loss_gbp: "-320000", fx_gain_loss_prior_gbp: "-90000",
      currencies_in_accounts: "USD, EUR", fx_forwards: "forward contracts to purchase US$5.2m" };
    const g = Object.fromEntries(glance(r).map((x) => [x.label, x]));
    expect(g["Banks with"].value).toBe("Barclays Bank UK PLC");
    expect(g.Turnover.value).toBe("£45.0m (2025)");
    expect(g["FX hit last year"]).toMatchObject({ value: "£320k loss (2025)", sub: "year before: £90k loss" });
    expect(g.Currencies).toMatchObject({ value: "USD, EUR", sub: "named in its accounts" });
    expect(g.Hedging.value).toMatch(/forward contracts/);
    const empty = Object.fromEntries(glance({ company_number: "07654321" }).map((x) => [x.label, x]));
    expect(empty["Banks with"]).toMatchObject({ value: "not found", missing: true });
    expect(empty["FX hit last year"].missing).toBe(true);
    expect(empty.Hedging.value).toBe("none found");
  });
});
