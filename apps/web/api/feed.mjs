// GET /api/feed — the Power Automate feed (Zac, 21 Nov 2026: "take all of the accounts in our site and we'll check them
// all"): every lead on the site, one flat row each, best lead score first — the Accounts list and the FX filings
// companies not on it (feed/all, written by the daily ranking, scripts/rank-leads.mjs), then the Emerging leads tab's
// companies not already in it (emerging/companies) — each with its status from the page's own marks (contacted, Open lead
// / Added to mine / Owned abroad, Good lead / Not a fit). Read-only: its own key (the page's "Power Automate feed"
// button shows it; a new key retires the old), never the Accounts password. Nothing is ever written through it.
//   GET /api/feed?key=…[&status=To check][&offset=0&limit=5000][&include_out=1][&format=csv]   (or header x-feed-key: …)
//   GET /api/feed?key=…&view=moments[&days=1][&all=1][&format=csv] — the moments to call (Zac, 8 Dec 2026: "a workflow when my
//   dash will send over leads like a new FD or recently bought out or anything we deem"): see `moments` below.
// status keeps only that status (any case; "to-check" works too) — so a flow can loop over body('HTTP')?['rows'] directly.
import { ALERTS_KEY, CHECKS_KEY, CONTACTED_KEY, DEALS_KEY, EMERGING_KEY, FEED_KEY, FEED_SALT_KEY, VERDICTS_KEY, feedKey, samePassword } from "./accounts.mjs";
import { industryOf } from "../src/accounts/format.js";

export const FEED_COLUMNS = ["company_number", "company_name", "source", "status", "lead_score", "score", "fit", "now", "niche", "industry",
  "sic", "turnover_gbp", "postcode", "website", "companies_house_url", "ruled_out"];
const MAX_LIMIT = 20000;
const WRONG_KEY_DELAY_MS = 1000;

