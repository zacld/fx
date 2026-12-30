// GET /api/accounts — the finder's latest account list (FD names included),
// or with ?view=filings the Recent FX filings list (companies whose new
// accounts show FX: lead-sourcer/sourcer/filings.py), or with ?view=losses
// that list's companies whose latest accounts show an FX loss,
// with the companies marked contacted and Zac's notes; POST /api/accounts
// {company_number, contacted: true, channel} logs a touch (the first marks it
// contacted), {contacted: false} takes it off the list, {response} /
// {follow_up_at} record a reply or a chosen next date (src/accounts/
// followups.js), and {notes: "..."} saves its notes ("" deletes them). Only
// for a request carrying the Accounts password:
//   Authorization: Bearer <password>
// The password is the ACCOUNTS_PASSWORD secret on the Cloudflare Pages
// project (set by the deploy workflow from the GitHub secret of that name).
// The list itself lives in the site's private KV store ("fx-accounts/latest"),
// put there by the finder workflow — never in the repo or the public build.
// Platform-free: functions/api/accounts.js passes the password and the store.
import { validSequence } from "../src/accounts/sequence.js";
import { applyContact, invalidChange } from "../src/accounts/followups.js";
import { markDiff, marksLive, outreachPage, readMarks, writeMarks } from "./db.mjs";
import { OUTREACH, outreachWhy } from "../src/accounts/format.js";
import { moments } from "./moments.mjs";

export const STORE = "fx-accounts";
export const KEY = "latest";
export const CONTACTED_KEY = "contacted";   // {company_number: {at, touches, response, follow_up_at}} — Zac's, never the finder's
export const VERDICTS_KEY = "verdicts";     // {company_number: {verdict: "good" | "not_fit", reason, at}} — Zac's review
// "Not enough FX" (Zac, 25 Nov 2026: the desk sizes a lead by £5m+ FX a year, not turnover) for the red ✕ from then on;
// "Too small" kept for the marks before ("not enough revenue").
export const VERDICT_REASONS = ["Not enough FX", "Too small", "Too big", "No real FX", "Wrong sector", "FX run abroad", "Other"];
export const RATING = [1, 2, 3, 4];   // how good a good lead is (4 extra good, 8 Dec 2026): `rating` on its verdict
// how many ways in he has to a good lead (Zac, 8 Dec 2026: "every time we click good lead we fill in how many points of
// contact it has"): `contacts` on its verdict — a count of the kinds he found, never the email or the numbers themselves
export const CONTACT_POINTS = ["email_mobile_office", "email_mobile", "email_office", "email", "phone", "none", "email_phones", "email_phone", "phones"];
export const LISTS_KEY = "lists";           // {company_number: {list: "call" | "post" | "email", at, missing?}} — Zac's own lists
export const LISTS = ["call", "post", "email"];   // call list, chocolate / mailing list, email list (an "open" list, 7 Dec 2026, went the same day: his open leads are his good leads)
export const CHECKS_KEY = "checks";         // {company_number: {crm: iso, review, review_at}} — the "CRM checked" tick and
                                             // the Simplified dash's review: open lead / added to mine / owned abroad
// "open": something already ongoing with the company on our side (his own click after his CRM check, nothing copied from
// it; the site never says why) — not a new prospect. "skip": no finance director found (Zac, 23 Nov 2026)
// "research": a good lead with no contact info yet — the Research harder list (Zac, 23 Nov 2026)
// "later": a good lead, but a colleague at the bank contacted the company in the last year (never who or when) — held off his lists for LATER_DAYS, then back
// among his good leads (Zac, 16 Dec 2026: "a button which is good lead but been contacted in the last year … I meant
// they have been contacted by a colleague")
export const REVIEWS = ["open", "mine", "abroad", "skip", "research", "later"];
export const MARKS_MAX = 500;   // marks in one bulk save (POST {marks})
export const NOTES_KEY = "notes";           // {company_number: {text, at}} — Zac's notes, likewise
export const FILINGS_KEY = "filings";       // {made_at, files_done, months: [{month, count}]} — the Recent FX filings tab's index
export const filingsMonthKey = (month) => `filings/${month}`;   // {month, rows}: the companies filed that month
export const STATUS_KEY = "status";   // {jobs: {finder|filings|market|audit: {at, state, run, note, …}}} — each workflow's last outcome
export const EMAILS_KEY = "emails";   // {company_number: {row, text, at}} — the Email generator tab's companies (Zac's)
export const EMAILS_MAX = 100;
export const EMAIL_TEXT_MAX = 8000;
// Zac's marks by kind (the database's marks table, api/db.mjs) and the store item each kind is kept in.
export const MARK_ITEMS = { contacted: CONTACTED_KEY, notes: NOTES_KEY, verdict: VERDICTS_KEY, check: CHECKS_KEY, email: EMAILS_KEY, list: LISTS_KEY };
// {"<kind>:<number>": at} — saves the database couldn't take (written to the store only); db-sync puts them in.
export const MARKS_UNSYNCED_KEY = "marks/unsynced";
// What the Email generator needs of a company (src/accounts/email.js) and shows beside its draft.
export const EMAIL_ROW_FIELDS = ["company_number", "company_name", "rank", "finance_contact", "finance_contact_role",
  "finance_contact_confidence", "no_fd_likely", "turnover_regions", "main_currency", "currency_source", "currency_direction",
  "fx_forwards", "currencies_in_accounts"];

// The Email generator's companies after one change: {row} adds or refreshes a company (newest first, at most
// EMAILS_MAX), {text} saves an edit (null: back to the generated draft), null removes it.
export function applyEmail(emails, number, change, at) {
  const out = { ...(emails || {}) };
  if (change === null) { delete out[number]; return out; }
  const prev = out[number] || {};
  const row = change.row ? Object.fromEntries(EMAIL_ROW_FIELDS.filter((k) => change.row[k] !== undefined).map((k) => [k, change.row[k]])) : prev.row;
  out[number] = { row, text: "text" in change ? change.text : change.row ? null : prev.text ?? null, at: change.row ? at : prev.at || at };
  const keep = Object.entries(out).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, EMAILS_MAX);
  return Object.fromEntries(keep);
}
export const LOSSES_KEY = "filings/losses";   // {made_at, count, rows}: every listed filing with an FX loss (the FX losses tab)

// The fields the FX losses tab shows for a filing (kept small: one store item for the whole year's losses).
const LOSS_FIELDS = ["company_number", "company_name", "filed", "period_end", "turnover_gbp", "turnover_basis", "size_estimate",
  "fx_gain_loss_gbp", "fx_gain_loss_prior_gbp", "fx_gain_loss_evidence", "accounts_url", "fx_forwards", "fx_today",
  "currency", "currency_source", "currencies_in_accounts", "turnover_regions", "owner", "run_from_abroad", "incumbent_bank",
  "incumbent_bank_url", "lenders", "fd_search_url", "directors", "triggers", "hmrc_trade", "filed_fx_score", "moved_up",
  "also_filed", "reporting_currency", "subsidiaries_abroad", "expanding_abroad", "fx_borrowings", "turnover_foreign_gbp", "size_estimate_basis"];

// A workflow's outcome into the status record the Accounts page's freshness strip reads (scripts/status.mjs).
export function recordStatus(status, job, entry) {
  const jobs = { ...((status && status.jobs) || {}) };
  jobs[job] = { ...(jobs[job] || {}), ...entry };
  if (entry.state === "ok") jobs[job].last_ok = entry.at;
  return { ...(status || {}), jobs };
}

// Every filing in the Recent FX filings list whose latest accounts show an FX loss, biggest first.
export function filingsLosses(rows = []) {
  return rows.filter((r) => Number(r.fx_gain_loss_gbp) < 0)
    .map((r) => Object.fromEntries(LOSS_FIELDS.filter((k) => r[k] !== undefined && r[k] !== "").map((k) => [k, r[k]])))
    .sort((a, b) => Number(a.fx_gain_loss_gbp) - Number(b.fx_gain_loss_gbp));
}

export const ALERTS_KEY = "alerts";          // {made_at, count, items}: tools/ch_alerts.py — new FD, charges, owners…
export const LEI_FINDS_KEY = "lei_finds";   // {made_at, rows}: UK companies owned from abroad holding an LEI (gleif_owners.py --finds)
export const DISCOVERIES_KEY = "discoveries";   // {made_at, rows}: companies found by a charge to an FX provider / trade finance
// The ownership register's purchases as signals: {company_number, kind, at, title}.
export const dealSignals = (items = []) => items.map((d) => {
  const target = d.kind === "acquired" ? d.other_number : d.company_number;
  return { company_number: d.company_number, kind: d.kind, at: d.date, title: d.detail,
    ...(target ? { url: `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(target)}/persons-with-significant-control` } : {}) };
});

