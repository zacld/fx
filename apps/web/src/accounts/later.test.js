import { describe, expect, it } from "vitest";
import { goodLeadsList, goodMarkOf, heldLater, laterUntil, markClass, markLabel, MARK_HEADINGS, TODAYS_MARKS, todaysList } from "./format.js";
import { REVIEWS } from "../../api/accounts.mjs";
import { OUTCOMES } from "./wrapped.js";

const NAMES = { "00000001": "ACME TOOLS LIMITED", "00000002": "BETA FOODS LIMITED", "00000003": "GAMMA PARTS LIMITED", "00000004": "DELTA WINES LIMITED" };
const row = (n, over = {}) => ({ company_number: n, company_name: NAMES[n], lead_fit: 90, lead_score: 50, filed_fx_score: "3", fx_gain_loss_gbp: "-250000", turnover_gbp: "40000000", ...over });

describe("Good lead, a colleague contacted them in the last year (key 9)", () => {
  const today = new Date("2026-12-16T12:00:00Z");
  const checks = { "00000001": { review: "later", review_at: "2026-12-16T09:00:00Z" }, "00000002": { review: "later", review_at: "2025-11-01T09:00:00Z" } };
  const marks = { checks, verdicts: { "00000003": { verdict: "good", at: "2026-12-10T09:00:00Z" } }, lists: {} };
  const rows = ["00000001", "00000002", "00000003", "00000004"].map((n) => row(n));

  it("is a mark the page and the API take, on key 9", () => {
    expect(TODAYS_MARKS[8][0]).toBe("later");
    expect(REVIEWS).toContain("later");
    expect(OUTCOMES.find(([k]) => k === "later")[2]).toBe("keep");
    expect(MARK_HEADINGS.find(([re]) => re.test("Contacted by a colleague"))[1]).toEqual({ review: "later" });
    expect(markLabel("00000001", marks)).toBe("Good lead, a colleague contacted them in the last year");
  });

  it("counts as a good lead for the learning, but is held off Today, the good leads and the send-out for a year", () => {
    expect(markClass("00000001", marks)).toBe("good");
    expect(todaysList(rows, marks).map((r) => r.company_number)).toEqual(["00000004"]);
    expect(laterUntil("00000001", checks)).toBe("2027-12-16");
    expect(heldLater("00000001", checks, today)).toBe(true);
    expect(goodLeadsList(rows, marks, { today }).map((x) => x.r.company_number).sort()).toEqual(["00000002", "00000003"]);
    expect(goodLeadsList(rows, marks, { held: "only", today }).map((x) => x.r.company_number)).toEqual(["00000001"]);
  });

  it("comes back to the good leads as due again after 12 months, and says when", () => {
    expect(heldLater("00000002", checks, today)).toBe(false);
    expect(goodMarkOf("00000002", marks).label).toMatch(/due again/);
    expect(goodMarkOf("00000001", marks).label).toBe("A colleague contacted them in the last year — back on 2027-12-16");
  });
});