const json = (body, status) => new Response(JSON.stringify(body), { status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
const csvCell = (v) => { const t = String(v ?? ""); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

// The moments to call, for his Copilot Studio / Power Automate workflow to pick up each morning: one row a company and
// kind of moment, from the alerts (a new FD on the register or in the news, a finance director advertised for, a
// private-equity deal or funding round, a bank switch, an FX-provider charge) and the ownership register's purchases
// (bought by private equity, bought from abroad, bought another company). Best moments first, then the lead score.
// Companies already handled — contacted, an open lead, owned abroad, skipped, not a fit — are left out unless all=1;
// any with a winding-up petition are always left out. Facts and links only: the flow decides what to do with them
// (a Teams post, an email to himself, a task) — nothing here sends anything to a company (Priority 15).
export const MOMENT_COLUMNS = ["at", "kind", "moment", "headline", "source_url", "company_number", "company_name", "status", "lead_score",
  "niche", "industry", "turnover_gbp", "website", "dashboard_url", "companies_house_url"];
export const MOMENT_KINDS = {   // kind: [what it is, priority (lower first)]
  new_fd: ["New finance director", 1], news_fd: ["New finance director (news)", 1], hiring_fd: ["Hiring a finance director", 2],
  new_owner_pe: ["Bought by private equity", 1], pe_buyout: ["Bought by private equity", 1], news_pe: ["Private-equity deal (news)", 2],
  pe_debt: ["Private-equity debt", 3], overseas_buyer: ["Bought by a company abroad", 2], acquired: ["Bought another company", 3],
  funding_round: ["New funding round", 2], news_funding: ["Funding round (news)", 3], bank_switch: ["Switched bank", 2],
  fx_charge: ["Charge to an FX provider", 3], news_abroad: ["Expanding abroad (news)", 3],
};
const HANDLED = new Set(["Contacted", "Open lead", "Added to mine", "Owned abroad", "Skipped", "Not a fit"]);
const SITE = "https://fx-dashboard-a2y.pages.dev";
export function moments({ alerts = [], deals = [], feed = [], marks = {}, days = 1, all = false, now = new Date() } = {}) {
  const since = new Date(now.getTime() - days * 864e5).toISOString().slice(0, 10);
  const lead = new Map(feed.map((r) => [r.company_number, r]));
  const petition = new Set(alerts.filter((a) => a.kind === "petition" || a.kind === "insolvency").map((a) => a.company_number));
  const found = [
    ...alerts.filter((a) => MOMENT_KINDS[a.kind]).map((a) => ({ at: String(a.at || "").slice(0, 10), kind: a.kind, number: a.company_number,
      name: a.company_name, headline: [a.title, a.detail].filter(Boolean).join(" — "), url: a.url || "" })),
    ...deals.filter((d) => MOMENT_KINDS[d.kind]).map((d) => ({ at: String(d.date || "").slice(0, 10), kind: d.kind, number: d.company_number,
      name: d.company_name, headline: d.detail || "", url: "" })),
  ];
  const seen = new Set();
  return found
    .filter((m) => m.number && m.at >= since && !petition.has(m.number))
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((m) => { const k = `${m.number}:${MOMENT_KINDS[m.kind][0]}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((m) => {
      const r = lead.get(m.number) || {};
      return { at: m.at, kind: m.kind, moment: MOMENT_KINDS[m.kind][0], headline: String(m.headline).slice(0, 300),
        source_url: m.url || `https://find-and-update.company-information.service.gov.uk/company/${m.number}/persons-with-significant-control`,
        company_number: m.number, company_name: r.company_name || m.name || "", status: statusOf(m.number, marks), lead_score: r.lead_score ?? "",
        niche: r.niche || "", industry: r.industry || "", turnover_gbp: r.turnover_gbp || "", website: r.website || "",
        dashboard_url: `${SITE}/accounts/${m.number}`, companies_house_url: `https://find-and-update.company-information.service.gov.uk/company/${m.number}`,
        priority: MOMENT_KINDS[m.kind][1] };
    })
    .filter((m) => all || !HANDLED.has(m.status))
    .sort((a, b) => a.priority - b.priority || (Number(b.lead_score) || 0) - (Number(a.lead_score) || 0) || b.at.localeCompare(a.at))
    .map(({ priority, ...m }) => m);   // eslint-disable-line no-unused-vars
}

export function statusOf(number, { contacted = {}, checks = {}, verdicts = {} } = {}) {
  if (contacted[number]) return "Contacted";
  const review = checks[number]?.review;
  if (review === "open") return "Open lead";
  if (review === "mine") return "Added to mine";
  if (review === "abroad") return "Owned abroad";
  if (review === "skip") return "Skipped";
  if (review === "research") return "Research harder";
  const verdict = verdicts[number]?.verdict;
  if (verdict === "good") return "Good lead";
  if (verdict === "not_fit") return "Not a fit";
  return "To check";
}

export async function handle(req, { password = "", store, delay = WRONG_KEY_DELAY_MS } = {}) {
  if (req.method !== "GET") return json({ error: "method not allowed" }, 405);
  if (!password) return json({ error: "ACCOUNTS_PASSWORD is not set on the site yet" }, 503);
  const url = new URL(req.url);
  const given = url.searchParams.get("key") || req.headers.get("x-feed-key") || "";
  const blobs = store();
  const salt = (await blobs.get(FEED_SALT_KEY, { type: "json" }))?.salt || "v1";
  if (!given || !(await samePassword(given, await feedKey(password, salt)))) {
    await new Promise((r) => setTimeout(r, delay));
    return json({ error: "wrong or retired feed key — the Accounts page's Power Automate feed button shows the current one" }, 401);
  }
  const [feed, emerging, contacted, checks, verdicts] = await Promise.all(
    [FEED_KEY, EMERGING_KEY, CONTACTED_KEY, CHECKS_KEY, VERDICTS_KEY].map((k) => blobs.get(k, { type: "json" })));
  const marks = { contacted: contacted || {}, checks: checks || {}, verdicts: verdicts || {} };
  if (url.searchParams.get("view") === "moments") {
    const [alerts, deals] = await Promise.all([ALERTS_KEY, DEALS_KEY].map((k) => blobs.get(k, { type: "json" })));
    const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 1, 1), 31);
    const rows = moments({ alerts: alerts?.items || [], deals: deals?.items || [], feed: feed?.rows || [], marks, days, all: url.searchParams.get("all") === "1" });
    if (url.searchParams.get("format") === "csv") {
      const body = [MOMENT_COLUMNS.join(","), ...rows.map((r) => MOMENT_COLUMNS.map((k) => csvCell(r[k])).join(","))].join("\r\n");
      return new Response(body, { status: 200, headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    }
    return json({ made_at: alerts?.made_at || "", days, count: rows.length, columns: MOMENT_COLUMNS, rows }, 200);
  }
  const seen = new Set();
  let rows = [];
  for (const r of feed?.rows || []) { if (!seen.has(r.company_number)) { seen.add(r.company_number); rows.push(r); } }
  for (const e of emerging?.rows || []) {
    if (seen.has(e.company_number)) continue;
    seen.add(e.company_number);
    rows.push({ company_number: e.company_number, company_name: e.company_name, source: "Emerging niche", lead_score: "", score: "", fit: "", now: "",
                niche: (e.niches || []).join("; ").replace(/Emerging: /g, ""), industry: industryOf({ sic_codes: e.sic_codes }),
                sic: (e.sic_codes || []).join(" "), turnover_gbp: "", postcode: e.postcode || "", website: "", ruled_out: "" });
  }
  if (url.searchParams.get("include_out") !== "1") rows = rows.filter((r) => !r.ruled_out);
  rows = rows.map((r) => ({ ...r, status: statusOf(r.company_number, marks),
    companies_house_url: `https://find-and-update.company-information.service.gov.uk/company/${r.company_number}` }));
  const want = (url.searchParams.get("status") || "").toLowerCase().replace(/[-_]+/g, " ").trim();
  if (want) rows = rows.filter((r) => r.status.toLowerCase() === want);
  const total = rows.length;
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || MAX_LIMIT, 1), MAX_LIMIT);
  const page = rows.slice(offset, offset + limit).map((r) => Object.fromEntries(FEED_COLUMNS.map((k) => [k, r[k] ?? ""])));
  if (url.searchParams.get("format") === "csv") {
    const body = [FEED_COLUMNS.join(","), ...page.map((r) => FEED_COLUMNS.map((k) => csvCell(r[k])).join(","))].join("\r\n");
    return new Response(body, { status: 200, headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
  }
  return json({ made_at: feed?.made_at || "", total, offset, count: page.length, next_offset: offset + page.length < total ? offset + page.length : null,
                columns: FEED_COLUMNS, rows: page }, 200);
}