// The dashboard's alert banner (Zac, 14 Nov 2026: "just have the alert on the dash"): the hot alerts of the last 7 days,
// newest first (at most 50), and how many alerts of any kind arrived in the last 24 hours.
export function alertsSummary(items = [], now = new Date()) {
  const since = (days) => new Date(now.getTime() - days * 864e5).toISOString().slice(0, 19);
  const hot = items.filter((a) => a.hot && String(a.at || "") >= since(7))
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50)
    .map((a) => ({ at: a.at, title: a.title, company_number: a.company_number, company_name: a.company_name || "", tracked: Boolean(a.tracked) }));
  return { hot, day: items.filter((a) => String(a.at || "") >= since(1)).length };
}

// {company number: [{kind, at, title}]} from the alerts, newest first — what the lead score reads.
export function signalsByCompany(items = []) {
  const out = {};
  for (const a of items) {
    if (!a?.company_number) continue;
    (out[a.company_number] ||= []).push({ kind: a.kind, at: a.at, title: a.title,
      ...(/^https?:\/\//i.test(a.url || "") ? { url: a.url } : {}), ...(a.detail ? { detail: String(a.detail).slice(0, 140) } : {}),
      // the new finance director's name, from the register (29 Dec 2026): the New FD & PE tab names them with a LinkedIn search
      ...(a.person ? { person: String(a.person).slice(0, 80) } : {}),
      // where a new director lives (the register's country of residence): a run-from-the-UK sign (29 Dec 2026)
      ...(a.based ? { based: String(a.based).slice(0, 40) } : {}) });
  }
  for (const list of Object.values(out)) list.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return out;
}
// The list's long text (Zac, 14 Nov 2026: "slim it down so we can fit more"): the quoted evidence sentences and other
// fields only the company page shows live in DETAIL_SHARDS store items ("details/0".."details/15", {number: {field:
// value}}), not in the list the page loads; the company page fetches its own (GET ?view=details&company=…).
export const DETAILS_PREFIX = "details/";
export const DETAIL_SHARDS = 16;
export const DETAIL_FIELDS = ["fx_wallet_basis", "currency_evidence", "fx_evidence", "hmrc_goods", "all_directors",
  "banking_relationships", "untapped_reasons", "verify_finance_contact_url", "fx_exposure", "turnover_source",
  "company_secretary", "accounts_signed_by", "generic_emails", "search_check", "regional_role_evidence"];
// short evidence the list's chips show on hover stays on the list (why it's PE-backed)
export const LIST_EVIDENCE = ["pe_backed_evidence"];
export const isDetailField = (k) => (k.endsWith("_evidence") && !LIST_EVIDENCE.includes(k)) || DETAIL_FIELDS.includes(k);
export const detailShard = (number) => {
  let h = 0;
  for (const c of String(number)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % DETAIL_SHARDS;
};
// {rows: the list without detail fields, shards: [{number: {detail fields}}] × DETAIL_SHARDS}
export function splitDetails(rows = []) {
  const shards = Array.from({ length: DETAIL_SHARDS }, () => ({}));
  const slim = rows.map((r) => {
    const keep = {};
    const more = {};
    for (const [k, v] of Object.entries(r)) (isDetailField(k) ? more : keep)[k] = v;
    if (Object.keys(more).length && r.company_number) shards[detailShard(r.company_number)][r.company_number] = more;
    return keep;
  });
  return { rows: slim, shards };
}
export const RANKED_KEY = "leads/ranked";   // {made_at, rows, ruled_out, niches}: every scanned lead ranked (scripts/rank-leads.mjs)
// Where each UK-arm candidate has its money run, from the whole of its latest accounts (tools/arm_clues.py, 12 Dec 2026):
// {made_at, companies: {number: {clues: "side|kind|quote ‖ …", how, read}}}
export const ARM_CLUES_KEY = "arm_clues";
// the companies tools/arm_clues.py has read a filing for (not "none": no accounts found), for control.js abroadCheck
export const armRead = (arms) => Object.entries(arms?.companies || {}).filter(([, a]) => a?.read && a.how && a.how !== "none").map(([n]) => n);
// The Mail list's finance decision makers (tools/finance_people.py, 15 Dec 2026): {made_at, companies: {number: {checked,
// best: {name, role, source, url} | null, people: [...], clues: [...]}}} — public register / own-website / news names only
export const FINANCE_PEOPLE_KEY = "finance_people";
export const GOING_ABROAD_KEY = "going_abroad";   // {made_at, companies: {n: {expanding_abroad?, evidence?, url, filed, how, read}}} (tools/going_abroad.py)
export const PARENTS_KEY = "parents";   // {made_at, companies: {number: {ultimate_parent, country, evidence, accounts_url, read} | {none, read}}}: tools/parents_from_accounts.py
// Each tracked company's corporate structure (tools/psc_deals.py --structure-out → scripts/structure-store.mjs), in the
// details' 16 shards: {number: {up, abroad, subs, sisters, nodes: {number: [name, status, accounts category, SIC]}}}
export const STRUCTURE_PREFIX = "structure/";
export function splitStructures(data = {}) {
  const shards = Array.from({ length: DETAIL_SHARDS }, () => ({}));
  const nodes = data.nodes || {};
  for (const [n, st] of Object.entries(data.companies || {})) {
    const named = {};
    for (const m of [...st.up.map((u) => u[0]), ...st.subs.map((x) => x[0]), ...st.sisters]) if (nodes[m]) named[m] = nodes[m];
    shards[detailShard(n)][n] = { ...st, nodes: named };
  }
  return shards;
}
export const OWNERS_KEY = "owners";     // {made_at, companies: {number: {owner, kind, country, quote, url, searched}}, usage}: tools/owner_search.py
export const DOMAINS_KEY = "domains";   // {made_at, sites: {number: {website, confidence, found}}, none}: tools/find_domains.py
export const DEALS_KEY = "deals";   // {made_at, items}: purchases from the ownership register (tools/psc_deals.py)
// {made_at, latest, items: [{company_number, kind, at, title, detail, tracked}]}: customs moments (tools/niche_hits.py) —
// new to importing / exporting, a flow started, trade growing — signals like the alerts
export const MOMENTS_KEY = "moments";
// The Niche search (Zac, 21 Nov 2026: "focus on finding niche companies"): the page asks, the Niche search workflow
// answers (tools/niche_search.py) — two items so neither writer overwrites the other.
// Which of his leads are in his base — the open leads he owns (Zac, 7 Dec 2026: "the good lead section is the ones that I've
// added in my base"): {numbers: [company numbers], at}, from the export he pastes on Good leads → My open leads. Company
// numbers only: no names, statuses or record ids from the export. Replaced whole by each paste.
export const BASE_KEY = "base";
// The good leads he's targeting now (Zac, 7 Dec 2026: "a button on each of the cards saying target which will move it to a
// targeted section"): {number: at}. {target: {company, on}} adds or takes one off; ?view=targets reads them.
export const TARGETS_KEY = "targets";
// His hand checks of the parent check (Sources → Parent check, 13 Dec 2026): {months: {"YYYY-MM": {number: {answer, parent,
// label, at}}}} — answer "right" | "parent" (wrong parent) | "type" (wrong group type). His own clicks; the parent and the
// type are the scanner's public-register answer he judged, nothing from the bank's systems.
export const PARENT_CHECKS_KEY = "parent_checks";
const PARENT_ANSWERS = new Set(["right", "parent", "type"]);
export const TARGETS_MAX = 500;
export const BASE_MAX = 2000;
// Prospect cohorts he saved (src/accounts/cohorts.js): {cohorts: [{id, name, all, exclude, min_turnover, saved_at}]} —
// written only by the page; signal ids only, no company names.
export const COHORTS_KEY = "cohorts";
export const COHORTS_MAX = 30;
const SIGNAL_ID = /^[a-z_]{2,30}$/;
export function applyCohorts(cohorts = [], body = {}, at = new Date().toISOString()) {
  if ("cohort_remove" in body) return { cohorts: cohorts.filter((c) => c.id !== body.cohort_remove) };
  const c = body.cohort_save || {};
  const name = typeof c.name === "string" ? c.name.replace(/\s+/g, " ").trim() : "";
  const ids = (x) => Array.isArray(x) && x.length <= 20 && x.every((id) => typeof id === "string" && SIGNAL_ID.test(id));
  const min = Number(c.min_turnover) || 0;
  if (!name || name.length > 80 || !ids(c.all) || !ids(c.exclude || []) || !c.all.length || min < 0 || min > 1e10) {
    return { error: "send {cohort_save: {name (at most 80 characters), all: [signal ids], exclude: [signal ids], min_turnover}}" };
  }
  const saved = { id: typeof c.id === "string" && /^c[a-z0-9]{1,15}$/.test(c.id) ? c.id : `c${Date.now().toString(36)}`, name,
    all: [...new Set(c.all)], exclude: [...new Set(c.exclude || [])], min_turnover: min, saved_at: at };
  const rest = cohorts.filter((x) => x.id !== saved.id && x.name.toLowerCase() !== name.toLowerCase());
  if (rest.length >= COHORTS_MAX) return { error: `at most ${COHORTS_MAX} saved cohorts — remove one first` };
  return { cohorts: [saved, ...rest] };
}
export const SEARCHES_KEY = "searches";              // {searches: [{id, text, asked_at}]} — written only by the page
export const SEARCH_RESULTS_KEY = "search_results";  // {made_at, results: {id: {text, codes, rows, counts, done_at}}}
export const SEARCHES_MAX = 30;
export const SEARCH_TEXT_MAX = 200;
// The weekly gift send-out (src/accounts/sendout.js): {batches: [{week, picked_at, companies, skipped?, sent_at?, hand?}]}, newest
// first — company numbers only; the contact names typed on the page never come here (they're from Cognism).
export const SENDOUT_KEY = "sendout";
export const SENDOUT_BATCHES_MAX = 52;
export const SENDOUT_COMPANIES_MAX = 30;   // a week's pick
export const SENDOUT_WEEK_MAX = 60;        // with "Add 30 more" on top (Zac, 9 Dec 2026)
export const SENDOUT_ADD_MAX = 60;   // a hand-sent week pasted in
export const SENDOUT_CHOSEN_MAX = 250;   // a week with the leads he adds himself: from Today, or a pasted list (29 Dec 2026)
export const PERSONAL_CHANNELS = ["email", "linkedin"];   // how a personalised message went (30 Dec 2026)
export const FD_BASED = ["UK", "US"];   // the new FD's country, from his LinkedIn check (Zac, 29 Dec 2026: "either UK or America")   // a week with the leads he adds himself from Today (29 Dec 2026)
const WEEK = /^\d{4}-\d{2}-\d{2}$/;
// One save to the send-out batches: {sendout: {week, companies}} freezes the week's batch (the first save of a week
// wins, so two devices can't pick two batches); {sendout_swap: {week, out, in}} swaps one company for the next best
// (the one swapped out is never picked again); {sendout_sent: {week, sent}} marks the week's gifts sent, or not;
// {sendout_add: {week, companies}} records gifts sent by hand (Zac, 2 Dec 2026: last week's went out before the tab
// picked any) in the week's `hand` list, apart from its picked `companies` — never picked again, and a week with only
// hand-sent gifts can still have its batch picked; {sendout_unhand: {week, company}} takes one back off it (logged by
// mistake). Returns the new batches, or an error message.
// A batch saved by hand before `hand` existed ({by_hand: true, companies}) reads as hand-sent.
export const sendoutBatch = (b = {}) => (b.by_hand
  ? (({ by_hand, sent_at, companies, ...rest }) => ({ ...rest, companies: [], hand: [...new Set([...(rest.hand || []), ...(companies || [])])] }))(b)
  : { ...b, companies: b.companies || [] });
export function applySendout(batches = [], body = {}, at = new Date().toISOString()) {
  const list = batches.map(sendoutBatch);
  const ok = (n) => typeof n === "string" && COMPANY_NUMBER.test(n);
  if ("sendout" in body) {
    const { week, companies } = body.sendout || {};
    if (!WEEK.test(week || "") || !Array.isArray(companies) || !companies.length || companies.length > SENDOUT_COMPANIES_MAX || !companies.every(ok)) {
      return { error: `send {sendout: {week: "YYYY-MM-DD", companies: [company numbers, at most ${SENDOUT_COMPANIES_MAX}]}}` };
    }
    const picked = [...new Set(companies.map((n) => n.toUpperCase()))];
    const had = list.find((b) => b.week === week);
    // already frozen: keep the first (a week holding only the leads he chose himself isn't frozen yet: the pick goes on top)
    if (had && (had.picked_at || had.sent_at || (had.companies.length && !had.chosen))) return { batches: list };
    if (had) {
      Object.assign(had, { picked_at: at, companies: [...had.companies, ...picked.filter((n) => !had.companies.includes(n) && !(had.hand || []).includes(n))] });
      return { batches: list };
    }
    return { batches: [{ week, picked_at: at, companies: picked }, ...list]
      .sort((a, b) => b.week.localeCompare(a.week)).slice(0, SENDOUT_BATCHES_MAX) };
  }
  if ("sendout_swap" in body) {
    const { week, out, in: incoming } = body.sendout_swap || {};
    const b = list.find((x) => x.week === week);
    if (!b || !ok(out) || !(incoming == null || ok(incoming))) return { error: "send {sendout_swap: {week, out: company number, in: company number | null}}" };
    if (!b.companies.includes(out) || b.sent_at) return { batches: list };   // a sent batch stays as it was sent
    b.companies = b.companies.flatMap((n) => (n === out ? (incoming && !b.companies.includes(incoming) ? [incoming] : []) : [n]));
    b.skipped = [...new Set([...(b.skipped || []), out])];
    return { batches: list };
  }
  if ("sendout_more" in body) {
    // {sendout_more: {week, companies}}: more of the next best on an unsent week (Zac, 9 Dec 2026: "add 30 more good
    // leads to the send-out")
    const { week, companies } = body.sendout_more || {};
    const b = list.find((x) => x.week === week);
    if (!b || !Array.isArray(companies) || !companies.length || !companies.every(ok)) return { error: "send {sendout_more: {week, companies: [company numbers]}}" };
    if (b.sent_at) return { error: "that week is marked sent — press Not sent yet first" };
    const add = [...new Set(companies.map((n) => n.toUpperCase()))].filter((n) => !b.companies.includes(n) && !(b.hand || []).includes(n));
    if (b.companies.length + add.length > SENDOUT_WEEK_MAX) return { error: `at most ${SENDOUT_WEEK_MAX} a week` };
    b.companies = [...b.companies, ...add];
    return { batches: list };
  }
  if ("sendout_choose" in body) {
    // {sendout_choose: {week, companies}}: leads he adds himself (Zac, 29 Dec 2026: "on today's leads add an add to send
    // out button"), on the week's list beside the pick — and kept there: the address re-check flags them, never swaps them
    const { week, companies } = body.sendout_choose || {};
    if (!WEEK.test(week || "") || !Array.isArray(companies) || !companies.length || companies.length > SENDOUT_CHOSEN_MAX || !companies.every(ok)) {
      return { error: `send {sendout_choose: {week: "YYYY-MM-DD", companies: [company numbers, at most ${SENDOUT_CHOSEN_MAX}]}}` };
    }
    let b = list.find((x) => x.week === week);
    if (b?.sent_at) return { error: "that week's gifts are marked sent — press Not sent yet on Send-out first" };
    const add = [...new Set(companies.map((n) => n.toUpperCase()))].filter((n) => !(b?.companies || []).includes(n) && !(b?.hand || []).includes(n));
    if ((b?.companies.length || 0) + add.length > SENDOUT_CHOSEN_MAX) return { error: `at most ${SENDOUT_CHOSEN_MAX} on a week's send-out` };
    if (!b) {
      b = { week, companies: [] };
      list.push(b);
      list.sort((x, y) => y.week.localeCompare(x.week));
    }
    b.companies = [...b.companies, ...add];
    b.chosen = [...new Set([...(b.chosen || []), ...add])];
    return { batches: list.slice(0, SENDOUT_BATCHES_MAX) };
  }
  if ("sendout_unsend" in body) {
    // {sendout_unsend: {week, company}}: one in a week marked sent that didn't go — off that week, back on good leads
    const { week, company } = body.sendout_unsend || {};
    const b = list.find((x) => x.week === week);
    if (!b || !ok(company)) return { error: "send {sendout_unsend: {week, company: company number}}" };
    b.companies = b.companies.filter((n) => n !== company);
    return { batches: list };
  }
  if ("sendout_add" in body) {
    const { week, companies } = body.sendout_add || {};
    if (!WEEK.test(week || "") || !Array.isArray(companies) || !companies.length || companies.length > SENDOUT_ADD_MAX || !companies.every(ok)) {
      return { error: `send {sendout_add: {week: "YYYY-MM-DD", companies: [company numbers, at most ${SENDOUT_ADD_MAX}]}}` };
    }
    const add = companies.map((n) => n.toUpperCase());
    const b = list.find((x) => x.week === week);
    if (b) { b.hand = [...new Set([...(b.hand || []), ...add])]; return { batches: list }; }
    return { batches: [{ week, companies: [], hand: [...new Set(add)], hand_at: at }, ...list]
      .sort((a, c) => c.week.localeCompare(a.week)).slice(0, SENDOUT_BATCHES_MAX) };
  }
  if ("sendout_hand_exactly" in body) {
    // {sendout_hand_exactly: {week, companies}}: his full list of gifts sent by hand — every hand list keeps only these
    // (the rest go back, pickable again), and any not on a hand list yet go on `week`'s. Weeks the tab picked and he
    // marked sent are left as they are.
    const { week, companies } = body.sendout_hand_exactly || {};
    if (!WEEK.test(week || "") || !Array.isArray(companies) || !companies.length || companies.length > SENDOUT_ADD_MAX * 2 || !companies.every(ok)) {
      return { error: `send {sendout_hand_exactly: {week: "YYYY-MM-DD", companies: [company numbers, at most ${SENDOUT_ADD_MAX * 2}]}}` };
    }
    const keep = new Set(companies.map((n) => n.toUpperCase()));
    const removed = new Set();
    for (const b of list) {
      for (const n of b.hand || []) if (!keep.has(n)) removed.add(n);
      if (b.hand) b.hand = b.hand.filter((n) => keep.has(n));
    }
    for (const b of list) if (b.skipped) b.skipped = b.skipped.filter((n) => !removed.has(n));
    const onHand = new Set(list.flatMap((b) => b.hand || []));
    const add = [...keep].filter((n) => !onHand.has(n));
    let out = list;
    if (add.length) {
      const b = out.find((x) => x.week === week);
      if (b) b.hand = [...(b.hand || []), ...add];
      else out = [{ week, companies: [], hand: add, hand_at: at }, ...out].sort((a, c) => c.week.localeCompare(a.week));
    }
    return { batches: out.filter((x) => x.companies.length || (x.hand || []).length || (x.skipped || []).length).slice(0, SENDOUT_BATCHES_MAX) };
  }
  if ("sendout_unhand" in body) {
    // {sendout_unhand: {week, company}}: a company logged as sent by hand that wasn't — back on his good leads
    const { week, company } = body.sendout_unhand || {};
    const b = list.find((x) => x.week === week);
    if (!b || !ok(company)) return { error: "send {sendout_unhand: {week, company: company number}}" };
    b.hand = (b.hand || []).filter((n) => n !== company);
    for (const x of list) if (x.skipped) x.skipped = x.skipped.filter((n) => n !== company);   // pickable again
    return { batches: list.filter((x) => x.companies.length || (x.hand || []).length || (x.skipped || []).length) };
  }
  if ("sendout_sent" in body) {
    const { week, sent } = body.sendout_sent || {};
    const b = list.find((x) => x.week === week);
    if (!b || typeof sent !== "boolean") return { error: "send {sendout_sent: {week, sent: true | false}}" };
    if (sent) b.sent_at = at; else delete b.sent_at;
    return { batches: list };
  }
  return { error: "unknown send-out change" };
}
// Where each gift actually goes (3 Dec 2026, Zac: make the dashboard use the checked addresses): the registered office
// is only a start — a floor, a unit, a trading name or a corrected postcode from the company's own website wins.
// {number: {company_name?, team?, address_1, address_2?, postcode, city, note?, at}}, typed on the Send-out tab.
// {sendout_address: {company, address | null}} sets one, or puts it back to the registered office.
export const SENDOUT_ADDRESSES_MAX = 500;
const ADDRESS_FIELDS = { company_name: 120, team: 60, address_1: 120, address_2: 120, postcode: 10, city: 60, note: 300 };
export function applySendoutAddress(addresses = {}, body = {}, at = new Date().toISOString()) {
  const { company, address } = body.sendout_address || {};
  if (typeof company !== "string" || !COMPANY_NUMBER.test(company)) return { error: "send {sendout_address: {company: company number, address: {...} | null}}" };
  const next = { ...addresses };
  const n = company.toUpperCase();
  if (address === null) { delete next[n]; return { addresses: next }; }
  if (!address || typeof address !== "object") return { error: "an address is {address_1, address_2, postcode, city, company_name, team, note}" };
  const clean = {};
  for (const [k, max] of Object.entries(ADDRESS_FIELDS)) {
    const v = address[k];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || v.length > max) return { error: `${k} is text of at most ${max} characters` };
    clean[k] = v.trim();
  }
  if (!clean.address_1 || !clean.postcode) return { error: "an address needs at least its first line and postcode" };
  if (!(n in next) && Object.keys(next).length >= SENDOUT_ADDRESSES_MAX) return { error: `at most ${SENDOUT_ADDRESSES_MAX} saved addresses` };
  next[n] = { ...clean, at };
  return { addresses: next };
}
export const JOBS_KEY = "jobs";   // {made_at, counts, queries, employers, lookups}: the job-advert finder (tools/ch_alerts.py --signals, sourcer/jobs.py)
export const EMERGING_KEY = "emerging/companies";   // {made_at, niches, rows}: every sized company in an emerging niche (niche_hits)
export const LOOKALIKES_KEY = "lookalikes";
// The Power Automate feed (api/feed.mjs): feed/all is written by the daily ranking; feed/salt makes its key (rotatable)
export const FEED_KEY = "feed/all";
export const FEED_SALT_KEY = "feed/salt";   // {made_at, good, leads, count, items}: like Zac's good leads (niche_hits)
export const NICHES_KEY = "niches/stats";   // {made_at, niches: {id: measured numbers}, headings}: tools/niche_hits.py
export const STREAM_KEY = "ch/stream";      // {officers, charges, psc}: the streams' last timepoints
export const CALLS_KEY = "filings/calls";   // {made_at, count, rows}: the Call today tab's candidates from the filings list
export const CALLS_MAX = 1500;
// The Recent FX filings list's candidates for the Call today tab (format.js callToday picks the day's 25): turnover
// £20m–£300m (filed or the group's), strong filed FX proof (50+), and an FX loss or a trigger; strongest first.
export function filingsCalls(rows = []) {
  return rows.filter((r) => {
    const turnover = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
    return turnover >= 20_000_000 && turnover <= 300_000_000 && (Number(r.filed_fx_score) || 0) >= 50
      && (Number(r.fx_gain_loss_gbp) < 0 || Boolean(r.triggers));
  })
    .sort((a, b) => (Number(b.rank_score ?? b.filed_fx_score) || 0) - (Number(a.rank_score ?? a.filed_fx_score) || 0))
    .slice(0, CALLS_MAX)
    .map((r) => Object.fromEntries([...LOSS_FIELDS, "rank_score", "currency_source"].filter((k) => r[k] !== undefined && r[k] !== "").map((k) => [k, r[k]])));
}

// "2026-11" for a day file's "2026-11-04"; "2026-09" for a monthly archive's "September 2026".
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function filingsMonth(filed = "") {
  if (/^\d{4}-\d{2}/.test(filed)) return filed.slice(0, 7);
  const m = /^([A-Z][a-z]+) (\d{4})$/.exec(filed);
  return m && MONTHS.includes(m[1]) ? `${m[2]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0")}` : "unknown";
}
export const NOTES_MAX = 4000;
const COMPANY_NUMBER = /^[A-Z0-9]{8}$/i;
const WRONG_PASSWORD_DELAY_MS = 1000;   // slows down guessing

const reply = (body, status) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });

