import { describe, expect, it } from "vitest";
import { classifyDeskCommand, deskDay, parseDue, proposeDeskCommand, resolveCompany } from "./desk-assistant.js";
const rows = [
  { company_number: "00000001", company_name: "ACME TRADING LIMITED" },
  { company_number: "00000002", company_name: "ACME LOGISTICS LIMITED" },
  { company_number: "00000003", company_name: "BEECH CONSULTING LTD" },
];
const today = "2026-12-03";
describe("desk assistant command interpretation", () => {
  it("uses UK calendar dates and validates relative dates", () => {
    expect(deskDay(new Date("2026-12-03T23:55:00Z"))).toBe("2026-12-03");
    expect(parseDue("tomorrow", today)).toBe("2026-12-04");
    expect(parseDue("next Tuesday", today)).toBe("2026-12-08");
    expect(parseDue("on 12 December", today)).toBe("2026-12-12");
    expect(parseDue("on 2026-12-09", today)).toBe("2026-12-09");
    expect(parseDue("on 2026-02-30", today)).toBe("");
  });
  it("distinguishes call list from a call due today and follow-up", () => {
    expect(classifyDeskCommand("Add this lead to my call list", today)).toMatchObject({ intent: "call_list", due: "" });
    expect(classifyDeskCommand("call this lead today", today)).toMatchObject({ intent: "call", due: today });
    expect(classifyDeskCommand("remind me to follow up with this lead next Tuesday", today)).toMatchObject({ intent: "follow_up", due: "2026-12-08" });
    expect(classifyDeskCommand("follow up with this lead", today).error).toMatch(/Which day/);
  });
  it("does not assume a company from ambiguous names", () => {
    const x = proposeDeskCommand("Add Acme to my call list", rows, "", today);
    expect(x.ambiguous).toBe(true);
    expect(x.companies).toHaveLength(2);
    expect(x.company).toBe(null);
  });
  it("uses explicit company number or current page context", () => {
    expect(proposeDeskCommand("Call 00000003 today", rows, "", today).company.company_number).toBe("00000003");
    expect(proposeDeskCommand("Follow up with this lead next Tuesday", rows, "00000003", today).company.company_number).toBe("00000003");
    expect(proposeDeskCommand("Follow up with this lead next Tuesday", rows, "", today).error).toMatch(/couldn't identify/);
  });
  it("never executes unsupported tasks or invents a company", () => {
    expect(proposeDeskCommand("send an email to Acme now", rows, "", today).error).toMatch(/Try:/);
    expect(proposeDeskCommand("call 99999999 today", rows, "", today).error).toMatch(/identify/);
    expect(resolveCompany("this company", rows, "00000002").matches).toHaveLength(1);
  });
  it("never mistakes action words for company names", () => {
    const special = [...rows, { company_number: "00000004", company_name: "CALL LIMITED" }, { company_number: "00000005", company_name: "TODAY LIMITED" }];
    expect(proposeDeskCommand("Call this lead today", special, "00000003", today).company.company_number).toBe("00000003");
    expect(proposeDeskCommand("call today", special, "", today).error).toMatch(/identify/);
  });

});
