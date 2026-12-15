import { describe, expect, it } from "vitest";
import { glance } from "./glance.js";
import { findPhrase } from "./format.js";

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
  it("gives the words to Ctrl+F in the filing (Zac, 2 Dec 2026: 'provide the sentence … so I can just search for it')", () => {
    expect(findPhrase('accounts text: "Exchange differences 150,529 41,380"', "fx")).toBe("Exchange differences");
    expect(findPhrase('scanned accounts p25: "Loss/(gain) on foreign exchange (included in cost of sales) 128 (51)"', "fx"))
      .toBe("Loss/(gain) on foreign exchange (included in cost");
    expect(findPhrase("tagged in the accounts", "fx")).toBe("exchange");
    expect(findPhrase("", "turnover")).toBe("Turnover");
    expect(findPhrase("The company uses forward foreign currency contracts to reduce exposure to the variability of rates."))
      .toBe("The company uses forward foreign currency contracts");
    expect(findPhrase("")).toBe("");
    const g = Object.fromEntries(glance({ company_number: "01234567", turnover_gbp: "45000000", fx_gain_loss_gbp: "-320000",
      fx_gain_loss_evidence: 'accounts text: "Exchange differences 320,000 90,000"' }).map((x) => [x.label, x]));
    expect([g.Turnover.find, g["FX hit last year"].find]).toEqual(["Turnover", "Exchange differences"]);
    expect(g["Banks with"].find).toBe("");   // nothing found, nothing to search
  });
});

import { fxPredicted } from "./format.js";
describe("predicted FX a year (15 Dec 2026)", () => {
  it("works back from the FX loss when there's no customs or sales-abroad estimate, and says how", () => {
    const r = { company_number: "OC300001", company_name: "ACME PARTNERS LLP", turnover_gbp: "22100000", fx_gain_loss_gbp: "-243000", fx_gain_loss_prior_gbp: "39000" };
    const p = fxPredicted(r);
    expect([Math.round(p.low), Math.round(p.high)]).toEqual([2430000, 8100000]);
    const g = Object.fromEntries(glance(r).map((x) => [x.label, x]));
    expect(g["Predicted FX"].value).toBe("£2.4m–£8.1m a year");
    expect(g["Predicted FX"].sub).toMatch(/^estimate: its £243k FX loss ÷ a typical 3–10% move/);
  });
  it("prefers the customs estimate, uses last year's result when it's bigger, and shows nothing with nothing to go on", () => {
    expect(fxPredicted({ fx_wallet_low_gbp: "5000000", fx_wallet_high_gbp: "9000000", fx_wallet_basis: "imports 40–80% of cost of sales" }))
      .toMatchObject({ low: 5000000, high: 9000000, basis: "imports 40–80% of cost of sales" });
    expect(fxPredicted({ fx_gain_loss_gbp: "-20000", fx_gain_loss_prior_gbp: "300000" }).basis).toMatch(/^last year's £300k FX gain/);
    expect(fxPredicted({ fx_gain_loss_gbp: "5000" })).toBeNull();
    const g = Object.fromEntries(glance({ company_number: "07654321" }).map((x) => [x.label, x]));
    expect(g["Predicted FX"]).toMatchObject({ value: "not found", missing: true });
  });
});
