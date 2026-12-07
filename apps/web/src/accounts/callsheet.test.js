import { describe, expect, it } from "vitest";
import { callSheet, phoneScript, scriptText } from "./callsheet.js";

// Zac, 1 Dec 2026: "bullet points I can read while / before I call — what type of company, FX exposure, why we are calling"
describe("the call sheet on each Call list card", () => {
  const owned = { company_number: "X1", company_name: "ACME EUROPE LIMITED", sic: "28290", turnover_gbp: "83700000", turnover_growth: "+12%",
    fx_gain_loss_gbp: "-901000", fx_gain_loss_prior_gbp: "1090000", accounts_filed_on: "2026-09-30", overseas_turnover_share: "94%",
    fx_today: "Partly naturally hedged", ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States", main_bank: "HSBC",
    board_line: "2 of 3 directors live in the UK", control_clues: "uk|uk_bankers|Bankers HSBC UK Bank plc", filed_fx_score: 70 };
  const sheet = (r, o) => Object.fromEntries(callSheet(r, o).map((l) => [l.label, l.text]));

  it("says what the company is, why we're calling, its FX, who decides it, the bank, who to ask for and what to ask", () => {
    const s = sheet(owned, { note: "FD is Sam Whitfield, worth a call" });
    expect(s["The company"]).toBe("A machinery manufacturer with £83.7m turnover, up 12% on the year before · owned by Acme Holdings Inc (United States)");
    expect(s["Why we're calling"]).toBe("This week's niche: owned abroad, run from the UK — banks with HSBC · 2 of 3 directors live in the UK");   // owner not repeated
    expect(s["FX exposure"]).toBe("£901k FX loss (accounts filed 30 Sept 2026), after a £1.1m gain the year before · 94% of sales abroad · only partly naturally hedged");
    expect(s["Who decides FX"]).toMatch(/^Owned abroad, but decides in the UK — UK board · its own bankers in the UK$/);
    expect(s["Banks with"]).toBe("HSBC");
    expect(s["Ask for"]).toBe("The Finance Director");
    expect(s.Ask).toMatch(/^Your accounts show a £901k FX loss — how are you managing the currency now\?/);
    expect(s["Your note"]).toBe("FD is Sam Whitfield, worth a call");
    expect(callSheet(owned).map((l) => l.label).slice(0, 3)).toEqual(["The company", "Why we're calling", "FX exposure"]);   // read in this order
  });

  it("names a confirmed contact, says an FX size is an estimate, and asks about forwards it already has", () => {
    const s = sheet({ company_number: "X2", company_name: "BETA FOODS LIMITED", sic: "46390", turnover_gbp: "31000000", main_currency: "EUR",
      currency_direction: "pays suppliers", fx_wallet_low_gbp: "6000000", fx_wallet_high_gbp: "9000000", fx_forwards: "to buy €3m",
      incumbent_bank: "Barclays Bank UK PLC", finance_contact: "Sam Whitfield", finance_contact_role: "Finance Director", finance_contact_confidence: "Confirmed",
      filed_fx_score: 60, lead_flags: { newFd: true, fdWhy: "New finance director: Sam Whitfield (2026-10)" },
      lead_parts: [["New finance director: Sam Whitfield (2026-10)", 20, "timing"]] });
    expect(s["Why we're calling"]).toBe("New finance director — New FD: Sam Whitfield (2026-10)");
    expect(s["FX exposure"]).toBe("main currency EUR (pays suppliers) · FX about £6.0m–£9.0m a year (estimate) · already uses forwards");
    expect(s["Ask for"]).toBe("Sam Whitfield, Finance Director");
    expect(s.Ask).toBe("Who do you use for forwards today — would a second quote be useful?");
    expect(s["Who decides FX"]).toBeUndefined();   // owner not known: nothing guessed
  });

  it("leaves out what the records don't show", () => {
    const s = callSheet({ company_number: "X3", company_name: "GAMMA LIMITED" }).map((l) => l.label);
    expect(s).toEqual(["The company", "Ask for", "Watch"]);   // no FX, no questions about it; "Watch": no turnover filed
    expect(callSheet({ company_number: "X3" }).find((l) => l.label === "Watch").text).toMatch(/^No turnover filed/);
  });
});

// Zac, 7 Dec 2026: his own call script, filled from the records (made-up companies: the repo is public)
describe("the call script", () => {
  it("fills why I'm calling from the records: growth, FX loss, bank, a parent abroad", () => {
    const r = { company_name: "ACME TRADING LIMITED", turnover_growth: "+61%", fx_gain_loss_gbp: -250000, main_bank: "BARCLAYS",
      ultimate_parent: "Acme GmbH", ultimate_parent_country: "Germany" };
    const lines = Object.fromEntries(phoneScript(r, { first: "Sam" }).map((l) => [l.label, l.text]));
    expect(lines.Open).toMatch(/^Good afternoon, am I speaking with Sam\? Hi Sam, it's Zac/);
    expect(lines["Why I'm calling"]).toMatch(/congratulations on the 61% growth/);
    expect(lines["Why I'm calling"]).toMatch(/FX loss of £250k/);
    expect(lines["Why I'm calling"]).toMatch(/owned by Acme GmbH in Germany and you bank with Barclays here .* is FX done here in the UK, or by the parent\?/);
    expect(lines.Ask).toMatch(/mainly spot with Barclays/);
    expect(scriptText(phoneScript(r))).toMatch(/^Open: Good afternoon, am I speaking with \[Name\]\?/);
  });
  it("leaves out a hook with nothing behind it, and never guesses", () => {
    const lines = Object.fromEntries(phoneScript({ company_name: "BETA LTD", turnover_growth: "+4%" }).map((l) => [l.label, l.text]));
    expect(lines["Why I'm calling"]).not.toMatch(/growth|FX loss|bank with/);
    expect(lines.Ask).toMatch(/mainly spot, going as and when/);
  });
});
