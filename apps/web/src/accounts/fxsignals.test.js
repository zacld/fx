import { describe, expect, it } from "vitest";
import { FX_SIGNAL_WEIGHTS, currencyCodes, fxInsight, fxSignals } from "./fxsignals.js";
import { SORTS, sortRows } from "./format.js";

const today = Date.parse("2026-12-02T12:00:00Z");
// made-up companies only (public repo)
const hedger = {
  company_number: "01234567", company_name: "ACME TRADING LIMITED", incorporated_on: "2004-03-01", turnover_gbp: "45000000",
  accounts_filed_on: "2026-09-30", accounts_url: "https://find-and-update.company-information.service.gov.uk/company/01234567/filing-history/X/document",
  hmrc_import_months: 11, hmrc_export_months: 4, hmrc_goods: "Clothing", hmrc_match: "name and postcode",
  fx_gain_loss_gbp: "-320000", fx_gain_loss_prior_gbp: "-90000", fx_gain_loss_evidence: "Foreign exchange losses 320,000 (2025: 90,000)",
  fx_forwards: "forward contracts to purchase US$5.2m", fx_forwards_evidence: "The company uses forward foreign currency contracts to manage its exposure to the US dollar.",
  currencies_in_accounts: "USD, EUR", main_bank: "Barclays Bank UK PLC", incumbent_bank: "BARCLAYS BANK UK PLC",
};

