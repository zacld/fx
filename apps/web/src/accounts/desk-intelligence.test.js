import { describe, expect, it } from "vitest";
import { answerDeskQuestion, describeLead, findDeskLeads } from "./desk-intelligence.js";

const acme = { company_number: "00000001", company_name: "ACME FOODS LIMITED", turnover_gbp: 65e6,
  fx_gain_loss_gbp: -200000, filed_fx_score: 70, accounts_url: "https://example.org/acme.pdf",
  turnover_growth: "+25%", fx_niche: "International food imports", lead_score: 92,
  lead_parts: [["FX loss of £200k", 30, "timing"], ["Strong FX proof in its filings", 15, "fit"]] };
const other = { company_number: "00000002", company_name: "ACME LOGISTICS LIMITED", turnover_gbp: 35e6,
  fx_gain_loss_gbp: -50000, filed_fx_score: 60, lead_score: 76, fx_niche: "Transport" };
const overseas = { company_number: "00000003", company_name: "BEECH UK LIMITED", turnover_gbp: 90e6,
  owners: "GLOBAL GMBH (corporate, Germany)", main_bank: "BARCLAYS", incumbent_bank: "Barclays: all-assets debenture",
  board_line: "3 of 4 directors live in UK", fx_forwards: "GBP/EUR forward contracts", lead_score: 70 };
const ctx = { rows: [acme, other, overseas], contacted: {}, lists: {}, checks: {}, verdicts: {},
  today: "2026-12-03", tasks: [] };
describe("local dashboard research assistant", () => {
  it("finds FX loss candidates from existing records with an exact minimum amount", () => {
    const res = answerDeskQuestion("Show 5 companies with FX losses over £100k", ctx);
    expect(res.kind).toBe("results");
    expect(res.items.map((r) => r.company_number)).toEqual(["00000001"]);
    expect(res.text).toMatch(/1 company/);
  });
  it("can combine turnover, sector and FX evidence", () => {
    const res = answerDeskQuestion("Show 5 food companies with FX losses and turnover over £50m", ctx);
    expect(res.items.map((r) => r.company_number)).toEqual(["00000001"]);
    expect(res.text).toMatch(/Turnover at least/);
  });
  it("reuses established ownership/UK-control assessments, not simplified heuristics", () => {
    const res = answerDeskQuestion("Show 5 foreign-owned companies run from the UK", ctx);
    expect(res.items.map((r) => r.company_number)).toContain("00000003");
    expect(res.items.map((r) => r.company_number)).not.toContain("00000001");
  });
  it("excludes contacted and judged-out leads from fresh discovery, without deleting data", () => {
    const c = { ...ctx, contacted: { "00000001": { at: "2026-12-01" } }, verdicts: { "00000002": { verdict: "not_fit" } } };
    expect(answerDeskQuestion("Which leads should I call today?", c).items.map((r) => r.company_number)).toEqual(["00000003"]);
    expect(c.rows).toEqual(ctx.rows);
  });
  it("honours user-owned call lists and marks independently from discovery", () => {
    const c = { ...ctx, lists: { "00000002": { list: "call" } }, contacted: { "00000002": { at: "2026-12-01" } } };
    const res = answerDeskQuestion("Show 5 companies on my call list", c);
    expect(res.items.map((r) => r.company_number)).toEqual(["00000002"]);
  });
  it("summarises a selected lead using existing evidence and available public source links", () => {
    const res = answerDeskQuestion("Summarise this lead", { ...ctx, currentCompany: "00000001" });
    expect(res.kind).toBe("lead");
    expect(res.items[0].reasons.join(" ")).toMatch(/FX loss/);
    expect(res.sources[0].url).toBe("https://example.org/acme.pdf");
    expect(describeLead({ company_number: "00000006", company_name: "EMPTY LTD" }).sources).toEqual([]);
  });
  it("handles company search via the dashboard's existing search function", () => {
    const res = answerDeskQuestion("Find ACME", ctx);
    expect(res.kind).toBe("results");
    expect(res.items.map((r) => r.company_number)).toEqual(["00000001", "00000002"]);
  });
  it("reports saved reminders separately from outreach sequences and contacted follow-ups", () => {
    const task = { id: "t1234567890123456", company_number: "00000001", kind: "follow_up", due: "2026-12-02", created_at: "2026-12-01T10:00:00Z" };
    const res = answerDeskQuestion("What's due today?", { ...ctx, tasks: [task] });
    expect(res.kind).toBe("tasks");
    expect(res.text).toMatch(/1 manual reminders due/);
    expect(res.items[0].company_number).toBe("00000001");
    expect(ctx.rows).toHaveLength(3);
  });
  it("uses real individual review marks for rate, never claims conversion", () => {
    const c = { ...ctx, checks: { "00000001": { review: "mine" }, "00000002": { review: "open" } } };
    const res = answerDeskQuestion("What's my new-lead review rate?", c);
    expect(res.kind).toBe("stats");
    expect(res.text).toMatch(/2 leads judged individually; 50%/);
    expect(res.text).toMatch(/not meeting conversion/);
  });
  it("does not turn an unsupported question into made-up analysis", () => {
    expect(answerDeskQuestion("Forecast the GBP EUR rate next quarter", ctx)).toBeNull();
    expect(answerDeskQuestion("send confidential CRM details", ctx)).toBeNull();
  });
  it("handles 9,474 synthetic leads in a bounded local query", () => {
    const rows = Array.from({ length: 9474 }, (_, i) => ({
      company_number: String(i).padStart(8, "0"), company_name: `SYNTHETIC LTD ${i}`,
      lead_score: i, turnover_gbp: 25e6, fx_gain_loss_gbp: i % 3 === 0 ? -120000 : 0,
    }));
    const start = performance.now();
    const res = findDeskLeads("Show 10 companies with FX losses over £100k", { rows });
    const elapsed = performance.now() - start;
    console.log(`Local assistant 9,474-company FX query: ${elapsed.toFixed(1)} ms`);
    expect(res.items).toHaveLength(10);
    expect(elapsed).toBeLessThan(1500); // generous CI guard, not a phone benchmark
  });
  it("refuses unsupported negative and multi-threshold queries rather than claiming a match", () => {
    expect(answerDeskQuestion("Show companies without FX exposure", ctx).kind).toBe("message");
    expect(answerDeskQuestion("Show companies with FX losses below £100k", ctx).kind).toBe("message");
    expect(answerDeskQuestion("Show companies not in the CRM", ctx).kind).toBe("message");
    expect(answerDeskQuestion("Show companies with FX losses over £50k and turnover above £30m", ctx).kind).toBe("message");
    expect(answerDeskQuestion("Show companies with FX exposure", ctx).kind).toBe("message");
  });

});
