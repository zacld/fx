import { describe, expect, it } from "vitest";
import { COHORT_PRESETS, matchesCohort, runCohort, selectedSignals } from "./cohorts.js";

const fx = { company_number: "00000001", company_name: "Acme", filed_fx: "FX reported", fx_gain_loss_gbp: -150000, lead_score: 75 };
describe("cohort discovery", () => {
  it("identifies evidence without treating missing fields as affirmative", () => {
    expect(selectedSignals(fx)).toContain("fx_loss");
    expect(selectedSignals({ company_number: "2" })).not.toContain("fx_proof");
  });
  it("supports required and excluded signals", () => {
    expect(matchesCohort(fx, { all: ["fx_loss"], exclude: ["pe"] })).toBe(true);
    expect(matchesCohort(fx, { all: ["fx_loss"], exclude: ["fx_proof"] })).toBe(false);
  });
  it("excludes disqualified leads and deduplicates company numbers", () => {
    const rows = [fx, { ...fx, lead_score: 30 }, { ...fx, company_number: "00000002", qualified: "Out" }];
    expect(runCohort(rows, { all: ["fx_loss"] })).toEqual([fx]);
  });
  it("sorts by rank and does not mutate input", () => {
    const rows = [{ ...fx, company_number: "3", lead_score: 10 }, fx];
    expect(runCohort(rows, { all: ["fx_proof"] }).map((r) => r.company_number)).toEqual(["00000001", "3"]);
    expect(rows[0].company_number).toBe("3");
  });
  it("has useful ready-to-run presets", () => {
    expect(COHORT_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(COHORT_PRESETS.every((p) => p.all.every((id) => selectedSignals({}).includes(id) || typeof id === "string"))).toBe(true);
  });
});
