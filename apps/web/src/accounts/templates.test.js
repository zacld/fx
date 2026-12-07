import { describe, expect, it } from "vitest";
import { STEP_TEMPLATES, TEMPLATES, fillTemplate, stepTemplate } from "./templates.js";

const r = { company_number: "1", company_name: "ACME WIDGETS LIMITED", finance_contact: "Jane Smith", finance_contact_confidence: "Confirmed",
  turnover_growth: "+28%", main_currency: "USD", currency_source: "forward contracts in the accounts" };

describe("Email templates for the sequence", () => {
  it("fills the personalised FX email from the records, saying where each part came from", () => {
    const e = fillTemplate("personal", r, { USD: { "3m": -4.12, "1m": 1 } });
    expect(e.text).toMatch(/^Morning Jane,/);
    expect(e.text).toMatch(/Acme Widgets's accounts|Acme Widgets’s accounts|ACME|Acme/);
    expect(e.text).toMatch(/\(\+28% on last year\)/);
    expect(e.text).toMatch(/GBP\/USD has moved 4\.1% over the past 3 months/);
    expect(e.sources.join(" ")).toMatch(/ECB/);
  });
  it("leaves placeholders when the records can't support a part", () => {
    const e = fillTemplate("personal", { company_name: "ACME LIMITED" }, {});
    expect(e.text).toMatch(/^Morning \[First name\],/);
    expect(e.text).toMatch(/a real exposure to currency risk/);
    expect(e.text).toMatch(/\[GBP\/currency\]/);
  });
  it("starts each route's email steps with the right template, and keeps no names from the originals", () => {
    expect([stepTemplate("post", 1), stepTemplate("post", 3), stepTemplate("email", 1), stepTemplate("call", 8)]).toEqual(["choc1", "choc2", "intro", "fxdesk"]);
    expect(stepTemplate("email", 18)).toBe("");
    for (const [k, t] of Object.entries(TEMPLATES)) {
      const text = t.text({ first: "[First name]", company: "[Company]", growth: "", swing: "x" });
      expect(text, k).not.toMatch(/Matthew|Simon|Aaron|Amanda|Steve|Bri-Stor|Inventus|First Point/);
    }
    expect(Object.keys(STEP_TEMPLATES)).toEqual(["post", "cold"]);
  });
  it("writes the no-gift intro his way: one line a sentence, a Quick question subject, owned abroad asks where FX is decided", () => {
    const plain = fillTemplate("intro", { company_name: "ACME TRADING LIMITED", turnover_growth: "+31%", fx_gain_loss_gbp: -90000 }, {});
    expect(plain.subject).toBe("Quick question, [First name]");
    expect(plain.text.split("\n")).toEqual(["Hi [First name],", "I hope you're well.",
      "I've taken some time to understand a little more about Acme Trading and wanted to reach out to introduce myself and Investec Bank.",
      expect.stringMatching(/^We work with businesses across their wider banking and treasury requirements/),
      "Would you have 15 minutes over the next couple of weeks for a quick introduction?", "Best,", "Zac"]);
    expect(plain.text).not.toMatch(/\n\n|FX loss|Congratulations/);
    const owned = fillTemplate("intro", { company_name: "ACME UK LIMITED", ultimate_parent: "Acme GmbH", ultimate_parent_country: "Germany" }, {}).text;
    expect(owned).toMatch(/\nAs Acme UK is part of a group based in Germany, out of interest, are your FX decisions made here in the UK or by the group\?\nWould you have 15 minutes/);
  });
});
