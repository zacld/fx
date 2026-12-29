import { afterEach, expect, it } from "vitest";
import { signalsByCompany } from "../../api/accounts.mjs";
import { filingPlan, priorities } from "../../scripts/filing-plan.mjs";
import { streamStatus, watchStatus } from "../../scripts/status.mjs";
import { callMoments, cardTrigger, setKnownSignals, todaysPlan } from "./format.js";

const at = new Date().toISOString().slice(0, 10);
const url = "https://find-and-update.company-information.service.gov.uk/company/00000011/filing-history/tx11/document?format=pdf&download=0";
const lead = (n, company_name) => ({ company_number: n, company_name, lead_fit: 80, lead_score: 90, filed_fx_score: 65, turnover_gbp: 48e6 });
const marks = { checks: {}, verdicts: {}, contacted: {}, lists: {} };
afterEach(() => setKnownSignals({}));

it("admits UK-named and foreign-owned moment leads without changing other gates", () => {
  const rows = [lead("11", "Acme (UK) Limited"), { ...lead("12", "Example Machines Limited"),
    ultimate_parent: "Example Overseas", ultimate_parent_country: "Italy" },
    { ...lead("13", "Sample Gear Limited"), qualified: "Out" }];
  const signals = rows.map((r, i) => ({ company_number: r.company_number, at, url,
    kind: ["new_fd", "new_charge", "new_owner"][i], title: i === 1 ? "New charge to a lender" : "Appointment" }));
  setKnownSignals(signalsByCompany(signals));
  const plan = todaysPlan([], marks, { abroadRows: rows });
  // the new FD in its own source since 29 Dec 2026 (New FD & PE); the new charge stays a moment
  expect(plan.picks.map(p => [p.source, p.r.company_number]).sort()).toEqual([["fdpe", "11"], ["moment", "12"]]);
  expect(cardTrigger(rows[0])).toMatchObject({ key: "fdpe", url });
  expect(priorities(rows, { ...marks, verdicts: { "14": { verdict: "good" } } }).priority.sort()).toEqual(["11", "12", "14"]);
});

it("uses actual dashboard scores and returns only numbers from the private stores", async () => {
  const data = { latest: { rows: [lead("11", "Acme (UK) Limited")] }, verdicts: { "22": { verdict: "good" } } };
  const store = { get: async key => data[key] };
  const plan = await filingPlan(store, { items: [{ company_number: "11", at, url, kind: "new_fd", title: "New finance director" }] }, {});
  expect(plan.ranked).toEqual(["11"]);
  expect(plan.priority).toContain("22");
});

it("separates new individual controllers from corporate owners and includes historical individual alerts", () => {
  const row = lead("11", "Acme Imports Limited");
  const signal = (kind, title) => ({ company_number: "11", kind, title, at, url });
  setKnownSignals(signalsByCompany([signal("new_owner", "New individual with significant control"), signal("new_owner", "Corporate owner")]));
  expect(callMoments(row).map(m => m.type).sort()).toEqual(["New individual owner", "Ownership"]);
  setKnownSignals(signalsByCompany([signal("new_owner_individual"), signal("fd_left"), signal("shares_allotted"), signal("accounts_filed")]));
  expect(callMoments(row).map(m => m.type).sort()).toEqual(["FD / CFO departure", "Funding", "New individual owner"]);
});

it("keeps watch and stream health independent through failure and recovery", () => {
  const streams = streamStatus(Object.fromEntries(["officers","charges","filings","psc","insolvency"].map(k => [k, { events: 4, reason: "caught up" }])));
  const issue = { checked: 0, waiting: 50, reason: "HTTP 429", refusals: 1 };
  const partial = watchStatus(streams, issue);
  expect(partial.state).toBe("partial");
  const failed = watchStatus(streams, null, partial.watch);
  expect(failed.state).toBe("failed");
  expect(failed.streams.officers.events).toBe(4);
  const ok = watchStatus(streams, { checked: 20, filings: 0 }, failed.watch);
  expect(ok.state).toBe("ok");
  expect(ok.watch.streak).toBe(0);
  expect(watchStatus({ ...streams, state: "failed" }, { checked: 10 }).state).toBe("failed");
});