// The Power Automate feed's key: an HMAC of the Accounts password and the store's salt — read-only, rotated by a new salt.
export async function feedKey(password, salt = "v1") {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`fx-feed:${salt}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

// Compares SHA-256 digests byte by byte, so the time taken doesn't reveal how much of a guess was right.
export async function samePassword(given, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// When each company first appeared: kept from the list it replaces, so the page can label the latest scan's
// additions "new". Companies already listed before first_seen existed date from that list.
export function markFirstSeen(previous, next) {
  const before = new Map((previous?.rows || []).map((r) => [r.company_number, r.first_seen || previous.made_at]));
  return { ...next, rows: (next.rows || []).map((r) => ({ ...r, first_seen: before.get(r.company_number) || next.made_at })) };
}

// Every company Zac has marked (contacted, a verdict or rating, a review or CRM tick, a list, a note, an email draft):
// the store's copies of his marks (db-sync keeps them matching the database).
export async function markedCompanies(store) {
  const marked = new Set();
  for (const key of Object.values(MARK_ITEMS)) {
    const items = await store.get(key);
    for (const n of Object.keys(items && typeof items === "object" ? items : {})) marked.add(n);
  }
  return marked;
}

// The list being replaced's companies this run didn't bring: all of them after a night the time budget stopped
// (--carry), and always the ones Zac has marked — the finder's nightly slots follow its own order, which shifts as the
// niches are re-measured, and a company he marked must never drop off the list because a night didn't reach it
// (28 Nov 2026, when the slots went 5,000 -> 6,000).
export function carryOver(previousRows = [], freshRows = [], { carry = false, marked = new Set() } = {}) {
  const have = new Set(freshRows.map((r) => r.company_number));
  return previousRows.filter((r) => r.company_number && !have.has(r.company_number) && (carry || marked.has(r.company_number)));
}

// The Accounts list in the store: one item while it fits LIST_PART_BYTES; past that in parts — `latest` holds the
// best-ranked rows and how many parts there are (`parts`), `latest/1` … the rest in rank order (28 Nov 2026: one item
// capped the list at ~6,800 companies under the store's 25 MB limit). Anything reading `latest` alone still gets the
// best-ranked companies; readList puts the parts back together, and the page asks for the rest (?view=part&n=…).
export const LIST_PART_BYTES = 20 * 1024 * 1024;
export const LIST_MAX_PARTS = 2;   // ~11,000 companies: what a phone still loads quickly
export const listPartKey = (i) => `${KEY}/${i}`;

/** [first item (the list's own fields, its best-ranked rows, `parts` when more than one), {part, rows} …]. */
export function splitList(data = {}, { maxBytes = LIST_PART_BYTES, size = (v) => JSON.stringify(v).length } = {}) {
  const { rows = [], parts: _old, ...meta } = data;
  const pieces = [[]];
  let used = size({ ...meta, rows: [], parts: 99 });
  for (const r of rows) {
    const n = size(r) + 1;
    if (used + n > maxBytes && pieces[pieces.length - 1].length) { pieces.push([]); used = size({ part: 99, rows: [] }); }
    pieces[pieces.length - 1].push(r);
    used += n;
  }
  return pieces.map((p, i) => (i ? { part: i, rows: p } : { ...meta, rows: p, ...(pieces.length > 1 ? { parts: pieces.length } : {}) }));
}

/** The whole list from its parts; get(key) -> the stored value or null. */
export async function readList(get) {
  const first = await get(KEY);
  const n = Number(first?.parts) || 1;
  if (!first || n <= 1) return first;
  const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => get(listPartKey(i + 1))));
  return { ...first, rows: [...(first.rows || []), ...rest.flatMap((p) => p?.rows || [])] };
}

// A list too big for its store item gives up its lowest-ranked companies, from the end, 3% at a time — never a
// company Zac has marked. size(rows) -> bytes.
export function trimToFit(rows, maxBytes, size, keep = new Set()) {
  let out = rows, trimmed = 0;
  while (size(out) > maxBytes) {
    const cuttable = out.filter((r) => !keep.has(r.company_number)).length;
    if (!cuttable) break;
    let cut = Math.max(1, Math.ceil(out.length * 0.03));
    const drop = new Set();
    for (let i = out.length - 1; i >= 0 && cut > 0; i--) {
      if (!keep.has(out[i].company_number)) { drop.add(i); cut--; }
    }
    out = out.filter((_, i) => !drop.has(i));
    trimmed += drop.size;
  }
  return { rows: out, trimmed };
}

// `store()` gives {get(key, {type: "json"}), setJSON(key, value)} (api/kv.mjs over the KV binding). A save reads the
// marks the previous one wrote: KV shows a write at once to later requests in the same Cloudflare location, and the
// page sends saves one at a time.
// Zac's marks, read and changed. Once the database holds them (marksLive: db-sync copied the store's in), a save reads
// that kind from the database, lets `fn` change it, and writes only the rows that changed — a mark saved meanwhile from
// another device is never overwritten — then copies the change into the store item (the workflows read those; db-sync
// heals any copy that missed). When the database can't be reached the save goes to the store and is noted in
// MARKS_UNSYNCED_KEY for db-sync to carry over. Before that (no database, or not filled yet) the store is the source and
// the database gets a copy, as before. `fn(map)` changes the map it's given and returns it.
export async function openMarks(blobs, db) {
  let live = false;
  if (db) { try { live = await marksLive(db); } catch { live = false; } }
  const fromStore = async (kind) => (await blobs.get(MARK_ITEMS[kind], { type: "json" })) || {};
  const toStore = async (kind, sets, deletes) => {
    const item = await fromStore(kind);
    Object.assign(item, sets);
    for (const n of deletes) delete item[n];
    await blobs.setJSON(MARK_ITEMS[kind], item);
  };
  return {
    live,
    // {contacted, notes, verdict, check, email, list} maps: the database's (with any save it missed), else the store's
    async all() {
      if (live) {
        try {
          const maps = await readMarks(db);
          const missed = Object.keys((await blobs.get(MARKS_UNSYNCED_KEY, { type: "json" })) || {});
          for (const kind of new Set(missed.map((k) => k.split(":")[0]))) {
            if (!MARK_ITEMS[kind]) continue;
            const item = await fromStore(kind);
            for (const n of missed.filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1))) {
              if (n in item) (maps[kind] ||= {})[n] = item[n]; else if (maps[kind]) delete maps[kind][n];
            }
          }
          return Object.fromEntries(Object.keys(MARK_ITEMS).map((k) => [k, maps[k] || {}]));
        } catch { /* the store's copies */ }
      }
      return Object.fromEntries(await Promise.all(Object.keys(MARK_ITEMS).map(async (k) => [k, await fromStore(k)])));
    },
    async change(kind, fn) {
      if (live) {
        let written = false;
        try {
          const before = (await readMarks(db, kind))[kind] || {};
          const after = fn(structuredClone(before)) || {};
          const { sets, deletes } = markDiff(before, after);
          if (!Object.keys(sets).length && !deletes.length) return after;
          await writeMarks(db, kind, sets, deletes);
          written = true;
          try { await toStore(kind, sets, deletes); } catch { /* the next sync heals the store's copy */ }
          return after;
        } catch (e) {
          if (written) throw e;
        }
        const before = await fromStore(kind);   // the database couldn't take it: the store, noted for db-sync
        const after = fn(structuredClone(before)) || {};
        const { sets, deletes } = markDiff(before, after);
        await blobs.setJSON(MARK_ITEMS[kind], after);
        const missed = (await blobs.get(MARKS_UNSYNCED_KEY, { type: "json" })) || {};
        const at = new Date().toISOString();
        for (const n of [...Object.keys(sets), ...deletes]) missed[`${kind}:${n}`] = at;
        await blobs.setJSON(MARKS_UNSYNCED_KEY, missed);
        return after;
      }
      const before = await fromStore(kind);
      const after = fn(structuredClone(before)) || {};
      const { sets, deletes } = markDiff(before, after);
      if (!Object.keys(sets).length && !deletes.length) return after;
      await blobs.setJSON(MARK_ITEMS[kind], after);
      if (db) {   // a copy for the database, never failing the save: the next sync puts it right
        try { await writeMarks(db, kind, sets, deletes); } catch { /* the next sync catches up */ }
      }
      return after;
    },
  };
}

export async function handle(req, { password = "", store, db = null, delay = WRONG_PASSWORD_DELAY_MS } = {}) {
  if (req.method !== "GET" && req.method !== "POST") return reply({ error: "method not allowed" }, 405);
  if (!password) return reply({ error: "ACCOUNTS_PASSWORD is not set on the site yet" }, 503);
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!given || !(await samePassword(given, password))) {
    await new Promise((r) => setTimeout(r, delay));
    return reply({ error: "wrong password" }, 401);
  }
  const blobs = store();
  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const { company_number: number, notes } = body;
    if (Array.isArray(body.undo_pastes)) {   // undo whole pastes (Zac, 2 Dec 2026: a list pasted with no heading went in as
      // "Added to mine" and filled his good leads): every mark saved at one of the given times — a paste saves its marks
      // with one time, a click never shares it — goes back to what it replaced (bulk_was), or is removed
      const times = new Set(body.undo_pastes.filter((t) => typeof t === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(t)));
      if (!times.size || body.undo_pastes.length > 50) return reply({ error: "send {undo_pastes: [the ISO times of the pastes]} (at most 50)" }, 400);
      const io = await openMarks(blobs, db);
      let undone = 0;
      const checks = await io.change("check", (checks) => {
        for (const [n, c] of Object.entries(checks)) {
          if (!c?.review || !times.has(c.review_at)) continue;
          const { review, review_at, bulk, bulk_was, ...rest } = c;
          const back = { ...rest, ...(bulk_was || {}) };
          if (Object.keys(back).length) checks[n] = back; else delete checks[n];
          undone += 1;
        }
        return checks;
      });
      const verdicts = await io.change("verdict", (verdicts) => {
        for (const [n, v] of Object.entries(verdicts)) {
          if (!v?.verdict || !times.has(v.at)) continue;
          if (v.bulk_was) verdicts[n] = v.bulk_was; else delete verdicts[n];
          undone += 1;
        }
        return verdicts;
      });
      return reply({ checks, verdicts, undone }, 200);
    }
    if (Array.isArray(body.marks)) {   // many marks at once (the Scoreboard's paste box): one read and one write of each
      // item, so rapid saves can't overwrite each other (KV serves a key's last value for up to a minute elsewhere)
      const marks = body.marks;
      const bad = marks.length > MARKS_MAX || marks.some((m) => !COMPANY_NUMBER.test(m?.company_number || "")
        || !(("review" in m && REVIEWS.includes(m.review)) || ("verdict" in m && ((m.verdict === "good" && (m.rating == null || RATING.includes(m.rating)))
          || (m.verdict === "not_fit" && (!m.reason || VERDICT_REASONS.includes(m.reason)))))));
      if (!marks.length || bad) {
        return reply({ error: `send {marks: [{company_number, review: ${REVIEWS.join(" | ")}} | {company_number, verdict: "good" | "not_fit", reason?}]} (at most ${MARKS_MAX})` }, 400);
      }
      const at = new Date().toISOString();
      // {bulk: true}: a whole list pasted at once (Zac, 2 Dec 2026: his open leads of the last four months), kept off
      // Your day's count of the day's marks; a click on the company later is his own again and drops it
      const tag = body.bulk === true ? { bulk: true } : {};
      const io = await openMarks(blobs, db);
      const checks = await io.change("check", (checks) => {
        for (const m of marks.filter((x) => "review" in x)) {
          const n = m.company_number.toUpperCase();
          // a pasted list keeps the mark it replaced (bulk_was), so undoing the paste puts his own mark back
          const { bulk, bulk_was, ...was } = checks[n] || {};
          const prior = bulk ? bulk_was : was.review ? { review: was.review, review_at: was.review_at } : null;
          checks[n] = { ...was, review: m.review, review_at: at, ...tag, ...(tag.bulk && prior ? { bulk_was: prior } : {}) };
        }
        return checks;
      });
      const verdicts = await io.change("verdict", (verdicts) => {
        for (const m of marks.filter((x) => !("review" in x))) {
          const n = m.company_number.toUpperCase(), old = verdicts[n];
          const prior = old?.bulk ? old.bulk_was : old;
          verdicts[n] = { verdict: m.verdict, ...(m.reason ? { reason: m.reason } : {}), ...(m.rating ? { rating: m.rating } : {}), at, ...tag,
            ...(tag.bulk && prior ? { bulk_was: prior } : {}) };
        }
        return verdicts;
      });
      return reply({ checks, verdicts, saved: marks.length }, 200);
    }
    if ("feed_key" in body) {   // a new Power Automate feed key: the old one stops working
      const salt = crypto.randomUUID();
      await blobs.setJSON(FEED_SALT_KEY, { salt, at: new Date().toISOString() });
      return reply({ key: await feedKey(password, salt), path: "/api/feed" }, 200);
    }
    if ("niche_search" in body || "niche_search_remove" in body || "niche_search_again" in body) {
      const stored = (await blobs.get(SEARCHES_KEY, { type: "json" })) || {};
      let searches = stored.searches || [];
      const at = new Date().toISOString();
      if ("niche_search" in body) {
        const text = typeof body.niche_search === "string" ? body.niche_search.replace(/\s+/g, " ").trim() : "";
        if (!text || text.length > SEARCH_TEXT_MAX) return reply({ error: `send {niche_search: "words or customs codes"} (at most ${SEARCH_TEXT_MAX} characters)` }, 400);
        const same = searches.find((s) => s.text.toLowerCase() === text.toLowerCase());
        if (same) same.asked_at = at;
        else searches = [{ id: `s${Date.now().toString(36)}`, text, asked_at: at }, ...searches].slice(0, SEARCHES_MAX);
      } else if ("niche_search_again" in body) {
        const s = searches.find((x) => x.id === body.niche_search_again);
        if (!s) return reply({ error: "no such search" }, 400);
        s.asked_at = at;
      } else {
        searches = searches.filter((x) => x.id !== body.niche_search_remove);
      }
      await blobs.setJSON(SEARCHES_KEY, { searches });
      return reply({ searches }, 200);
    }
    if ("parent_check" in body) {
      const { company, month, answer, parent = "", label = "" } = body.parent_check || {};
      if (typeof company !== "string" || !COMPANY_NUMBER.test(company) || !/^\d{4}-\d{2}$/.test(month || "")
        || !(answer === "" || PARENT_ANSWERS.has(answer))) {
        return reply({ error: "send {parent_check: {company: company number, month: YYYY-MM, answer: right | parent | type | \"\"}}" }, 400);
      }
      const stored = (await blobs.get(PARENT_CHECKS_KEY, { type: "json" })) || {};
      const months = { ...(stored.months || {}) };
      const m = { ...(months[month] || {}) };
      if (answer) m[company.toUpperCase()] = { answer, parent: String(parent).slice(0, 160), label: String(label).slice(0, 120), at: new Date().toISOString() };
      else delete m[company.toUpperCase()];
      months[month] = m;
      await blobs.setJSON(PARENT_CHECKS_KEY, { months });
      return reply({ months }, 200);
    }
    if ("target" in body) {
      const { company, on } = body.target || {};
      if (typeof company !== "string" || !COMPANY_NUMBER.test(company) || typeof on !== "boolean") return reply({ error: "send {target: {company: company number, on: true | false}}" }, 400);
      const targets = { ...((await blobs.get(TARGETS_KEY, { type: "json" })) || {}) };
      const n = company.toUpperCase();
      if (on && !targets[n] && Object.keys(targets).length >= TARGETS_MAX) return reply({ error: `at most ${TARGETS_MAX} targets` }, 400);
      if (on) targets[n] = targets[n] || new Date().toISOString(); else delete targets[n];
      await blobs.setJSON(TARGETS_KEY, targets);
      return reply({ targets }, 200);
    }
    if ("base_set" in body) {
      const list = body.base_set;
      if (!Array.isArray(list) || list.length > BASE_MAX || !list.every((n) => typeof n === "string" && COMPANY_NUMBER.test(n))) {
        return reply({ error: `send {base_set: [company numbers, at most ${BASE_MAX}]}` }, 400);
      }
      const base = { numbers: [...new Set(list.map((n) => n.toUpperCase()))], at: new Date().toISOString() };
      await blobs.setJSON(BASE_KEY, base);
      return reply({ base }, 200);
    }
    if ("cohort_save" in body || "cohort_remove" in body) {
      const stored = (await blobs.get(COHORTS_KEY, { type: "json" })) || {};
      const result = applyCohorts(stored.cohorts || [], body);
      if (result.error) return reply({ error: result.error }, 400);
      await blobs.setJSON(COHORTS_KEY, { cohorts: result.cohorts });
      return reply({ cohorts: result.cohorts }, 200);
    }
    if ("sendout_address" in body) {
      const stored = (await blobs.get(SENDOUT_KEY, { type: "json" })) || {};
      const result = applySendoutAddress(stored.addresses || {}, body);
      if (result.error) return reply({ error: result.error }, 400);
      await blobs.setJSON(SENDOUT_KEY, { ...stored, batches: stored.batches || [], addresses: result.addresses });
      return reply({ batches: stored.batches || [], addresses: result.addresses }, 200);
    }
    if (["sendout", "sendout_swap", "sendout_sent", "sendout_add", "sendout_unhand", "sendout_hand_exactly", "sendout_more", "sendout_unsend", "sendout_choose"].some((k) => k in body)) {
      const stored = (await blobs.get(SENDOUT_KEY, { type: "json" })) || {};
      const result = applySendout(stored.batches || [], body);
      if (result.error) return reply({ error: result.error }, 400);
      // the saved addresses ride along untouched
      await blobs.setJSON(SENDOUT_KEY, { ...stored, batches: result.batches });
      return reply({ batches: result.batches, addresses: stored.addresses || {} }, 200);
    }
    if ("email" in body) {
      const e = body.email;
      if (!COMPANY_NUMBER.test(number || "") || (e !== null && (typeof e !== "object" || (!e.row && !("text" in e))))) {
        return reply({ error: "send {company_number, email: {row} | {text} | null}" }, 400);
      }
      if (e && "text" in e && e.text !== null && (typeof e.text !== "string" || e.text.length > EMAIL_TEXT_MAX)) {
        return reply({ error: `an email's text is a string of at most ${EMAIL_TEXT_MAX} characters` }, 400);
      }
      const emails = await (await openMarks(blobs, db)).change("email", (emails) => applyEmail(emails, number, e, new Date().toISOString()));
      return reply({ emails }, 200);
    }
    if ("sequence" in body) {   // the outreach sequence of a company on a list: {start, gift?, done: {step: date}} or null
      if (!validSequence(body.sequence)) return reply({ error: "send {company_number, sequence: {start: YYYY-MM-DD, gift?, done: {step: YYYY-MM-DD}} | null}" }, 400);
      let onList = true;
      const lists = await (await openMarks(blobs, db)).change("list", (lists) => {
        if (!lists[number]) { onList = false; return lists; }
        if (body.sequence) lists[number] = { ...lists[number], seq: body.sequence };
        else { const { seq: _gone, ...rest } = lists[number]; lists[number] = rest; }
        return lists;
      });
      if (!onList) return reply({ error: "put the company on a list first" }, 400);
      return reply({ lists }, 200);
    }
    if ("list" in body) {   // Zac's own call / chocolate-mailing / email list; one list a company, null takes it off
      if (body.list !== null && !LISTS.includes(body.list)) return reply({ error: `send {company_number, list: ${LISTS.join(" | ")} | null}` }, 400);
      const lists = await (await openMarks(blobs, db)).change("list", (lists) => {
        const kept = lists[number]?.list === body.list ? lists[number].at : null;   // marking "can't find info" keeps its place
        const seq = lists[number]?.seq;   // the outreach sequence carries over when the company moves list
        if (body.list) lists[number] = { list: body.list, at: kept || new Date().toISOString(), ...(body.missing ? { missing: true } : {}), ...(seq ? { seq } : {}) };
        else delete lists[number];
        return lists;
      });
      return reply({ lists }, 200);
    }
    if ("verdict" in body) {   // Zac's review of a lead: good (rated 1–4, with its points of contact) / not a fit (with a reason) / cleared — never a bank record
      const ok = body.verdict === null || (body.verdict === "good" && (body.rating == null || RATING.includes(body.rating))
          && (body.contacts == null || CONTACT_POINTS.includes(body.contacts))) ||
        (body.verdict === "not_fit" && (!body.reason || VERDICT_REASONS.includes(body.reason)));
      if (!COMPANY_NUMBER.test(number || "") || !ok) {
        return reply({ error: `send {company_number, verdict: "good" | "not_fit" | null, rating?: 1 | 2 | 3 | 4, contacts?: ${CONTACT_POINTS.join(" | ")}, reason?: ${VERDICT_REASONS.join(" | ")}}` }, 400);
      }
      const verdicts = await (await openMarks(blobs, db)).change("verdict", (verdicts) => {
        const was = verdicts[number] || {};
        const now = new Date().toISOString();
        if (body.verdict) {
          // the same verdict again (a rating added or changed) keeps the time it was judged, so Your day doesn't move it
          const same = was.verdict === body.verdict && (was.reason || "") === (body.reason || "");
          const rating = body.verdict === "good" ? (body.rating ?? was.rating) : undefined;
          const contacts = body.verdict === "good" ? (body.contacts ?? was.contacts) : undefined;
          verdicts[number] = { verdict: body.verdict, ...(body.reason ? { reason: body.reason } : {}), ...(rating ? { rating, rated_at: body.rating ? now : was.rated_at } : {}),
            ...(contacts ? { contacts } : {}), at: same && was.at ? was.at : now };
        } else delete verdicts[number];
        return verdicts;
      });
      return reply({ verdicts }, 200);
    }
    if ("rating" in body) {   // how good a good lead is, 1–4 (4 extra good), or null to clear — on a lead put on a list or marked
      // Research harder / Added to mine too: kept beside its verdict (none for those), so it isn't counted as a new mark
      if (!COMPANY_NUMBER.test(number || "") || !(body.rating === null || RATING.includes(body.rating))) {
        return reply({ error: "send {company_number, rating: 1 | 2 | 3 | 4 | null}" }, 400);
      }
      const verdicts = await (await openMarks(blobs, db)).change("verdict", (verdicts) => {
        const was = { ...(verdicts[number] || {}) };
        if (body.rating) Object.assign(was, { rating: body.rating, rated_at: new Date().toISOString() });
        else { delete was.rating; delete was.rated_at; }
        if (Object.keys(was).length) verdicts[number] = was; else delete verdicts[number];
        return verdicts;
      });
      return reply({ verdicts }, 200);
    }
    if ("contacts" in body) {   // a good lead's points of contact on their own (changed later on its card), or null to clear
      if (!COMPANY_NUMBER.test(number || "") || !(body.contacts === null || CONTACT_POINTS.includes(body.contacts))) {
        return reply({ error: `send {company_number, contacts: ${CONTACT_POINTS.join(" | ")} | null}` }, 400);
      }
      const verdicts = await (await openMarks(blobs, db)).change("verdict", (verdicts) => {
        const was = { ...(verdicts[number] || {}) };
        if (body.contacts) was.contacts = body.contacts; else delete was.contacts;
        if (Object.keys(was).length) verdicts[number] = was; else delete verdicts[number];
        return verdicts;
      });
      return reply({ verdicts }, 200);
    }
    if ("crm_checked" in body) {   // the lead checklist's own tick: Zac checked the bank's CRM (kept here as a date only)
      if (!COMPANY_NUMBER.test(number || "") || typeof body.crm_checked !== "boolean") {
        return reply({ error: "send {company_number, crm_checked: true | false}" }, 400);
      }
      const checks = await (await openMarks(blobs, db)).change("check", (checks) => {
        if (body.crm_checked) checks[number] = { ...(checks[number] || {}), crm: new Date().toISOString() };
        else if (checks[number]) { delete checks[number].crm; if (!Object.keys(checks[number]).length) delete checks[number]; }
        return checks;
      });
      return reply({ checks }, 200);
    }
    if ("personal_sent" in body) {   // a personalised message he sent (30 Dec 2026): "email" | "linkedin" | null to take it off
      if (!COMPANY_NUMBER.test(number || "") || !(body.personal_sent === null || PERSONAL_CHANNELS.includes(body.personal_sent))) {
        return reply({ error: `send {company_number, personal_sent: ${PERSONAL_CHANNELS.map((x) => `"${x}"`).join(" | ")} | null}` }, 400);
      }
      const checks = await (await openMarks(blobs, db)).change("check", (checks) => {
        const entry = { ...(checks[number] || {}) };
        if (body.personal_sent) Object.assign(entry, { personal: body.personal_sent, personal_at: new Date().toISOString() });
        else { delete entry.personal; delete entry.personal_at; }
        if (Object.keys(entry).length) checks[number] = entry; else delete checks[number];
        return checks;
      });
      return reply({ checks }, 200);
    }
    if ("fd_based" in body) {   // where the new FD is based, as Zac read it on their LinkedIn (29 Dec 2026): "UK" | "US" | null
      if (!COMPANY_NUMBER.test(number || "") || !(body.fd_based === null || FD_BASED.includes(body.fd_based))) {
        return reply({ error: `send {company_number, fd_based: ${FD_BASED.map((x) => `"${x}"`).join(" | ")} | null}` }, 400);
      }
      const checks = await (await openMarks(blobs, db)).change("check", (checks) => {
        const entry = { ...(checks[number] || {}) };
        if (body.fd_based) Object.assign(entry, { fd_based: body.fd_based, fd_based_at: new Date().toISOString() });
        else { delete entry.fd_based; delete entry.fd_based_at; }
        if (Object.keys(entry).length) checks[number] = entry; else delete checks[number];
        return checks;
      });
      return reply({ checks }, 200);
    }
    if ("review" in body) {   // the Simplified dash's buttons: Zac's own read of the lead (no reason, nothing from the CRM)
      if (!COMPANY_NUMBER.test(number || "") || !(body.review === null || REVIEWS.includes(body.review))) {
        return reply({ error: `send {company_number, review: ${REVIEWS.map((r) => `"${r}"`).join(" | ")} | null}` }, 400);
      }
      const checks = await (await openMarks(blobs, db)).change("check", (checks) => {
        const entry = { ...(checks[number] || {}) };
        delete entry.bulk; delete entry.bulk_was;
        if (body.review) Object.assign(entry, { review: body.review, review_at: new Date().toISOString() });
        else { delete entry.review; delete entry.review_at; }
        if (Object.keys(entry).length) checks[number] = entry; else delete checks[number];
        return checks;
      });
      return reply({ checks }, 200);
    }
    const change = Object.fromEntries(["contacted", "channel", "response", "follow_up_at", "company_name"]
      .filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
    const touchesContact = "contacted" in change || "response" in change || "follow_up_at" in change;
    if (!COMPANY_NUMBER.test(number || "") || (!touchesContact && typeof notes !== "string")) {
      return reply({ error: "send {company_number} with contacted / channel / response / follow_up_at, or notes" }, 400);
    }
    const invalid = invalidChange(change);
    if (invalid) return reply({ error: invalid }, 400);
    if (typeof notes === "string" && notes.length > NOTES_MAX) return reply({ error: `notes are limited to ${NOTES_MAX} characters` }, 400);
    const at = new Date().toISOString();
    const io = await openMarks(blobs, db);
    const marks = await io.change("contacted", (stored) => (touchesContact ? applyContact(stored, number, change, at) : stored));
    const noted = await io.change("notes", (noted) => {
      if (typeof notes === "string") { if (notes.trim()) noted[number] = { text: notes.trim(), at }; else delete noted[number]; }
      return noted;
    });
    return reply({ contacted: marks, notes: noted }, 200);
  }
  const params = new URL(req.url).searchParams;
  if (params.get("view") === "feedkey") {
    const salt = (await blobs.get(FEED_SALT_KEY, { type: "json" }))?.salt || "v1";
    return reply({ key: await feedKey(password, salt), path: "/api/feed" }, 200);
  }
  if (params.get("view") === "jobs") {
    const jobs = (await blobs.get(JOBS_KEY, { type: "json" })) || { employers: [], queries: [] };
    delete jobs.lookups;   // the name-search cache stays server-side
    return reply(jobs, 200);
  }
  if (params.get("view") === "emerging") {
    return reply((await blobs.get(EMERGING_KEY, { type: "json" })) || { rows: [], niches: [] }, 200);
  }
  if (params.get("view") === "search") {
    const [asked, results, alike] = await Promise.all([SEARCHES_KEY, SEARCH_RESULTS_KEY, LOOKALIKES_KEY].map((k) => blobs.get(k, { type: "json" })));
    return reply({ searches: asked?.searches || [], results: results?.results || {}, results_made_at: results?.made_at || "",
                   lookalikes: alike || { items: [] } }, 200);
  }
  if (params.get("view") === "parent_checks") {
    return reply({ months: ((await blobs.get(PARENT_CHECKS_KEY, { type: "json" })) || {}).months || {} }, 200);
  }
  if (params.get("view") === "targets") {
    return reply({ targets: (await blobs.get(TARGETS_KEY, { type: "json" })) || {} }, 200);
  }
  if (params.get("view") === "base") {
    return reply({ base: (await blobs.get(BASE_KEY, { type: "json" })) || { numbers: [], at: "" } }, 200);
  }
  if (params.get("view") === "cohorts") {
    return reply({ cohorts: ((await blobs.get(COHORTS_KEY, { type: "json" })) || {}).cohorts || [] }, 200);
  }
  if (params.get("view") === "sendout") {
    const stored = (await blobs.get(SENDOUT_KEY, { type: "json" })) || {};
    return reply({ batches: stored.batches || [], addresses: stored.addresses || {} }, 200);
  }
  if (params.get("view") === "losses") {
    return reply((await blobs.get(LOSSES_KEY, { type: "json" })) || { rows: [] }, 200);
  }
  if (params.get("view") === "alerts") {
    const [alerts, found, moments] = await Promise.all([ALERTS_KEY, DISCOVERIES_KEY, MOMENTS_KEY].map((k) => blobs.get(k, { type: "json" })));
    // customs moments for the lists' companies sit with the alerts (new to importing / exporting, trade growing)
    const items = [...(alerts?.items || []), ...(moments?.items || []).filter((m) => m.tracked)]
      .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
    return reply({ ...(alerts || {}), items, discoveries: found?.rows || [] }, 200);
  }
  // For the lead score: each measured niche's numbers (niche_hits) and each company's recent alerts (kind, date, title).
  if (params.get("view") === "signals") {
    const [niches, alerts, deals, domains, moments, owners, parents, arms, financePeople, abroad] = await Promise.all([NICHES_KEY, ALERTS_KEY, DEALS_KEY, DOMAINS_KEY, MOMENTS_KEY, OWNERS_KEY, PARENTS_KEY, ARM_CLUES_KEY, FINANCE_PEOPLE_KEY, GOING_ABROAD_KEY].map((k) => blobs.get(k, { type: "json" })));
    const websites = Object.fromEntries(Object.entries(domains?.sites || {}).map(([n, s]) => [n, s.website]));
    const owners_search = Object.fromEntries(Object.entries(owners?.companies || {}).filter(([, o]) => o.owner)
      .map(([n, o]) => [n, { owner: o.owner, kind: o.kind, country: o.country || "", quote: o.quote || "", url: o.url || "", chain: (o.chain || []).map((c) => c.owner) }]));
    return reply({ niches: niches?.niches || {}, niches_made_at: niches?.made_at || "", headings: niches?.headings || [], codes: (niches?.codes || []).slice(0, 60), websites, owners_search, parents_of: Object.fromEntries(Object.entries(parents?.companies || {}).filter(([, p]) => p.ultimate_parent)
                     .map(([n, p]) => [n, { ultimate_parent: p.ultimate_parent, country: p.country || "", evidence: p.evidence || "", accounts_url: p.accounts_url || "" }])),
                   finance_people: financePeople?.companies || {},
                   // the Going abroad scan (tools/going_abroad.py): only the companies whose latest accounts say so
                   going_abroad: Object.fromEntries(Object.entries(abroad?.companies || {}).filter(([, a]) => a?.expanding_abroad)
                     .map(([n, a]) => [n, { expanding_abroad: a.expanding_abroad, evidence: a.evidence || "", url: a.url || "", filed: a.filed || "" }])),
                   arm_clues: Object.fromEntries(Object.entries(arms?.companies || {}).filter(([, a]) => a?.clues).map(([n, a]) => [n, a.clues])),
                   // the companies whose whole accounts it has read, clues or not: the owned-abroad second check (control.js abroadCheck)
                   arm_read: armRead(arms),
                   alerts_summary: alertsSummary(alerts?.items || []),
                   signals: signalsByCompany([...(alerts?.items || []), ...dealSignals(deals?.items || []), ...(moments?.items || [])]) }, 200);
  }
  // The New money tab: purchases from the ownership register, plus the news of PE deals and funding rounds.
  // Today's moments to call (8 Dec 2026), for the Today page's Moments (Excel) — the same rows as the feed's ?view=moments
  if (params.get("view") === "moments") {
    const [alerts, deals, feed] = await Promise.all([ALERTS_KEY, DEALS_KEY, FEED_KEY].map((k) => blobs.get(k, { type: "json" })));
    const { contacted, verdict: verdicts, check: checks } = await (await openMarks(blobs, db)).all();
    const days = Math.min(Math.max(Number(params.get("days")) || 1, 1), 31);
    return reply({ made_at: alerts?.made_at || "", days, rows: moments({ alerts: alerts?.items || [], deals: deals?.items || [], feed: feed?.rows || [],
      marks: { contacted, verdicts, checks }, days, all: params.get("all") === "1" }) }, 200);
  }
  if (params.get("view") === "deals") {
    const [deals, alerts] = await Promise.all([DEALS_KEY, ALERTS_KEY].map((k) => blobs.get(k, { type: "json" })));
    return reply({ made_at: deals?.made_at || "", window_days: deals?.window_days || 0, items: deals?.items || [],
                   news: (alerts?.items || []).filter((a) => /^(news_(pe|funding)|pe_debt)$/.test(a.kind)) }, 200);
  }
  // The database move (api/db.mjs): is it bound, when was it last copied, how many rows — the check before stage 2.
  // The Outreach tab from the database (stage 2): one list a page at a time, ranked in SQL; each row with its why.
  if (params.get("view") === "outreach") {
    if (!db) return reply({ error: "no database yet" }, 404);
    const list = ["letter", "call", "email"].includes(params.get("list")) ? params.get("list") : "letter";
    const limit = Math.min(Math.max(Number(params.get("limit")) || 50, 1), 500);
    const offset = Math.max(Number(params.get("offset")) || 0, 0);
    const { contacted, verdict: verdicts } = await (await openMarks(blobs, db)).all();
    const notFit = Object.entries(verdicts || {}).filter(([, v]) => v?.verdict === "not_fit").map(([n]) => n);
    const page = await outreachPage(db, { list, offset, limit, letters: OUTREACH.letters, contacted: Object.keys(contacted || {}), notFit });
    if (!page.complete) return reply({ error: "the database is still being filled" }, 404);   // the page ranks in the browser
    const rows = page.rows.map((r) => ({ ...r, outreach_list: list, outreach_why: outreachWhy(r, list, { letters: OUTREACH.letters, total: page.total }) }));
    return reply({ list, offset, limit, rows, counts: page.counts, total: page.total, synced_at: page.synced_at, source: "database" }, 200);
  }
  if (params.get("view") === "db") {
    if (!db) return reply({ bound: false }, 200);
    const [synced] = await db("SELECT value FROM meta WHERE key = 'synced'");
    const counts = await db("SELECT 'companies' AS t, COUNT(*) AS n FROM companies UNION ALL SELECT 'signals', COUNT(*) FROM signals UNION ALL SELECT 'marks', COUNT(*) FROM marks");
    return reply({ bound: true, synced: synced ? JSON.parse(synced.value) : null, counts: Object.fromEntries(counts.map((c) => [c.t, Number(c.n)])) }, 200);
  }
  if (params.get("view") === "details") {
    const number = String(params.get("company") || "").toUpperCase();
    const shard = number ? await blobs.get(`${DETAILS_PREFIX}${detailShard(number)}`, { type: "json" }) : null;
    return reply({ company_number: number, details: shard?.[number] || {} }, 200);
  }
  if (params.get("view") === "structure") {   // one company's corporate structure (the company page's tree)
    const number = String(params.get("company") || "").toUpperCase();
    const shard = number ? await blobs.get(`${STRUCTURE_PREFIX}${detailShard(number)}`, { type: "json" }) : null;
    return reply({ company_number: number, structure: shard?.[number] || null }, 200);
  }
  if (params.get("view") === "part") {
    const n = Number(params.get("n"));
    if (!Number.isInteger(n) || n < 1 || n > LIST_MAX_PARTS) return reply({ error: `n is 1 to ${LIST_MAX_PARTS}` }, 400);
    const text = await blobs.get(listPartKey(n), { type: "text" });
    return new Response(text || JSON.stringify({ part: n, rows: [] }), {
      status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
    });
  }
  if (params.get("view") === "ranked") {
    return reply((await blobs.get(RANKED_KEY, { type: "json" })) || { rows: [], ruled_out: {}, niches: [] }, 200);
  }
  if (params.get("view") === "calls") {
    return reply((await blobs.get(CALLS_KEY, { type: "json" })) || { rows: [] }, 200);
  }
  if (params.get("view") === "filings") {
    const month = params.get("month") || "";
    if (month) {
      if (!/^\d{4}-\d{2}$/.test(month)) return reply({ error: "month is YYYY-MM" }, 400);
      return reply((await blobs.get(filingsMonthKey(month), { type: "json" })) || { month, rows: [] }, 200);
    }
    const filings = await blobs.get(FILINGS_KEY, { type: "json" });
    if (!filings) return reply({ error: "no FX filings scanned yet — they arrive with the next FX filings run" }, 404);
    const { files_done: _done, files_rescanned: _rescanned, files_rescanned_r2: _r2, files_rescanned_r3: _r3, files_rescanned_r4: _r4, ...rest } = filings;
    return reply(rest, 200);   // the index (months and counts); the first version carried its rows here too
  }
  const [data, status, m] = await Promise.all([blobs.get(KEY, { type: "json" }), blobs.get(STATUS_KEY, { type: "json" }), openMarks(blobs, db).then((io) => io.all())]);
  if (!data) return reply({ error: "no account list uploaded yet — it arrives with the next finder run" }, 404);
  return reply({ ...data, contacted: m.contacted, notes: m.notes, status: status || {}, emails: m.email, checks: m.check, verdicts: m.verdict, lists: m.list }, 200);
}
