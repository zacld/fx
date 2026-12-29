import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dealSignals, recordStatus, signalsByCompany } from "../../api/accounts.mjs";
import { streamStatus } from "../../scripts/status.mjs";
import { blockResults, callMoments, cardTrigger, setKnownSignals, sourceHealth, statusLines, todaysPlan } from "./format.js";
import { momentFigures } from "./AccountsApp.jsx";

const at = "2026-12-13";
const url = "https://example.invalid/record";
const lead = (n) => ({ company_number: n, company_name: `Acme Example ${n} Limited`, lead_score: 90, lead_fit: 60,
  filed_fx_score: 60, turnover_gbp: 40e6, lead_flags: { newFd: true } });
const signal = (kind, extra = {}) => ({ kind, at, url, company_number: "A", ...extra });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(at + "T10:00:00Z")); });
afterEach(() => { setKnownSignals({}); vi.useRealTimers(); });

it("puts a tracked appointment into the 60 ahead of FD, preserves wins and uses the usual marks", () => {
  const rows = [lead("A"), lead("B"), { ...lead("C"), lead_parts: [["Like ACME, which became a meeting", 14]] }];
  setKnownSignals(signalsByCompany(rows.map(r => signal("new_fd", { company_number: r.company_number }))));
  const marks = { verdicts: { B: { verdict: "good", at } } };
  const plan = todaysPlan(rows, marks);
  // a new FD has its own source since 29 Dec 2026 (New FD & PE); wins still claim first
  expect(plan.picks.map(p => [p.r.company_number, p.source])).toEqual(expect.arrayContaining([["A", "fdpe"], ["C", "won"]]));
  expect(plan.picks).toHaveLength(2);
  expect(cardTrigger(rows[0])).toMatchObject({ key: "fdpe", label: "New FD today", url });
  expect(cardTrigger(rows[2]).key).toBe("won");
  expect(blockResults(rows, marks).find(s => s.key === "moment")).toMatchObject({ good: 1, rate: 100 });
  expect(sourceHealth(rows, marks, plan).find(s => s.key === "moment")).toMatchObject({ recentJudged: 1, recentRate: 1 });
});

it("counts one appointment across stream, headline and filing, one switch across charges", () => {
  const row = { ...lead("A"), new_fd_in_accounts: "Finance director appointed 12 December 2026" };
  setKnownSignals(signalsByCompany([signal("news_fd"), signal("new_fd", { url: url + "/officers" }),
    signal("bank_switch"), signal("news_refinance"), signal("new_charge", { title: "New charge to a lender" })]));
  const reasons = callMoments(row);
  expect(reasons).toHaveLength(2);
  expect(reasons.find(x => x.type === "FD / CFO").url).toBe(url + "/officers");
  expect(reasons.find(x => x.type === "Borrowing").detail).toBe("Bank switch");
});

it("observes 14 calendar days and excludes guesses, non-FX jobs and unsafe evidence", () => {
  const row = lead("A");
  setKnownSignals(signalsByCompany([signal("new_fd", { at: "2026-11-30" }), signal("new_owner", { at: "2026-11-29" }),
    signal("hiring_treasury", { at: "2026-12-14" }), signal("new_director"), signal("charge_paid"), signal("new_charge", { title: "New bank charge (refinancing)" }),
    signal("accounts_filed"), signal("hiring_fd"), signal("hiring", { title: "Hiring for work abroad: Export clerk" }),
    signal("news_pe", { url: "javascript:alert(1)" })]));
  expect(callMoments(row).map(x => x.type)).toEqual(["FD / CFO"]);
  vi.advanceTimersByTime(864e5);
  expect(callMoments(row).map(x => x.type)).toEqual(["Treasury / FX hire"]);
  setKnownSignals({});
  const loss = { ...row, lead_flags: { recentLoss: true } };
  expect(callMoments({ ...loss, filed: "December 2026" })).toEqual([]);
  expect(callMoments({ ...loss, filed: at })[0].type).toBe("FX loss");
});

it("links acquisitions to the target's PSC and keeps distinct hiring, funding and owner signals", () => {
  const deals = dealSignals([{ kind: "acquired", date: at, company_number: "A", other_number: "00000002" }]);
  setKnownSignals(signalsByCompany([...deals, signal("hiring", { title: "Hiring for work abroad: FX Analyst" }),
    signal("funding_round"), signal("news_funding"), signal("new_owner"), signal("news_pe")]));
  const moments = callMoments(lead("A"));
  expect(moments.find(x => x.type === "Acquisition").url).toContain("00000002/persons-with-significant-control");
  expect(moments.map(x => x.type).sort()).toEqual(["Acquisition", "Funding", "Ownership", "Treasury / FX hire"]);
});

it("reports actual places, excludes bulk, skips and earlier marks from the breakdown", () => {
  const rows = ["A", "B", "C", "D", "E", "F"].map(lead);
  setKnownSignals(signalsByCompany(rows.map(r => signal("new_fd", { company_number: r.company_number }))));
  const marks = { checks: { B: { review: "skip", review_at: at }, C: { review: "open", review_at: at, bulk: true },
    D: { review: "open", review_at: at } }, verdicts: { E: { verdict: "good", at }, F: { verdict: "good", at: "2026-01-01" } }, lists: {} };
  expect(momentFigures([...rows, rows[0]], marks, [{ r: rows[0] }])).toEqual([{ type: "FD / CFO", fired: 6, reached: 1, good: 1, judged: 2 }]);
});

it("warns once, turns red per stream on consecutive bad runs, then resets", () => {
  const ok = { events: 12, reason: "caught up" };
  const reports = { officers: ok, psc: ok, charges: ok, filings: ok, insolvency: ok };
  const first = streamStatus({ ...reports, psc: { events: 0, reason: "HTTP 401" } });
  expect(first.state).toBe("partial");
  expect(first.note).toContain("HTTP 401");
  const second = streamStatus({ ...reports, psc: { events: 0, reason: "time up" } }, first.streams);
  expect(second.streams.psc).toMatchObject({ streak: 2, issue: "empty" });
  expect(second.streams.officers).toMatchObject({ events: 12, streak: 0 });
  const status = recordStatus({}, "alerts", { ...second, at });
  expect(statusLines(status).find(s => s.job === "alerts").level).toBe("failed");
  const next = streamStatus(reports, second.streams);
  expect(next.state).toBe("ok");
  expect(next.streams.psc.streak).toBe(0);
  expect(streamStatus({}, {}, false).state).toBe("failed");
});
