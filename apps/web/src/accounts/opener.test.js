import { describe, expect, it } from "vitest";
import { openingLines, roughly } from "./opener.js";

const today = new Date("2026-12-16T12:00:00Z");
const base = { company_number: "01234567", company_name: "ACME STEELS LIMITED", accounts_url: "https://example.org/accounts", sic_codes: "24100" };
const lines = (r) => openingLines({ ...base, ...r }, { today, signals: [] });

describe("The email's opening line: a compliment, with options, each from a sourced fact", () => {
  it("family-run, like Zac's examples, with what it has built", () => {
    const got = lines({ family_run: "2 directors/owners named Whitfield", owners: "Sam Whitfield (individual, England); Jo Whitfield (individual, England)",
      turnover_gbp: "35700000", turnover_growth: "+8%", turnover_period_end: "2026-03-31" }).map((x) => x.line);
    expect(got).toContain("It's great to see an independent, family-run business like Acme Steels doing so well, particularly in the metals industry.");
    expect(got).toContain("Building a family-run business to nearly £36m in turnover is a real achievement, particularly in the metals industry.");
    expect(got).toContain("It's refreshing to see a family-run business like Acme Steels continuing to grow whilst keeping its independence.");
  });

  it("never family-run when another company owns it — from abroad or here", () => {
    const fam = { family_run: "2 directors/owners named Whitfield", turnover_gbp: "35700000" };
    const keys = (r) => lines({ ...fam, ...r }).map((x) => x.key);
    expect(keys({ owners: "Acme Holdings Inc (corporate, United States)", ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States" })).not.toContain("family");
    expect(keys({ owners: "Acme Group Limited (corporate, England)" })).not.toContain("family");
    expect(keys({ owners: "Sam Whitfield (individual, England); Jo Whitfield (individual, England)" })).toContain("family");
  });

  it("revenue growth (Zac's first example), and a mix of angles first", () => {
    const got = lines({ turnover_gbp: "50471434", turnover_growth: "+24%", turnover_period_end: "2026-03-31", turnover_url: "https://example.org/p5",
      family_run: "2 directors/owners named Whitfield", incorporated_on: "1985-04-01" });
    expect(got.map((x) => x.key).slice(0, 3)).toEqual(["family", "growth", "years"]);
    expect(got.find((x) => x.key === "growth")).toMatchObject({ line: "Growing revenue by 24% in a single year is a real achievement — congratulations to the team at Acme Steels.", url: "https://example.org/p5" });
    expect(got.find((x) => x.key === "years").line).toBe("More than 40 years in business is a real achievement — Acme Steels has clearly built something that lasts.");
  });

  it("nothing solid, nothing said: no small growth, no falls, no losses, no old years", () => {
    expect(lines({ turnover_gbp: "50000000", turnover_growth: "+4%" })).toEqual([]);
    expect(lines({ turnover_gbp: "50000000", turnover_growth: "-20%", fx_gain_loss_gbp: "-300000" })).toEqual([]);
    expect(lines({ turnover_gbp: "50000000", turnover_growth: "+30%", turnover_period_end: "2023-12-31" })).toEqual([]);
  });

  it("what's new comes first: a move abroad", () => {
    const [x] = lines({ turnover_gbp: "30000000", turnover_growth: "+15%", accounts_filed_on: "2026-11-01",
      expanding_abroad: "Germany (EUR): new subsidiary", expanding_abroad_evidence: "incorporated Acme GmbH in Germany" });
    expect(x.line).toBe("Congratulations on the new subsidiary in Germany — an exciting step for Acme Steels.");
  });

  it("a deal names the company bought only when the linked article names it", () => {
    const deal = (title) => openingLines({ ...base, acquisitions: "Older Target Ltd; Newer Target Holdings Limited" },
      { today, signals: [{ kind: "acquired", at: "2026-12-01", url: "https://example.org/news", title }] }).find((x) => x.key === "deal");
    // the article is about the newer deal: never the older deal's name beside its link
    expect(deal("Acme Steels buys Newer Target in £5m deal")).toMatchObject({
      line: "Congratulations on the acquisition of Newer Target — an exciting time for Acme Steels.", url: "https://example.org/news" });
    // the article names neither: no name at all
    expect(deal("Acme Steels completes a further acquisition").line)
      .toBe("Congratulations on the recent acquisition — an exciting time for Acme Steels.");
  });

  it("an international business built from the UK, its places said properly", () => {
    const got = lines({ overseas_turnover_share: "45%", overseas_turnover_share_prior: "35%", turnover_regions: "UK and Europe £10m · United States of America £5m · United Kingdom £18m" });
    expect(got[0].line).toBe("Building such a strong international business from the UK is impressive — growing to 45% of sales now overseas, across Europe and the US.");
    expect(lines({ subsidiaries_abroad: "Republic Of Ireland (EUR)" })[0].line).toBe("It's impressive to see a UK business like Acme Steels building a presence in Ireland.");
  });

  it("rounds turnover the way a person would say it", () => {
    expect([roughly(35.7e6), roughly(35.2e6), roughly(1.24e9)]).toEqual(["nearly £36m", "over £35m", "over £1.2bn"]);
  });
});
