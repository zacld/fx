// Prospect cohorts (Sellbird-inspired, written independently — no Sellbird code): combine the public-record signals the
// dashboard already holds to test a sourcing idea ("foreign-owned, run from the UK, hiring treasury") and see, from
// Zac's own marks, whether that kind of company turns out to be a new prospect more often than his usual. Read-only over
// the lead rows: nothing here changes a score, a mark or a list. No AI, no network, no bank data.
//
// Each signal says why it fired, from the record it read — the filing line, the register's owner, the job advert —
// so a result never rests on a bare tag. A field the record doesn't have is "not shown", never a "no".
import { financeSeat, foreignOwner, runFromUk } from "./control.js";
import { markClass } from "./format.js";

const gbp = (n) => {
  const v = Math.abs(Number(n) || 0);
  return v >= 1e6 ? `£${(v / 1e6).toFixed(1)}m` : `£${Math.round(v / 1e3)}k`;
};
const pct = (s) => Number(String(s || "").replace(/[^\d.-]/g, "")) || 0;
const first = (s, n = 140) => String(s || "").split(" | ")[0].replace(/\s*\(\+\d+\)\s*$/, "").slice(0, n);
// Job adverts (the Job adverts tab, ?view=jobs) for a company, by kind: currency / treasury / trade / fd / abroad
const advertsOf = (r, jobs, kinds) => (jobs?.[r.company_number] || []).filter((a) => kinds.includes(a.kind));
const advertWhy = (ads) => ads.length ? `${ads[0].title} (${ads[0].date}, ${ads[0].source})${ads.length > 1 ? ` + ${ads.length - 1} more` : ""}` : "";

