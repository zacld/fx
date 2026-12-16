// The moments to call (Zac, 8 Dec 2026), shared by the feed (api/feed.mjs, ?view=moments, read with the feed key) and the
// Accounts page (api/accounts.mjs, ?view=moments, behind the password: Today's "Moments (Excel)" for his agents).
// Imports nothing from the other API modules, so both can import it.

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
  if (review === "later") return "Good lead, a colleague contacted them in the last year";
  const verdict = verdicts[number]?.verdict;
  if (verdict === "good") return "Good lead";
  if (verdict === "not_fit") return "Not a fit";
  return "To check";
}

