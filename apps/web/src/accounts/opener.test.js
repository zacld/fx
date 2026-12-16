import { describe, expect, it } from "vitest";
import { openingLines } from "./opener.js";

const today = new Date("2026-12-16T12:00:00Z");
const base = { company_number: "01234567", company_name: "ACME TOOLS LIMITED", accounts_url: "https://example.org/accounts" };

describe("The email's opening line (rule-based, each from a fact with its source)", () => {
  it("Zac's example: revenue growth, with the year and the figure", () => {
    const [x] = openingLines({ ...base, turnover_gbp: "50471434", turnover_growth: "+24%", turnover_period_end: "2026-03-31", turnover_url: "https://example.org/p5" }, { today, signals: [] });
    expect(x).toMatchObject({ key: "growth", line: "Congratulations on a strong year — revenue up 24% to £50.5m in the year to March 2026.", url: "https://example.org/p5" });
  });

  it("nothing to say, nothing said: no growth under 10%, no falls, no estimates", () => {
    expect(openingLines({ ...base, turnover_gbp: "50000000", turnover_growth: "+4%" }, { today, signals: [] })).toEqual([]);
    expect(openingLines({ ...base, turnover_gbp: "50000000", turnover_growth: "-20%", fx_gain_loss_gbp: "-300000" }, { today, signals: [] })).toEqual([]);
  });

  it("what's new comes first: a move abroad, then a recent deal, then growth", () => {
    const r = { ...base, turnover_gbp: "30000000", turnover_growth: "+15%", accounts_filed_on: "2026-11-01",
      expanding_abroad: "Germany (EUR): new subsidiary", expanding_abroad_evidence: "incorporated Acme GmbH in Germany" };
    const signals = [{ kind: "acquired", at: "2026-11-20", url: "https://example.org/news", title: "Company acquired a business" }];
    const lines = openingLines({ ...r, acquisitions: "BETA PARTS LIMITED" }, { today, signals });
    expect(lines.map((x) => x.key)).toEqual(["abroad", "deal", "growth"]);
    expect(lines[0].line).toBe("Congratulations on setting up a new subsidiary in Germany — I saw it in your latest accounts.");
    expect(lines[1].line).toBe("Congratulations on the acquisition of Beta Parts.");
  });

  it("sales abroad growing, from their own turnover note", () => {
    const [x] = openingLines({ ...base, overseas_turnover_share: "45%", overseas_turnover_share_prior: "35%", turnover_regions: "Europe £10m · North America £5m · United Kingdom £18m" }, { today, signals: [] });
    expect(x.line).toBe("I noticed international sales have grown to 45% of revenue, with Europe and North America leading the way.");
  });
});

describe("opening line: old news isn't used", () => {
  it("growth from accounts over two years old is left out", () => {
    expect(openingLines({ ...base, turnover_gbp: "50000000", turnover_growth: "+30%", turnover_period_end: "2023-12-31" }, { today, signals: [] })).toEqual([]);
  });
});