// {id, label, group, why(r, ctx) → "" when it doesn't fire, else the evidence in a line, url?(r, ctx)}
export const COHORT_SIGNALS = [
  { id: "fx_strong", group: "FX", label: "Strong FX proof in its accounts",
    why: (r) => (Number(r.filed_fx_score) >= 50 ? first(r.filed_fx) : "") },
  { id: "fx_loss", group: "FX", label: "Reported an FX loss",
    why: (r) => (Number(r.fx_gain_loss_gbp) < 0 ? `FX loss ${gbp(r.fx_gain_loss_gbp)}${r.turnover_period_end ? ` (year to ${String(r.turnover_period_end).slice(0, 7)})` : ""}` : "") },
  { id: "fx_swing", group: "Change", label: "FX line swung sharply year on year",
    why: (r) => {
      const now = Number(r.fx_gain_loss_gbp), before = Number(r.fx_gain_loss_prior_gbp);
      if (!Number.isFinite(now) || !Number.isFinite(before) || r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "") return "";
      const swing = Math.abs(now - before);
      return swing >= 100_000 && swing >= 2 * Math.max(Math.abs(before), 1) ? `FX ${now < 0 ? "loss" : "gain"} ${gbp(now)}, was ${before < 0 ? "a loss of" : "a gain of"} ${gbp(before)}` : "";
    } },
  { id: "hedging", group: "FX", label: "Already hedges (forwards)",
    why: (r) => (r.fx_forwards ? first(r.fx_forwards) : /^Uses/i.test(r.fx_today || "") ? first(r.fx_today) : "") },
  { id: "foreign_owned", group: "Ownership", label: "Owned from abroad",
    why: (r) => { const o = foreignOwner(r); return o ? `Owned from ${o.country} (${o.name})` : ""; } },
  { id: "uk_control", group: "Ownership", label: "Owned abroad, decides in the UK",
    why: (r) => {
      const run = runFromUk(r), seat = financeSeat(r);
      if (!run.owner || run.groupRun || !(run.strict || seat.lean === "uk")) return "";
      return [run.bank && `UK bank: ${run.bank}`, run.board && `board: ${run.board}`, ...seat.signs.filter((s) => s.points > 0).map((s) => s.text)]
        .filter(Boolean).slice(0, 2).join("; ");
    } },
  { id: "pe", group: "Ownership", label: "Private-equity backed",
    why: (r) => (r.lead_flags?.peBacked || r.pe_backed ? (r.pe_sponsor ? `Backed by ${r.pe_sponsor}` : "PE-backed on its record") : "") },
  { id: "international_ops", group: "Operations", label: "Subsidiaries abroad",
    why: (r) => (String(r.subsidiaries_abroad || "").trim() ? `Subsidiaries in ${first(r.subsidiaries_abroad, 100)}` : "") },
  { id: "regional_hub", group: "Operations", label: "UK regional HQ or treasury role",
    why: (r) => (r.regional_role_kind ? first(r.regional_role || r.regional_role_kind) : "") },
  { id: "new_fd", group: "Change", label: "New finance director",
    // an advert for an FD is hiring, not a new FD in post: that's "Hiring a finance lead"
    why: (r) => (r.lead_flags?.newFd && !/^Hiring/i.test(r.lead_flags.fdWhy || "") ? first(r.lead_flags.fdWhy || "New FD on its record")
      : r.new_fd_in_accounts ? first(r.new_fd_in_accounts_evidence || "New FD in its accounts") : "") },
  { id: "growth", group: "Change", label: "Turnover up 20%+",
    why: (r) => (pct(r.turnover_growth) >= 20 ? `Turnover ${r.turnover_growth}` : "") },
  { id: "treasury_hiring", group: "Hiring", label: "Hiring for treasury, FX or currency work",
    why: (r, ctx) => advertWhy(advertsOf(r, ctx?.jobs, ["treasury", "currency"])),
    url: (r, ctx) => advertsOf(r, ctx?.jobs, ["treasury", "currency"])[0]?.link || "" },
  { id: "fd_hiring", group: "Hiring", label: "Hiring a finance lead",
    why: (r, ctx) => advertWhy(advertsOf(r, ctx?.jobs, ["fd"])),
    url: (r, ctx) => advertsOf(r, ctx?.jobs, ["fd"])[0]?.link || "" },
  { id: "teams_abroad", group: "Hiring", label: "Adverts for teams abroad or trade roles",
    why: (r, ctx) => advertWhy(advertsOf(r, ctx?.jobs, ["abroad", "trade"])),
    url: (r, ctx) => advertsOf(r, ctx?.jobs, ["abroad", "trade"])[0]?.link || "" },
];
const BY_ID = Object.fromEntries(COHORT_SIGNALS.map((s) => [s.id, s]));
export const signalLabel = (id) => BY_ID[id]?.label || id;

// The ideas to start from: Zac's plan (3 Dec 2026), each a hypothesis about where new prospects are.
export const COHORT_PRESETS = [
  { id: "uk-control", name: "Foreign-owned, run from the UK", all: ["foreign_owned", "uk_control"], exclude: [] },
  { id: "uk-control-fx", name: "Foreign-owned, run from the UK, FX proof", all: ["uk_control", "fx_strong"], exclude: [] },
  { id: "finance-change", name: "A new FD in post", all: ["new_fd"], exclude: [] },
  { id: "fx-swing", name: "FX swung hard last year", all: ["fx_swing"], exclude: [] },
  { id: "treasury-hiring", name: "Hiring for treasury or FX", all: ["treasury_hiring"], exclude: [] },
  { id: "international", name: "Subsidiaries abroad and FX proof", all: ["international_ops", "fx_strong"], exclude: ["foreign_owned"] },
  { id: "pe-fx", name: "PE-backed with an FX loss", all: ["pe", "fx_loss"], exclude: [] },
  { id: "growth-fx", name: "Growing 20%+ with FX proof", all: ["growth", "fx_strong"], exclude: [] },
];
export const MIN_TURNOVERS = [0, 10e6, 20e6, 25e6, 50e6];

