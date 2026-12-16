import { describe, expect, it } from "vitest";
import { abroadOf, callMoments, cardTrigger, goingAbroad, leadFacts, setKnownAbroad, todaysBlocks, TEST_BLOCKS } from "./format.js";

const today = new Date("2026-12-16T12:00:00Z");
const row = (over = {}) => ({ company_number: "01234567", company_name: "ACME LIMITED", accounts_url: "https://example.org/accounts",
  expanding_abroad: "Germany (EUR): new subsidiary · Canada (CAD): plans to set up there", ...over });

describe("Going abroad (accounts say it just set up abroad, or plans to)", () => {
  it("one line per place, from accounts filed in the last year only", () => {
    expect(goingAbroad(row({ accounts_filed_on: "2026-09-01" }), today)).toEqual(["Germany (EUR): new subsidiary", "Canada (CAD): plans to set up there"]);
    expect(goingAbroad(row({ accounts_filed_on: "2025-06-01" }), today)).toEqual([]);
    expect(goingAbroad(row({ expanding_abroad: "" }), today)).toEqual([]);
  });

  it("is a Today source and the card says where", () => {
    expect(TEST_BLOCKS.blocks.some(([k, label]) => k === "abroad" && label === "Going abroad")).toBe(true);
    expect(cardTrigger(row({ accounts_filed_on: new Date().toISOString().slice(0, 10) })).key).toBe("abroad");
    expect(cardTrigger(row({ accounts_filed_on: new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10) })))
      .toMatchObject({ key: "abroad", label: "Going abroad", detail: "Germany (EUR): new subsidiary · Canada (CAD): plans to set up there" });
  });

  it("freshly filed: a moment to call, linked to the accounts", () => {
    const m = callMoments(row({ accounts_filed_on: "2026-12-10" }), today);
    expect(m[0]).toMatchObject({ type: "Going abroad", detail: "Accounts filed: Germany (EUR): new subsidiary", url: "https://example.org/accounts" });
    expect(callMoments(row({ accounts_filed_on: "2026-10-01" }), today)).toEqual([]);
  });

  it("the scan's finds count too, with its own quote, link and filing date", () => {
    setKnownAbroad({ "07654321": { expanding_abroad: "Spain (EUR): new office or site", evidence: "opened an office in Madrid", url: "https://example.org/b", filed: "2026-11-01" } });
    try {
      const r = { company_number: "07654321", company_name: "BETA LIMITED", filed: "2024-01-01" };
      expect(abroadOf(r)).toMatchObject({ what: "Spain (EUR): new office or site", url: "https://example.org/b", filed: "2026-11-01" });
      expect(goingAbroad(r, today)).toEqual(["Spain (EUR): new office or site"]);
      // the row's own reading (the finder's) wins
      expect(abroadOf(row({ company_number: "07654321" })).what).toMatch(/^Germany/);
    } finally { setKnownAbroad({}); }
    expect(goingAbroad({ company_number: "07654321" }, today)).toEqual([]);
  });

  it("its own Today section, first, holding every going-abroad lead", () => {
    expect(TEST_BLOCKS.blocks[0][0]).toBe("abroad");
    const filed = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const rows = Array.from({ length: 60 }, (_, i) => row({ company_number: String(10000000 + i), company_name: `ACME ${i} LIMITED`, accounts_filed_on: filed, lead_fit: 90, lead_score: 100 - i }));
    const blocks = todaysBlocks(rows, {});
    expect(blocks[0].key).toBe("abroad");
    expect(blocks[0].rows.length).toBe(60);   // no FX read from their accounts yet: still in, it's the need before it shows
  });
});