describe("FX signals (public records only)", () => {
  it("scores each signal with its points, evidence, link and Recorded label (Zac, 2 Dec 2026)", () => {
    const fx = fxSignals(hedger, { today });
    expect(fx.items.map((x) => [x.key, x.points, x.type])).toEqual([
      ["hmrcTrader", 25, "recorded"], ["fxGainLoss", 20, "recorded"], ["fxGainLossGrowing", 5, "recorded"],
      ["hedging", 20, "recorded"], ["currencies", 10, "recorded"], ["sizeBand", 15, "recorded"]]);
    expect(fx.score).toBe(95);
    expect(fx.confidence).toBe("high");
    expect(fx.hedging).toMatchObject({ value: true });
    expect(fx.items.find((x) => x.key === "hedging").evidence).toMatch(/^The company uses forward foreign currency contracts/);   // the whole sentence
    expect(fx.currencies).toMatchObject({ codes: ["USD", "EUR"], type: "recorded" });
  });
  it("only marks a foreign parent down where the records lean to group treasury abroad", () => {
    const owned = { ultimate_parent: "Kumo Seiki KK", ultimate_parent_country: "Japan" };
    const run = fxSignals({ ...hedger, ...owned, fx_forwards: "", fx_forwards_evidence: "", main_bank: "", incumbent_bank: "",
      board_line: "0 of 3 directors live in the UK" }, { today });
    expect(run.items.find((x) => x.key === "groupTreasury")).toMatchObject({ points: FX_SIGNAL_WEIGHTS.groupTreasury, type: "estimate" });
    // owned abroad but banks, hedges and decides in the UK (like the good leads of 30 Nov): no points off
    const decides = fxSignals({ ...hedger, ...owned, board_line: "3 of 3 directors live in the UK" }, { today });
    expect(decides.items.some((x) => x.key === "groupTreasury")).toBe(false);
  });
  it("labels customs-based currencies and FX-sized companies as estimates, and needs 2+ years trading", () => {
    const fx = fxSignals({ company_number: "07654321", incorporated_on: "2025-06-01", turnover_gbp: "40000000",
      import_currencies: "USD", export_currencies: "EUR", currency_source: "customs codes" }, { today });
    expect(fx.currencies).toMatchObject({ codes: ["USD", "EUR"], type: "estimate" });
    expect(fx.items.find((x) => x.key === "currencies").type).toBe("estimate");
    expect(fx.items.some((x) => x.key === "sizeBand")).toBe(false);   // trading under 2 years
    expect(fx.confidence).toBe("low");
    expect(fxSignals({}, { today })).toMatchObject({ score: 0, items: [], confidence: "low" });
  });
  it("reads currency codes and names, sterling aside", () => {
    expect(currencyCodes("US dollar and euro balances; sterling; JPY 4m; €2m")).toEqual(["JPY", "USD", "EUR"]);
    expect(currencyCodes("GBP only")).toEqual([]);
  });
  it("sorts the lead list by FX score", () => {
    const rows = [{ ...hedger, company_number: "A", rank: 2, hmrc_import_months: 0, hmrc_export_months: 0 }, { ...hedger, company_number: "B", rank: 1 }, { company_number: "C", rank: 0 }];
    expect(SORTS.fxSignals.label).toBe("FX score (signals)");
    expect(sortRows(rows, "fxSignals").map((r) => r.company_number)).toEqual(["B", "A", "C"]);
  });
  it("writes the FX insight from the facts — a summary and the factors for and against, nothing a record doesn't say", () => {
    const x = fxInsight({ ...hedger, fx_forwards: "", fx_forwards_evidence: "", fx_wallet_low_gbp: "6000000", fx_wallet_high_gbp: "9000000" }, { today });
    expect(x.summary).toBe("It imports through customs 11 months a year and exports 4 months (Clothing). Its latest accounts show an FX loss of £320k, "
      + "up from £90k lost the year before. It deals in USD, EUR; no hedging found in its filings.");
    expect(x.positives.map((f) => f.text)).toContain("An FX loss and no hedging named — the cost of unmanaged FX is on its books");
    expect(x.positives.find((f) => /FX a year/.test(f.text)).type).toBe("estimate");
    const run = fxInsight({ ...hedger, ultimate_parent: "Kumo Seiki KK", ultimate_parent_country: "Japan", fx_forwards: "", main_bank: "", incumbent_bank: "",
      control_clues: "abroad|cash_pool|The company is part of the group's cash pool arrangement." }, { today });
    expect(run.negatives[0].text).toBe("The records lean to group treasury abroad running its money");
    expect(run.summary).toMatch(/Owned from Japan \(Kumo Seiki KK\); likely run from abroad\.$/);
    expect(fxInsight({}, { today })).toMatchObject({ summary: "", positives: [], negatives: [{ text: "Nothing about FX in its filings or customs records yet" }] });
  });
  it("review fixes: hedging only with an instrument, a known age, mixed currencies, converted turnover an estimate", () => {
    const base = { company_number: "01234567", incorporated_on: "2004-03-01" };
    const clue = (q) => ({ ...base, control_clues: `uk|own_fx_policy|${q}` });
    expect(fxSignals(clue("The company monitors its currency exposure closely."), { today }).hedging.value).toBe(null);
    expect(fxSignals(clue("The company is naturally hedged as sales and purchases are both in euros and uses no forwards."), { today }).hedging.value).toBe(null);
    expect(fxSignals(clue("The company uses forward foreign currency contracts to reduce exposure."), { today }).hedging.value).toBe(true);
    // no incorporation date: no size points
    expect(fxSignals({ turnover_gbp: "45000000" }, { today }).items.some((x) => x.key === "sizeBand")).toBe(false);
    // USD in its accounts, EUR from what it exports: both, as an estimate
    const mixed = fxSignals({ ...base, currencies_in_accounts: "USD", export_currencies: "EUR" }, { today });
    expect(mixed.currencies).toMatchObject({ codes: ["USD", "EUR"], type: "estimate" });
    expect(mixed.items.find((x) => x.key === "currencies").type).toBe("estimate");
    expect(fxSignals({ ...base, currency_source: "customs codes", import_currencies: "USD" }, { today }).currencies.url).toMatch(/uktradeinfo/);
    // turnover converted from another currency: an estimate, with its amount
    const conv = fxSignals({ ...base, turnover_foreign_gbp: "60000000" }, { today }).items.find((x) => x.key === "sizeBand");
    expect(conv).toMatchObject({ type: "estimate" });
    expect(conv.value).toMatch(/about £60\.0m \(converted/);
    expect(currencyCodes("Borrowings in Canadian dollars")).toEqual(["CAD"]);
    expect(currencyCodes("European brand distributor, USD")).toEqual(["USD"]);
  });
});
