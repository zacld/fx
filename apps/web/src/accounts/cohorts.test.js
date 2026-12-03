import { describe, expect, it } from "vitest";
import { COHORT_PRESETS, COHORT_SIGNALS, cohortRecord, companySignals, jobsByCompany, matchesCohort, recordLine, runCohort, selectedSignals } from "./cohorts.js";
import { applyCohorts } from "../../api/accounts.mjs";

// made-up companies (the repo is public)
const fx = { company_number: "00000001", company_name: "ACME TRADING LIMITED", filed_fx: "FX loss £150k (+25) | turnover by region (+20)", filed_fx_score: 60,
  fx_gain_loss_gbp: -150000, fx_gain_loss_prior_gbp: 20000, turnover_gbp: 30e6, turnover_growth: "+31%", lead_score: 75 };
const owned = { ...fx, company_number: "00000002", owners: "ACME GMBH (corporate, Germany)", main_bank: "BARCLAYS", incumbent_bank: "Barclays: all-assets debenture",
  board_line: "3 of 4 directors live in UK", fx_forwards: "Forward contracts of US$500k", lead_score: 60 };

describe("prospect cohorts", () => {
  it("says why each signal fired, from the record it read, and treats a missing field as not shown", () => {
    const s = Object.fromEntries(companySignals(fx).map((x) => [x.id, x.why]));
    expect(s.fx_loss).toMatch(/FX loss £150k/);
    expect(s.fx_swing).toMatch(/FX loss £150k, was a gain of £20k/);
    expect(s.growth).toBe("Turnover +31%");
    expect(s.fx_strong).toBe("FX loss £150k");
    expect(selectedSignals({ company_number: "2" })).toEqual([]);
    expect(selectedSignals({ ...fx, fx_gain_loss_prior_gbp: "" })).not.toContain("fx_swing");   // no prior year: no swing claimed
  });
  it("owned abroad but run from the UK needs a UK bank, board or own hedging — not just a UK company", () => {
    expect(selectedSignals(owned)).toEqual(expect.arrayContaining(["foreign_owned", "uk_control", "hedging"]));
    expect(selectedSignals(fx)).not.toContain("uk_control");
    expect(selectedSignals({ ...owned, control_clues: "x|group_treasury|the group manages treasury" })).not.toContain("uk_control");
  });
  it("a new FD is one in post, not an advert for one", () => {
    expect(selectedSignals({ ...fx, lead_flags: { newFd: true, fdWhy: "New finance director (In the news)" } })).toContain("new_fd");
    expect(selectedSignals({ ...fx, lead_flags: { newFd: true, fdWhy: "Hiring a finance director (advert)" } })).not.toContain("new_fd");
  });
  it("reads the job adverts by company number, with the advert's link", () => {
    const jobs = jobsByCompany({ employers: [{ company_number: "00000001", adverts: [{ title: "Treasury Analyst", date: "2026-12-01", source: "Reed", kind: "treasury", link: "https://example.com/a" }] }, { adverts: [{ kind: "treasury" }] }] });
    const hire = companySignals(fx, { jobs }).find((x) => x.id === "treasury_hiring");
    expect(hire).toMatchObject({ why: "Treasury Analyst (2026-12-01, Reed)", url: "https://example.com/a" });
    expect(selectedSignals(owned, { jobs })).not.toContain("treasury_hiring");
  });
  it("requires, excludes, sizes, leaves out the out-of-play and lists each company once, best score first", () => {
    expect(matchesCohort(fx, { all: ["fx_loss"], exclude: ["pe"] })).toBe(true);
    expect(matchesCohort(fx, { all: ["fx_loss"], exclude: ["fx_strong"] })).toBe(false);
    expect(matchesCohort(fx, { all: ["fx_loss"], minTurnover: 50e6 })).toBe(false);
    const rows = [{ ...fx, lead_score: 10, company_number: "3" }, fx, { ...fx, lead_score: 1 }, { ...fx, company_number: "4", qualified: "Out" }];
    expect(runCohort(rows, { all: ["fx_loss"] }).map((r) => r.company_number)).toEqual(["00000001", "3"]);
    expect(rows[0].company_number).toBe("3");   // input untouched
  });
  it("scores an idea from his marks the way the feedback loop does, against his usual rate", () => {
    const n = (i) => String(i).padStart(8, "0");
    const rows = Array.from({ length: 20 }, (_, i) => ({ ...fx, company_number: n(i), fx_gain_loss_gbp: i < 10 ? -1 : 1 }));
    const verdicts = {}, checks = {};
    for (let i = 0; i < 10; i += 1) if (i < 5) verdicts[n(i)] = { verdict: "good" }; else checks[n(i)] = { review: "open" };
    for (let i = 10; i < 20; i += 1) checks[n(i)] = { review: "open" };
    checks[n(9)] = { review: "open", bulk: true };   // a pasted list isn't his judgement
    const rec = cohortRecord(runCohort(rows, { all: ["fx_loss"] }), rows, { checks, verdicts });
    expect(rec).toMatchObject({ matches: 10, judged: 9, good: 5, taken: 4, share: 56, usual: 26, lift: "better", unjudged: 0 });
    expect(recordLine(rec)).toMatch(/9 judged: 5 new, 4 already open, 0 not a fit — 56% new, better than your usual 26%/);
    expect(cohortRecord(rows.slice(0, 2), rows, { checks, verdicts }).lift).toBe("too few");
  });
  it("every preset uses real signals", () => {
    const ids = new Set(COHORT_SIGNALS.map((s) => s.id));
    expect(COHORT_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const p of COHORT_PRESETS) expect([...p.all, ...p.exclude].every((id) => ids.has(id))).toBe(true);
  });
  it("saves, renames and removes his cohorts on the server — signal ids only", () => {
    let { cohorts } = applyCohorts([], { cohort_save: { name: " Growing  with FX ", all: ["growth", "fx_strong"], exclude: [], min_turnover: 20e6 } }, "t");
    expect(cohorts).toEqual([{ id: expect.stringMatching(/^c/), name: "Growing with FX", all: ["growth", "fx_strong"], exclude: [], min_turnover: 20e6, saved_at: "t" }]);
    const id = cohorts[0].id;
    ({ cohorts } = applyCohorts(cohorts, { cohort_save: { id, name: "Growing with FX", all: ["growth"], exclude: ["pe"] } }));
    expect(cohorts).toHaveLength(1);
    expect(cohorts[0]).toMatchObject({ id, all: ["growth"], exclude: ["pe"] });
    expect(applyCohorts(cohorts, { cohort_save: { name: "x", all: [] } }).error).toBeTruthy();
    expect(applyCohorts(cohorts, { cohort_save: { name: "x", all: ["DROP TABLE"] } }).error).toBeTruthy();
    expect(applyCohorts(cohorts, { cohort_remove: id }).cohorts).toEqual([]);
  });
});
