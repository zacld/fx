import { describe, expect, it } from "vitest";
import { callMoments, cardTrigger, goingAbroad, TEST_BLOCKS } from "./format.js";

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
    const t = cardTrigger(row({ accounts_filed_on: new Date().toISOString().slice(0, 10) }));
    expect(["moment", "abroad"]).toContain(t.key);
    expect(cardTrigger(row({ accounts_filed_on: new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10) })))
      .toMatchObject({ key: "abroad", label: "Going abroad", detail: "Germany (EUR): new subsidiary · Canada (CAD): plans to set up there" });
  });

  it("freshly filed: a moment to call, linked to the accounts", () => {
    const m = callMoments(row({ accounts_filed_on: "2026-12-10" }), today);
    expect(m[0]).toMatchObject({ type: "Going abroad", detail: "Accounts filed: Germany (EUR): new subsidiary", url: "https://example.org/accounts" });
    expect(callMoments(row({ accounts_filed_on: "2026-10-01" }), today)).toEqual([]);
  });
});