// Job adverts by company number, from the Job adverts store ({employers: [{company_number, adverts}]})
export function jobsByCompany(jobs = {}) {
  const out = {};
  for (const e of jobs?.employers || []) if (e.company_number) (out[e.company_number] ||= []).push(...(e.adverts || []));
  return out;
}

// [{id, label, why, url}] for every signal a company shows
export function companySignals(r = {}, ctx = {}) {
  const out = [];
  for (const s of COHORT_SIGNALS) {
    const why = s.why(r, ctx);
    if (why) out.push({ id: s.id, label: s.label, why, url: s.url ? s.url(r, ctx) : "" });
  }
  return out;
}
export const selectedSignals = (r, ctx = {}) => companySignals(r, ctx).map((s) => s.id);

const outOfPlay = (r) => !r || r.dropped || r.qualified === "Out";
export function matchesCohort(r, { all = [], exclude = [], minTurnover = 0 } = {}, ctx = {}) {
  if (outOfPlay(r)) return false;
  if (minTurnover && !((Number(r.turnover_gbp) || 0) >= minTurnover)) return false;
  return all.every((id) => BY_ID[id]?.why(r, ctx)) && exclude.every((id) => !BY_ID[id]?.why(r, ctx));
}
// Matching companies, best lead score first, one row per company
export function runCohort(rows = [], query = {}, ctx = {}, { limit = Infinity } = {}) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set(), out = [];
  for (const r of rows) {
    if (!r?.company_number || seen.has(r.company_number) || !matchesCohort(r, query, ctx)) continue;
    seen.add(r.company_number);
    out.push(r);
  }
  return out.sort((a, b) => (Number(b.lead_score) || 0) - (Number(a.lead_score) || 0)).slice(0, limit);
}

// How a cohort has done, from Zac's own marks — counted the way the feedback loop counts them (format.js
// reviewLearnings): a judged company is a new prospect ("good": Good lead, Mine), already open ("taken": Open lead,
// on a list), or not a fit ("bad": Not a fit, Owned abroad); skips (no FD found) and pasted bulk lists don't count.
// {matches, judged, good, taken, bad, share, usual, unjudged, lift: "better" | "worse" | "same" | "too few"}.
export const COHORT_MIN_JUDGED = 5;
export function cohortRecord(matches = [], allRows = [], marks = {}) {
  const cls = (r) => {
    const n = r.company_number;
    if (marks.checks?.[n]?.bulk || marks.verdicts?.[n]?.bulk) return null;
    const c = markClass(n, marks);
    return c === "neutral" ? null : c;
  };
  const tally = (rows) => {
    const t = { judged: 0, good: 0, taken: 0, bad: 0 };
    for (const r of rows) { const c = cls(r); if (!c) continue; t.judged += 1; t[c] += 1; }
    return t;
  };
  const mine = tally(matches), base = tally(allRows.filter((r) => !outOfPlay(r)));
  const share = mine.judged ? Math.round((100 * mine.good) / mine.judged) : 0;
  const usual = base.judged ? Math.round((100 * base.good) / base.judged) : 0;
  // a quarter better or worse than his usual rate, on at least COHORT_MIN_JUDGED judged (the score's own lean asks 1.5×)
  const lift = mine.judged < COHORT_MIN_JUDGED || !usual ? "too few" : share >= usual * 1.25 ? "better" : share <= usual * 0.75 ? "worse" : "same";
  return { matches: matches.length, ...mine, share, usual, unjudged: matches.filter((r) => !markClass(r.company_number, marks)).length, lift };
}
export function recordLine(rec) {
  if (!rec.judged) return `${rec.matches} companies · none judged yet`;
  const vs = rec.lift === "too few" ? `too few judged to compare (you've judged ${rec.judged})`
    : `${rec.lift === "better" ? "better than" : rec.lift === "worse" ? "worse than" : "about"} your usual ${rec.usual}%`;
  return `${rec.matches} companies · ${rec.judged} judged: ${rec.good} new, ${rec.taken} already open, ${rec.bad} not a fit — ${rec.share}% new, ${vs}`;
}
