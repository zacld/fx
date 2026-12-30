import { abroadCheck, financeSeat, foreignOwner, runFromUk, ukArmFit, ukRunScore, SEAT_LABEL, ownershipOf, OWNERSHIP_LABEL, setKnownParentRegister, ukBankOwn as ukBankOwnOf } from "./control.js";
import { naturalCompany } from "./email.js";
// Helpers for the Accounts page: money, filters and CSV export over the
// finder's rows (lead-sourcer/tools/to_accounts_json.py).

export const CONFIDENCE = ["Verified", "Confirmed", "Likely", "Guess"];

// Mirrors lead-sourcer people.is_finance_director: runs the finance function, not a controller under them.
const FD_TITLE = /chief financ|\bcfo\b|financ(e|ial) director|finance (&|and) \w+ director|director of finance|head of finance|treasurer|head of treasury|\bfd\b/i;
export const isFinanceDirector = (title = "") => FD_TITLE.test(title);

export function money(value) {
  const n = Number(value);
  if (value === undefined || value === "" || !Number.isFinite(n)) return "";
  const a = Math.abs(n), sign = n < 0 ? "−" : "";
  if (a >= 1e9) return `${sign}£${(a / 1e9).toFixed(1)}bn`;
  if (a >= 1e6) return `${sign}£${(a / 1e6).toFixed(1)}m`;
  if (a >= 1e3) return `${sign}£${Math.round(a / 1e3)}k`;
  return `${sign}£${Math.round(a)}`;
}

export const wallet = (r) =>
  r.fx_wallet_low_gbp || r.fx_wallet_high_gbp ? `${money(r.fx_wallet_low_gbp)}–${money(r.fx_wallet_high_gbp)}` : "";

export const parts = (value = "", sep = /\s*\|\s*/) => String(value).split(sep).map((s) => s.trim()).filter(Boolean);

// A named finance director the search or a registry stands behind.
export const hasConfirmedFd = (r) =>
  Boolean(r.finance_contact) && isFinanceDirector(r.finance_contact_role) &&
  ["Verified", "Confirmed"].includes(r.finance_contact_confidence);

// Older lists have no `qualified` column: every row counts as in.
export const isOut = (r) => r.qualified === "Out";

// A finance contact we can put a name to: a finance title says so (Verified/Confirmed) or a qualified accountant /
// "Accountant" on the board (Likely). A Guess — a company secretary or accounts signatory alone, or a pick a registry
// or search contradicts — is never presented as the contact: it's a research clue (lists before the finder stopped
// picking them still carry a few).
export const presentedContact = (r) => Boolean(r.finance_contact) && r.finance_contact_confidence !== "Guess";
export const contactClues = (r) => [
  ...(r.finance_contact && !presentedContact(r)
    ? [`${r.finance_contact}${r.finance_contact_role ? ` (${r.finance_contact_role})` : ""} — not confirmed`] : []),
  ...parts(r.finance_contact_clues),
];
// Who to ask for when nobody is confirmed: the MD where the company probably has no FD, else the Finance Director.
// a foreign group's UK arm with no FD (ukArmFit): the finance controller runs the money (12 Dec 2026)
export const askFor = (r) => (ukArmFit(r).fit ? "Ask for the Financial Controller" : r.no_fd_likely ? "Ask for the Managing Director" : "Ask for the Finance Director");

// Who to ask for: a finance contact a search or registry stands behind (Verified/Confirmed), a likely finance lead
// (Likely), or nobody confirmed — ask for the FD by title.
export const CONTACT_GROUPS = ["Confirmed", "Likely", "Ask for the FD"];
export const contactGroup = (r) =>
  !presentedContact(r) ? "Ask for the FD" : ["Verified", "Confirmed"].includes(r.finance_contact_confidence) ? "Confirmed" : "Likely";

// The finance contact's job role, most senior first. A finance title beats a general one ("Finance Director"
// is FD, not "Other director"); "Assistant Financial Controller" counts as a controller.
export const ROLES = [
  ["CFO / Finance Director", /chief financ|\bcfo\b|financ(e|ial) director|finance (&|and) \w+ director|director of finance|\bfd\b|finance partner/i],
  ["Head of Finance / Treasurer", /head of (finance|treasury)|treasurer|vp,? finance|vice president,? finance|finance lead|treasury manager/i],
  ["Financial Controller", /controller|comptroller/i],
  ["Finance Manager", /financ(e|ial) manager|accounts manager|head of accounts|finance business partner/i],
  ["Accountant", /accountant|accounts|bookkeep|finance (officer|assistant|analyst)/i],
  ["Other director", /director|\bceo\b|chief executive|\bmd\b|chair|owner|founder|partner|secretary/i],
];
export const ROLE_GROUPS = [...ROLES.map(([label]) => label), "Other role", "No one named"];
export function roleGroup(r) {
  if (!presentedContact(r)) return "No one named";
  return ROLES.find(([, re]) => re.test(r.finance_contact_role || ""))?.[0] || "Other role";
}

// Added by the latest scan: the finder's upload keeps when each company first appeared (first_seen).
export const isNew = (r, madeAt) => Boolean(madeAt) && r.first_seen === madeAt;

// "Check on Google": plain "<company> finance director", which shows who holds the job now.
export const shortCompany = (name = "") =>
  name.replace(/[\s,.]*\b(?:public limited company|limited|ltd|plc|llp)\.?\s*$/i, "").trim();
export const googleFd = (r) =>
  "https://www.google.com/search?" + new URLSearchParams({ q: `${shortCompany(r.company_name)} ${ukArmFit(r).fit ? "financial controller" : "finance director"}` });

// view "contacted" shows only the companies marked contacted; otherwise they are left out of the list.
export function filterRows(rows, { section = "", query = "", contact = "", fdOnly = false, pair = "", triggersOnly = false,
                                   showOut = false, newOnly = false, fxLossOnly = false, madeAt = "", view = "",
                                   contacted = {}, notes = {}, role = "", peOnly = false, opsOnly = false, newFdOnly = false, industry = "", ownership = "", lookalikeOnly = false } = {}) {
  const q = query.trim().toLowerCase();
  return rows.filter((r) =>
    (view === "contacted") === Boolean(contacted[r.company_number]) &&
    (!section || r.section === section) &&
    (!contact || contactGroup(r) === contact) &&
    (!role || roleGroup(r) === role) &&
    (!newOnly || isNew(r, madeAt)) &&
    (!fxLossOnly || Boolean(r.recent_fx_loss)) &&
    (!fdOnly || hasConfirmedFd(r)) &&
    (!pair || parts(r.currency_pairs).includes(pair)) &&
    (!triggersOnly || Boolean(r.triggers)) &&
    (!peOnly || Boolean(peBackedOf(r))) &&
    (!opsOnly || Boolean(overseasOps(r))) &&
    (!lookalikeOnly || lookalike(r)) &&
    (!industry || industryOf(r) === industry) &&
    (!ownership || ownership(r).status === ownership) &&
    (!newFdOnly || Boolean(r.lead_flags?.newFd)) &&
    (showOut || !isOut(r)) &&
    (!q || [r.company_name, r.finance_contact, r.finance_contact_clues, r.fx_niche, r.main_bank, r.postcode, r.company_number, notes[r.company_number]?.text]
      .some((v) => (v || "").toLowerCase().includes(q))));
}

// FX gain/loss as a share of turnover ("0.8% of turnover"); "" without both figures.
export function fxShare(r) {
  const fx = Number(r.fx_gain_loss_gbp), t = Number(r.turnover_gbp);
  if (!r.fx_gain_loss_gbp || !Number.isFinite(fx) || !(t > 0)) return "";
  const pct = (Math.abs(fx) / t) * 100;
  return `${pct < 0.1 ? "<0.1" : pct.toFixed(1)}% of turnover`;
}

export const fxLine = (r) => r.fx_gain_loss_gbp
  ? `${money(r.fx_gain_loss_gbp)} ${Number(r.fx_gain_loss_gbp) < 0 ? "loss" : "gain"}` +
    ` (${[fxShare(r), `prior year ${money(r.fx_gain_loss_prior_gbp) || "n/a"}`].filter(Boolean).join("; ")})`
  : "";

// Where each fact came from, as a public Companies House page: the filed accounts (at the FX line's page when
// known) or the charge on the register. Lists made before the links existed have none: no link is shown.
export const bankUrl = (r) =>
  r.incumbent_bank && r.main_bank && r.incumbent_bank.toLowerCase().startsWith(r.main_bank.toLowerCase())
    ? r.incumbent_bank_url || r.accounts_url : r.accounts_url;

// A headline fact links to the record it is about: FX figures to the accounts' FX line, charges and debentures to
// the register, anything else from the accounts to the accounts.
// The words to search the filing for (Zac, 2 Dec 2026: the exact-line link didn't work for him — "what would be good is
// if you provide the sentence where it was from so I can just Ctrl+F search for it"): a short run of words exactly as
// the filing prints them — a quoted line's label ("Exchange differences"), a sentence's first words — or, for a tagged
// figure with no quote, the word its row usually starts with. "" when there's nothing to search for.
export function findPhrase(quote = "", kind = "") {
  let q = String(quote || "").trim();
  if (/^tagged in the accounts/i.test(q)) q = "";
  q = q.replace(/^(?:scanned accounts p\d+|accounts p\d+|accounts text|tagged in the accounts)\s*:\s*/i, "");
  const inner = /[“"]([^”"]{4,})[”"]/.exec(q)?.[1];
  if (inner) q = inner;
  // a table line: its label, up to the first figure ("Exchange differences 150,529 41,380" → "Exchange differences")
  const label = q.split(/\s(?=[(£$€-]?\d)/)[0].trim();
  const words = (label || q).replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (words.length) return words.slice(0, 7).join(" ").replace(/[,;:.—–-]+$/, "");
  return kind === "fx" ? "exchange" : kind === "turnover" ? "Turnover" : "";
}
export function factUrl(r, fact = "") {
  if (/\bFX\b|exchange|currency/i.test(fact) && r.fx_gain_loss_url) return r.fx_gain_loss_url;
  if (/debenture|charge|lender|refinanc|security/i.test(fact) && r.incumbent_bank_url) return r.incumbent_bank_url;
  if (/accounts|facility|turnover|grew|growth|filed/i.test(fact)) return r.accounts_url || "";
  return "";
}

// A company's own page: /accounts/<company number> (functions/accounts/[[path]].js serves accounts.html for it).
export const companyPath = (number) => `/accounts/${number}`;
export const numberFromPath = (path = "") => (path.match(/^\/accounts\/([A-Z0-9]{8})\/?$/i) || [])[1]?.toUpperCase() || "";

// Everything known about a company, in sections of [label, value, source link]; empty values left out.
export function detailSections(r) {
  const join = (...xs) => xs.filter(Boolean).join(" — ");
  return [
    ["Banking", [
      ["Main bank", join(r.main_bank, r.bank_type), bankUrl(r)], ["Incumbent bank", r.incumbent_bank, r.incumbent_bank_url],
      ["Facility ends", r.facility_ends_evidence || r.facility_ends, r.accounts_url], ["FX today", r.fx_today_evidence, r.fx_today_url],
      ["Lenders", r.lenders], ["Banking", r.banking_relationships], ["Existing client", r.own_bank_client],
      ["Regional role / money run here", r.regional_role_evidence || r.regional_role, r.regional_role_url],
    ]],
    ["FX exposure", [
      ["FX proof in the filings", r.filed_fx_score ? `${r.filed_fx_score} — ${parts(r.filed_fx).join(" · ")}` : ""],
      ["Forward contracts", r.fx_forwards_evidence || r.fx_forwards, r.fx_notes_url],
      ["Currencies in the accounts", join(r.currencies_in_accounts, r.currencies_in_accounts_evidence), r.fx_notes_url],
      ["Currency sensitivity", r.fx_sensitivity, r.fx_notes_url], ["Foreign-currency balances", r.fx_balances, r.fx_notes_url],
      ["Turnover by region", r.turnover_regions, r.turnover_regions_url || r.accounts_url],
      ["Group accounts", join(r.group_parent_accounts, r.group_fx), r.group_fx_url],
      ["FX gain/loss", fxLine(r), r.fx_gain_loss_url], ["Recent FX loss", r.recent_fx_loss, r.fx_gain_loss_url],
      ["FX figure to check", r.fx_gain_loss_check, r.fx_gain_loss_url], ["FX line in the accounts", r.fx_gain_loss_evidence, r.fx_gain_loss_url],
      ["FX size", r.fx_estimate], ["Wallet basis", r.fx_wallet_basis],
      ["Main currency", [r.main_currency, r.currency_direction, r.currency_confidence && `${r.currency_confidence} confidence`, r.currency_source].filter(Boolean).join(" · ")],
      ["Currency evidence", r.currency_evidence], ["Imports in", r.import_currencies], ["Exports in", r.export_currencies],
      ["Trade", r.trade_countries], ["Customs goods", r.hmrc_goods], ["Why FX", r.fx_evidence], ["Niche", r.fx_niche],
      ["Found via", r.found_via, r.found_via_url], ["Exposure", r.fx_exposure], ["Why untapped", r.untapped_reasons],
    ]],
    ["People", [
      ["Contact source", presentedContact(r) && r.finance_contact_source], ["Probably no FD", r.no_fd_likely],
      ["Research clues", contactClues(r).join(" · ")],
      ["Former FD", r.former_finance_director], ["Contact evidence", r.finance_contact_evidence], ["Search check", r.search_check],
      ["Lead director", join(r.lead_director, r.lead_director_occupation)], ["Directors", r.all_directors],
      ["Company secretary", r.company_secretary], ["Signed accounts", r.accounts_signed_by], ["Owners", r.owners],
      ["Group", r.group_parent], ["Owned abroad", r.run_from_abroad], ["Parent's finance contact", r.parent_finance_contact],
    ]],
    ["Company", [
      ["Accounts", r.size_basis, r.accounts_url], ["Turnover source", r.turnover_source, r.turnover_url],
      ["Turnover", r.turnover_gbp ? "" : r.turnover_check, r.turnover_url], ["Accounts filed", r.accounts_filed_on, r.accounts_url],
      ["Growth", r.turnover_growth, r.accounts_url], ["Overseas sales", r.overseas_turnover_share, r.accounts_url],
      ["Cash / borrowings", [money(r.cash_gbp), money(r.bank_borrowings_gbp)].filter(Boolean).join(" / "), r.accounts_url],
      ["Net assets", money(r.net_assets_gbp), r.accounts_url], ["Auditor", join(r.auditor, r.auditor_tier)],
      ["Qualified", join(r.qualified, r.qualify_reason)], ["Warm route", r.warm_route], ["Triggers", r.triggers],
      ["When to call", r.when_to_call], ["Generic emails", r.generic_emails], ["Address", r.registered_address],
      ["SIC codes", r.sic_codes], ["Incorporated", r.incorporated_on],
    ]],
  ].map(([title, rows]) => [title, rows.filter(([, v]) => v)]).filter(([, rows]) => rows.length);
}

// The public records behind the facts, each once: the accounts (and its FX page), the charges, the register.
export function sourceDocuments(r) {
  const ch = r.companies_house_url || "";
  const docs = [
    ["Latest filed accounts", r.accounts_url], ["Accounts at the turnover line", r.turnover_url],
    ["Accounts at the FX line", r.fx_gain_loss_url], ["Accounts at the currency notes", r.fx_notes_url],
    ["Accounts at turnover by region", r.turnover_regions_url], ["Parent company's accounts", r.group_fx_url],
    [`Charge: ${r.main_bank || "bank"}`, r.incumbent_bank_url], ["FX provider's charge", r.fx_today_url],
    ["Companies House record", ch], ["Filing history", ch && `${ch}/filing-history`], ["Charges register", ch && `${ch}/charges`],
    ["Officers", ch && `${ch}/officers`], ["Owners (PSCs)", ch && `${ch}/persons-with-significant-control`],
  ];
  const seen = new Set();
  return docs.filter(([, url]) => url && !seen.has(url) && seen.add(url));
}

// Biggest FX loss first, then gains (biggest first), then no figure.
const fxLossKey = (r) => {
  const fx = Number(r.fx_gain_loss_gbp);
  if (!r.fx_gain_loss_gbp || !Number.isFinite(fx)) return 4e15;
  return fx < 0 ? fx : 2e15 - fx;
};

// What the company's own filings prove about its FX (the finder's filed_fx_score: forward contracts with a size,
// how they handle FX, sensitivity, FX gain/loss, turnover by region, currencies named, foreign-currency balances).
export const FX_GROUPS = ["Strong FX proof", "Some FX proof", "No FX in the filings yet"];
export const fxScore = (r) => Number(r.filed_fx_score) || 0;
export const fxGroup = (r) => (fxScore(r) >= 50 ? FX_GROUPS[0] : fxScore(r) > 0 ? FX_GROUPS[1] : FX_GROUPS[2]);
// Owned from abroad with no sign of running FX locally (run_from_abroad): pitch the UK team, but the decision may sit
// at head office, so it ranks this much lower within its group — lead-sourcer hooks.ABROAD_RULES["points"].
export const ABROAD_POINTS = 10;
const rankedFx = (r) => fxScore(r) - (r.run_from_abroad ? ABROAD_POINTS : 0);

// The FX facts a card leads with, each [label, value, source link, the quote behind it]; empty ones left out.
// "Currencies" are the ones the accounts tie to the business, else the main currency and where it came from.
export function fxFacts(r) {
  const before = (s = "") => s.split(" — ")[0];
  const after = (s = "") => s.split(" — ").slice(1).join(" — ");
  const currencies = r.currencies_in_accounts ||
    (r.main_currency ? `${r.main_currency}${r.currency_source ? ` (${r.currency_source})` : ""}` : "");
  const handles = [r.fx_forwards, !r.fx_forwards || /provider/i.test(r.fx_today || "") ? r.fx_today : ""].filter(Boolean).join(" · ");
  return fxFactsRaw(r, currencies, handles, before, after)
    .map(([label, value, url, quote]) => [label, value, url, quote]);
}
function fxFactsRaw(r, currencies, handles, before, after) {
  return [
    ["Currencies", currencies, r.currencies_in_accounts ? r.fx_notes_url || r.accounts_url : "",
     r.currencies_in_accounts_evidence || r.currency_evidence],
    ["How they do FX", handles, r.fx_forwards ? r.fx_notes_url || r.accounts_url : r.fx_today_url,
     r.fx_forwards ? r.fx_forwards_evidence : r.fx_today_evidence],
    ["FX gain/loss", fxLine(r), r.fx_gain_loss_url, r.fx_gain_loss_evidence],
    ["Sales by region", r.turnover_regions, r.turnover_regions_url || r.accounts_url, ""],
    ["Currency sensitivity", before(r.fx_sensitivity), r.fx_notes_url || r.accounts_url, after(r.fx_sensitivity)],
    ["Foreign-currency balances", r.fx_balances, r.fx_notes_url || r.accounts_url, ""],
    ["Runs in another currency", r.reporting_currency, r.accounts_url, r.reporting_currency_evidence],
    ["Subsidiaries abroad", r.subsidiaries_abroad, r.accounts_url, r.subsidiaries_abroad_evidence],
    ["Going abroad", abroadOf(r)?.what, abroadOf(r)?.url, abroadOf(r)?.evidence],
    ["Foreign-currency borrowing", r.fx_borrowings, r.accounts_url, r.fx_borrowings_evidence],
    // the UK parent's consolidated accounts: the group's treasury often holds the FX
    ["Group", r.group_fx, r.group_fx_url, r.group_parent_accounts],
  ].filter(([, v]) => v);
}

// "Hottest": the strongest FX proof in the company's own filings first; within the same score, the finder's ranking
// (FX evidence + untapped + triggers + a recent FX loss). FX probably run from an overseas parent: ABROAD_POINTS lower,
// within its group. Who to ask for is a quick Google: see "Contact confidence".
export const SORTS = {
  lead: { label: "Lead score (best first)", key: (r) => -(r.lead_score || 0) * 1e6 + r.rank },
  // Discovery days (Zac's five good finds of 20 Nov 2026 were all Fit 100 but ranked 37th–52nd on timing): the right
  // company first, the timely ones first among equals.
  fitFirst: { label: "Fit first, then Now", key: (r) => -(r.lead_fit || 0) * 1e9 - (r.lead_score || 0) * 1e6 - (r.lead_timing || 0) * 1e3 + (r.rank || 0) },
  hot: { label: "Hottest (strongest FX proof)", key: (r) => FX_GROUPS.indexOf(fxGroup(r)) * 1e9 - rankedFx(r) * 1e6 + r.rank },
  rank: { label: "Our score", key: (r) => r.rank },
  // Most senior finance role first (CFO/FD, head of finance, controller, manager…); within a role, hottest first.
  role: { label: "Job role (CFO/FD first)", key: (r) => ROLE_GROUPS.indexOf(roleGroup(r)) * 1e7 + SORTS.hot.key(r) },
  turnover: { label: "Turnover", key: (r) => -(Number(r.turnover_gbp) || 0) },
  wallet: { label: "FX wallet", key: (r) => -(Number(r.fx_wallet_high_gbp) || 0) },
  fxLoss: { label: "Largest FX loss", key: fxLossKey },
  confidence: { label: "Contact confidence", key: (r) => (presentedContact(r) ? CONFIDENCE.indexOf(r.finance_contact_confidence) : 9) * 10000 + r.rank },
  contactFirst: { label: "Confirmed contact first", key: (r) => CONTACT_GROUPS.indexOf(contactGroup(r)) * 1e6 + r.rank },
};

export const sortRows = (rows, by = "hot") =>
  [...rows].sort((a, b) => SORTS[by].key(a) - SORTS[by].key(b) || a.rank - b.rank);

// One cell to copy: "ACME LIMITED – Jane Smith, Finance Director" for a presented finance contact (never a Guess),
// else who to ask for: "ACME LIMITED – ask for the Finance Director" (the MD where there's probably no FD).
export function companyAndFd(r) {
  const who = presentedContact(r) ? [r.finance_contact, r.finance_contact_role].filter(Boolean).join(", ")
    : askFor(r).replace(/^Ask/, "ask");
  return `${r.company_name || ""} – ${who}`;
}

// --- Export for Cognism: only what its upload matches on (company, domain, location, the person if named) -------------
// Zac enriches this in Cognism on the bank's licence; what Cognism returns stays there, never back in this system.
// In the order Cognism's upload reads them, with plain headers its column matching recognises; Email, Direct phone,
// Mobile and Notes are left blank to be filled in (by Cognism's enrichment or by hand).
export const COGNISM_COLUMNS = [
  ["company_and_fd", "Company – Finance Director", 44], ["company_name", "Company Name", 34], ["domain", "Website", 24],
  ["first_name", "First Name", 14], ["last_name", "Last Name", 16], ["job_title", "Job Title", 24], ["linkedin_url", "LinkedIn URL", 34],
  ["email", "Email", 28], ["direct_phone", "Direct Phone", 16], ["mobile", "Mobile", 16], ["role_to_find", "Role to Find", 22],
  ["country", "Country", 14], ["postcode", "Postcode", 11], ["company_number", "Company Number", 15], ["turnover_gbp", "Turnover (£)", 14, true],
  ["why_fx", "Why FX", 50], ["notes", "Notes", 30], ["companies_house_url", "Companies House", 40],
].map(([key, header, width, number]) => ({ key, header, width, number: Boolean(number) }));
export const COGNISM_FIELDS = COGNISM_COLUMNS.map((c) => c.key);
const TITLES = /^(mr|mrs|ms|miss|dr|prof|sir|dame|lord|lady)\.?$/i;
export function splitName(name = "") {
  const words = String(name).replace(/\(.*?\)/g, " ").split(/\s+/).filter((w) => w && !TITLES.test(w));
  return words.length < 2 ? { first: words[0] || "", last: "" } : { first: words[0], last: words[words.length - 1] };
}
// Websites the daily website finder confirmed (tools/find_domains.py, ?view=signals → websites): a row's own website wins.
let knownSites = {};
export const setKnownSites = (map) => { knownSites = map || {}; };
export const siteOf = (r) => r.website || knownSites[r.company_number] || "";
// Groups (Zac, 14 Nov 2026: Cognism files people under the group, and one group showed up as several leads): each
// company's top UK parent from the ownership register (tools/psc_deals.py --groups-out → leads/ranked group_of:
// {number: {top, top_name, hops, abroad}}). hops 0 = it is its own top.
let knownGroups = {};
export const setKnownGroups = (map) => { knownGroups = map || {}; };
export const groupOf = (r) => knownGroups[r.company_number] || null;
// Private-equity backed, and what says so: the finder's / filings scan's own reading (a PE owner on the register, a PE
// house or fund the accounts name as controlling party, buyout-style debt), else a PE house, fund or buyout vehicle
// anywhere up its chain of owners (the daily ownership pass, group_of[number].pe). {name, why} or null.
export function peBackedOf(r) {
  if (r.pe_backed) return { name: r.pe_backed, why: r.pe_backed_evidence || "a private-equity owner on the register" };
  if (r.pe_sponsor) return { name: r.pe_sponsor, why: r.pe_sponsor_evidence ? `accounts: ${r.pe_sponsor_evidence}` : "named in its accounts" };
  const up = groupOf(r)?.pe;
  if (up?.name) return { name: up.name, why: `${up.name} owns it, ${up.hops} level${up.hops === 1 ? "" : "s"} up the ownership register` };
  const owned = /^Owned by (.+?) \(.*— private-equity backed$/.exec(r.owner || "");
  return owned ? { name: owned[1], why: r.owner } : null;
}
export const groupKey = (r) => (groupOf(r)?.hops ? groupOf(r).top : r.company_number);
export const groupName = (r) => (groupOf(r)?.hops ? groupOf(r).top_name || "" : "");
// One row per group: the group's best lead (highest lead score, else first) stands for it, the others listed on it as
// group_members [{company_number, company_name}]. Rows not in a group pass through as they are.
export function collapseGroups(rows) {
  const best = new Map();
  for (const r of rows) {
    const k = groupKey(r);
    const b = best.get(k);
    if (!b) best.set(k, { lead: r, members: [] });
    else if ((r.lead_score || 0) > (b.lead.lead_score || 0)) { b.members.push(b.lead); b.lead = r; }
    else b.members.push(r);
  }
  const keep = new Map([...best.values()].map((b) => [b.lead, b.members]));
  return rows.filter((r) => keep.has(r)).map((r) => (keep.get(r).length
    ? { ...r, group_members: keep.get(r).map((m) => ({ company_number: m.company_number, company_name: m.company_name })) }
    : r));
}
export const domainOf = (website = "") => String(website).trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].toLowerCase();
export function cognismRow(r) {
  const named = presentedContact(r);
  const { first, last } = named ? splitName(r.finance_contact) : { first: "", last: "" };
  const linkedin = /linkedin\.com\/in\//i.test(r.finance_contact_linkedin || "") ? r.finance_contact_linkedin : "";
  const why = [r.recent_fx_loss, parts(r.triggers)[0], r.fx_forwards || r.fx_today, r.currencies_in_accounts].filter(Boolean)[0] || "";
  return {
    company_and_fd: companyAndFd(r), company_name: r.company_name || "", domain: domainOf(siteOf(r)), company_number: r.company_number || "",
    postcode: r.postcode || "", country: "United Kingdom", first_name: first, last_name: last,
    job_title: named ? r.finance_contact_role || "" : "", linkedin_url: linkedin, email: "", direct_phone: "", mobile: "", notes: "",
    role_to_find: r.no_fd_likely ? "Managing Director" : "Finance Director / CFO", turnover_gbp: r.turnover_gbp || "",
    why_fx: why, companies_house_url: r.companies_house_url || `https://find-and-update.company-information.service.gov.uk/company/${r.company_number}`,
  };
}
// Cognism's company list (search by company, then filter by job title): one row per group — named as the group (its
// top UK parent) with the group's website when Cognism would file the people there, else the company's own — and only
// rows with a confirmed website, the field Cognism matches companies on. Best lead first as given.
export const COGNISM_COMPANY_COLUMNS = [
  ["company_name", "Company Name", 34], ["domain", "Website", 26], ["country", "Country", 14], ["role_to_find", "Job Titles to Find", 30],
  ["registered_company", "Registered Company (lead)", 34], ["group_companies", "Group Companies on the List", 40],
  ["company_number", "Company Number", 15], ["lead_score", "Lead Score", 10, true], ["why_fx", "Why FX", 50],
].map(([key, header, width, number]) => ({ key, header, width, number: Boolean(number) }));
export function cognismCompanyRows(rows) {
  return collapseGroups(rows).map((r) => {
    const g = groupOf(r);
    const groupSite = g?.hops ? knownSites[g.top] || "" : "";
    const site = groupSite || siteOf(r);
    return site && {
      ...cognismRow(r), lead_score: score100(r.lead_score),
      company_name: (g?.hops && g.top_name) || r.company_name || "", domain: domainOf(site),
      registered_company: r.company_name || "", group_companies: (r.group_members || []).map((m) => m.company_name).join("; "),
      role_to_find: r.no_fd_likely ? "Managing Director; Finance Director" : "Finance Director; CFO; Financial Controller; Head of Finance",
    };
  }).filter(Boolean);
}
export const cognismCsv = (rows) => toCsv(rows.map(cognismRow), COGNISM_FIELDS);

// --- Zint upload, to dupe-check leads (Zac, 15 Dec 2026: "prepare leads to be uploaded to Zint to dupe check") ------------
// For Zint's Company Matcher (Zint is linked to the bank's CRM, so a match shows whether the CRM already has the company
// and who owns it). Three columns only (Zac, same day: "just put Companies House number, name and then assigned owner —
// it keeps skipping that"): the Companies House number makes the match exact; Assigned Owner holds no name ("take out my
// name") — the real owner is the CRM's, shown in Zint. One row per company; nothing comes back here.
export const ZINT_HEADERS = ["Company Number", "Company Name", "Assigned Owner"];
// Not blank: Zint's mapping step skipped an empty column (15 Dec 2026), so every row says "Unassigned"
export const ZINT_OWNER = "Unassigned";
// "3655237" → "03655237": Companies House numbers are eight characters; a spreadsheet that ate the leading zeros is undone
export const chNumber = (n = "") => { const s = String(n).trim().toUpperCase(); return /^\d{1,7}$/.test(s) ? s.padStart(8, "0") : s; };
export function zintRows(rows) {
  const seen = new Set();
  return rows.filter((r) => {
    const n = chNumber(r.company_number);
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  }).map((r) => ({ "Company Number": chNumber(r.company_number), "Company Name": r.company_name || "", "Assigned Owner": ZINT_OWNER }));
}
export const zintCsv = (rows) => toCsv(zintRows(rows), ZINT_HEADERS);

export const EXPORT_FIELDS = ["hidden_from_filters", 
  "company_and_fd", "industry", "ownership", "ultimate_owner", "owner_country", "finance_decided", "what_to_pitch", "my_list", "lead_score", "lead_fit", "lead_timing", "lead_reasons", "lead_checklist", "reasons_not_to_progress", "rank", "section", "qualified", "qualify_reason", "warm_route", "company_name", "company_number",
  "filed_fx_score", "filed_fx", "currencies_in_accounts", "fx_forwards", "fx_sensitivity", "fx_balances", "turnover_regions",
  "currency_source", "group_parent_accounts", "group_fx", "run_from_abroad",
  "finance_contact", "finance_contact_role",
  "finance_contact_confidence", "finance_contact_clues", "finance_contact_linkedin", "search_check", "no_fd_likely", "former_finance_director", "lead_director", "turnover_gbp", "turnover_basis", "turnover_check",
  "fx_wallet_low_gbp", "fx_wallet_high_gbp", "currency_pairs", "import_currencies", "export_currencies",
  "fx_gain_loss_gbp", "fx_gain_loss_prior_gbp", "fx_gain_loss_check", "recent_fx_loss", "accounts_filed_on", "first_seen",
  "main_bank", "bank_type", "fact_1", "fact_2", "main_currency", "currency_direction",
  "currency_evidence", "currency_confidence", "opener", "email_draft", "fx_estimate", "incumbent_bank", "facility_ends",
  "facility_ends_evidence", "fx_today", "fx_today_evidence", "lenders", "triggers", "when_to_call", "fx_niche", "call_angle",
  "website", "generic_emails", "notes", "accounts_url", "fx_gain_loss_url", "incumbent_bank_url",
  "companies_house_url",
];

// A cell a spreadsheet would run as a formula ("=HYPERLINK(...)", "+1", "@x", "-2+3") is prefixed with ' so it opens as
// text. Plain negative numbers ("-150512", an FX loss) stay numbers.
export const safeCell = (s) => (/^[=+@\t\r]/.test(s) || /^-(?!\d+(\.\d+)?$)/.test(s) ? `'${s}` : s);

export function toCsv(rows, fields = EXPORT_FIELDS) {
  const cell = (v) => {
    const s = safeCell(v === undefined || v === null ? "" : String(v));
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [fields.join(","), ...rows.map((r) => fields.map((f) => cell(r[f])).join(","))].join("\n");
}

// --- Recent FX filings (lead-sourcer/sourcer/filings.py) --------------------------------------------------------

// A scanned filing as a row the FX strip can show: every fact links to the company's filing history.
export function filingRow(r) {
  return { ...r, fx_gain_loss_url: r.accounts_url, fx_today_url: r.accounts_url, main_currency: r.currency || "" };
}

// "4 Nov 2026" for a day file's date; "October 2026" (a month's archive) as it is.
export function filedWhen(filed = "") {
  return /^\d{4}-\d{2}-\d{2}$/.test(filed)
    ? new Date(`${filed}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : filed;
}

// The tab's filters: search (company name or number, and the FX facts' text), strong proof only, FX loss only.
export function filterFilings(rows, { query = "", strongOnly = false, lossOnly = false, movedOnly = false, band = false } = {}) {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => (!strongOnly || (r.filed_fx_score || 0) >= 50)
    && (!lossOnly || Number(r.fx_gain_loss_gbp) < 0)
    && (!movedOnly || Boolean(r.moved_up))
    && (!band || inCoreBand(r))
    && (!q || [r.company_name, r.company_number, r.currencies_in_accounts, r.fx_forwards, r.fx_today, r.turnover_regions, r.hmrc_trade,
               r.bank_debt, r.moved_up, r.incumbent_bank, r.owner, r.directors, r.triggers, ...(r.fx_mentions || [])]
      .some((v) => (v || "").toLowerCase().includes(q))));
}

// The filings tab's order: newest filed (as stored), or strongest first — filed FX proof less ABROAD_POINTS for FX
// probably run abroad (rank_score from the scan), then newest.
export function sortFilings(rows, by = "newest") {
  if (by !== "strongest") return rows;
  const score = (r) => (r.rank_score ?? rankedFx(r));
  return [...rows].sort((a, b) => score(b) - score(a) || (b.filed || "").localeCompare(a.filed || ""));
}

// A Google search for a company's turnover, for one that filed none (filleted accounts): press, the group's
// accounts, its own site. Checked by hand — directory sites' figures are estimates.
export function turnoverSearch(name = "") {
  return `https://www.google.com/search?q=${encodeURIComponent(`"${name.replace(/\s+(LIMITED|LTD\.?)$/i, "")}" turnover`)}`;
}

// The company's own Companies House page, by number: searching its name can find another (a dissolved namesake).
export function chCompanyUrl(number = "") {
  return `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(number)}`;
}

// A group's filing: consolidated figures, or the same figures filed by several group companies.
export function isGroupFiling(r) {
  return r.turnover_basis === "group" || Boolean(r.also_filed);
}

// "Sep 2026" for "2026-09".
export function monthLabel(month = "") {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${names[+m[2] - 1]} ${m[1]}` : month;
}

// --- FX losses (the FX losses tab) ---------------------------------------------------------------------------------

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
  "November", "December"];
// "2026-11-04" for a filing's date: the main list's accounts_filed_on, a day file's date, or the 1st of a month's archive.
// Where a lead came from (Zac's brief, 19 Nov 2026: measure which sources find companies not already prospected):
// the finder's `found_via` (tools/ch_alerts.py discoveries — a job advert naming currency work, a news story, a charge
// alert), else the FX filings scan, the modern slavery register, the customs records or a niche.
export const LEAD_SOURCES = ["Your niche search", "Like your good leads", "Job advert", "LEI register (owned abroad)", "News", "Charge / owner alert", "FX filings", "Emerging niche", "Modern slavery register", "Customs records", "Niche search"];
export function leadSource(r) {
  const via = String(r.found_via || "");
  if (/^niche search:/i.test(via)) return "Your niche search";
  if (/^like /i.test(via)) return "Like your good leads";
  if (/^job advert/i.test(via)) return "Job advert";
  if (/^LEI register/i.test(via)) return "LEI register (owned abroad)";
  if (/^news/i.test(via)) return "News";
  if (via) return "Charge / owner alert";
  if (r.from_filings || r.fx_niche === "FX in their filed accounts") return "FX filings";
  if (/^Emerging/i.test(r.fx_niche || "")) return "Emerging niche";
  if (/modern slavery/i.test(r.fx_niche || "")) return "Modern slavery register";
  if (r.hmrc_import_months || r.hmrc_export_months) return "Customs records";
  return "Niche search";
}

// What a mark says about a lead (Zac, 23 Nov 2026: "if a bank had an open lead or they were using, I just put them as
// open" — the bank being ours, "we had something ongoing with them" — "the skips were either could not find the finance
// director at all"; and later that day: "the call ones were majority open leads from Investec, not new ones — the only
// good ones are the ones I put in good"): "good" — a new prospect (Good lead, Research harder — a good lead with no
// contact yet — or Added to mine); "taken" — Open lead, or put on a call / email / mail list with no other mark: already
// ongoing, not a new prospect; "bad" — Not a fit, Owned abroad; "neutral" — Skip (no finance director found); null —
// unmarked. A review mark (the buttons) outranks a verdict, and a list counts only when nothing else says what it is.
export function markClass(n, { checks = {}, verdicts = {}, lists = {} } = {}) {
  const m = checks[n]?.review, v = verdicts[n]?.verdict;
  if (m === "abroad") return "bad";
  if (m === "research" || m === "mine" || m === "later") return "good";
  if (m === "open") return "taken";
  if (m === "skip") return "neutral";
  if (v === "good") return "good";
  if (v === "not_fit") return "bad";
  if (lists[n]?.list) return "taken";
  return null;
}
// What Zac's own checks say (the feedback loop): for each source, niche and industry, how many of the leads he judged
// were new prospects (markClass "good") against already open ("taken") or not a fit / owned abroad ("bad") — skips
// (no FD found) aren't a judgement of the company — and the lean the lead score takes from it (LEAD_POINTS review*):
// with reviewMin+ judged, a niche or source at reviewLift × his usual rate or better lifts its leads, one at
// reviewSink × or under lowers them — so the score steers to where new prospects come from, away from where the
// companies are already open. `checks` / `verdicts` / `lists` are the page's own store items.
export function reviewLearnings(rows = [], checks = {}, verdicts = {}, rules = LEAD_POINTS, lists = {}) {
  const groups = { source: {}, niche: {}, industry: {} };
  let reviewed = 0, goods = 0;
  for (const r of rows) {
    // a whole list pasted at once (bulk, Zac 2 Dec 2026: the desk's open leads) doesn't lean the score: it isn't his
    // judgement of a lead, and as "taken" it would push down the very sources and niches the desk targets
    if (checks[r.company_number]?.bulk || verdicts[r.company_number]?.bulk) continue;
    const cls = markClass(r.company_number, { checks, verdicts, lists });
    if (!cls || cls === "neutral") continue;
    reviewed += 1;
    if (cls === "good") goods += 1;
    for (const [kind, key] of [["source", leadSource(r)], ["niche", r.fx_niche || "(no niche)"], ["industry", industryOf(r)]]) {
      const g = (groups[kind][key] ||= { key, good: 0, not: 0, taken: 0 });
      g[cls === "good" ? "good" : cls === "taken" ? "taken" : "not"] += 1;
    }
  }
  const usual = reviewed ? Math.round((100 * goods) / reviewed) : 0;
  const lean = { source: {}, niche: {} };
  const done = (kind) => Object.values(groups[kind]).map((g) => {
    const n = g.good + g.not + g.taken, share = Math.round((100 * g.good) / n);
    const points = n < rules.reviewMin || !usual ? 0 : share >= usual * rules.reviewLift ? rules.reviewGood
      : share <= usual * rules.reviewSink ? rules.reviewPoor : 0;
    if (points && lean[kind] && g.key !== "(no niche)") lean[kind][g.key] = { key: g.key, share, reviewed: n, points, usual };
    return { ...g, reviewed: n, good_share: share, points };
  }).sort((a, b) => b.reviewed - a.reviewed);
  return { reviewed, usual, source: done("source"), niche: done("niche"), industry: done("industry"), lean };
}

// Lookalikes by profile (Zac, 22 Nov 2026: "make it incredible" — the customs lookalikes can't help holding companies,
// which trade nothing themselves): each good lead's profile — industry (its group's for a holding company), niche, size
// band, FX proof, holding company, PE-backed, an FX loss, growth, subsidiaries abroad, where we found it — and every other
// lead scored on how much of that profile it shares (the good lead's traits only, weighted: PROFILE_WEIGHTS). One that
// shares LIKE.min of it, its industry or niche among them, gets LEAD_POINTS.likeGood (Fit) with the traits named.
const SIZE_BANDS = ["under £20m", "£20m–£50m", "£50m–£100m", "£100m–£300m", "£300m+"];
export const PROFILE_WEIGHTS = { industry: 3, niche: 3, size: 2, fx: 2, holdco: 2, pe: 1, loss: 1, growth: 1, abroad: 1, source: 1 };
export const LIKE = { min: 0.7, minTraits: 6, maxGood: 150, perLead: 1 };
const GENERIC_NICHE = /^(?:FX in their filed accounts|Broad wholesale \/ trade sector|)$/;
export function leadProfile(r) {
  const t = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
  const fx = fxScore(r);
  const codes = sicCodes(r);
  const industry = industryOf(r);
  return {
    industry: industry === INDUSTRY_OTHER ? "" : industry,
    niche: GENERIC_NICHE.test(r.fx_niche || "") ? "" : r.fx_niche,
    size: !t ? "" : SIZE_BANDS[t < 20e6 ? 0 : t < 50e6 ? 1 : t < 100e6 ? 2 : t < 300e6 ? 3 : 4],
    fx: fx >= 50 ? "strong FX proof" : fx > 0 ? "some FX proof" : "",
    holdco: codes.length && codes.every(nonTradingCode) ? "a holding company" : "",
    pe: peBackedOf(r) ? "PE-backed" : "",
    loss: (-Number(r.fx_gain_loss_gbp) || 0) >= 50000 ? "an FX loss" : "",
    growth: growthPct(r) >= 20 ? "growing 20%+" : "",
    abroad: r.subsidiaries_abroad ? "subsidiaries abroad" : "",
    source: leadSource(r),
  };
}
// {score 0–1, same: [traits]} — how much of the good lead's profile the candidate shares (a neighbouring size band half).
export function profileMatch(good, cand) {
  let max = 0, got = 0;
  const same = [];
  for (const [k, w] of Object.entries(PROFILE_WEIGHTS)) {
    if (!good[k]) continue;
    max += w;
    if (cand[k] === good[k]) { got += w; if (k !== "source") same.push(good[k]); }
    else if (k === "size" && cand[k] && Math.abs(SIZE_BANDS.indexOf(cand[k]) - SIZE_BANDS.indexOf(good[k])) === 1) got += w / 2;
  }
  const core = (good.industry && cand.industry === good.industry) || (good.niche && cand.niche === good.niche);
  return { score: max >= LIKE.minTraits && core ? got / max : 0, same };
}
const isGoodMark = (checks, verdicts, n, lists = {}) => markClass(n, { checks, verdicts, lists }) === "good";
const isBadMark = (checks, verdicts, n, lists = {}) => markClass(n, { checks, verdicts, lists }) === "bad";
// The good leads among the rows (Zac's marks: new prospects), best rated then newest first: [{company_number,
// company_name, profile}].
export function goodLeads(rows = [], checks = {}, verdicts = {}, lists = {}) {
  const at = (n) => String(lists[n]?.at || checks[n]?.review_at || verdicts[n]?.at || "");
  const rate = (n) => Number(verdicts[n]?.rating) || 0;
  return rows.filter((r) => r.company_number && isGoodMark(checks, verdicts, r.company_number, lists))
    .sort((a, b) => rate(b.company_number) - rate(a.company_number) || at(b.company_number).localeCompare(at(a.company_number))).slice(0, LIKE.maxGood)
    .map((r) => ({ company_number: r.company_number, company_name: r.company_name, profile: leadProfile(r) }));
}
// Lookalikes by business model, across industries (the strategic review of 29 Nov 2026: "two companies can have almost
// identical treasury requirements without trading the same goods — match businesses by their financial operating model,
// not simply their products"): a good lead's operating model — size band, kind of business (maker, distributor,
// logistics, software, services), sales abroad, customs trade most months, subsidiaries abroad, a regional or treasury
// role in the UK (lead-sourcer sourcer/hub.py), where finance is decided, how it handles FX, growth, PE — and a lead that
// shares MODEL.min of it, two of the international traits among them, whatever its industry. Only for a lead the
// industry profile above doesn't match (that one is closer); it gets LEAD_POINTS.likeModel (Fit) with the traits named.
export const MODEL_WEIGHTS = { size: 3, kind: 2, sales: 3, trade: 2, subs: 2, role: 3, seat: 2, fx: 2, growth: 1, pe: 1 };
export const MODEL = { min: 0.75, minTraits: 10, international: ["sales", "trade", "subs", "role"], minInternational: 2 };
const KIND_BY_SIC = [[10, 33, "a manufacturer"], [45, 47, "a distributor / wholesaler"], [49, 53, "transport / logistics"],
  [58, 63, "software / media"], [69, 82, "a services business"]];
export function modelProfile(r) {
  const t = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
  const sic = Number(String(sicCodes(r)[0] || "").slice(0, 2));
  const share = parseFloat(String(r.overseas_turnover_share || "")) || 0;
  const months = Math.max(Number(r.hmrc_import_months) || 0, Number(r.hmrc_export_months) || 0);
  const lean = financeSeat(r).lean;
  const loss = (-Number(r.fx_gain_loss_gbp) || 0) >= 50000;
  return {
    size: !t ? "" : SIZE_BANDS[t < 20e6 ? 0 : t < 50e6 ? 1 : t < 100e6 ? 2 : t < 300e6 ? 3 : 4],
    kind: KIND_BY_SIC.find(([lo, hi]) => sic >= lo && sic <= hi)?.[2] || "",
    sales: share >= 30 ? "30%+ of sales abroad" : "",
    trade: months >= 6 ? "trades through customs most months" : "",
    subs: r.subsidiaries_abroad ? "subsidiaries abroad" : "",
    role: /treasury/.test(r.regional_role_kind || "") ? "runs money in the UK" : /hub/.test(r.regional_role_kind || "") ? "a UK hub for other countries" : "",
    seat: lean === "uk" ? "foreign-owned, decides in the UK" : lean === "uk-owned" ? "UK-owned" : "",
    fx: r.fx_forwards ? "hedges with forwards" : loss && !hedgingNamed(r) ? "an FX loss, no hedging named" : "",
    growth: growthPct(r) >= 20 ? "growing 20%+" : "",
    pe: peBackedOf(r) ? "PE-backed" : "",
  };
}
// {score 0–1, same: [traits]} — how much of the good lead's operating model the candidate shares (a neighbouring size half)
export function modelMatch(good, cand) {
  let max = 0, got = 0, intl = 0;
  const same = [];
  for (const [k, w] of Object.entries(MODEL_WEIGHTS)) {
    if (!good[k]) continue;
    max += w;
    if (cand[k] === good[k]) { got += w; same.push(good[k]); if (MODEL.international.includes(k)) intl += 1; }
    else if (k === "size" && cand[k] && Math.abs(SIZE_BANDS.indexOf(cand[k]) - SIZE_BANDS.indexOf(good[k])) === 1) got += w / 2;
  }
  return { score: max >= MODEL.minTraits && intl >= MODEL.minInternational ? got / max : 0, same };
}
// {company number: {like, like_name, score, same, by}} — each unmarked lead's closest good lead: by its industry profile
// when it shares LIKE.min of it (by "profile"), else by its business model when it shares MODEL.min (by "model").
// The page runs this on every mark (Zac, 2 Dec 2026: "my dash is slightly lagging my computer"): ~100 good leads against
// ~15,000 leads is 3 million comparisons, which took ~3 s. Each good lead's traits are laid out once and a candidate that
// can't match (no shared industry or niche; under two shared international traits) is dropped before any arithmetic —
// the same scores and the same picks as profileMatch / modelMatch, which name the shared traits for the winner only.
const SIZE_AT = Object.fromEntries(SIZE_BANDS.map((b, i) => [b, i]));
const PROFILE_PAIRS = Object.entries(PROFILE_WEIGHTS), MODEL_PAIRS = Object.entries(MODEL_WEIGHTS);
const traitsOf = (g, pairs) => {
  const have = pairs.filter(([k]) => g[k]).map(([k, w]) => [k, w, g[k]]);
  return { have, max: have.reduce((n, [, w]) => n + w, 0) };
};
const traitScore = (t, cand) => {
  let got = 0;
  for (const [k, w, v] of t.have) {
    const c = cand[k];
    if (c === v) got += w;
    else if (k === "size" && c && Math.abs(SIZE_AT[c] - SIZE_AT[v]) === 1) got += w / 2;
  }
  return got / t.max;
};
function profileScore(t, g, cand) {
  if (t.max < LIKE.minTraits) return 0;
  if (!((g.industry && cand.industry === g.industry) || (g.niche && cand.niche === g.niche))) return 0;
  return traitScore(t, cand);
}
function modelScore(t, g, cand) {
  if (t.max < MODEL.minTraits) return 0;
  let intl = 0;
  for (const k of MODEL.international) if (g[k] && cand[k] === g[k]) intl += 1;
  return intl >= MODEL.minInternational ? traitScore(t, cand) : 0;
}
// `meetings`: {company number: at} — the companies he booked a meeting with (contacted → Meeting booked). They teach the
// lookalikes first (Zac, 12 Dec 2026: the best lead yet became a meeting): a lead like one of them says so and scores more
// (LEAD_POINTS.likeMeeting), whether or not it was also marked Good lead.
export function likeGoodLeads(rows = [], checks = {}, verdicts = {}, lists = {}, meetings = {}) {
  const marked = goodLeads(rows, checks, verdicts, lists);
  const met = rows.filter((r) => r.company_number && meetings[r.company_number] && !marked.some((g) => g.company_number === r.company_number))
    .map((r) => ({ company_number: r.company_number, company_name: r.company_name, profile: leadProfile(r) }));
  const good = [...met, ...marked];
  const isMeeting = (n) => Boolean(meetings[n]);
  const isWin = (n) => meetings[n] === "opportunity";   // a meeting that became an opportunity (13 Dec 2026)
  const out = {};
  if (!good.length) return out;
  const byNumber = new Map(rows.map((r) => [r.company_number, r]));
  const models = good.map((g) => modelProfile(byNumber.get(g.company_number) || {}));
  const pt = good.map((g) => traitsOf(g.profile, PROFILE_PAIRS)), mt = models.map((m) => traitsOf(m, MODEL_PAIRS));
  for (const r of rows) {
    const n = r.company_number;
    if (!n || markClass(n, { checks, verdicts, lists })) continue;
    const p = leadProfile(r);
    let bi = -1, bs = 0, by = "profile";
    for (let i = 0; i < good.length; i++) {
      const sc = profileScore(pt[i], good[i].profile, p);
      // a meeting's lookalike wins a near tie (within 0.1) over a good lead's
      const lead = isWin(good[i].company_number) && !(bi >= 0 && isWin(good[bi].company_number)) ? 0.15
        : isMeeting(good[i].company_number) && !(bi >= 0 && isMeeting(good[bi].company_number)) ? 0.1 : 0;
      if (sc >= LIKE.min && (bi < 0 || sc + lead > bs)) { bi = i; bs = Math.round(sc * 100) / 100; }   // as before: vs the rounded best
    }
    let mp = null;
    if (bi < 0) {
      mp = modelProfile(r); by = "model";
      for (let i = 0; i < good.length; i++) {
        const sc = modelScore(mt[i], models[i], mp);
        if (sc >= MODEL.min && (bi < 0 || sc > bs)) { bi = i; bs = Math.round(sc * 100) / 100; }
      }
    }
    if (bi < 0) continue;
    const g = good[bi], m = by === "profile" ? profileMatch(g.profile, p) : modelMatch(models[bi], mp);
    out[n] = { like: g.company_number, like_name: g.company_name, score: Math.round(m.score * 100) / 100, same: m.same, by, ...(isMeeting(g.company_number) ? { meeting: true } : {}),
      ...(isWin(g.company_number) ? { opportunity: true } : {}) };
  }
  return out;
}

// Marking many at once (Zac, 22 Nov 2026: the leads he took, pasted from another screen): each line, or each comma-
// separated part, is a company number or a registered name (Ltd / Limited / punctuation aside; a unique prefix will do).
// {matched: [{text, row}], unmatched: [text]} — the page then marks the matched ones itself; nothing else is read.
const nameKey = (s) => String(s || "").toUpperCase().replace(/&/g, " AND ").replace(/\b(?:LIMITED|LTD|PLC|LLP)\b\.?/g, " ")
  .replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
export function matchCompanies(text = "", rows = []) {
  // each line as written first ("123 EXAMPLE GROUP LTD" is a name, not a numbered list), then with a list number dropped
  // ("12. ACME LIMITED", "3) ACME")
  const items = String(text).split(/[\n;]+|,(?![^(]*\))/).map((t) => t.replace(/\s+£[\d.,]+m?.*$/i, "").trim()).filter(Boolean);
  const byNumber = new Map(rows.map((r) => [String(r.company_number || "").toUpperCase(), r]));
  const byName = new Map();
  for (const r of rows) { const k = nameKey(r.company_name); if (k && !byName.has(k)) byName.set(k, r); }
  const keys = [...byName.keys()];
  const find = (text, prefix = true) => {
    const num = text.replace(/\s/g, "").toUpperCase();
    if (/^[A-Z]{0,2}\d{6,8}$/.test(num)) return byNumber.get(num.padStart(8, "0")) || byNumber.get(num) || null;
    // a name cut short on screen ("PROJECT TWENTY TOPCO LIMIT…"): its last, partial word dropped, then a unique prefix
    const cut = /(?:…|\.\.\.)\s*$/.test(text);
    const k = nameKey(cut ? text.replace(/\s*\S*(?:…|\.\.\.)\s*$/, "") : text);
    let row = byName.get(k) || null;
    if (!row && prefix && (k.length >= 6 || cut)) { const hits = keys.filter((x) => x.startsWith(k)); if (hits.length === 1) row = byName.get(hits[0]); }
    return row;
  };
  // a row copied from a spreadsheet: its cells, tab-separated ("ACME LIMITED<tab>01234567<tab>…"): a company number
  // cell first, then the first other cell as a name, then the rest by their exact name only (a town or a person's name
  // in another column mustn't match a company that starts with it)
  const findRow = (text) => {
    const cells = text.split("\t").map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) return find(text);
    const isNumber = (c) => /^[A-Z]{0,2}\d{6,8}$/.test(c.replace(/\s/g, "").toUpperCase());
    for (const c of cells.filter(isNumber)) { const row = find(c); if (row) return row; }
    const names = cells.filter((c) => !isNumber(c));
    for (const [i, c] of names.entries()) { const row = find(c, i === 0); if (row) return row; }
    return null;
  };
  const matched = [], unmatched = [], seen = new Set();
  for (const raw of items) {
    const text = raw.includes("\t") ? raw : raw.trim();
    const listed = text.replace(/^\d{1,4}\s*[.)\-:]\s*(?=\S)/, "");
    const row = findRow(text) || (listed !== text ? findRow(listed) : null);
    const shown = text.split("\t").map((c) => c.trim()).filter(Boolean)[0] || text;
    if (row && !seen.has(row.company_number)) { seen.add(row.company_number); matched.push({ text: shown, row }); } else if (!row) unmatched.push(shown);
  }
  return { matched, unmatched };
}

// A pasted list against ours (Zac, 2 Dec 2026: "it didn't say how many accounts we have that didn't match"): how many
// of his lines are on our lists and how many aren't, and how many of our live leads aren't on his list — all of them,
// those that fit well (Fit 60+) and those he hasn't marked yet. Counts only; worked out in the browser.
export function pasteComparison(found, live = [], marks = {}) {
  if (!found) return null;
  const onList = new Set(found.matched.map((m) => m.row.company_number));
  const rest = live.filter((r) => r.company_number && !onList.has(r.company_number));
  // where his list's companies sit in ours: how many fit well, and how many are in our top 500 by lead score
  // each company once, ruled-out ones (qualified Out) left out — as the nightly log counts them
  const seen = new Set(), workable = [];
  for (const r of live) if (r.company_number && !isOut(r) && !seen.has(r.company_number)) { seen.add(r.company_number); workable.push(r); }
  const top = new Set(workable.slice().sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0)).slice(0, 500).map((r) => r.company_number));
  const hits = workable.filter((r) => onList.has(r.company_number));
  return { lines: found.matched.length + found.unmatched.length, matched: onList.size, unmatched: found.unmatched.length,
    matchedFit: hits.filter((r) => (r.lead_fit || 0) >= 60).length, matchedTop: hits.filter((r) => top.has(r.company_number)).length,
    ours: live.filter((r) => r.company_number).length, notOnList: rest.length, notOnListFit: rest.filter((r) => (r.lead_fit || 0) >= 60).length,
    notOnListUnmarked: rest.filter((r) => !markClass(r.company_number, marks)).length };
}
export const comparisonLine = (c) => !c ? "" : `Your list: ${c.lines.toLocaleString()} line${c.lines === 1 ? "" : "s"} — `
  + `${c.matched.toLocaleString()} on our lists (${c.matchedFit.toLocaleString()} of them Fit 60+, ${c.matchedTop.toLocaleString()} in our top 500), `
  + `${c.unmatched.toLocaleString()} not. Our leads: ${c.ours.toLocaleString()} — `
  + `${c.notOnList.toLocaleString()} not on your list (${c.notOnListFit.toLocaleString()} of them Fit 60+, `
  + `${c.notOnListUnmarked.toLocaleString()} not marked by you yet).`;

// The pastes of the last few hours (Zac, 2 Dec 2026: undo a paste that went in under the wrong mark): a paste saves all
// its marks with one time and a click never shares one, so a time held by 2+ marks (or by a bulk mark) is a paste.
// [{at, n}] newest first.
export function recentPastes({ checks = {}, verdicts = {} } = {}, now = Date.now(), hours = 3) {
  const by = new Map();
  const add = (at, bulk) => {
    if (!at || now - Date.parse(at) > hours * 3600e3) return;
    const g = by.get(at) || { at, n: 0, bulk: false };
    g.n += 1; g.bulk ||= Boolean(bulk); by.set(at, g);
  };
  for (const c of Object.values(checks)) if (c?.review) add(c.review_at, c.bulk);
  for (const v of Object.values(verdicts)) if (v?.verdict) add(v.at, v.bulk);
  return [...by.values()].filter((g) => g.n >= 2 || g.bulk).map(({ at, n }) => ({ at, n })).sort((a, b) => b.at.localeCompare(a.at));
}

// Several marks in one paste: a heading line names the mark for the names under it — "Added to mine:", "Open lead:",
// "Owned abroad:", "Not a fit:" or "Not a fit (No real FX):" (the reason one of VERDICT_REASONS' words); names before
// any heading take `fallback`. [{mark: {review} | {verdict: "not_fit", reason}, label, text}] in the order given.
export const MARK_HEADINGS = [[/^added to mine$/i, { review: "mine" }, "Added to mine"], [/^open lead$/i, { review: "open" }, "Open lead"],
  [/^owned abroad$/i, { review: "abroad" }, "Owned abroad"], [/^good lead$/i, { verdict: "good" }, "Good lead"],
  [/^skip(?:ped)?$/i, { review: "skip" }, "Skipped"], [/^research(?: harder)?$/i, { review: "research" }, "Research harder"],
  [/^(?:good lead,? )?(?:contacted (?:by a colleague|in the last year|recently)(?: in the last year)?|colleague contacted)$/i, { review: "later" }, "Good lead, a colleague contacted them in the last year"]];
export function markSections(text = "", fallback = { review: "mine" }) {
  const out = [];
  let cur = { mark: fallback, label: MARK_HEADINGS.find(([, m]) => JSON.stringify(m) === JSON.stringify(fallback))?.[2] || "Added to mine", text: "" };
  for (const line of String(text).split(/\n/)) {
    const h = line.trim().replace(/:$/, "").trim();
    const known = MARK_HEADINGS.find(([re]) => re.test(h));
    const notFit = /^not a fit(?:\s*[(—-]\s*([^)]*?)\s*\)?)?$/i.exec(h);
    if (known || notFit) {
      if (cur.text.trim()) out.push(cur);
      cur = known ? { mark: known[1], label: known[2], text: "" }
        : { mark: { verdict: "not_fit", reason: notFit[1] || "" }, label: `Not a fit${notFit[1] ? ` (${notFit[1]})` : ""}`, text: "" };
      continue;
    }
    cur.text += `${line}\n`;
  }
  if (cur.text.trim()) out.push(cur);
  return out;
}

// The scoreboard (Zac, 22 Nov 2026): for each source, niche and industry, how many live leads it has, how many fit well
// (Fit 60+), how many he has checked and how many of those were good — so the finding effort goes where his good leads
// come from — and the well-fitting leads still waiting for a look. [{key, leads, fit60, checked, good, not, good_share,
// waiting}] per kind, most good first.
export function scoreboard(rows = [], checks = {}, verdicts = {}, lists = {}) {
  const kinds = { source: (r) => leadSource(r), niche: (r) => r.fx_niche || "(no niche)", industry: (r) => industryOf(r) };
  const out = {};
  for (const [kind, keyOf] of Object.entries(kinds)) {
    const by = {};
    for (const r of rows) {
      if (!r.company_number || r.dropped) continue;
      const g = (by[keyOf(r)] ||= { key: keyOf(r), leads: 0, fit60: 0, checked: 0, good: 0, not: 0, waiting: 0 });
      const cls = markClass(r.company_number, { checks, verdicts, lists });
      const good = cls === "good", bad = cls === "bad" || cls === "taken";
      if (good) g.good += 1;
      if (bad) g.not += 1;
      if (good || bad) g.checked += 1;
      if (isOut(r) && !good) continue;
      g.leads += 1;
      if ((r.lead_fit || 0) >= 60) { g.fit60 += 1; if (!good && !bad) g.waiting += 1; }
    }
    out[kind] = Object.values(by).map((g) => ({ ...g, good_share: g.checked ? Math.round((100 * g.good) / g.checked) : null }))
      .sort((a, b) => b.good - a.good || (b.good_share ?? -1) - (a.good_share ?? -1) || b.fit60 - a.fit60);
  }
  return out;
}

// Teams abroad (the feedback-loop brief's idea 2): subsidiaries the accounts place in an offshore delivery hub — software
// and engineering teams in Eastern Europe or India, call centres in South Africa or the Philippines … — or a job advert
// naming a team, office or payroll there. {countries, text} or null.
export const OFFSHORE_HUBS = ["Poland", "Romania", "Bulgaria", "Ukraine", "Serbia", "Czech Republic", "Czechia", "Hungary",
  "Slovakia", "Lithuania", "Latvia", "Estonia", "Croatia", "North Macedonia", "Bosnia", "Moldova", "Belarus", "Georgia",
  "Armenia", "India", "Sri Lanka", "Pakistan", "Bangladesh", "Philippines", "Vietnam", "Malaysia", "Indonesia",
  "South Africa", "Egypt", "Morocco", "Tunisia", "Kenya", "Nigeria", "Mexico", "Colombia", "Argentina", "Brazil", "Costa Rica"];
const HUB_RE = new RegExp(`\\b(${OFFSHORE_HUBS.join("|")})\\b`, "i");
const OPS_WORDS = /\b(offshore|nearshore|overseas payroll|international payroll|global payroll|(?:team|office|centre|center|hub|developers?|engineers?|operations) (?:in|based in) (?:Poland|Romania|Bulgaria|Ukraine|India|Philippines|South Africa|Sri Lanka|Vietnam|Egypt|Mexico|Colombia))\b/i;
export function overseasOps(r) {
  const countries = [...new Set(String(r.subsidiaries_abroad || "").split(",").map((c) => c.replace(/\(.*\)/, "").trim())
    .filter((c) => HUB_RE.test(c)))];
  const advert = OPS_WORDS.test(String(r.found_via || "")) ? "a job advert names a team or payroll abroad" : "";
  if (!countries.length && !advert) return null;
  return { countries, text: [countries.length ? `teams in ${countries.join(", ")}` : "", advert].filter(Boolean).join("; ") };
}

// Hidden from the usual filters (Zac, 21 Nov 2026: "everyone uses Market IQ or Zint — we want companies that aren't on
// there"): every company is on the register those tools are built from, but a standard search (turnover £20m+, a
// manufacturing / wholesale sector code, an importer flag) can't see some of them. Each reason says which filter drops it.
export const HIDDEN_KINDS = [
  ["no_turnover", "No turnover filed"], ["group", "Sized by its group"], ["foreign", "Accounts in another currency"],
  ["scanned", "Scanned accounts"], ["sector", "Sector code hides it"], ["new", "Too new for the filters"],
  ["found", "Found by goods or wording"],
];
const HIDING_SIC = { "70100": "head office", "64209": "holding company", "64205": "holding company", "64201": "holding company",
  "64202": "holding company", "64203": "holding company", "64204": "holding company", "82990": "other business support",
  "74909": "other professional activities", "74990": "non-trading", "96090": "other services", "99999": "dormant",
  "68209": "letting property", "68100": "property dealing" };
export function hiddenFromFilters(r, today = new Date()) {
  const out = [];
  const add = (key, text) => out.push({ key, label: HIDDEN_KINDS.find(([k]) => k === key)[1], text });
  const turnover = Number(r.turnover_gbp) || 0;
  if (r.turnover_basis === "group") add("group", "its own accounts look small — the group's turnover sizes it, so a turnover filter on the company drops it");
  // only when the filing really has none (filleted / no profit and loss account), not when we just haven't read it
  else if (!turnover && !Number(r.turnover_foreign_gbp) && !/not read|not checked/i.test(r.turnover_check || "")
           && (r.turnover_check || r.size_estimate)) add("no_turnover", `no turnover in its filed accounts${r.size_estimate ? ` (${r.size_estimate})` : ""} — a turnover filter drops it`);
  if (r.reporting_currency || Number(r.turnover_foreign_gbp)) add("foreign", `accounts kept in ${String(r.reporting_currency || "another currency").replace(/^(\w{3}).*$/, "$1")} — a sterling turnover filter misses it`);
  if (r.accounts_format && r.accounts_format !== "ixbrl") add("scanned", "accounts filed as a scanned document — no figures in the databases' feeds (we read them by OCR)");
  const codes = sicCodes(r);
  if (codes.length && codes.every((c) => HIDING_SIC[c.padStart(5, "0")])) {
    const act = groupActivity(r);
    add("sector", `filed as ${HIDING_SIC[codes[0].padStart(5, "0")]} (${codes[0]}) — a sector search for traders or makers misses it${act ? `; the group trades as ${industryOf(r).toLowerCase()} through ${activityLine(act)}` : ""}`);
  }
  const inc = /^\d{4}-\d{2}-\d{2}/.test(r.incorporated_on || "") ? new Date(`${r.incorporated_on.slice(0, 10)}T00:00:00Z`) : null;
  if (r.moved_up) add("new", "moved up from small accounts this year — last year it was below every size filter");
  else if (inc && (today - inc) / 86_400_000 < 3 * 365) add("new", `incorporated ${r.incorporated_on.slice(0, 4)} — too new for most size filters`);
  const src = leadSource(r);
  if (["Job advert", "Your niche search", "Like your good leads"].includes(src)) add("found", `found through ${src === "Job advert" ? "a job advert naming currency work" : src === "Your niche search" ? "the goods in its customs records" : "the goods your good leads trade"}, not a database filter`);
  return out;
}

// New leads (Zac, 18 Nov 2026: "make a section which is new leads"): the day a company joined our lists — the finder's
// upload stamps first_seen; the FX filings scan lists a company the day its accounts are filed, so its filing date.
export const NEW_LEAD_DAYS = [3, 7, 14, 30];
export const addedOn = (r) => (/^\d{4}-\d{2}-\d{2}/.test(r.first_seen || "") ? r.first_seen.slice(0, 10) : filedIso(r));
export function newLead(r, days, today = new Date()) {
  const on = addedOn(r);
  if (!on) return false;
  return (today - new Date(`${on}T00:00:00Z`)) / 86_400_000 <= days;
}

// Fresh finds (Zac, 22 Nov 2026 — the phone layout's second section): the leads few bankers have seen, in one list.
// Why each is fresh: new on the lists in the last FRESH_DAYS (not a fresh FX filing — every bank reads those), found by a
// quiet source (a job advert, his Niche search, a lookalike of a good lead, an emerging niche), in a niche few bankers
// search, or hidden from the usual Zint / Market IQ filters.
export const FRESH_DAYS = 14;
export const QUIET_SOURCES = ["Job advert", "Your niche search", "Like your good leads", "Emerging niche"];
export const FRESH_KINDS = [["new", "New on the lists"], ["source", "Found by a quiet source"], ["niche", "A niche few bankers search"],
  ["hidden", "Hidden from the usual filters"]];
export function freshFind(r, today = new Date()) {
  const source = leadSource(r);
  const out = [];
  if (source !== "FX filings" && newLead(r, FRESH_DAYS, today)) out.push("new");
  if (QUIET_SOURCES.includes(source)) out.push("source");
  if (/^(?:Emerging|Proven trader)\b/i.test(r.fx_niche || "")) out.push("niche");
  if (hiddenFromFilters(r).length) out.push("hidden");
  return out;
}

// Today's list (Zac, 22 Nov 2026: "just the best ranked companies — company name, Companies House, Google it, check for
// FD, and small buttons: tick good lead, X not enough revenue, orange open, blue call list"): the best leads he hasn't
// marked, best lead score first — not contacted, no review / verdict / list on it or on any company in its group (he has
// judged the group), not out, no serious reason not to progress, Fit FIT.min+, one per group. A mark takes a lead off
// and the next one moves up.
export const TODAYS_LIST = 25;
// Owned abroad and Skip (Zac, 23 Nov 2026: "add the buttons current client and owned abroad"). What he means by them
// (Zac, 23 Nov 2026): Open lead — already open, not a new prospect; Skip — no finance director found (no judgement of the
// company). The scanner learns from them that way (markClass).
export const TODAYS_MARKS = [
  ["good", "✓", "Good lead"], ["research", "?", "Good lead, no contact info: research harder"], ["small", "✕", "Not enough FX (under £5m a year)"],
  ["open", "●", "Open lead (already open)"], ["call", "☎", "Call list"],
  // just an email (8 Dec 2026, Zac: "if I found companies that would be good for just an email, then just export that list at
  // the end of the day"): on the Email list, exported for Copilot from there
  ["email", "✉", "Email list (just an email)"], ["abroad", "✈\uFE0E", "Owned abroad"], ["skip", "»", "Skip (no FD found)"],
  // Zac, 16 Dec 2026: "a button which is good lead but been contacted in the last year … I meant they have been
  // contacted by a colleague" — key 9
  ["later", "↻", "Good lead, but a colleague contacted them in the last year — back in your good leads in 12 months"],
];
// The Research harder list (Zac, 23 Nov 2026: "good lead but no contact info and add it to a research harder section"):
// marked "research" (a good lead in the feedback loop), not put on a list since, not out; newest mark first.
export function researchList(rows, { checks = {}, lists = {}, contacted = {} } = {}) {
  return rows.filter((r) => checks[r.company_number]?.review === "research" && !lists[r.company_number] && !contacted[r.company_number] && !isOut(r))
    .sort((a, b) => String(checks[b.company_number].review_at || "").localeCompare(String(checks[a.company_number].review_at || "")));
}
// The Good leads tab (Zac, 23 Nov 2026): every new prospect he marked — Good lead, Research harder, Added to mine
// (markClass "good"; a list alone isn't one — mostly already open) — best rated first, then newest mark; each with what
// put it there.
export const GOOD_MARKS = { good: "Good lead", research: "Research harder", mine: "Added to mine", later: "A colleague contacted them over a year ago — due again" };
// Good lead, but a colleague contacted it in the last year (16 Dec 2026): a good lead — the learning counts it so — held off Today, the Good
// leads tab, the Top 20 and the send-out for LATER_DAYS from the mark, then back among the good leads as due again.
// It records only his click: never who contacted it or when.
export const LATER_DAYS = 365;
export const laterUntil = (n, checks = {}) => {
  const c = checks[n];
  if (c?.review !== "later") return "";
  const at = Date.parse(c.review_at || "");
  return Number.isFinite(at) ? new Date(at + LATER_DAYS * 864e5).toISOString().slice(0, 10) : "";
};
export const heldLater = (n, checks = {}, today = new Date()) => {
  const until = laterUntil(n, checks);
  return checks[n]?.review === "later" && (!until || until > today.toISOString().slice(0, 10));
};
export function goodMarkOf(n, { checks = {}, verdicts = {} } = {}) {
  const m = checks[n]?.review;
  if (m === "later") {
    const until = laterUntil(n, checks);
    return { kind: m, label: heldLater(n, checks) ? `A colleague contacted them in the last year — back ${until ? `on ${until}` : "in 12 months"}` : GOOD_MARKS.later, at: checks[n].review_at || "", until };
  }
  if (m === "research" || m === "mine") return { kind: m, label: GOOD_MARKS[m], at: checks[n].review_at || "" };
  return { kind: "good", label: GOOD_MARKS.good, at: verdicts[n]?.at || "" };
}
// `held`: false (the default) leaves out the ones still held (a colleague contacted them in the last year); "only" gives just them
export function goodLeadsList(rows = [], marks = {}, { held = false, today = new Date() } = {}) {
  const seen = new Set();
  const keep = (n) => (held === "only" ? heldLater(n, marks.checks, today) : !heldLater(n, marks.checks, today));
  return rows.filter((r) => r.company_number && !seen.has(r.company_number) && seen.add(r.company_number) && markClass(r.company_number, marks) === "good" && keep(r.company_number))
    .map((r) => ({ r, mark: goodMarkOf(r.company_number, marks), rating: ratingOf(marks.verdicts, r.company_number), contacts: contactPointsOf(marks.verdicts, r.company_number) }))
    .sort((a, b) => b.rating - a.rating || String(b.mark.at).localeCompare(String(a.mark.at)) || (b.r.lead_score || 0) - (a.r.lead_score || 0));
}
// The top 20 good leads (Zac, 25 Nov 2026: "we also want it to rank top 20 best leads"): his new prospects not contacted
// and not out, ranked by points, each with its reason — his own stars first, then the lead score, who owns it and where
// FX is decided (the accounts, the registers and the morning's owner check, `ownership`; the records' lean,
// `financeSeat`), its size for the desk (£20m–£300m or £5m+ FX a year), why now (a recently filed FX loss, a new FD,
// another timely reason) and a named finance contact. Rule-based, no AI; the weights are logged here to be recalibrated
// against what he calls.
export const TOP_GOOD = {
  n: 20, rating: { 4: 40, 3: 30, 2: 20, 1: 10 }, unrated: { good: 10, mine: 10, research: 5 }, scoreWeight: 0.4,
  // his points of contact (8 Dec 2026): more ways in, an easier call
  contacts: { email_mobile_office: 12, email_mobile: 10, email_office: 6, phone: 4, email: 3, none: -5, email_phones: 10, email_phone: 6, phones: 6 },
  // decidesHere 5 until 1 Dec 2026: owned abroad but run from the UK is this week's niche (20 of his 31 good leads on 30 Nov)
  ukOwned: 15, groupRuns: -10, decidesHere: 15, ownedAbroad: -10, runAbroad: -25,
  sized: 10, small: -10, loss: 10, newFd: 10, timely: 5, nowMax: 20, contact: 5,
};
export function topGoodScore(x, rules = TOP_GOOD) {
  const r = x.r || {}, parts = [];
  const add = (why, points) => { if (points) parts.push([why, Math.round(points)]); };
  if (x.rating) add(`Your rating ${stars(x.rating)}`, rules.rating[x.rating] || 0);
  else add(x.mark?.kind === "research" ? "Good lead, no contact found yet (not rated)" : `${x.mark?.label || "Good lead"} (not rated)`,
    rules.unrated[x.mark?.kind] ?? rules.unrated.good);
  if (x.contacts) add(`Contact: ${contactPointsLabel(x.contacts).replace(/^[🟢🟡🟠🔴]\s*/u, "")}`, rules.contacts?.[x.contacts] || 0);
  const s100 = Number(score100(r.lead_score)) || 0;
  add(`Score ${s100} of 100`, s100 * rules.scoreWeight);
  const own = ownership(r), seat = financeSeat(r);
  const from = own.country ? ` (${own.country})` : "";
  const named = own.owner && own.owner !== r.company_name ? `: ${own.owner}` : "";
  if (own.status === "uk") {
    if (seat.lean === "abroad") add("UK-owned, but its accounts say the group runs treasury", rules.groupRuns);
    else add(`UK-owned${named}`, rules.ukOwned);
  } else if (own.status === "foreign") {
    if (seat.lean === "uk") add(`Owned abroad${from}, but decides in the UK`, rules.decidesHere);
    else if (seat.lean === "abroad") add(`Likely run from abroad${from}`, rules.runAbroad);
    else add(`Owned abroad${from}${named} — ask where FX is decided`, rules.ownedAbroad);
  }
  const t = Number(r.turnover_gbp) || 0, fx = fxSizeOf(r);
  if (deskSized(r)) add(inCoreBand(r) ? `Sized for the desk: ${money(t || r.turnover_foreign_gbp)} turnover`
    : `Sized for the desk: FX ~${fxSizeLine(fx)} a year`, rules.sized);
  else if (t && t < CORE_BAND[0] && !fxBigEnough(r)) add(`Small: ${money(t)} turnover${fx ? `, FX ~${fxSizeLine(fx)} a year` : ""}`, rules.small);
  let now = 0;
  const nowAdd = (why, points) => { const p = Math.min(points, rules.nowMax - now); if (p > 0) { now += p; add(why, p); } };
  const loss = recentFxLoss(r);
  if (loss) nowAdd(`FX loss of ${money(loss)} in accounts filed ${filedLabel(r)}`, rules.loss);
  if (r.lead_flags?.newFd) nowAdd(r.lead_flags.fdWhy || "New finance director", rules.newFd);
  const timely = timelyReason(r);
  if (timely && !loss && !r.lead_flags?.newFd) nowAdd(timely, rules.timely);
  if (presentedContact(r)) add(`Finance contact: ${r.finance_contact}`, rules.contact);
  return { score: parts.reduce((n, [, p]) => n + p, 0), parts };
}
// Every good lead, ranked best first by the Top 20's own points (Zac, 7 Dec 2026: his good leads are the open leads in
// his base — one place, ranked): his stars, then the score, who owns it, its size and why now. Nothing left out.
export function rankGoodLeads(list = [], rules = TOP_GOOD) {
  return list.map((x) => ({ ...x, top: topGoodScore(x, rules) }))
    .sort((a, b) => b.top.score - a.top.score || b.rating - a.rating || (b.r.lead_score || 0) - (a.r.lead_score || 0));
}
export function topGoodLeads(list = [], { contacted = {} } = {}, rules = TOP_GOOD) {
  return list.filter((x) => x.r?.company_number && !contacted[x.r.company_number] && !isOut(x.r))
    .map((x) => ({ ...x, top: topGoodScore(x, rules) }))
    .sort((a, b) => b.top.score - a.top.score || b.rating - a.rating || (b.r.lead_score || 0) - (a.r.lead_score || 0))
    .slice(0, rules.n);
}
export const topGoodLine = (top) => top.parts.map(([why, p]) => `${why} ${p > 0 ? "+" : "−"}${Math.abs(p)}`).join(" · ");
// Why a lead is on Today's list, in a few words (Zac, 24 Nov 2026, instead of "score 54": "why it's here"): its
// strongest reasons that say something about this company — not the ones nearly every lead on the list shares (FX proof
// in its filings, the £20m–£300m band, his checks' lean) — each cut short; an FX loss carries when it was filed and
// whether any hedging is named. Biggest first, the timely one first on a tie. Never empty: falls back to the top reason.
const WHY_SHARED = /^(Strong FX proof|Some FX proof|Turnover £20m|No hedging named|… in accounts filed|FX loss with no hedging|Your checks:)/;
// The short wording of a lead score reason (leadScore parts), for one line: "FX loss of £96k" with its filing date and
// "no hedging" folded in, a good lead's name tidied, the tail after " — " dropped.
function reasonSayer(parts) {
  const filed = parts.find(([w]) => /^… in accounts filed/.test(w));
  const noHedge = parts.find(([w]) => /^FX loss with no hedging/.test(w));
  const say = (w) => {
    let m;
    if ((m = /^FX loss of (\S+)/.exec(w))) {
      const when = filed ? filed[0].replace(/^… in accounts filed /, "").replace(new RegExp(` ${new Date().getFullYear()}$`), "") : "";
      return `${m[1]} FX loss${when ? ` (filed ${when})` : ""}${noHedge ? ", no hedging" : ""}`;
    }
    if ((m = /^Like your good lead (.+?)(?: \(|$)/.exec(w))) return `Like your good lead ${naturalCompany(m[1])}`;
    if ((m = /^Same business model as your good lead (.+?)(?: \(|$)/.exec(w))) return `Same model as your good lead ${naturalCompany(m[1])}`;
    if ((m = /^Hidden from the usual filters: (.+)$/.exec(w))) return `Hidden from filters: ${m[1].split(", ")[0]}`;
    if ((m = /^A niche few bankers search: (?:Emerging: )?(.+?)(?: \(SIC \d+\))?$/.exec(w))) return `Quiet niche: ${m[1]}`;
    if ((m = /^Niche: (.+?) \(\d+% of its companies prove FX\)$/.exec(w))) return m[1];
    if ((m = /^Growing fast: turnover \+?(\S+?) on last year$/.exec(w))) return `Growing ${m[1]}`;
    if ((m = /^Subsidiaries abroad: (.+)$/.exec(w))) return `Subsidiaries in ${m[1].replace(/\s*\([^)]*\)/g, "")}`;
    if ((m = /^PE-backed: (.+?) —/.exec(w))) return `PE-backed: ${m[1]}`;
    if ((m = /^New finance director:? *(.*)$/.exec(w))) return m[1] ? `New FD: ${m[1].replace(/^\((.*)\)$/, "$1")}` : "New FD";   // "(title)" unwrapped; "X (accounts)" kept whole
    if (/^Hiring a finance director/.test(w)) return w.replace(/^Hiring a finance director/, "Hiring an FD");
    if ((m = /^Overseas operations: (.+)$/.exec(w))) return m[1].charAt(0).toUpperCase() + m[1].slice(1);
    return w.replace(/ — .*$/, "");
  };
  return { say, filed, noHedge };
}
const cutTo = (t, n = 46) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
export function whyHere(r, max = 2) {
  const parts = (r?.lead_parts || []).filter(([, p]) => p > 0);
  const { say, filed, noHedge } = reasonSayer(parts);
  const weight = ([w, p, cat]) => p + (w.startsWith("FX loss of") ? (filed?.[1] || 0) + (noHedge?.[1] || 0) : 0) + (cat === "timing" ? 0.5 : 0);
  const own = parts.filter(([w]) => !WHY_SHARED.test(w)).sort((a, b) => weight(b) - weight(a));
  const picked = (own.length ? own : parts.slice().sort((a, b) => b[1] - a[1])).slice(0, max);
  return picked.map((part) => cutTo(say(part[0])));
}
// Every factor in a lead's score, for the chips beside its name on Today's list (Zac, 29 Nov 2026: "each of the
// factors, like say if they got a new FD, all of that, have that ping up when we see the company name, just like the
// facts"): {text, points, kind} — "now" for a reason to call now (a new FD, a deal, a fresh filing), "fit" for the
// right company, "minus" for one counting against it (owned abroad, naturally hedged, hold off). The FX loss carries its
// filing date and "no hedging" with their points; the rest biggest first, the minuses last.
export function leadFacts(r, max = 10) {
  const parts = r?.lead_parts || [];
  const { say, filed, noHedge } = reasonSayer(parts);
  const folded = new Set([filed, noHedge].filter(Boolean).map(([w]) => w));
  const facts = parts.filter(([w, p]) => p && !folded.has(w)).map(([w, p, cat]) => {
    const points = p + (w.startsWith("FX loss of") ? (filed?.[1] || 0) + (noHedge?.[1] || 0) : 0);
    const text = /^Strong FX proof in its filings/.test(w) ? w.replace(" in its filings", "") : /^Naturally hedged/.test(w) ? "Naturally hedged" : say(w);
    return { text: cutTo(text, 48), why: w, points, kind: points < 0 ? "minus" : cat === "timing" ? "now" : "fit" };
  });
  const order = { now: 0, fit: 1, minus: 2 };
  return facts.sort((a, b) => order[a.kind] - order[b.kind] || Math.abs(b.points) - Math.abs(a.points)).slice(0, max);
}
// `abroad`: keep the companies owned abroad or with "UK" in the name (otherwise left to their own tabs) — for this week's
// niche, owned abroad but run from the UK; every other serious reason (too small, no FX, hold off …) still applies.
// `arm`: the UK-arms block also sets aside "no FX in its filed accounts" for an arm the customs records show buying from its
// parent in the parent's currency (its scanned accounts may be unread; the FX is in the trade itself)
const armCustomsFx = (r) => { const w = ukArmFit(r).why.map(([x]) => x); return w.some((x) => x.startsWith("Buys from")) && w.some((x) => x.startsWith("Pays mostly")); };
// `nofx`: keep the ones with no FX in their accounts yet (Going abroad: the FX need before it shows)
export function todaysList(rows, { contacted = {}, checks = {}, verdicts = {}, lists = {} } = {}, { abroad = false, arm = false, nofx = false } = {}) {
  const marked = (n) => contacted[n] || checks[n]?.review || checks[n]?.personal || verdicts[n]?.verdict || lists[n];
  const judged = new Set(rows.filter((r) => marked(r.company_number)).map(groupKey));
  const seen = new Set();
  return rows
    .filter((r) => !r.dropped && !isOut(r) && (r.lead_fit || 0) >= FIT.min && !judged.has(groupKey(r))
      && !reasonsNotToProgress(r).some((x) => x.serious && !(abroad && x.kind === "abroad") && !(arm && x.kind === "nofx" && armCustomsFx(r)) && !(nofx && x.kind === "nofx")))
    .sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0) || (b.lead_fit || 0) - (a.lead_fit || 0))
    .filter((r) => { const k = groupKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
// How many leads he marked today (any of the four buttons, or a mark made elsewhere).
export function markedToday({ checks = {}, verdicts = {}, lists = {} } = {}, today = new Date().toISOString().slice(0, 10)) {
  const n = new Set();
  // a whole list pasted at once (bulk) isn't a day's marking
  for (const [k, v] of Object.entries(checks)) if (!v?.bulk && String(v?.review_at || "").startsWith(today)) n.add(k);
  for (const [k, v] of Object.entries(verdicts)) if (!v?.bulk && String(v?.at || "").startsWith(today)) n.add(k);
  for (const [k, v] of Object.entries(lists)) if (String(v?.at || "").startsWith(today)) n.add(k);
  return n.size;
}
// Today's list in blocks (Zac, 29 Nov 2026: "do blocks where the first 20 will be the highest ranking of the niche,
// there's a new FD or the job board one — we'll do 20 of each category and then we can test which categories perform
// the best"): each block the best-ranked unmarked leads with its sign, TEST_BLOCKS.per a block. A lead belongs to the
// first block that claims it, narrowest sign first (CLAIM_ORDER) — nearly every lead has a niche, so the niche block
// claims last — and the blocks show in the order listed. `blockResults` then counts his marks on each block's kind of
// lead: nothing new is stored, the sign is read from the lead again.
const partsOf = (r) => (r.lead_parts || []).map(([w]) => w);
// His wins (13 Dec 2026, Zac: three real opportunities from the scanner in its first month): the companies he booked a
// meeting with or that became an opportunity ({number: "booked" | "opportunity"}), and their groups — a sister company
// of a win is the same relationship's next door ("same group, already won"). Set by the page with its rows.
let knownWins = { numbers: new Map(), groups: new Map() };
export function setKnownWins(wins = {}, rows = []) {
  const numbers = new Map(), groups = new Map();
  for (const r of rows) {
    const stage = wins[r.company_number];
    if (!stage) continue;
    numbers.set(r.company_number, { name: r.company_name, stage });
    for (const g of winKeys(r)) if (!groups.has(g) || stage === "opportunity") groups.set(g, { name: r.company_name, stage });
  }
  knownWins = { numbers, groups };
}
// a company's groups: its top UK parent (the register's chain) and, owned from abroad, its foreign owner by name — a
// foreign group's UK arms rarely share a UK parent
const winKeys = (r) => {
  const keys = [];
  if (groupOf(r)?.hops) keys.push(`uk:${groupOf(r).top}`);
  const own = foreignOwner(r);
  if (own?.name) keys.push(`abroad:${String(own.name).toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim()}`);
  return keys;
};
const winWord = (stage) => (stage === "opportunity" ? "an opportunity" : "a meeting");
export function sisterOfWin(r = {}) {
  if (knownWins.numbers.has(r.company_number)) return null;
  for (const g of winKeys(r)) if (knownWins.groups.has(g)) return knownWins.groups.get(g);
  return null;
}
const likeWinPart = (r) => (r.lead_parts || []).find(([w, p]) => p > 0 && /^Like .*, which became (?:a meeting|an opportunity)/.test(w));
// A block is [key, label, test, size (default `per`), note]. This week's niche (Zac, 29 Nov 2026: "companies … owned
// abroad but treasury's active in the UK — what bank account they use … and if directors live in the UK"; control.js
// runFromUk) comes first with 40, its looser cousins under it.
// One active reason per company and type, even when news, a filing and a stream agree.
// Dates are UTC calendar days. An undated account or plain director change never qualifies.
const CALL_TYPES = {
  new_fd: ["FD / CFO", "Finance director or CFO appointed", "officers"],
  news_fd: ["FD / CFO", "Finance appointment reported"],
  fd_left: ["FD / CFO departure", "Finance director or CFO left", "officers"],
  new_owner: ["Ownership", "New corporate owner", "persons-with-significant-control"],
  new_owner_individual: ["New individual owner", "New individual with significant control", "persons-with-significant-control"],
  owner_left: ["Ownership", "Person with significant control ceased", "persons-with-significant-control"],
  new_owner_pe: ["Ownership", "New corporate owner", "persons-with-significant-control"],
  overseas_buyer: ["Ownership", "Overseas buyer"], pe_buyout: ["Ownership", "Private equity buyout"],
  eot: ["Ownership", "Employee ownership trust takeover"], news_pe: ["Ownership", "Private equity deal reported"],
  new_charge: ["Borrowing", "New charge to a lender", "charges"],
  fx_charge: ["Borrowing", "New FX or trade finance charge", "charges"],
  pe_debt: ["Borrowing", "New private credit charge", "charges"],
  bank_switch: ["Borrowing", "Bank switch", "charges"],
  news_refinance: ["Borrowing", "Refinancing reported"],
  acquired: ["Acquisition", "Company acquired a business"],
  shares_allotted: ["Funding", "New shares issued", "filing-history"],
  news_funding: ["Funding", "Funding announced"], funding_round: ["Funding", "Possible funding round", "filing-history"],
  hiring_treasury: ["Treasury / FX hire", "Treasury or FX vacancy advertised"],
};
export function callMoments(r, today = new Date()) {
  const signals = knownSignals[r.company_number] || [];
  if (!signals.length && !r.new_fd_in_accounts && !r.lead_flags?.recentLoss && !abroadOf(r)) return [];
  const end = today.toISOString().slice(0, 10);
  const start = new Date(today.getTime() - 13 * 864e5).toISOString().slice(0, 10);
  const byType = new Map();
  const add = (type, detail, at, url, priority = 1) => {
    const day = String(at || "").slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day < start || day > end || !/^https?:\/\//i.test(url || "")) return;
    if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return;
    const prior = byType.get(type);
    if (!prior || priority > prior.priority || (priority === prior.priority && day > prior.day))
      byType.set(type, { type, detail, day, url, priority });
  };
  const ch = chCompanyUrl(r.company_number);
  for (const s of signals) {
    const kind = s.kind === "new_owner" && s.title === "New individual with significant control" ? "new_owner_individual"
      : s.kind === "hiring" && /:\s*[^:]*\b(?:treasury|treasurer|foreign exchange|FX)\b/i.test(s.title) ? "hiring_treasury" : s.kind;
    if (!Object.hasOwn(CALL_TYPES, kind)) continue;
    // Earlier versions treated every outstanding charge as refinancing, even without a lender.
    if (kind === "new_charge" && s.title !== "New charge to a lender") continue;
    const [type, detail, section] = CALL_TYPES[kind];
    const url = s.url || (section && ch + "/" + section);
    if (url === ch) continue; // no article or advert link
    add(type, detail, s.at, url, kind === "bank_switch" ? 3 : section ? 2 : 1);
  }
  const accounts = r.accounts_url || ch + "/filing-history?category=accounts";
  if (r.new_fd_in_accounts) add("FD / CFO", "Finance director appointed", appointedIso(r.new_fd_in_accounts), accounts, 2);
  if (r.lead_flags?.recentLoss) add("FX loss", "Accounts filed showing an FX loss", r.accounts_filed_on || r.filed, accounts);
  const abroad = abroadOf(r);
  if (abroad && goingAbroad(r, today).length) add("Going abroad", `Accounts filed: ${goingAbroad(r, today)[0]}`, abroad.filed, abroad.url || accounts, 2);
  return [...byType.values()].sort((a, b) => b.day.localeCompare(a.day));
}
// Going abroad (16 Dec 2026, Zac's predictive brief — "identify the commercial event that creates the FX requirement"):
// what its accounts say it has just set up abroad or plans to (sourcer/fx_notes.py expansion_items: "Germany (EUR): new
// subsidiary · United States (USD): plans to set up there"), each part a line; only from accounts filed in the last
// ABROAD_DAYS (an expansion "during the year" in older accounts is old news). The quote is r.expanding_abroad_evidence.
export const ABROAD_DAYS = 365;
// The Going abroad scan (tools/going_abroad.py, 16 Dec 2026) reads every lead's latest accounts by the same rule, so the
// section is full before the nightly finder re-reads each company: its finds come with the page's signals.
let knownAbroad = {};
export const setKnownAbroad = (map) => { knownAbroad = map || {}; };
// {what, evidence, url, filed} — the row's own reading first (the finder), else the scan's — or null
export function abroadOf(r = {}) {
  if (r.expanding_abroad) return { what: String(r.expanding_abroad), evidence: r.expanding_abroad_evidence || "", url: r.accounts_url || "", filed: String(r.accounts_filed_on || r.filed || "") };
  const k = knownAbroad[r.company_number];
  return k?.expanding_abroad ? { what: String(k.expanding_abroad), evidence: k.evidence || "", url: k.url || r.accounts_url || "", filed: String(k.filed || r.accounts_filed_on || r.filed || "") } : null;
}
export function goingAbroad(r = {}, today = new Date()) {
  const a = abroadOf(r);
  if (!a) return [];
  const day = a.filed.slice(0, 10);
  if (/^\d{4}-\d\d-\d\d$/.test(day) && (today - new Date(day)) / 864e5 > ABROAD_DAYS) return [];
  return a.what.split(" · ").filter(Boolean);
}

// New FD & PE (29 Dec 2026, Zac: "go hard on the companies which have a new FD or been bought by a PE … build this as a
// separate tab as well"): a new finance director and a new owner each open a window of about 100 days when the company
// looks again at who it banks with and how it handles currency. Every such change on a lead in the last `days`, one line
// a type (the newest; the firmer record on the same day), each with its record: the register, the news, the advert or the
// accounts. [type, label, what it means, register section, firmness]
export const MOVES_DAYS = [14, 30, 60, 120];
export const MOVES_DEFAULT_DAYS = 60;
export const MOVE_TYPES = { fd: "New FD", pe: "Private equity", owner: "New owner" };
const MOVE_KINDS = {
  new_fd: ["fd", "New FD", "Finance director or CFO appointed", "officers", 4],
  news_fd: ["fd", "New FD", "Finance appointment in the news", "", 3],
  hiring_fd: ["fd", "Hiring an FD", "Advertising for a finance director: a new one is coming", "", 1],
  fd_left: ["fd", "FD left", "Finance director or CFO left: a new one is coming", "officers", 1],
  pe_buyout: ["pe", "Bought by PE", "A private equity buyout vehicle became its owner", "persons-with-significant-control", 4],
  new_owner_pe: ["pe", "Bought by PE", "A private equity owner joined the register", "persons-with-significant-control", 4],
  news_pe: ["pe", "PE deal", "Private equity deal in the news", "", 3],
  pe_debt: ["pe", "Buyout-style debt", "A new charge to a private credit lender, the usual sign of a buyout", "charges", 2],
  overseas_buyer: ["owner", "New owner abroad", "Bought by a company abroad", "persons-with-significant-control", 3],
  eot: ["owner", "Employee-owned", "Sold to an employee ownership trust", "persons-with-significant-control", 3],
  new_owner: ["owner", "New owner", "A new corporate owner on the register", "persons-with-significant-control", 2],
};
const isoDay = (d) => d.toISOString().slice(0, 10);
// the finance people looked up for a lead (tools/finance_people.py: the Mail list, and since 29 Dec 2026 every lead with an
// unnamed new FD): {number: {people: [{name, role, source, url}]}} — names a new FD the alert didn't
let knownFinancePeople = {};
export const setKnownFinancePeople = (map) => { knownFinancePeople = map || {}; };
const FINANCE_ROLE = /\b(?:financ\w*|CFO|FD|treasur\w*|controller)\b/i;
const financeNamed = (n) => (knownFinancePeople[n]?.people || [])
  .find((p) => p?.name && FINANCE_ROLE.test(p.role || "") && !/secretary|fallback/i.test(`${p.role} ${p.source}`)) || null;
export function movesOf(r = {}, { today = new Date(), days = MOVES_DEFAULT_DAYS } = {}) {
  const end = isoDay(today), start = isoDay(new Date(today.getTime() - days * 864e5));
  const ch = chCompanyUrl(r.company_number);
  const best = new Map();
  const add = (m) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(m.day) || m.day < start || m.day > end || !/^https?:\/\//i.test(m.url || "")) return;
    const prior = best.get(m.type);
    if (!prior || m.day > prior.day || (m.day === prior.day && m.firm > prior.firm)) best.set(m.type, m);
  };
  for (const s of signalsOf(r.company_number)) {
    // the stream's new individual owner is a person, not a buyer
    if (s.kind === "new_owner" && s.title === "New individual with significant control") continue;
    const k = MOVE_KINDS[s.kind];
    if (!k) continue;
    const [type, label, means, section, firm] = k;
    const url = s.url || (section ? `${ch}/${section}` : "");
    // the alert's own detail first: the person and their title, the buyer, the headline
    add({ type, kind: s.kind, label, detail: s.detail || s.title || means, means, day: String(s.at || "").slice(0, 10), url, firm,
      ...(type === "fd" && s.person ? { person: s.person } : {}), ...(type === "fd" && s.based ? { based: s.based } : {}) });
  }
  if (r.new_fd_in_accounts) {
    add({ type: "fd", kind: "accounts_fd", label: "New FD", detail: `${r.new_fd_in_accounts} (the directors' list in its accounts)`,
      means: "A finance director the accounts show as appointed", day: appointedIso(r.new_fd_in_accounts),
      url: r.accounts_url || `${ch}/filing-history?category=accounts`, firm: 2 });
  }
  // a new FD the record doesn't name: the finance person found for the company (register, own website or news), with where from
  const fd = best.get("fd");
  if (fd && !fd.person && fd.kind !== "fd_left") {
    const p = financeNamed(r.company_number);
    if (p) best.set("fd", { ...fd, person: p.name, named: `${p.role}, ${p.source}` });
  }
  return [...best.values()].map((m) => ({ ...m, ago: Math.max(0, Math.round((Date.parse(end) - Date.parse(m.day)) / 864e5)) }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.firm - a.firm);
}
// The tab's list: every unmarked desk-sized lead with a change in the window (owned abroad too: a new owner abroad is one
// of them), newest change first, then the lead score. `type` keeps one kind (fd / pe / owner).
export const FD_BASED_NAME = { UK: "United Kingdom", US: "United States" };
// a Google search for where the new FD is based — their LinkedIn shows in the results (made, never fetched: he opens it)
export function fdWhereSearch(person = "", r = {}) {
  const company = naturalCompany(r.company_name || "") || r.company_name || "";
  return "https://www.google.com/search?" + new URLSearchParams({ q: person ? `"${person}" "${company}" linkedin` : `"${company}" finance director linkedin` });
}
// each with its run-from-the-UK score (control.js ukRunScore, 29 Dec 2026): newest first, or the most likely UK-run first
export function movesList(rows, marks = {}, { today = new Date(), days = MOVES_DEFAULT_DAYS, type = "", sort = "new" } = {}) {
  return todaysList(rows, marks, { abroad: true })
    .map((r) => ({ r, moves: movesOf(r, { today, days }) }))
    .filter((x) => x.moves.length && (!type || x.moves.some((m) => m.type === type)))
    .map((x) => {
      const fd = x.moves.find((m) => m.type === "fd" && m.kind !== "fd_left");
      // his own check on LinkedIn (29 Dec 2026) beats the register's residence
      const mine = FD_BASED_NAME[marks.checks?.[x.r.company_number]?.fd_based] || "";
      return { ...x, fd, uk: ukRunScore(x.r, { based: mine || fd?.based || "", basedFrom: mine ? "you checked LinkedIn" : "on the register",
        finance: financeNamed(x.r.company_number) }) };
    })
    .sort((a, b) => (sort === "uk" ? b.uk.score - a.uk.score : 0) || b.moves[0].day.localeCompare(a.moves[0].day) || (b.r.lead_score || 0) - (a.r.lead_score || 0));
}
// A LinkedIn people search (made, never fetched — CLAUDE.md): the person at the company, or the company's finance director
// when the record names no one. Zac opens it himself.
export function linkedinPeople(person = "", r = {}) {
  const company = naturalCompany(r.company_name || "") || r.company_name || "";
  return "https://www.linkedin.com/search/results/people/?" + new URLSearchParams({ keywords: person ? `${person} ${company}` : `${company} finance director` });
}
// their LinkedIn profile when the record has one for the same person (else the card links a search with their name)
export function fdProfile(m = {}, r = {}) {
  const url = /^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\//i.test(r.finance_contact_linkedin || "") ? r.finance_contact_linkedin : "";
  const last = (s) => String(s || "").trim().split(/\s+/).pop().toLowerCase();
  return url && m.person && last(m.person) === last(r.finance_contact_name) ? url : "";
}
// the newest named new finance director on a lead (not one who left), for the card and the LinkedIn note
export const newFdPerson = (r, opts = {}) => movesOf(r, opts).find((m) => m.type === "fd" && m.person && m.kind !== "fd_left") || null;
// what the card says: "New FD 12 days ago — Jane Smith, CFO · Bought by PE 40 days ago — by Acme Bidco Ltd"
export const agoLabel = (n) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

export const TEST_BLOCKS = {
  per: 20,
  blocks: [
    // Going abroad (16 Dec 2026): its accounts say it has just set up abroad or plans to — the FX need before it shows. Its
    // own section, first and claiming first, every such lead in it (Zac: "give it its own section on the dash called
    // going abroad, will review all leads tomorrow") — owned abroad or not
    ["abroad", "Going abroad", (r) => goingAbroad(r).length > 0, 1000,
      "Its latest accounts say it has just set up abroad or plans to — a new subsidiary, office or market: new currency flows coming"],
    // Like your wins (13 Dec 2026): companies like the ones that became a meeting or an opportunity, and their sister companies
    ["won", "Like your wins", (r) => Boolean(likeWinPart(r)) || Boolean(sisterOfWin(r)), 20,
      "Companies like the ones that became a meeting or an opportunity, and the other UK companies in their groups"],
    // New FD & PE (29 Dec 2026): every new finance director or new owner of the last 30 days, its own block and up to
    // TODAY_PLAN.moves places in the 60 before the hit rates share out the rest — not rationed with the other moments
    ["fdpe", "New FD or new owner", (r) => movesOf(r, { days: 30 }).length > 0, 1000,
      "A new finance director, a private equity buyer or a new owner in the last 30 days: the window when they look again at their bank and their currency"],
    ["moment", "Moment to call", (r) => callMoments(r).length > 0, 20, "Recent changes with a record to check · last 14 days"],
    // UK arms nobody calls (12 Dec 2026): ranked by how closely each fits (ukArmFit), not the lead score
    ["ukarm", "UK arms nobody calls", (r) => ukArmFit(r).fit, 40,
      "A foreign group's UK arm: buys from its parent in the parent's currency, carries the FX in its own accounts, no finance director — ask for the finance controller. Nobody else calls them"],
    // 60 from 1 Dec 2026 (Zac's day of 30 Nov: 20 of his 31 good leads were owned abroad but run from the UK)
    ["focus", "This week: owned abroad, run from the UK", (r) => runFromUk(r).strict, 60,
      "Owned abroad · its own UK bank · most directors live in the UK · no group treasury in its accounts"],
    ["niche", "Top of their niche", (r) => partsOf(r).some((w) => /^(?:Niche: |A niche few bankers search)/.test(w))],
    ["fd", "New finance director", (r) => Boolean(r.lead_flags?.newFd)],
    ["jobs", "Job adverts", (r) => leadSource(r) === "Job advert" || partsOf(r).some((w) => /^Hiring\b/.test(w))],
    ["hub", "UK hub / runs money here", (r) => partsOf(r).some((w) => /^(?:UK hub for other countries|Runs money here)/.test(w))],
    // Zac, 29 Nov 2026: "the key is that they are owned by a company abroad but the decisions are made in the UK"
    ["ukdecides", "Owned abroad, partly run from the UK", (r) => runFromUk(r).partly, 0,
      "Owned abroad, not run by group treasury, with a UK bank or a UK board (not both) — or its accounts lean UK"],
    ["loss", "Recent FX loss", (r) => Boolean(r.lead_flags?.recentLoss)],
    ["deals", "Deals & private equity", (r) => Boolean(r.lead_flags?.buying || r.lead_flags?.pe || r.lead_flags?.funded)],
    ["like", "Like your good leads", (r) => partsOf(r).some((w) => /^(?:Like your good lead|Same business model)/.test(w))],
  ],
};
const ABROAD_BLOCKS = new Set(["fdpe", "abroad", "won", "moment", "ukarm", "focus", "ukdecides"]);
const CLAIM_ORDER = ["abroad", "won", "fdpe", "moment", "ukarm", "focus", "fd", "jobs", "hub", "ukdecides", "deals", "loss", "like", "niche"];
// `abroadRows`: every lead, the owned-abroad and "UK"-named ones too (the page's other lists leave them to their own tabs).
export function todaysBlocks(rows, marks = {}, per = TEST_BLOCKS.per, { abroadRows = rows } = {}) {
  const list = todaysList(rows, marks);
  const abroadList = todaysList(abroadRows, marks, { abroad: true });   // the two owned-abroad blocks read this one
  const armList = todaysList(abroadRows, marks, { abroad: true, arm: true });   // … and the UK arms this one
  const goingList = todaysList(abroadRows, marks, { abroad: true, nofx: true });   // … and Going abroad this one
  const used = new Set();
  let toppedUp = 0;
  const picked = {};
  for (const key of CLAIM_ORDER) {
    const [, , test, size] = TEST_BLOCKS.blocks.find(([k]) => k === key);
    // a block's own size scales with `per` (40 at the usual 20)
    const limit = size ? Math.round((size * per) / TEST_BLOCKS.per) : per;
    const pool = (key === "abroad" ? goingList : key === "ukarm" ? armList : ABROAD_BLOCKS.has(key) ? abroadList : list).filter((r) => !used.has(r.company_number) && test(r));
    if (key === "ukarm") pool.sort((a, b) => ukArmFit(b).score - ukArmFit(a).score);
    picked[key] = pool.slice(0, limit);
    for (const r of picked[key]) used.add(r.company_number);
    // this week's niche runs dry as he marks it (30 Nov 2026: 7 full matches left after one day): its empty places go to
    // the best partly-matched — each card says which it is (cardTrigger) and what's missing
    if (key === "focus" && picked.focus.length < limit) {
      const fill = abroadList.filter((r) => !used.has(r.company_number) && runFromUk(r).partly).slice(0, limit - picked.focus.length);
      toppedUp = fill.length;
      picked.focus = picked.focus.concat(fill);
      for (const r of fill) used.add(r.company_number);
    }
  }
  return TEST_BLOCKS.blocks.map(([key, label, , , note = ""]) => ({ key, label, rows: picked[key],
    note: key === "focus" && toppedUp ? `${note} — ${picked.focus.length - toppedUp} full matches left, then the best ${toppedUp} partly matched (each card says what's missing)` : note }))
    .filter((b) => b.rows.length);
}
// The trigger on each card of Today's list (Zac, 30 Nov 2026: "I want my daily list to say on each card the trigger —
// say if it's one of these companies"): {key, label, detail, focus} — the kind of lead it is (the block it sits in,
// CLAIM_ORDER) and the record that makes it one. This week's niche names its owner, its UK bank and its board; the
// looser owned-abroad one also says what is missing; the rest the lead score's own reason (the FD, the advert …).
const TRIGGER_PART = {
  fd: /^(?:New finance director|Hiring a finance director)/, jobs: /^(?:Hiring|Job advert)/, hub: /^(?:UK hub for other countries|Runs money here)/,
  deals: /^(?:Buying companies|Private-equity deal|PE-backed|Just raised funding)/, loss: /^FX loss of/,
  like: /^(?:Like your good lead|Same business model)/, niche: /^(?:Niche: |A niche few bankers search)/,
};
export function cardTrigger(r = {}) {
  // the order the blocks claim leads in (CLAIM_ORDER): Going abroad first
  const abroad = goingAbroad(r);
  if (abroad.length) return { key: "abroad", label: "Going abroad", detail: abroad.slice(0, 2).join(" · "), url: abroadOf(r)?.url || "", focus: true };
  const sister = sisterOfWin(r);
  if (sister) return { key: "won", label: "Same group as a win", focus: true, detail: `${sister.name} in its group became ${winWord(sister.stage)}` };
  const won = likeWinPart(r);
  if (won) return { key: "won", label: "Like your wins", focus: true, detail: won[0].replace(/ \(.*\)$/, "") };
  const [move] = movesOf(r, { days: 30 });
  if (move) return { key: "fdpe", label: `${move.label} ${agoLabel(move.ago)}`, detail: move.detail, url: move.url, focus: true };
  const moment = callMoments(r)[0];
  if (moment) return { key: "moment", label: "Moment to call", detail: `${moment.detail} · ${moment.day}`, url: moment.url, focus: false };
  const arm = ukArmFit(r);
  if (arm.fit) {
    return { key: "ukarm", label: "UK arm nobody calls", focus: true,
      detail: [`owned by ${arm.owner.name} (${arm.owner.country})${arm.parent.label ? ` — ${arm.parent.label.toLowerCase()}` : ""}`, ...arm.why.slice(0, 3).map(([w]) => w.replace(/^./, (c) => c.toLowerCase()))].join(" · ") };
  }
  const u = runFromUk(r);
  const owned = u.owner ? `owned by ${u.owner.name} (${u.owner.country})` : "";
  if (u.strict) {
    return { key: "focus", label: "This week's niche: owned abroad, run from the UK", focus: true,
      detail: [owned, `banks with ${u.bank}`, u.board].filter(Boolean).join(" · ") };
  }
  if (u.partly) {
    return { key: "ukdecides", label: "Owned abroad, partly run from the UK", focus: false,
      detail: [owned, u.bank ? `banks with ${u.bank}` : "no UK bank in its own name found",
        u.board || (r.board_line ? r.board_line.replace(/ live in the UK$/, " in the UK") : "directors' residence not known")].join(" · ") };
  }
  const parts = r.lead_parts || [];
  const { say } = reasonSayer(parts);
  for (const key of CLAIM_ORDER.filter((k) => !ABROAD_BLOCKS.has(k) && TRIGGER_PART[k])) {
    const [, label, test] = TEST_BLOCKS.blocks.find(([k]) => k === key);
    if (!test(r)) continue;
    const part = parts.find(([w, p]) => p > 0 && TRIGGER_PART[key].test(w));
    const detail = part ? say(part[0]) : key === "fd" && r.new_fd_in_accounts ? `New FD: ${r.new_fd_in_accounts}` : key === "jobs" && r.found_via ? r.found_via : "";
    return { key, label, detail: detail && detail !== label ? detail : "", focus: false };
  }
  const why = whyHere(r, 1)[0] || "";
  return why ? { key: "", label: why, detail: "", focus: false } : null;
}
// Companies on a list (the Call list) also marked Good lead (Zac, 30 Nov 2026: "double check that the ones on the call
// list aren't on good leads, excluding the ones … where I said worth a call"): {number: {rating, note, worthCall}} —
// `worthCall` when his own note says it's worth a call / a ring / a shot / a touch (those are meant to be on both).
const WORTH_CALL = /\bworth\s+(?:a\s+|giving\s+(?:it\s+|them\s+|her\s+|him\s+)?a\s+)?(?:call|ring|shot|touch|try|go)\b|\bgive\s+(?:it|them|her|him)\s+a\s+(?:ring|call)\b/i;
export const worthCallNote = (text = "") => WORTH_CALL.test(String(text));
export function alsoGoodLeads(lists = {}, verdicts = {}, notes = {}, which = "call") {
  const out = {};
  for (const [n, v] of Object.entries(lists)) {
    if (v?.list !== which || verdicts[n]?.verdict !== "good") continue;
    const note = String(notes[n]?.text || "");
    out[n] = { rating: Number(verdicts[n]?.rating) || 0, note, worthCall: worthCallNote(note) };
  }
  return out;
}
// Find a lead from anywhere on the page (Zac, 1 Dec 2026: "a search function on the dash where I can search for
// specific leads"): every lead — the Accounts list, FX filings, owned abroad, "UK" in the name — by its number (with or
// without the leading zero), its name (starting with the words first), then its finance contact, niche, bank, owner,
// postcode or his own note. Best match first, then the lead score; up to `max`.
export function searchLeads(rows = [], query = "", { notes = {}, max = 12 } = {}) {
  const q = String(query || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (q.length < 2) return [];
  const compact = q.replace(/\s/g, "");
  const number = /^[A-Z]{0,2}\d{3,8}$/.test(compact) ? compact : "";
  const words = q.replace(/[^A-Z0-9& ]/g, " ").split(" ").filter(Boolean);
  const hits = [];
  for (const r of rows) {
    if (!r?.company_number || r.dropped) continue;
    const n = String(r.company_number).toUpperCase();
    const name = String(r.company_name || "").toUpperCase();
    let score = 0;
    if (number && (n === number || n === number.padStart(8, "0") || n.replace(/^0+/, "") === number.replace(/^0+/, ""))) score = 100;
    else if (number && n.includes(number)) score = 50;
    else if (name.startsWith(q)) score = 90;
    else if (name.includes(q)) score = 70;
    else if (words.length && words.every((w) => name.includes(w))) score = 60;
    else {
      const other = [r.finance_contact, r.fx_niche, r.main_bank, r.incumbent_bank, r.ultimate_parent, r.owners, r.postcode,
        notes[r.company_number]?.text].filter(Boolean).join(" | ").toUpperCase();
      if (other.includes(q)) score = 40;
    }
    if (score) hits.push({ r, score });
  }
  const seen = new Set();
  return hits.sort((a, b) => b.score - a.score || (b.r.lead_score || 0) - (a.r.lead_score || 0))
    .filter(({ r }) => (seen.has(r.company_number) ? false : seen.add(r.company_number)))
    .slice(0, max).map(({ r }) => r);
}
// How he has marked a lead, in his words: "Good lead ★★ · Call list", "Open lead", "Not marked" …
const REVIEW_LABEL = { open: "Open lead", mine: "Added to mine", abroad: "Owned abroad", skip: "Skipped (no FD)", research: "Research harder", later: "Good lead, a colleague contacted them in the last year" };
const LIST_LABEL = { call: "Call list", email: "Email list", post: "Mail list" };
export function markLabel(n, { contacted = {}, checks = {}, verdicts = {}, lists = {} } = {}) {
  const v = verdicts[n];
  const bits = [contacted[n] ? "Contacted" : "",
    v?.verdict === "good" ? `Good lead${ratingOf(verdicts, n) ? ` ${stars(ratingOf(verdicts, n))}` : ""}` : v?.verdict === "not_fit" ? `Not a fit${v.reason ? ` (${v.reason})` : ""}` : "",
    REVIEW_LABEL[checks[n]?.review] || "", LIST_LABEL[lists[n]?.list] || ""].filter(Boolean);
  return bits.length ? bits.join(" · ") : "Not marked";
}
// The foreign groups to find sister companies of (30 Nov 2026, scripts/seed-groups.mjs → tools/gleif_owners.py --seeds):
// the companies he marked good, and the ones passing this week's strict test unless he marked them not for us (an open
// lead counts — the group is still the right kind). {numbers, names (their owners abroad), good, strict (beyond good)}.
export function seedGroups(rows = [], marks = {}) {
  const numbers = new Set(), names = new Set();
  let good = 0, strict = 0;
  for (const r of rows) {
    const n = r.company_number;
    if (!n) continue;
    const mark = markClass(n, marks);
    const isGood = mark === "good";
    const isStrict = mark !== "bad" && runFromUk(r).strict;
    if (!isGood && !isStrict) continue;
    if (isGood) good += 1; else strict += 1;
    numbers.add(n);
    const owner = foreignOwner(r);
    if (owner?.name) names.add(owner.name);
  }
  return { numbers: [...numbers].sort(), names: [...names].sort(), good, strict };
}
// How his marks went on each block's kind of lead, marked on or after `since` (YYYY-MM-DD; "" for all time): {key,
// label, marked, good, taken, bad, neutral, rate} — rate the share of the judged (skips aside) that were new prospects.
export function blockResults(rows, { checks = {}, verdicts = {}, lists = {} } = {}, since = "") {
  const marks = { checks, verdicts, lists };
  // his own marks only: a whole list pasted at once (bulk, e.g. his open leads from elsewhere) isn't a block's result
  const own = (m, at) => (m && !m.bulk ? m[at] : "");
  const when = (n) => [own(checks[n], "review_at"), own(verdicts[n], "at"), lists[n]?.at].filter(Boolean).sort().pop() || "";
  const done = rows.filter((r) => markClass(r.company_number, marks) && when(r.company_number) && (!since || when(r.company_number).slice(0, 10) >= since));
  return TEST_BLOCKS.blocks.map(([key, label, test]) => {
    const c = { key, label, marked: 0, good: 0, taken: 0, bad: 0, neutral: 0 };
    for (const r of done.filter(test)) { c.marked += 1; c[markClass(r.company_number, marks)] += 1; }
    const judged = c.marked - c.neutral;
    return { ...c, rate: judged ? Math.round((100 * c.good) / judged) : null };
  });
}
// Rising niches (phase 4's last part, 13 Dec 2026: "build it" — niche auto-promotion): a niche his own marks keep calling
// good becomes a source of Today's 60 by itself, and drops out when it stops. Promoted when he has judged RISING.minJudged+
// of its leads, RISING.minGood+ good, its good rate (smoothed to his usual by RISING.prior pseudo-marks) is RISING.lift ×
// his usual rate, and RISING.minWaiting+ of its leads are still unmarked; the best RISING.max at once. Retired when its
// last RISING.recentDays days hold RISING.recentMin+ judged at under his usual rate. Niches only a filing or a one-off
// customs match gave ("Proven trader: …", accounts-filed) don't count: a niche is a kind of company he can work through.
// cap: places a rising niche may take in a day — its rate rests on a handful of marks (8–17 on the day it was built), so
// together they stay about a third of the 60 rather than crowding out the sources proven over hundreds
export const RISING = { minJudged: 5, minGood: 3, lift: 1.5, minWaiting: 3, max: 3, prior: 10, recentDays: 14, recentMin: 6, cap: 8 };
const nicheKey = (r) => { const n = String(r.fx_niche || ""); return !n || /filed accounts|^Proven trader/i.test(n) ? "" : n; };
export function risingNiches(abroadRows, marks = {}, gated = [], { today = new Date(), o = RISING } = {}) {
  const { checks = {}, verdicts = {}, lists = {} } = marks;
  const own = (m, at) => (m && !m.bulk ? m[at] : "");
  const when = (n) => [own(checks[n], "review_at"), own(verdicts[n], "at"), lists[n]?.at].filter(Boolean).sort().pop() || "";
  const since = new Date(today.getTime() - o.recentDays * 864e5).toISOString().slice(0, 10);
  const g = {};
  let judged = 0, good = 0;
  const seen = new Set();
  for (const r of abroadRows) {
    if (!r.company_number || seen.has(r.company_number)) continue;
    seen.add(r.company_number);
    const c = markClass(r.company_number, marks), at = when(r.company_number);
    if (!c || c === "neutral" || !at) continue;
    judged += 1; good += c === "good" ? 1 : 0;
    const k = nicheKey(r);
    if (!k) continue;
    const x = (g[k] ||= { niche: k, judged: 0, good: 0, recentJudged: 0, recentGood: 0 });
    x.judged += 1; x.good += c === "good" ? 1 : 0;
    if (at >= since) { x.recentJudged += 1; x.recentGood += c === "good" ? 1 : 0; }
  }
  const usual = judged ? good / judged : 0;
  const waiting = {};
  for (const r of gated) { const k = nicheKey(r); if (k) (waiting[k] ||= []).push(r); }
  const all = Object.values(g).map((x) => ({ ...x, rows: waiting[x.niche] || [], rate: x.good / x.judged, smoothed: (x.good + o.prior * usual) / (x.judged + o.prior),
    slumped: x.recentJudged >= o.recentMin && x.recentGood / x.recentJudged < usual }));
  const qualifies = (x) => x.judged >= o.minJudged && x.good >= o.minGood && x.smoothed >= usual * o.lift;
  const promoted = all.filter((x) => qualifies(x) && !x.slumped && x.rows.length >= o.minWaiting).sort((a, b) => b.smoothed - a.smoothed).slice(0, o.max);
  const retired = all.filter((x) => qualifies(x) && x.slumped);
  return { promoted, retired, usual };
}

// (HEALTH is declared below with the self-check; todaysPlan reads it when it runs.)
// Today's 60 (Zac, 13 Dec 2026: "our scanner has so many dimensions which are good but not practical the way I use it —
// how can we make all these moving parts work synchronously and autonomously"): every block of Today is a source, all
// through the same gate (todaysList: unmarked, no sister worked, not out, nothing serious), and the day's places are shared
// out by each source's hit rate on his own marks — good leads out of those he judged (blockResults, all time), smoothed
// towards his overall rate by `prior` pseudo-marks so a new or quiet source isn't judged on two marks; places follow the
// rate squared (22% earns about three times 13%'s), every source with leads keeps `floor` places so it's still tested.
// One list, best sources' best leads first, interleaved. Nothing stored: worked out from the same data on every device.
export const TODAY_PLAN = { total: 60, floor: 2, prior: 10, moves: 15 };
export function todaysPlan(rows, marks = {}, { abroadRows = rows, total = TODAY_PLAN.total, plan = TODAY_PLAN, today = new Date() } = {}) {
  const results = blockResults(abroadRows, marks, "");
  // recent form counts for half once a source has HEALTH.minRecent judged in the last HEALTH.days (the self-check's
  // window): a source rising lately gains places the same day, one slipping gives them up
  const recentResults = blockResults(abroadRows, marks, new Date(today.getTime() - HEALTH.days * 864e5).toISOString().slice(0, 10));
  // his usual rate: good out of judged, each company once, bulk pastes left out (the same figure the rising niches use)
  const rising = risingNiches(abroadRows, marks, todaysList(rows, marks), { today });
  const overall = rising.usual || 0.15;
  const risen = new Set(rising.promoted.flatMap((x) => x.rows.map((r) => r.company_number)));
  const nicheSources = rising.promoted.map((x) => ({ key: `niche:${x.niche}`, label: `Rising niche: ${x.niche}`, rows: x.rows, available: x.rows.length,
    good: x.good, judged: x.judged, rate: x.rate, smoothed: x.smoothed, weight: x.smoothed ** 2, places: Math.min(plan.floor, x.rows.length), niche: true,
    cap: RISING.cap }));
  const blocks = todaysBlocks(rows, marks, total, { abroadRows }).map((b) => ({ ...b, rows: b.rows.filter((r) => !risen.has(r.company_number)) })).filter((b) => b.rows.length);
  const sources = [...nicheSources, ...blocks.map((b) => {
    const res = results.find((x) => x.key === b.key) || { good: 0, marked: 0, neutral: 0 };
    const judged = res.marked - res.neutral;
    const longRun = (res.good + plan.prior * overall) / (judged + plan.prior);
    const rec = recentResults.find((x) => x.key === b.key) || { good: 0, marked: 0, neutral: 0 };
    const rj = rec.marked - rec.neutral;
    const smoothed = rj >= HEALTH.minRecent ? (longRun + (rec.good + plan.prior * longRun) / (rj + plan.prior)) / 2 : longRun;
    return { key: b.key, label: b.label, rows: b.rows, available: b.rows.length, good: res.good, judged,
      rate: judged ? res.good / judged : null, smoothed, weight: smoothed ** 2, places: Math.min(b.key === "fdpe" ? plan.moves ?? plan.floor : plan.floor, b.rows.length) };
  })];
  // like your wins: counted at least as good as his best source until its own marks say otherwise (13 Dec 2026)
  const won = sources.find((x) => x.key === "won");
  if (won) {
    const best = Math.max(0, ...sources.filter((x) => x !== won).map((x) => x.smoothed));
    if ((won.judged || 0) < HEALTH.minRecent && won.smoothed < best) { won.smoothed = best; won.weight = best ** 2; }
  }
  // the rest of the places by weight, each source up to what it has; what one can't fill goes to the others
  let left = total - sources.reduce((n, x) => n + x.places, 0);
  while (left > 0) {
    const room = (x) => Math.min(x.available, x.cap ?? Infinity);
    const open = sources.filter((x) => x.places < room(x));
    if (!open.length) break;
    const sum = open.reduce((n, x) => n + x.weight, 0) || 1;
    const shares = open.map((x) => ({ x, share: (left * x.weight) / sum }));
    let given = 0;
    for (const { x, share } of shares) { const add = Math.min(Math.floor(share), room(x) - x.places); x.places += add; given += add; }
    if (!given) {   // under one place each: the next one to the best still open
      open.sort((a, b) => b.weight - a.weight)[0].places += 1;
      given = 1;
    }
    left -= given;
  }
  // one list: each pick valued at its source's rate, less the further down its source it sits — so the best sources lead
  // and the rest are mixed in, not stacked
  const picks = sources.flatMap((x) => x.rows.slice(0, x.places).map((r, i) => ({ r, source: x.key, label: x.label, value: x.smoothed * (1 - i / (x.places + 1)) })))
    .sort((a, b) => b.value - a.value);
  return { picks, sources: sources.map(({ rows: _, ...x }) => x).sort((a, b) => b.places - a.places), overall,
    rising: { promoted: rising.promoted.map(({ rows: _, ...x }) => x), retired: rising.retired.map(({ rows: _, ...x }) => x), usual: rising.usual } };
}

// The self-check (phase 4, 13 Dec 2026: "work synchronously and autonomously"): how each source of Today's 60 is doing
// lately against its own record — "dry" (nothing left to offer), "slipping" (its last 14 days' good rate well under its
// all-time rate), "rising" (well over), "untested" (under 5 judged) or "ok". Worked out from his marks as he makes them.
export const HEALTH = { days: 14, minRecent: 10, slip: 0.6, rise: 1.4, untested: 5 };
export function sourceHealth(abroadRows, marks = {}, plan = { sources: [] }, today = new Date(), h = HEALTH) {
  const since = new Date(today.getTime() - h.days * 864e5).toISOString().slice(0, 10);
  const all = blockResults(abroadRows, marks, ""), recent = blockResults(abroadRows, marks, since);
  return TEST_BLOCKS.blocks.map(([key, label]) => {
    const a = all.find((x) => x.key === key), r = recent.find((x) => x.key === key);
    const judged = a.marked - a.neutral, rj = r.marked - r.neutral;
    const rate = judged ? a.good / judged : null, rrate = rj ? r.good / rj : null;
    const available = plan.sources.find((x) => x.key === key)?.available || 0;
    const status = !available ? "dry" : judged < h.untested ? "untested"
      : rj >= h.minRecent && rrate < rate * h.slip ? "slipping" : rj >= h.minRecent && rrate > rate * h.rise ? "rising" : "ok";
    return { key, label, status, rate, recentRate: rrate, recentJudged: rj, available };
  });
}
// "Probably already open" — a hint that switches itself on only once it has earned it (Zac, 13 Dec 2026: "have it as
// something in early stages: it will say probably open, then it will be confirmed by my marking"). Trained on his older
// three quarters of judged marks (open v everything else he judged), tested on the newest quarter: a naive count over a
// few public signs (industry, size, its own UK bank, hedging, owned abroad, "UK" name, age, source, FX loss, FX proof,
// auditor, family-run, PE), each smoothed to the base rate. On when, at OPEN_HINT.threshold, the flagged ones were open
// OPEN_HINT.lift more often than the newest marks overall, with OPEN_HINT.minFlagged flagged — on 13 Dec 2026 it was
// right 56–60% against a 54% base, so it stays off. Only his own clicks train it; it never moves or hides a lead.
export const OPEN_HINT = { threshold: 0.75, lift: 0.15, minFlagged: 30, k: 8 };
const sizeBand = (t) => (!t ? "none" : t < 20e6 ? "<20m" : t < 50e6 ? "20-50m" : t < 100e6 ? "50-100m" : t < 300e6 ? "100-300m" : "300m+");
function openSigns(r) {
  return ["ind:" + industryOf(r), "size:" + sizeBand(Number(r.turnover_gbp)), "bank:" + Boolean(ukBankOwnOf(r)), "hedge:" + Boolean(r.fx_forwards || /^Uses/i.test(r.fx_today || "")),
    "abroad:" + Boolean(foreignOwner(r)), "ukname:" + Boolean(ukArmName(r)), "old:" + Boolean(r.incorporated_on && r.incorporated_on < "1990"),
    "src:" + leadSource(r), "loss:" + (Number(r.fx_gain_loss_gbp) < -250000 ? "big" : Number(r.fx_gain_loss_gbp) < 0 ? "some" : "none"),
    "proof:" + (Number(r.filed_fx_score) >= 60 ? "strong" : Number(r.filed_fx_score) > 0 ? "some" : "none"), "aud:" + (r.auditor_tier || "?"),
    "fam:" + Boolean(r.family_run), "pe:" + Boolean(r.pe_backed)];
}
export function openHint(rows, marks = {}, o = OPEN_HINT) {
  const { checks = {}, verdicts = {}, lists = {} } = marks;
  const own = (m, at) => (m && !m.bulk ? m[at] : "");
  const when = (n) => [own(checks[n], "review_at"), own(verdicts[n], "at"), lists[n]?.at].filter(Boolean).sort().pop() || "";
  const seen = new Set();
  const judged = rows.filter((r) => r.company_number && !seen.has(r.company_number) && seen.add(r.company_number))
    .map((r) => ({ r, c: markClass(r.company_number, marks), at: when(r.company_number) }))
    .filter((x) => x.c && x.c !== "neutral" && x.at).sort((a, b) => a.at.localeCompare(b.at));
  const off = { on: false, judged: judged.length, predict: () => 0 };
  if (judged.length < 200) return off;
  const fit = (set) => {
    const base = set.filter((x) => x.c === "taken").length / set.length;
    const stats = {};
    for (const x of set) for (const f of openSigns(x.r)) { const s = (stats[f] ||= { n: 0, o: 0 }); s.n += 1; s.o += x.c === "taken" ? 1 : 0; }
    const lg = (p) => Math.log(p / (1 - p));
    return (r) => {
      let z = lg(Math.min(Math.max(base, 0.01), 0.99));
      for (const f of openSigns(r)) { const s = stats[f]; if (s) z += lg((s.o + o.k * base) / (s.n + o.k)) - lg(Math.min(Math.max(base, 0.01), 0.99)); }
      return 1 / (1 + Math.exp(-z));
    };
  };
  const cut = Math.floor(judged.length * 0.75), test = judged.slice(cut);
  const trial = fit(judged.slice(0, cut));
  const flagged = test.filter((x) => trial(x.r) >= o.threshold);
  const base = test.filter((x) => x.c === "taken").length / test.length;
  const right = flagged.length ? flagged.filter((x) => x.c === "taken").length / flagged.length : 0;
  const on = flagged.length >= o.minFlagged && right - base >= o.lift;
  return { on, judged: judged.length, tested: test.length, flagged: flagged.length, right, base, predict: on ? fit(judged) : () => 0 };
}

// A recent FX loss (the lead score's: £50k+ in accounts filed in the last 6 months — LEAD_POINTS lossMin / recentDays):
// the loss in pounds, else 0.
export function recentFxLoss(r, today = new Date(), rules = LEAD_POINTS) {
  const loss = -Number(r?.fx_gain_loss_gbp) || 0;
  const filedOn = filedIso(r || {});
  const since = new Date(today.getTime() - rules.recentDays * 864e5).toISOString().slice(0, 10);
  return loss >= rules.lossMin && filedOn && filedOn >= since ? loss : 0;
}
// The Call list's order (Zac, 24 Nov 2026: "rank the call list by recent FX loss as the main one" — he chose biggest loss
// first): the companies with a recent FX loss first, biggest first, then the rest; equal losses by lead score.
export const byRecentLoss = (today = new Date()) => (a, b) =>
  recentFxLoss(b, today) - recentFxLoss(a, today) || (Number(b?.lead_score) || 0) - (Number(a?.lead_score) || 0);
export const googleCompany = (r) => "https://www.google.com/search?" + new URLSearchParams({ q: r.company_name || "" });

export function filedIso(r) {
  const f = r.accounts_filed_on || r.filed || "";
  if (/^\d{4}-\d{2}-\d{2}/.test(f)) return f.slice(0, 10);
  const m = /^([A-Z][a-z]+) (\d{4})$/.exec(f);
  return m && MONTH_NAMES.includes(m[1]) ? `${m[2]}-${String(MONTH_NAMES.indexOf(m[1]) + 1).padStart(2, "0")}-01` : "";
}
// When the accounts were filed, as shown: the day ("29 Sept 2026"), or the month alone when only the month is known — an
// FX filings row read from Companies House's monthly archive ("September 2026" → "Sept 2026", not the "1 Sept 2026" the
// date maths above counts it as); "on 29 Sept 2026" / "in Sept 2026" for a sentence
export function filedLabel(r) {
  const m = /^([A-Z][a-z]+) (\d{4})$/.exec((r && (r.accounts_filed_on || r.filed)) || "");
  if (m && MONTH_NAMES.includes(m[1])) {
    return new Date(Date.UTC(Number(m[2]), MONTH_NAMES.indexOf(m[1]), 15)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  return filedWhen(filedIso(r || {}));
}
export const filedOnIn = (r) => { const when = filedLabel(r); return `${/^\d/.test(when) ? "on" : "in"} ${when}`; };

// Hedging named in the company's own accounts: its forward contracts, or "Uses …" (forwards, options, a provider).
// turnover growth on last year in % ("+54%" → 54), NaN when not known
export const growthPct = (r) => parseFloat(String(r?.turnover_growth || "").replace(/[+%,\s]/g, ""));
// "Like your best lead" (Zac's best lead from his first review, 16 Nov 2026): UK-owned, £20m–£100m, an FX loss of £50k+,
// no hedging named, still growing — the closest matches to the profile that converts
export function lookalike(r) {
  const t = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
  return t >= 20e6 && t <= 100e6 && (-Number(r.fx_gain_loss_gbp) || 0) >= 50000 && !hedgingNamed(r)
    && growthPct(r) > 0 && !foreignOwned(r) && !ukNamed(r);
}
export const hedgingNamed = (r) => Boolean(r.fx_forwards) || /^Uses\b/.test(r.fx_today || "");
// Its accounts say it's naturally hedged (currency income and costs offset): little need for an FX desk — but only when
// nothing in them says otherwise (Zac, 29 Nov 2026: "if that lead said naturally hedged and it obviously isn't, we don't
// want to discount a good lead because of our rule"). Not when the wording has limits ("a large proportion … some
// exposure does still remain": the finder's "Partly naturally hedged"), forwards are named, or the accounts show an FX
// gain or loss of NATURAL_HEDGE_MAX_FX or more — the currency still moves its results.
export const NATURAL_HEDGE_MAX_FX = 100000;
export const naturallyHedged = (r) => !r.fx_forwards && /^Natural hedge/.test(r.fx_today || "")
  && Math.abs(Number(r.fx_gain_loss_gbp) || 0) < NATURAL_HEDGE_MAX_FX;
// …and the companies that say so with limits, or whose FX gain / loss shows it isn't so: exposure remains
export const partlyHedged = (r) => !r.fx_forwards && (/^Partly naturally hedged/.test(r.fx_today || "")
  || (/^Natural hedge/.test(r.fx_today || "") && !naturallyHedged(r)));

// Every company with an FX loss in its latest accounts: the main list's (full research, finance contact) first, then
// the Recent FX filings list's companies not on it yet. Each with loss (positive £), prior (last year's figure, signed),
// share (of turnover) and onList.
export function lossRows(listRows = [], filingLosses = []) {
  const shape = (r, onList) => {
    const loss = -Number(r.fx_gain_loss_gbp);
    const turnover = Number(r.turnover_gbp) || 0;
    const prior = r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "" ? null : Number(r.fx_gain_loss_prior_gbp);
    return { ...r, loss, prior, share: turnover ? loss / turnover : null, onList, filedOn: filedIso(r) };
  };
  const listed = listRows.filter((r) => Number(r.fx_gain_loss_gbp) < 0);
  const numbers = new Set(listRows.map((r) => r.company_number));
  return [...listed.map((r) => shape(r, true)),
    ...filingLosses.filter((r) => !numbers.has(r.company_number) && Number(r.fx_gain_loss_gbp) < 0).map((r) => shape(filingRow(r), false))];
}

// The loss grew on last year's: a loss now bigger than last year's loss, or a loss after last year's gain.
export const lossGrew = (r) => r.prior !== null && (r.prior >= 0 || r.loss > -r.prior);

// The desk's sweet spot (Nov 2026): turnover £20m–£300m, filed or the group's. A size estimate alone doesn't count.
export const CORE_BAND = [20_000_000, 300_000_000];
export const inCoreBand = (r) => {
  // filed turnover in pounds, else (accounts kept in another currency) its filed turnover at a rough rate
  const t = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
  return t >= CORE_BAND[0] && t <= CORE_BAND[1];
};
// The desk sizes a lead by its FX, not its turnover (Zac, 25 Nov 2026: "it doesn't have to be 25 mill turnover, it's 5 mil
// FX … we can go after companies who have less than 25m turnover"): its estimated FX a year — the finder's wallet
// (customs imports / exports × cost of sales, a filed split of sales abroad: lead-sourcer currency.wallet), else its
// filed sales abroad. The finder keeps £10m–£20m companies whose estimate reaches £5m at the high end (main.fx_sized);
// here they aren't held off for their turnover, and one likely to reach it (the middle of the range) counts like the band.
export const FX_SIZE = { min: 5_000_000 };
export function fxSizeOf(r = {}) {
  const low = Number(r.fx_wallet_low_gbp) || 0, high = Number(r.fx_wallet_high_gbp) || 0;
  if (high) return { low: low || high, high, basis: r.fx_wallet_basis || "", wallet: true };
  const t = Number(r.turnover_gbp) || 0, share = parseFloat(String(r.overseas_turnover_share || "")) / 100;
  if (t && share > 0 && share <= 1) {
    return { low: t * share, high: t * share, basis: `sales abroad ${Math.round(share * 100)}% of turnover (filed split by region)`, wallet: false };
  }
  return null;
}
// Predicted FX a year (Zac, 15 Dec 2026, looking at a company page beside Zint: "we want a predicted FX on here") — for
// the page only; the desk-size rules keep to fxSizeOf. Best basis first: the customs / sales-abroad estimate (fxSizeOf);
// else worked back from the FX gain or loss in its own accounts — the bigger of this year's and last year's, divided by
// a typical year's sterling move against the main currencies (PREDICT_MOVE: 3% to 10%), so a £243k loss reads
// £2.4m–£8.1m. Always an estimate, with its basis; nothing to go on, nothing shown.
export const PREDICT_MOVE = { low: 0.03, high: 0.10, min: 10000 };
export function fxPredicted(r = {}) {
  const size = fxSizeOf(r);
  if (size) return { ...size, basis: size.basis || (size.wallet ? "customs records" : "") };
  const num = (v) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? 0 : Number(v));
  const now = num(r.fx_gain_loss_gbp), prior = num(r.fx_gain_loss_prior_gbp);
  const [v, when] = Math.abs(now) >= Math.abs(prior) ? [now, "its"] : [prior, "last year's"];
  const hit = Math.abs(v);
  if (hit < PREDICT_MOVE.min) return null;
  return { low: hit / PREDICT_MOVE.high, high: hit / PREDICT_MOVE.low, wallet: false,
    basis: `${when} ${money(hit)} FX ${v < 0 ? "loss" : "gain"} ÷ a typical ${Math.round(PREDICT_MOVE.low * 100)}–${Math.round(PREDICT_MOVE.high * 100)}% move in sterling over a year` };
}
export const fxSizeLine = (s) => (!s ? "" : s.low >= s.high ? money(s.high) : `${money(s.low)}–${money(s.high)}`);
export const fxBigEnough = (r, min = FX_SIZE.min) => (fxSizeOf(r)?.high || 0) >= min;
export const fxLikelyBig = (r, min = FX_SIZE.min) => { const s = fxSizeOf(r); return Boolean(s) && (s.low + s.high) / 2 >= min; };
// Big enough for the desk: turnover in the band, or under it with up to £5m+ FX a year (never over the band's top).
export const deskSized = (r) => inCoreBand(r)
  || (fxBigEnough(r) && (Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0) < CORE_BAND[0]);

export function filterLosses(rows, { min = 0, query = "", recentDays = 0, unhedged = false, grew = false, band = false, today = new Date() } = {}) {
  const q = query.trim().toLowerCase();
  const since = recentDays ? new Date(today.getTime() - recentDays * 864e5).toISOString().slice(0, 10) : "";
  return rows.filter((r) => r.loss >= min
    && (!q || [r.company_name, r.company_number, r.finance_contact, r.currency, r.main_currency, r.currencies_in_accounts,
      r.turnover_regions, r.incumbent_bank, r.fx_niche].some((v) => String(v || "").toLowerCase().includes(q)))
    && (!since || (r.filedOn && r.filedOn >= since))
    && (!unhedged || !hedgingNamed(r))
    && (!grew || lossGrew(r))
    && (!band || inCoreBand(r)));
}

// --- Call today: the day's shortlist across the Accounts list and the Recent FX filings list -------------------------

// £20m–£300m, strong FX proof in the filings (50+), not qualified Out, and a reason to ring now: an FX loss of £50k+ in
// accounts filed in the last 6 months, or a trigger (new owner, new or paid-off charge, facility renewal, new
// directors). Companies with a confirmed finance contact first, then likely, then "ask for the FD"; within each,
// strongest FX proof (owned abroad lower) plus 30 for the loss and 15 for a trigger. Rule-based, every pick says why.
export const CALL_TODAY_MAX = 25;
export const CALL_RULES = { minScore: 50, minLoss: 50000, recentDays: 183, lossPoints: 30, triggerPoints: 15 };
export function callToday(listRows = [], filingRows = [], { today = new Date(), max = CALL_TODAY_MAX, rules = CALL_RULES, lead = {} } = {}) {
  const since = new Date(today.getTime() - rules.recentDays * 864e5).toISOString().slice(0, 10);
  const numbers = new Set(listRows.map((r) => r.company_number));
  const pick = (r, onList) => {
    if (!deskSized(r) || fxScore(r) < rules.minScore || r.qualified === "Out") return null;
    if (reasonsNotToProgress(r, { today, signals: lead.signals || knownSignals }).some((x) => x.serious)) return null;
    const loss = -Number(r.fx_gain_loss_gbp) || 0;
    const filedOn = filedIso(r);
    const recentLoss = Boolean(r.recent_fx_loss) || (loss >= rules.minLoss && Boolean(filedOn) && filedOn >= since);
    const row = onList ? r : filingRow(r);
    const lead_ = leadScore(row, { ...lead, today });   // the order: the lead score (LEAD_POINTS), its reasons shown
    const trigger = parts(r.triggers)[0] || lead_.flags.moment || "";
    if (!recentLoss && !trigger) return null;
    const fx = r.fx_forwards || r.fx_today || r.currencies_in_accounts || r.turnover_regions || "";
    const why = [
      recentLoss && `FX loss of ${money(loss)} in accounts filed ${filedLabel(r)}`,
      trigger,
      `Filed FX proof ${fxScore(r)}${fx ? `: ${fx}` : ""}`,
      r.run_from_abroad && "Owned abroad: pitch the UK team",
    ].filter(Boolean);
    return { ...row, onList, loss, filedOn, why, score: lead_.score, lead_score: lead_.score, lead_parts: lead_.parts,
             group: CONTACT_GROUPS.indexOf(contactGroup(r)) };
  };
  return [...listRows.map((r) => pick(r, true)),
    ...filingRows.filter((r) => !numbers.has(r.company_number)).map((r) => pick(r, false))]
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.group - b.group || a.company_name.localeCompare(b.company_name))
    .slice(0, max);
}

// --- Lead checklist and reasons not to progress (the team's onboarding steer, Nov 2026) ------------------------------
// Before a lead goes to Sales: who owns it, is it in the band, does it trade abroad, has something changed, does it
// need FX, is there a reason to call — and every reason it would NOT be an opportunity. Filled from the company's own
// records; "CRM checked" is Zac's own tick (the bank's CRM stays out of this system). States: yes / no / check / warn.
const sizeLine = (r) => (r.turnover_gbp ? `${money(r.turnover_gbp)}${r.turnover_basis === "group" ? " (group)" : ""}`
  : r.turnover_foreign_gbp ? `≈${money(r.turnover_foreign_gbp)} (filed in ${r.reporting_currency?.match(/in (\w+)/)?.[1] || "another currency"})` : "");
const firstOwner = (r) => r.owner || (r.owners ? `Owned by ${String(r.owners).split(";")[0].trim()}` : "");
export function leadChecklist(r, checks = {}) {
  const t = Number(r.turnover_gbp) || 0;
  const abroad = [r.turnover_regions && `Sales by region: ${r.turnover_regions}`, r.overseas_turnover_share && `${r.overseas_turnover_share} of sales overseas`,
    (Number(r.hmrc_import_months) || Number(r.hmrc_export_months)) && `HMRC: imports in ${r.hmrc_import_months || 0}, exports in ${r.hmrc_export_months || 0} months`,
    r.hmrc_trade && `HMRC: ${r.hmrc_trade}`, r.currencies_in_accounts && `Currencies: ${r.currencies_in_accounts}`, r.trade_countries && `Trades with ${r.trade_countries}`]
    .filter(Boolean);
  const growth = parseFloat(r.turnover_growth) >= 20 ? `Turnover ${r.turnover_growth} on last year` : "";
  const change = [parts(r.triggers)[0], growth].filter(Boolean);   // ownership, charges, directors, growth — an FX loss is a reason, not a change
  const reason = [r.recent_fx_loss, parts(r.triggers)[0], r.fact_1].filter(Boolean)[0]
    || (Number(r.fx_gain_loss_gbp) < 0 ? `FX loss of ${money(-Number(r.fx_gain_loss_gbp))} in its latest accounts` : "");
  const crm = checks[r.company_number]?.crm;
  return [
    { key: "owner", label: "Ownership",
      ...(r.run_from_abroad ? { state: "warn", detail: r.run_from_abroad }
        : firstOwner(r) ? { state: "yes", detail: `${firstOwner(r)}${r.pe_backed ? " — private-equity backed" : ""}` }
        : { state: "check", detail: "Owners not read — check the PSC register on Companies House" }) },
    { key: "band", label: "Turnover £20m–£300m or £5m+ FX",
      ...(inCoreBand(r) ? { state: "yes", detail: sizeLine(r) }
        : deskSized(r) ? { state: "yes", detail: `${sizeLine(r)} — under £20m, but FX up to ${fxSizeLine(fxSizeOf(r))} a year (estimate)` }
        : t ? { state: "no", detail: `${sizeLine(r)} — ${t > CORE_BAND[1] ? "above" : "below"} the band` }
        : { state: "check", detail: r.size_estimate ? `${r.size_estimate} (estimate)` : "No turnover filed" }) },
    { key: "abroad", label: "International activity", ...(abroad.length ? { state: "yes", detail: abroad[0] } : { state: "check", detail: "None in the records — ask" }) },
    { key: "change", label: "Business change / trigger", ...(change.length ? { state: "yes", detail: change[0] } : { state: "no", detail: "No recent change found — find one before calling" }) },
    { key: "fx", label: "Likely FX need",
      ...(fxScore(r) >= 50 ? { state: "yes", detail: `Filed FX proof ${fxScore(r)}${r.fx_forwards || r.fx_today ? `: ${r.fx_forwards || r.fx_today}` : ""}` }
        : fxScore(r) > 0 ? { state: "warn", detail: `Some FX proof (${fxScore(r)})` } : { state: "no", detail: "No FX in its filed accounts" }) },
    { key: "reason", label: "Reason to contact", ...(reason ? { state: "yes", detail: reason } : { state: "no", detail: "No specific reason yet" }) },
    { key: "crm", label: "CRM checked (ownership, duplicates, past activity)", manual: true,
      ...(crm ? { state: "yes", detail: `Ticked ${filedWhen(crm.slice(0, 10))}` } : { state: "check", detail: "Not yet — check the CRM before contact" }) },
  ];
}
// "✓ Ownership · ✓ Turnover £20m–£300m · ? International activity …" for a spreadsheet cell.
export const checklistLine = (items) => items.map((i) => `${{ yes: "✓", no: "✗", check: "?", warn: "!" }[i.state]} ${i.label.split(" (")[0]}`).join(" · ");

// Every reason this would NOT be an opportunity, from the records. Serious ones keep a company off Call today.
// Each company's signals as the page last loaded them (?view=signals), for the reasons not to progress wherever shown.
let knownSignals = {};
export const setKnownSignals = (map) => { knownSignals = map || {}; };
export const signalsOf = (n) => knownSignals[n] || [];
export function reasonsNotToProgress(r, { today = new Date(), signals = knownSignals } = {}) {
  const out = [];
  const add = (text, serious = false, kind = "") => out.push({ text, serious, ...(kind ? { kind } : {}) });
  const t = Number(r.turnover_gbp) || 0;
  const trouble = (signals[r.company_number] || []).find((s) => HOLD_OFF_KINDS.includes(s.kind));
  // kind "abroad": the one serious reason this week's niche (owned abroad, run from the UK) sets aside — todaysList's `abroad`
  if (ukNamed(r)) add("“UK” in its name — kept in the UK in name tab, out of the other lists", true, "abroad");
  else if (foreignOwned(r)) add(`Owned from abroad${ownership(r).owner ? ` (${ownership(r).owner}${ownership(r).country ? `, ${ownership(r).country}` : ""})` : ""} — kept in the Foreign-owned tab, out of the other lists`, true, "abroad");
  // the second check (30 Dec 2026, control.js abroadCheck): owned abroad, and no director in the UK, nothing saying finance
  // is decided here and no UK bank, all read — marked down everywhere (the owned-abroad blocks too: kind "runabroad")
  const away = abroadCheck(r);
  if (away.state === "abroad") add(`Marked down, run from abroad: ${away.why.slice(1).join("; ")}`, true, "runabroad");
  if (trouble) add(`${trouble.title}${trouble.at ? ` (${String(trouble.at).slice(0, 10)})` : ""} — hold off`, true);
  if (r.qualified === "Out") add(`Qualified out${r.qualify_reason ? `: ${r.qualify_reason}` : ""}`, true);
  if (t > CORE_BAND[1]) add(`Turnover ${money(t)} — above £300m (check the desk's upper limit)`, true);
  else if (t && t < CORE_BAND[0]) {
    const fxs = fxSizeOf(r);
    // Zac's day of 30 Nov 2026: none of the 20 he judged under £20m was a new prospect, estimate or not — so under £20m
    // stays on only when its own accounts show £5m+ abroad (the filed split by region); the wallet estimate alone holds it off
    if (fxBigEnough(r) && !fxs.wallet) add(`Turnover ${money(t)} — under £20m, but its accounts show ${fxSizeLine(fxs)} of sales abroad a year: check it's £5m+ of FX`);
    else if (fxBigEnough(r)) add(`Turnover ${money(t)} — under £20m; its FX could be ${fxSizeLine(fxs)} a year, but only as an estimate`, true);
    else add(`Turnover ${money(t)} — below £20m${fxs ? `, and its FX about ${fxSizeLine(fxs)} a year (estimate)` : ""}`, true);
  }
  else if (!t && r.turnover_foreign_gbp) add("Turnover filed in another currency — the £ size is an estimate at a rough rate");
  else if (!t) add(r.size_estimate ? `No turnover filed — size is an estimate (${r.size_estimate})` : "No turnover filed — size unknown");
  else if (r.turnover_basis === "group") add(`Sized by its group${r.group_parent ? ` (${r.group_parent})` : ""} — its own size is unknown`);
  if (!fxScore(r)) add("No FX in its filed accounts", true, "nofx");
  if (r.run_from_abroad) add(`${r.run_from_abroad.split(" — ")[0]} — FX may be run by the parent`);
  if (r.own_bank_client) add("Already banks with Investec — check the CRM owner before contact");
  if (/^Uses an FX provider/.test(r.fx_today || "")) add(`${r.fx_today.replace(/^Uses/, "Already uses")} — a competitive pitch`);
  if (r.turnover_check) add(`Turnover sent to check: ${r.turnover_check}`);
  if (r.fx_gain_loss_check) add(`FX figure sent to check: ${r.fx_gain_loss_check}`);
  const filed = filedIso(r);
  if (filed && (today - new Date(filed)) / 864e5 > 400) add(`Latest accounts filed ${filedLabel(r)} — look for newer ones`);
  if (Number(r.group_companies_in_list) > 1) add(`${r.group_companies_in_list} group companies on your list — one call for the group`);
  return out;
}

export const LOSS_SORTS = {
  biggest: { label: "Biggest loss", key: (r) => -r.loss },
  share: { label: "Biggest share of turnover", key: (r) => -(r.share ?? -1) },
  newest: { label: "Newest filed", key: (r) => -Number((r.filedOn || "0").replace(/-/g, "")) },
  grew: { label: "Grew most on last year", key: (r) => (r.prior === null ? 1e15 : -(r.loss + r.prior)) },
};
export const sortLosses = (rows, by = "biggest") =>
  [...rows].sort((a, b) => LOSS_SORTS[by].key(a) - LOSS_SORTS[by].key(b) || (a.onList === b.onList ? 0 : a.onList ? -1 : 1));

// --- Freshness strip (each data workflow's last outcome: scripts/status.mjs) -----------------------------------------

// How often each runs, and so how old its last good run may be before the strip shows it stale.
export const STATUS_JOBS = [
  ["finder", "Accounts list", 30],          // every evening
  ["filings", "FX filings", 80],            // Tue–Sat mornings (a weekend gap)
  ["market", "Market moves", 80],           // weekdays, twice
  ["audit", "Accuracy audit", 8 * 24],      // weekly
  ["alerts", "Alerts", 8],                  // every 3 hours
];
const ago = (hours) => (hours < 1 ? "under an hour ago" : hours < 48 ? `${Math.round(hours)}h ago` : `${Math.round(hours / 24)} days ago`);

// [{job, label, level: ok | stale | failed | unknown, text, run, note}] for the strip, oldest-news first never hidden.
export function statusLines(status, now = new Date()) {
  const jobs = (status && status.jobs) || {};
  return STATUS_JOBS.map(([job, label, maxHours]) => {
    const j = jobs[job];
    if (!j) return { job, label, level: "unknown", text: "no run recorded yet" };
    const lastOk = j.last_ok ? (now - new Date(j.last_ok)) / 36e5 : null;
    const level = j.state === "failed" ? "failed" : lastOk === null || lastOk > maxHours ? "stale" : j.state === "partial" ? "stale" : "ok";
    const text = j.state === "failed" ? `last run failed ${ago((now - new Date(j.at)) / 36e5)}${lastOk !== null ? ` · last good ${ago(lastOk)}` : ""}`
      : j.state === "partial" && j.note === "no stream key" ? "waiting for its Companies House streaming key (CH_STREAM_KEY)"
      // 13 Dec 2026: a rejected key read as "ran out of time — carries on next run" for a month; it's a fault to fix
      : j.state === "partial" && /key rejected|401/i.test(j.note || "") ? "Companies House stream key rejected — no new-FD, new-owner or charge alerts until it's replaced (CH_STREAM_KEY)"
      : j.state === "partial" ? `ran out of time ${ago((now - new Date(j.at)) / 36e5)} — carries on next run`
      : `updated ${ago(lastOk ?? 0)}`;
    const blocked = searchBlocked(j);
    if (blocked) {
      const detail = j.search_problems.map((p) => `${p.name}: ${p.why}`).join("\n");
      return { job, label, level: level === "failed" ? "failed" : "stale", text: `${text} · ${blocked}`, run: j.run || "", note: [j.note, detail].filter(Boolean).join("\n") };
    }
    return { job, label, level, text, run: j.run || "", note: j.note || "" };
  });
}

// The alarm on Today (13 Dec 2026, after the Companies House streams answered 401 for a month unnoticed): only what is
// broken — a run that failed, a key rejected, or a job with no good run for twice its usual gap. [{label, text, run}]
export function todayAlarms(status, now = new Date()) {
  const jobs = (status && status.jobs) || {};
  return statusLines(status, now).filter((l) => {
    if (l.level === "failed" || /rejected/i.test(l.text)) return true;
    const max = (STATUS_JOBS.find(([j]) => j === l.job) || [])[2];
    const ok = jobs[l.job]?.last_ok;
    return Boolean(max && ok && (now - new Date(ok)) / 36e5 > 2 * max);
  }).map((l) => ({ label: l.label, text: l.text, run: l.run }));
}

// "contact searches blocked (1,296 waiting): Search1api key rejected · Serper out of credits · Tavily allowance used"
// when the finder's last run had sized companies waiting and no search provider able to answer (confirm_contacts.py
// search_problems): the strip turns amber instead of reading "ok".
// A month's figures from before this month are a run that no longer happens (13 Dec 2026: the contact searches were
// switched off in November and the page still read "contact searches blocked, 1,663 waiting" from their last file) —
// stale, so left out rather than shown as a live problem.
const staleSearch = (job, now = new Date()) => Boolean(job?.search_month) && job.search_month < now.toISOString().slice(0, 7);
export function searchBlocked(job, now = new Date()) {
  if (staleSearch(job, now)) return "";
  const problems = Array.isArray(job?.search_problems) ? job.search_problems : [];
  if (!problems.length) return "";
  const reason = (why = "") => (/\b40[13]\b|unauthori[sz]ed|invalid/i.test(why) ? "key rejected"
    : /\b402\b|credit/i.test(why) ? "out of credits" : /allowance/i.test(why) ? "month's allowance used" : "failing");
  const name = (n = "") => `${n[0].toUpperCase()}${n.slice(1)}`;
  const waiting = Number(job.search_waiting) || 0;
  return `contact searches blocked${waiting ? ` (${waiting.toLocaleString()} waiting)` : ""}: ${problems.map((p) => `${name(p.name)} ${reason(p.why)}`).join(" · ")}`;
}

// "Searches left this month: Tavily 812 of 1,000 · Serper 1,240 of 2,500" from the finder's last run.
export function searchAllowance(status, now = new Date()) {
  if (staleSearch(status?.jobs?.finder, now)) return "";
  const s = status?.jobs?.finder?.search;
  if (!Array.isArray(s) || !s.length) return "";
  return s.map((p) => `${p.name[0].toUpperCase()}${p.name.slice(1)} ${p.cap ? `${Math.max(0, p.cap - p.used).toLocaleString()} of ${p.cap.toLocaleString()}` : `${p.used.toLocaleString()} used (no cap)`}`).join(" · ");
}

// --- Finance charts (the company page) and the sheet view --------------------------------------------------------

// "£56m" / "£3.3m" / "£850k" / "£1.2bn" / "56,000,000" -> pounds; NaN when not a figure.
export function parseMoney(text = "") {
  const m = /(-)?£?\s*([\d,]+(?:\.\d+)?)\s*(bn|m|k)?\b/i.exec(String(text));
  if (!m) return NaN;
  const n = Number(m[2].replace(/,/g, "")) * ({ bn: 1e9, m: 1e6, k: 1e3 }[(m[3] || "").toLowerCase()] || 1);
  return m[1] ? -n : n;
}

// "UK £56m · Europe £3.3m · Rest of the world £1.2m" -> [{region, value}], biggest first.
export function regionBars(r) {
  return String(r.turnover_regions || "").split(/\s*·\s*/).map((part) => {
    const m = /^(.*?)\s+(-?£[\d.,]+\s*(?:bn|m|k)?)$/i.exec(part.trim());
    return m ? { region: m[1], value: parseMoney(m[2]) } : null;
  }).filter((x) => x && Number.isFinite(x.value) && x.value > 0).sort((a, b) => b.value - a.value);
}

// Turnover this year and last (from the growth figure when last year's isn't kept), pounds.
export function turnoverYears(r) {
  const now = Number(r.turnover_gbp) || 0;
  const growth = parseFloat(String(r.turnover_growth || "").replace("+", ""));
  const prior = Number(r.turnover_prior_gbp) || (now && Number.isFinite(growth) && growth > -100 ? now / (1 + growth / 100) : 0);
  return { now, prior, growth: Number.isFinite(growth) ? growth : null };
}

// Where a turnover sits on a log scale from £1m to £1bn (0–1), for the size bar with the £20m–£300m band shaded.
export const SIZE_SCALE = [1e6, 1e9];
export const sizePosition = (gbp) => (gbp > 0 ? Math.min(1, Math.max(0, Math.log10(gbp / SIZE_SCALE[0]) / Math.log10(SIZE_SCALE[1] / SIZE_SCALE[0]))) : null);

// The sheet view's columns: [key, header, value(r), sort key(r), number?]
// --- Industry (Zac, 15 Nov 2026: "a type of company section, ie what industry") ------------------------------------
// From the company's own sector codes (SIC 2007, first code): the register's division, wholesale split by what it sells.
export const INDUSTRY_OTHER = "Other / not known";
const WHOLESALE = { 461: "Trade agents & brokers", 462: "Wholesale: agricultural goods & live animals",
  463: "Wholesale: food, drink & tobacco", 464: "Wholesale: household & consumer goods", 465: "Wholesale: IT & electronics",
  466: "Wholesale: machinery & equipment", 467: "Wholesale: fuel, metals, chemicals & materials", 469: "Wholesale: general" };
const DIVISIONS = [
  [1, 3, "Farming, forestry & fishing"], [5, 9, "Mining & quarrying"], [10, 12, "Manufacturing: food, drink & tobacco"],
  [13, 15, "Manufacturing: textiles & clothing"], [16, 18, "Manufacturing: wood, paper & print"],
  [19, 22, "Manufacturing: chemicals, pharma & plastics"], [23, 25, "Manufacturing: metals & minerals"],
  [26, 27, "Manufacturing: electronics & electrical"], [28, 28, "Manufacturing: machinery"],
  [29, 30, "Manufacturing: vehicles & transport equipment"], [31, 33, "Manufacturing: furniture & other"],
  [35, 39, "Energy, water & waste"], [41, 43, "Construction"], [45, 45, "Motor trade"], [46, 46, "Wholesale"],
  [47, 47, "Retail"], [49, 53, "Transport, logistics & freight"], [55, 56, "Hotels & food service"],
  [58, 63, "Media, telecoms & IT"], [64, 66, "Finance & insurance"], [68, 68, "Property"],
  [69, 75, "Professional services"], [77, 82, "Business support & rental"], [84, 88, "Public sector, education & health"],
  [90, 99, "Leisure & other services"],
];
export const sicCodes = (r) => String(Array.isArray(r.sic) ? r.sic.join(" ") : r.sic || r.sic_codes || "").match(/\d{4,5}/g) || [];
// A holding company's own codes (head office, holding company, financial services, dormant) say nothing about what it
// trades; its trading subsidiaries' do (the daily ownership pass reads down the register: group_of[number].activity =
// {sic, subs, names, niche} — tools/psc_deals.py, sourcer/owners.group_activity). That group's activity, or null.
const nonTradingCode = (c) => { const n = String(c).padStart(5, "0"); return Boolean(HIDING_SIC[n]) || ["64", "66"].includes(n.slice(0, 2)) || n.startsWith("701"); };
export function groupActivity(r) {
  const a = groupOf(r)?.activity;
  if (!a?.sic?.length) return null;
  const own = sicCodes(r);
  return !own.length || own.every(nonTradingCode) ? a : null;
}
export const activityLine = (a) => (a ? `its ${a.subs} trading subsidiar${a.subs === 1 ? "y" : "ies"}${a.names?.length ? ` (${a.names.slice(0, 2).join(", ")}${a.subs > 2 ? " …" : ""})` : ""}` : "");
// Codes that say little about what a company does — head office, holding company, dormant / non-trading, the "other …"
// catch-alls, an agent for a variety of goods, non-specialised wholesale, management consultancy, property letting: a
// company's other codes come first when it has any (Zac, 24 Nov 2026: the industry was "wrong" when the first code filed
// was one of these). bestSicCodes: the codes, the telling ones first, in their filed order.
const GENERIC_SIC = new Set([...Object.keys(HIDING_SIC), "46190", "46900", "70229", "74990", "82110", "82990", "96090", "98000"]);
const isGenericSic = (c) => GENERIC_SIC.has(String(c).padStart(5, "0"));
export const bestSicCodes = (codes = []) => [...codes.filter((c) => !isGenericSic(c)), ...codes.filter(isGenericSic)];
export const tellingSicCodes = (codes = []) => { const t = codes.filter((c) => !isGenericSic(c)); return t.length ? t : codes.slice(0, 1); };
export function industryOf(r) {
  const code = bestSicCodes(groupActivity(r)?.sic || sicCodes(r))[0];
  if (!code) return INDUSTRY_OTHER;
  const n = code.padStart(5, "0");
  const div = Number(n.slice(0, 2));
  if (div === 46) return WHOLESALE[Number(n.slice(0, 3))] || "Wholesale: general";
  return DIVISIONS.find(([a, b]) => div >= a && div <= b)?.[2] || INDUSTRY_OTHER;
}
export const INDUSTRIES = [...new Set([...DIVISIONS.flatMap(([, , l]) => (l === "Wholesale" ? Object.values(WHOLESALE) : [l])), INDUSTRY_OTHER])];

export const SHEET_COLUMNS = [
  ["company", "Company", (r) => r.company_name, (r) => r.company_name || ""],
  ["industry", "Industry", (r) => industryOf(r), (r) => industryOf(r)],
  ["lead", "Score", (r) => (r.lead_score !== undefined ? String(score100(r.lead_score)) : ""), (r) => -(r.lead_score || 0), true],
  ["fit", "Fit", (r) => (r.lead_fit !== undefined ? String(r.lead_fit) : ""), (r) => -(r.lead_fit || 0), true],
  ["owner", "Owner", (r) => { const o = ownership(r); return o.status === "unknown" ? "?" : `${OWNERSHIP_LABEL[o.status]}${o.status === "foreign" ? ` (${o.country})` : ""}`; },
   (r) => ({ uk: 0, unknown: 1, foreign: 2 }[ownership(r).status]), false],
  ["seat", "Decided", (r) => SEAT_LABEL[financeSeat(r).lean], (r) => ({ abroad: 3, unclear: 2, uk: 1, "uk-owned": 0 }[financeSeat(r).lean]), false],
  ["timing", "Now", (r) => (r.lead_timing !== undefined ? String(r.lead_timing) : ""), (r) => -(r.lead_timing || 0), true],
  ["turnover", "Turnover", (r) => (r.turnover_gbp ? money(r.turnover_gbp) : r.turnover_foreign_gbp ? `≈${money(r.turnover_foreign_gbp)}` : ""),
   (r) => -(Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0), true],
  ["growth", "Growth", (r) => r.turnover_growth || "", (r) => -(parseFloat(r.turnover_growth) || -1e9), true],
  ["fxscore", "FX proof", (r) => (fxScore(r) ? String(fxScore(r)) : ""), (r) => -fxScore(r), true],
  ["fxloss", "FX gain/loss", (r) => (r.fx_gain_loss_gbp ? `${Number(r.fx_gain_loss_gbp) < 0 ? "−" : "+"}${money(Math.abs(Number(r.fx_gain_loss_gbp)))}` : ""),
   (r) => Number(r.fx_gain_loss_gbp) || 0, true],
  ["currencies", "Currencies", (r) => r.currencies_in_accounts || r.main_currency || "", (r) => r.currencies_in_accounts || r.main_currency || "~"],
  ["fx", "How they do FX", (r) => r.fx_forwards || r.fx_today || "", (r) => (r.fx_forwards ? 0 : r.fx_today ? 1 : 2)],
  ["contact", "Finance contact", (r) => (presentedContact(r) ? `${r.finance_contact}${r.finance_contact_role ? `, ${r.finance_contact_role}` : ""}` : askFor(r)),
   (r) => CONTACT_GROUPS.indexOf(contactGroup(r))],
  ["grade", "Grade", (r) => (presentedContact(r) ? r.finance_contact_confidence || "" : ""), (r) => CONTACT_GROUPS.indexOf(contactGroup(r))],
  ["bank", "Bank", (r) => (r.incumbent_bank || r.main_bank || "").split(":")[0], (r) => (r.incumbent_bank || r.main_bank || "~").toLowerCase()],
  ["trigger", "Trigger", (r) => parts(r.triggers)[0] || r.recent_fx_loss || "", (r) => (r.triggers || r.recent_fx_loss ? 0 : 1)],
];

// The Simplified dash (Zac, 20 Nov 2026: "company name, CH number, type of company, P&L sheet style — change nothing in
// how it works, just how it looks"): the same leads as the Accounts list laid out like a profit and loss sheet. Each
// column: [key, header, display, sort key, numeric, export value]. Gross profit is turnover less cost of sales, and
// shown only when both were filed.
const num = (v) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const grossProfit = (r) => { const t = num(r.turnover_gbp), c = num(r.cost_of_sales_gbp); return t !== null && c !== null && c > 0 ? t - c : null; };
const signed = (v) => (v === null ? "" : `${v < 0 ? "−" : "+"}${money(Math.abs(v))}`);
const figure = (key, header, get, fmt = money) => [key, header, (r) => { const v = get(r); return v === null ? "" : fmt(v); },
  (r) => { const v = get(r); return v === null ? 1e18 : -v; }, true, (r) => get(r) ?? ""];
export const SIMPLE_COLUMNS = [
  ["company", "Company", (r) => r.company_name, (r) => r.company_name || "", false, (r) => r.company_name || ""],
  ["number", "CH number", (r) => r.company_number || "", (r) => r.company_number || "", false, (r) => r.company_number || ""],
  ["industry", "Type of company", (r) => industryOf(r), (r) => industryOf(r), false, (r) => industryOf(r)],
  figure("turnover", "Turnover", (r) => num(r.turnover_gbp) ?? num(r.turnover_foreign_gbp)),
  figure("prior", "Prior year", (r) => turnoverYears(r).prior || null),
  ["growth", "Growth", (r) => r.turnover_growth || "", (r) => -(parseFloat(r.turnover_growth) || -1e9), true, (r) => r.turnover_growth || ""],
  figure("cos", "Cost of sales", (r) => num(r.cost_of_sales_gbp)),
  figure("gp", "Gross profit", grossProfit),
  ["margin", "Gross margin", (r) => { const g = grossProfit(r); return g === null ? "" : `${Math.round((g / Number(r.turnover_gbp)) * 100)}%`; },
   (r) => { const g = grossProfit(r); return g === null ? 1e9 : -(g / Number(r.turnover_gbp)); }, true,
   (r) => { const g = grossProfit(r); return g === null ? "" : `${Math.round((g / Number(r.turnover_gbp)) * 100)}%`; }],
  figure("fx", "FX gain/loss", (r) => num(r.fx_gain_loss_gbp), signed),
  figure("cash", "Cash", (r) => num(r.cash_gbp)),
  figure("debt", "Bank borrowing", (r) => num(r.bank_borrowings_gbp)),
  figure("assets", "Net assets", (r) => num(r.net_assets_gbp)),
  figure("staff", "Staff", (r) => num(r.employees), (v) => v.toLocaleString("en-GB")),
  figure("score", "Score", (r) => num(score100(r.lead_score)), String),
];

// --- Lead score: which companies rank first (Zac's steer, 10 Nov 2026) ------------------------------------------------
// Points, each with its reason, so the order explains itself and the weights can be recalibrated against what Sales
// takes: an FX loss (bigger and more recent, more), proof of FX in the filings, a measured good niche, a new finance
// director, other changes (owner, charges, hiring for treasury, expanding abroad), subsidiaries abroad, accounts just
// filed, new on the list, in the £20m–£300m band, nobody hedging named (probably on the bank's rate). Owned abroad
// with FX probably run by the parent: fewer. `niches`: {niche name: {tier}} (tools/niche_hits.py, nicheTiers);
// `signals`: {company number: [{kind, at, title}]} (the Alerts job).
export const LEAD_POINTS = {
  // strongFx 20 until 1 Dec 2026: on Zac's day of 30 Nov the leads with strong FX proof in their filings were new prospects
  // less often (10% v 14%) — the obvious FX is what other bankers find first — so it no longer outweighs the rest
  strongFx: 12, someFx: 8, band: 10,
  loss: 20, bigLoss: 30, lossMin: 50000, bigLossMin: 250000, recentLoss: 10, recentDays: 183,
  justFiled: 10, justFiledDays: 90, newOnList: 5,
  nicheByTier: [0, 3, 8, 15],
  newFd: 20, newFdDays: 120, trigger: 10, abroadNews: 8, hiring: 5, signalDays: 120,
  // The strategic review of 29 Nov 2026 ("which UK entities really run the money"): its own accounts say it is a
  // region's headquarters / hub (spare parts, distribution, shared services) — far more currency than its UK sales
  // suggest — or that it runs treasury, cash pooling or intercompany settlements for the group (lead-sourcer
  // sourcer/hub.py); and a job advert giving a UK role treasury duties (executing FX, hedging, currency accounts).
  regionalHub: 10, runsTreasury: 12, treasuryHire: 12,
  // holds an LEI (the Global LEI register, 29 Nov 2026): a company needs one to trade FX forwards or other derivatives
  lei: 5,
  subsidiaries: 10, open: 5, ownedAbroad: -10, runAbroad: -20, decidesHere: 5,
  // Zac, 13 Nov 2026: "if a company is NAME then UK, score it lower — it's obviously got an overseas owner"
  ukArmName: -10,
  // … but a foreign group's UK arm that carries its own FX (control.js ukArmFit) is the opposite (Zac, 12 Dec 2026, after
  // a meeting with one keen to proceed: nobody else approaches them). His marks agreed: a "UK" name on 49% of the good
  // leads owned abroad, 29% of the already-open ones. No "UK"-name penalty for these, and this instead:
  ukArm: 15,
  // The feedback loop (Zac's origination ideas, 21 Nov 2026: "use previously identified successful prospects to teach
  // the scanner"): his own marks (markClass) — Good lead / Research harder / Added to mine / a list count as new
  // prospects; Open lead, Not a fit and Owned abroad as not; Skip (no FD found) not at all — give each niche and source
  // a new-prospect rate (`reviewLearnings`); with reviewMin+ judged, one at reviewLift × his usual rate lifts its leads,
  // one at reviewSink × or under lowers them (23 Nov 2026: Open means already open, so it stopped counting as good).
  // Nothing from the CRM: only his clicks on this page.
  // Overseas operations (Zac's origination ideas, 21 Nov 2026: "UK software companies paying developers in Poland,
  // call centres in South Africa, outsourcing to the Philippines or Eastern Europe"): teams in an offshore hub mean
  // payroll and supplier payments abroad every month — FX found through what a company does, not its sector code.
  overseasOps: 8,
  hidden: 10,          // hidden from the usual database filters (hiddenFromFilters): fewer people calling them (8 until
                       // 22 Nov 2026: 38% of the leads Zac took had a sector code that hides them, v 23% of the top 300)
  quietNiche: 6,       // an emerging niche or a customs-goods trader niche: few bankers search them (his picks 20% v 7%)
  likeWin: 20,         // … one that became an opportunity (13 Dec 2026): the strongest of all
  likeMeeting: 14,     // … one he booked a meeting with (12 Dec 2026): what actually turned into a meeting counts most
  likeGood: 8,         // shares most of a good lead's profile (likeGoodLeads): industry / niche, size, FX proof, structure
  likeModel: 6,        // … or its business model in another industry (modelProfile: sales abroad, customs, subsidiaries,
                       // a UK hub / treasury role, where finance sits, FX handling) — 29 Nov 2026
  reviewGood: 8, reviewPoor: -8, reviewMin: 5, reviewLift: 1.5, reviewSink: 0.5,
  // Deals (Zac, 12 Nov 2026: "filed recently with an FX loss and a new FD, or purchasing subsidiaries … just funded or
  // just bought by PE"): buying companies 15, bought by private equity 15, just funded 10, a new overseas owner or an
  // employee ownership trust 10, and the hit-list combo — a recent FX loss with a new FD / a purchase / a PE deal — 15.
  buying: 15, peBought: 15, funded: 10, newOwner: 10, combo: 15, fdInAccountsDays: 365,
  // Zac, 15 Nov 2026 ("improve the FD, PE-backed and private equity companies"): private-equity backed at all — a PE
  // owner anywhere up the chain, a PE house or fund named in the accounts, buyout-style debt — 10 (a fresh PE deal's
  // 15 instead when there is one); a finance director / CFO advertised counts as a new FD (20).
  peBacked: 10,
  // Moments (Zac, 14 Nov 2026: "a company that just got funded, a new FD, large FX losses — let's think of more"). Each
  // fades with age: full points for fullDays, down to half by halfDays, half until momentDays, then nothing.
  fundingRound: 15, sharesAllotted: 8, articles: 5, bankSwitch: 15, auditorChanged: 8, yearEndChanged: 8,
  directorAbroad: 5, newTrader: 20, newFlow: 15, tradeUp: 10, fullDays: 30, halfDays: 90, momentDays: 120,
  // from the company's own accounts: overseas share up 5+ points on last year, a gain turned into a £25k+ loss,
  // forward contracts maturing within a year (renewal coming)
  overseasRising: 10, overseasRiseMin: 5, fxSwing: 10, fxSwingMin: 25000, forwardsMaturing: 5,
  // its main currency (from its own documents) moved 3%+ in a week or 5%+ in a month against the pound (ECB rates)
  currencyMoved: 10, moveWeek: 3, moveMonth: 5,
  // an insolvency filing or case, or a winding-up petition: hold off
  insolvency: -60,
  // Zac, 29 Nov 2026: "if you see that a company says naturally hedged in the accounts, just minus it like 99 points,
  // because obviously they're naturally hedged" — its own accounts say its currency income and costs offset
  // (sourcer/incumbent.py fx_today "Natural hedge"; only when no forwards or options are named)
  naturalHedge: -99,
  // From Zac's first review (16 Nov 2026 — his best lead so far ranked 77th: growing 54%, a USD loss, no
  // hedging named, a new equipment-finance lender): growth 20%+ 10 (40%+ 15), an FX loss with no hedging named 10, and
  // a new charge — new borrowing or a new lender — 15 rather than a plain change's 10.
  // growth 10 / fastGrowth 15 until 1 Dec 2026: on Zac's day of 30 Nov growing 20%+ was the strongest sign of a new
  // prospect (19% v 10%)
  growth: 15, fastGrowth: 20, growthMin: 20, fastGrowthMin: 40, lossNoHedge: 10, newLender: 15,
  // the same day: types of company the bank already works, or too small for their turnover — food makers 0 of 16, food
  // wholesalers 0 of 11 (10 open), retail 1 of 20 (16 open); UK recruitment agencies (SIC 78) with nothing abroad were
  // marked Not enough FX (turnover is mostly UK wages). Clothing importers (1 of 16) are lowered by the feedback loop.
  crowded: -10, ukRecruitment: -15,
};
export const overseasHire = (s = {}) => /^Hiring for work abroad/.test(s.title || "")
  || /\bnames [A-Z]{3}\b|“/.test(s.detail || "")
  || /\b(?:import\w*|export\w*|customs|international|overseas|offshore|foreign|freight forward\w*|multilingual|bilingual|treasury|FX|currency)\b|[- ]speaking\b/i.test(String(s.title || "").replace(/^Hiring:\s*/, ""));
const CROWDED_INDUSTRIES = new Set(["Manufacturing: food, drink & tobacco", "Wholesale: food, drink & tobacco", "Retail"]);
// a UK recruitment / staffing agency (SIC 78) with no sign of business abroad: no overseas sales, subsidiaries or regions
export const ukRecruiter = (r = {}) => sicCodes(r).some((c) => c.padStart(5, "0").startsWith("78"))
  && !/international recruitment/i.test(r.fx_niche || "") && !r.subsidiaries_abroad && !(parseFloat(String(r.overseas_turnover_share || "")) > 0)
  && !String(r.turnover_regions || "").split(/[;|,]/).some((x) => x.trim() && !/\b(?:UK|United Kingdom|England|Scotland|Wales|Northern Ireland|Great Britain)\b/i.test(x));
// Fit and Timing (Zac, 15 Nov 2026: "do the fit and timing split"): each lead's reasons count in Fit (the right
// company — FX proof and pain, size, niche, ownership; 0–100) or Timing (why call now — moments, deals, a new FD, a
// recent filing; 0–100). The ranking (lead_score): a lead with Fit FIT.min+ scores base + fitWeight × Fit + timingWeight
// × Timing (32–100), so among good fits the timely ones come first; one under it scores Fit ÷ 2 (under 15), below them all.
// Second recalibration (Zac's review of 22 Nov 2026): of the top 300 by lead score he took 9 — the rest were already
// known to the bank. The 21 he took had a lower Now (median 20 v 30: a freshly filed FX loss draws every bank) at the
// same Fit, so Timing weighs 0.3, not 0.5 (simulated on the day's ranking: his picks' median rank 383 → 275).
// The same review: his picks and the leads already known to the bank were both at Fit ~91–100, where the cap made them
// equal — so the signs of a lead few bankers see (hidden from the usual filters, a quiet niche, like a good lead of his,
// his checks' lean) count over the cap in the ranking, up to quietMax (lead_fit as shown stays 0–100).
export const FIT = { min: 30, base: 20, fitWeight: 0.3, timingWeight: 0.3, quietMax: 30 };
// The signal kinds that are moments (above), each with its points key; the strongest of a group counts once.
export const MOMENT_KINDS = {
  funding_round: "fundingRound", shares_allotted: "sharesAllotted", articles_changed: "articles", bank_switch: "bankSwitch",
  auditor_changed: "auditorChanged", year_end_changed: "yearEndChanged", director_abroad: "directorAbroad",
  new_trader: "newTrader", new_import: "newFlow", new_export: "newFlow", trade_up: "tradeUp",
};
const MOMENT_GROUPS = [["funding_round", "shares_allotted", "articles_changed"], ["new_trader", "new_import", "new_export", "trade_up"]];
export const HOLD_OFF_KINDS = ["insolvency", "petition"];
// 1 → 0.5 → 0 as a moment ages (rules.fullDays / halfDays / momentDays).
export function fade(at, today = new Date(), rules = LEAD_POINTS) {
  const t = Date.parse(String(at || "").slice(0, 10));
  if (!Number.isFinite(t)) return 0;
  const age = (today.getTime() - t) / 864e5;
  if (age <= rules.fullDays) return 1;
  if (age <= rules.halfDays) return 1 - (0.5 * (age - rules.fullDays)) / (rules.halfDays - rules.fullDays);
  return age <= rules.momentDays ? 0.5 : 0;
}
const pct = (v) => (v === undefined || v === null || v === "" ? null : parseFloat(String(v)));
// "USD" from a row's main currency when it comes from the company's own documents (not the niche's default).
export function ownCurrency(r) {
  if (/niche default/i.test(r.currency_source || "")) return "";
  const code = String(r.main_currency || r.currency || "").match(/\b[A-Z]{3}\b/)?.[0] || "";
  return code === "GBP" ? "" : code;
}
// {code: {"1w", "1m", as_of}} from the market moves document (/api/market).
export const movesByCurrency = (market) => Object.fromEntries((market?.currencies || []).map((c) => [c.code, { ...c.changes, as_of: market.as_of }]));
export const FORWARDS_DUE = /within\s+(?:one|1|twelve|12)\s+(?:year|months)|(?:less than|under)\s+(?:one|1)\s+year|matur\w*\s+(?:with)?in\s+(?:the\s+)?(?:next\s+)?(?:12|twelve)\s+months|(?:matur|expir|settl)\w*[^.;]{0,40}\bwithin\s+(?:one|a|1)\s+year/i;
// The accounts' own changes: overseas share rising, an FX gain turned to a loss, forwards maturing within a year.
export function accountsMoments(r, rules = LEAD_POINTS) {
  const out = [];
  const now = pct(r.overseas_turnover_share), before = pct(r.overseas_turnover_share_prior);
  if (now !== null && before !== null && now - before >= rules.overseasRiseMin) {
    out.push([rules.overseasRising, `Overseas sales up: ${Math.round(now)}% of turnover v ${Math.round(before)}% last year`]);
  }
  const fx = Number(r.fx_gain_loss_gbp), prior = r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "" ? NaN : Number(r.fx_gain_loss_prior_gbp);
  if (Number.isFinite(fx) && Number.isFinite(prior) && prior > 0 && -fx >= rules.fxSwingMin) {
    out.push([rules.fxSwing, `FX swung from a ${money(prior)} gain to a ${money(-fx)} loss`]);
  }
  const fwd = `${r.fx_forwards_evidence || ""} ${r.fx_forwards || ""}`;
  if (r.fx_forwards && (r.fx_forwards_due === "yes" || FORWARDS_DUE.test(fwd))) out.push([rules.forwardsMaturing, "Forward contracts maturing within a year — renewal coming"]);
  return out;
}
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
// "Finance director appointed 2 June 2026" -> "2026-06-02" ("" when it can't be read).
export function appointedIso(text = "") {
  const m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*\s+(20\d\d)/.exec(text) || null;
  if (m && MONTHS[m[2].toLowerCase()] !== undefined) {
    return new Date(Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1])).toISOString().slice(0, 10);
  }
  const d = /(\d{1,2})\/(\d{1,2})\/(20\d\d)/.exec(text);
  return d ? new Date(Date.UTC(+d[3], +d[2] - 1, +d[1])).toISOString().slice(0, 10) : "";
}
// "ACME UK LIMITED", "ACME (UK) LTD", "ACME U.K. LIMITED", "ACME (GB) LIMITED": usually a foreign group's UK arm.
const UK_ARM = /\s\(?(?:U\.?K\.?|G\.?B\.?|GREAT BRITAIN|UNITED KINGDOM)\)?\s+(?:LIMITED|LTD\.?|PLC|LLP)\s*$/i;
// Owned by people (a family business that put UK in its name) — the register shows no foreign parent behind it.
const peopleOwned = (r) => /^Owned by \d+ individuals?$/.test(r.owner || "") ||
  (Boolean(r.owners) && String(r.owners).split(";").every((o) => /\(individual/i.test(o)));
// "UK" (or U.K. / (UK)) as a word anywhere in the registered name (Zac, 15 Nov 2026: "move every company that has UK in
// the name to its own section, remove it from the others") — not UKAY or PUK.
export const UK_NAME = /(?:^|[^A-Z0-9])\(?U\.?K\.?\)?(?=[^A-Z0-9]|$)/i;
export const ukNamed = (r) => UK_NAME.test(String(r?.company_name || ""));
export const ukArmName = (r) => UK_ARM.test(String(r.company_name || "").trim()) && !peopleOwned(r);
const NEW_FD = /\bnew (?:finance director|FD|CFO|chief financial officer)|\b(?:finance director|CFO|chief financial officer)\b[^.;]*\b(?:appointed|joined)/i;

// {niche name: {tier, hit_rate, open_share}} from the measured niches; tiers as the finder's (sourcer/niches.py TIERS).
export function nicheTiers(stats = {}) {
  const tierOf = (s) => (s.verdict === "few" ? 1 : s.score >= 8 ? 3 : s.score >= 4 ? 2 : s.score >= 1.5 ? 1 : 0);
  return Object.fromEntries(Object.values(stats).filter((s) => s?.name).map((s) => [s.name, { ...s, tier: tierOf(s) }]));
}

export function leadScore(r, { today = new Date(), niches = {}, signals = {}, moves = {}, madeAt = "", reviews = null, likes = null, rules = LEAD_POINTS } = {}) {
  const out = [];
  let cat = "fit";   // which half each reason counts in: "fit" (the right company), "timing" (why now), "stop"
  const add = (points, why) => { if (points) out.push([why, points, cat]); };
  // the signs of a lead few bankers have seen (FIT.quietMax): counted in Fit, and over its 100 cap in the ranking
  let quiet = 0;
  const addQuiet = (points, why) => { if (points) { add(points, why); quiet += points; } };
  const day = (n) => new Date(today.getTime() - n * 864e5).toISOString().slice(0, 10);
  const fx = fxScore(r);
  add(fx >= 50 ? rules.strongFx : fx > 0 ? rules.someFx : 0, fx >= 50 ? `Strong FX proof in its filings (${fx})` : `Some FX proof (${fx})`);
  const loss = -Number(r.fx_gain_loss_gbp) || 0;
  const filedOn = filedIso(r);
  if (loss >= rules.lossMin) {
    add(loss >= rules.bigLossMin ? rules.bigLoss : rules.loss, `FX loss of ${money(loss)}`);
    cat = "timing";
    if (filedOn && filedOn >= day(rules.recentDays)) add(rules.recentLoss, `… in accounts filed ${filedLabel(r)}`);
    cat = "fit";
  }
  cat = "timing";
  if (filedOn && filedOn >= day(rules.justFiledDays) && !(loss >= rules.lossMin)) add(rules.justFiled, `Accounts just filed (${filedLabel(r)})`);
  if (madeAt && r.first_seen === madeAt) add(rules.newOnList, "New on the list");
  cat = "fit";
  const niche = niches[r.fx_niche];
  if (niche) add(rules.nicheByTier[niche.tier] || 0, `Niche: ${r.fx_niche} (${niche.hit_rate}% of its companies prove FX)`);
  const lean = reviews?.lean?.niche?.[r.fx_niche] || reviews?.lean?.source?.[leadSource(r)];
  if (lean) addQuiet(lean.points, `Your checks: ${lean.share}% of ${lean.key} leads were new prospects (${lean.reviewed} judged; your usual ${lean.usual ?? "–"}%)`);
  const like = likes?.[r.company_number];
  if (like?.opportunity) addQuiet(rules.likeWin ?? 20, `Like ${like.like_name}, which became an opportunity (${like.same.slice(0, 4).join(", ")})`);
  else if (like?.meeting) addQuiet(rules.likeMeeting ?? 14, `Like ${like.like_name}, which became a meeting (${like.same.slice(0, 4).join(", ")})`);
  else if (like && like.by === "model") addQuiet(rules.likeModel, `Same business model as your good lead ${like.like_name} (${like.same.slice(0, 4).join(", ")})`);
  else if (like) addQuiet(rules.likeGood, `Like your good lead ${like.like_name} (${like.same.slice(0, 4).join(", ")})`);
  const recent = (signals[r.company_number] || []).filter((s) => String(s.at || "").slice(0, 10) >= day(rules.signalDays));
  const fdSignal = recent.find((s) => /^(new|news)_fd$|^hiring_fd$/.test(s.kind));
  const triggers = parts(r.triggers);
  const fdTrigger = [...triggers, r.fact_1, r.fact_2].find((t) => t && NEW_FD.test(t));
  const fdFiled = r.new_fd_in_accounts && appointedIso(r.new_fd_in_accounts) >= day(rules.fdInAccountsDays) ? r.new_fd_in_accounts : "";
  const newFd = Boolean(fdSignal || fdTrigger || fdFiled);
  const fdWhy = !newFd ? "" : fdSignal ? (fdSignal.kind === "hiring_fd" ? `Hiring a finance director (${fdSignal.title.replace(/^Hiring a finance director: /, "")}, ${String(fdSignal.at).slice(0, 10)})`
    : `New finance director (${fdSignal.title})`) : fdTrigger ? `New finance director: ${fdTrigger}` : `New finance director: ${fdFiled} (accounts)`;
  cat = "timing";
  if (newFd) add(rules.newFd, fdWhy);
  // Deals: buying companies (its accounts, or the ownership register), bought by PE, just funded, a new owner
  const bought = recent.find((s) => s.kind === "acquired");
  const buying = Boolean(r.acquisitions || bought);
  if (buying) add(rules.buying, `Buying companies: ${r.acquisitions || bought.title}`);
  const pe = recent.find((s) => /^(pe_buyout|news_pe|new_owner_pe|pe_debt)$/.test(s.kind));
  if (pe) add(rules.peBought, `Private-equity deal: ${pe.title}`);
  const backedBy = !pe && peBackedOf(r);
  cat = "fit";
  if (backedBy) add(rules.peBacked, `PE-backed: ${backedBy.name} — buyout lenders usually require a hedging policy`);
  cat = "timing";
  const funded = recent.find((s) => s.kind === "news_funding");
  if (funded) add(rules.funded, `Just raised funding: ${funded.title}`);
  const owner = !pe && recent.find((s) => /^(overseas_buyer|eot)$/.test(s.kind));
  if (owner) add(rules.newOwner, `New owner: ${owner.title}`);
  // Moments, each fading with age; one per group (a funding round beats its parts, a new trader beats trade growing)
  const all = signals[r.company_number] || [];
  const moments = [];
  const seen = new Set();
  for (const s of all) {
    const key = MOMENT_KINDS[s.kind];
    if (!key) continue;
    const group = MOMENT_GROUPS.find((g) => g.includes(s.kind));
    const points = Math.round((rules[key] || 0) * fade(s.at, today, rules));
    if (!points) continue;
    moments.push({ s, points, group: group ? group.join() : s.kind });
  }
  moments.sort((a, b) => b.points - a.points);
  for (const m of moments) {
    if (seen.has(m.group)) continue;
    seen.add(m.group);
    add(m.points, `${m.s.title}${m.s.detail ? `: ${m.s.detail}` : ""}${fade(m.s.at, today, rules) < 1 ? ` (${String(m.s.at).slice(0, 10)})` : ""}`);
  }
  const switched = moments.some((m) => m.s.kind === "bank_switch");
  for (const [points, why] of accountsMoments(r, rules)) add(points, why);
  const ccy = ownCurrency(r);
  const move = ccy && moves[ccy];
  if (move) {
    const week = Number(move["1w"]), month = Number(move["1m"]);
    const big = Math.abs(week) >= rules.moveWeek ? ["a week", week] : Math.abs(month) >= rules.moveMonth ? ["a month", month] : null;
    if (big) add(rules.currencyMoved, `Its currency moved: the pound ${big[1] > 0 ? "up" : "down"} ${Math.abs(big[1]).toFixed(1)}% against ${ccy} in ${big[0]}`);
  }
  const holdOff = all.find((s) => HOLD_OFF_KINDS.includes(s.kind));
  cat = "stop";
  if (holdOff) add(rules.insolvency, `${holdOff.title} — hold off`);
  if (naturallyHedged(r)) add(rules.naturalHedge, "Naturally hedged, its accounts say — little need for an FX desk");
  cat = "timing";
  const other = triggers.find((t) => !NEW_FD.test(t)) ||
    recent.find((s) => /^(new_owner|new_charge|charge_paid|fx_charge)$/.test(s.kind) && !(switched && /charge/.test(s.kind)))?.title;
  const lender = other && /new charge|new borrowing|new lender|new bank/i.test(other);
  // a new owner registered abroad (the finder's "new owner NAME (YYYY-MM)", 24 months): its banking and treasury are
  // being reshaped by a group that doesn't know the UK banks yet (29 Nov 2026, a good lead's new Japanese owner)
  const abroadOwner = foreignOwner(r);
  const newAbroad = other && /^new owner /i.test(other) && abroadOwner && other.toUpperCase().includes(abroadOwner.name.toUpperCase().slice(0, 12));
  add(other && !owner ? (lender ? rules.newLender : newAbroad ? rules.newOwner : rules.trigger) : 0,
      lender ? `New borrowing / lender: ${other}` : newAbroad ? `New owner abroad: ${other.replace(/^new owner /i, "")} (${abroadOwner.country}) — banking and treasury under review` : `Change: ${other}`);
  const abroad = recent.find((s) => s.kind === "news_abroad");
  add(abroad ? rules.abroadNews : 0, `In the news: ${abroad?.title || ""}`);
  const treasuryHire = recent.find((s) => s.kind === "hiring_treasury");
  // a plain hiring alert counts only when the advert shows dealing abroad (30 Nov 2026; new alerts say "Hiring for work
  // abroad (…)"; older ones, made before, are kept only when their wording shows it — "Hiring: Builder" doesn't)
  const hiring = !treasuryHire && recent.find((s) => s.kind === "hiring" && overseasHire(s));
  add(treasuryHire ? rules.treasuryHire : 0, `${treasuryHire?.title || ""}`);
  add(hiring ? rules.hiring : 0, `${hiring?.title || ""}`);
  cat = "fit";
  add(r.subsidiaries_abroad ? rules.subsidiaries : 0, `Subsidiaries abroad: ${r.subsidiaries_abroad}`);
  add(knownLei[r.company_number]?.lei ? rules.lei : 0, "Holds an LEI — needed to trade FX forwards (Global LEI register)");
  const roles = String(r.regional_role || "").split(" | ").filter(Boolean);
  const moneyRoles = roles.filter((x) => /treasury|cash|intercompany/i.test(x));
  const hubRoles = roles.filter((x) => !moneyRoles.includes(x));
  if (hubRoles.length) add(rules.regionalHub, `UK hub for other countries: ${hubRoles.join(", ")}`);
  if (moneyRoles.length) add(rules.runsTreasury, `Runs money here: ${moneyRoles.join(", ")}`);
  const ops = overseasOps(r);
  if (ops) add(rules.overseasOps, `Overseas operations: ${ops.text}`);
  if (/^(?:Emerging|Proven trader)\b/i.test(r.fx_niche || "")) addQuiet(rules.quietNiche, `A niche few bankers search: ${r.fx_niche}`);
  const hid = hiddenFromFilters(r);
  if (hid.length) addQuiet(rules.hidden, `Hidden from the usual filters: ${hid.map((h) => h.label.toLowerCase()).join(", ")}`);
  if (inCoreBand(r)) add(rules.band, "Turnover £20m–£300m");
  else if (deskSized(r) && fxLikelyBig(r)) add(rules.band, `Likely £5m+ FX a year (${fxSizeLine(fxSizeOf(r))}, estimate)`);
  const unhedged = !hedgingNamed(r) && !naturallyHedged(r);
  const partly = partlyHedged(r);
  const fxMoved = Number(r.fx_gain_loss_gbp) || 0;
  add(fx > 0 && unhedged ? rules.open : 0, partly ? `Only partly naturally hedged — exposure remains${Math.abs(fxMoved) >= NATURAL_HEDGE_MAX_FX
    ? ` (an FX ${fxMoved < 0 ? "loss" : "gain"} of ${money(Math.abs(fxMoved))} in its accounts)` : ""}` : "No hedging named — probably on the bank's rate");
  add(loss >= rules.lossMin && unhedged ? rules.lossNoHedge : 0, partly ? "FX loss despite a natural hedge — the clearest need" : "FX loss with no hedging named — the clearest need");
  const growth = growthPct(r);
  add(growth >= rules.fastGrowthMin ? rules.fastGrowth : growth >= rules.growthMin ? rules.growth : 0, `Growing fast: turnover ${r.turnover_growth} on last year`);
  const industry = industryOf(r);
  add(CROWDED_INDUSTRIES.has(industry) ? rules.crowded : 0, `${industry}: mostly already with the bank (your marks, 30 Nov)`);
  add(ukRecruiter(r) ? rules.ukRecruitment : 0, "UK recruitment agency, nothing abroad — turnover is mostly UK wages");
  // where finance decisions sit (control.js): owned abroad counts against it unless its own records show the UK decides
  const seat = financeSeat(r);
  const topSign = (side) => seat.signs.filter((x) => (side > 0 ? x.points > 0 : x.points < 0)).sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0]?.text.split(":")[0] || "";
  if (seat.lean === "abroad") add(rules.runAbroad, `Likely run from abroad — ${topSign(-1)}`);
  else if (seat.lean === "uk" && seat.owner) add(rules.decidesHere, `Owned abroad, but decides in the UK — ${topSign(1)}`);
  const arm = ukArmFit(r);
  if (seat.lean !== "abroad" && !(seat.lean === "uk" && seat.owner) && seat.owner && !arm.fit) add(rules.ownedAbroad, "Owned abroad: ask where FX is decided");
  if (arm.fit) add(rules.ukArm ?? 15, `UK arm nobody calls — ${arm.why[0][0]}`);
  add(!r.run_from_abroad && ukArmName(r) && !arm.fit ? rules.ukArmName : 0, "Name ends in UK — probably a foreign group's UK arm");
  const recentLoss = loss >= rules.lossMin && Boolean(filedOn) && filedOn >= day(rules.recentDays);
  const change = newFd ? "a new FD" : buying ? "buying companies" : pe ? "a private-equity deal" : "";
  cat = "timing";
  if (recentLoss && change) add(rules.combo, `Hit list: a recent FX loss and ${change}`);
  // Fit (the right company: FX proof and pain, size, niche, ownership) and Timing (why call now), each 0–100. A lead
  // that fits ranks on timing; one under FIT.min ranks below every one that does, whatever its news.
  const sum = (c) => out.filter((p) => p[2] === c).reduce((n, [, p]) => n + p, 0);
  const fit = Math.max(0, Math.min(100, sum("fit")));
  const timing = Math.max(0, Math.min(100, sum("timing")));
  // The ranking's Fit: the rest of Fit capped at 100, then the quiet signs on top (up to FIT.quietMax more), so two
  // leads at Fit 100 still part on whether other bankers can see them.
  const rankFit = Math.max(0, Math.min(100, sum("fit") - quiet) + Math.min(FIT.quietMax, quiet));
  const score = (fit >= FIT.min ? Math.round(FIT.base + FIT.fitWeight * rankFit + FIT.timingWeight * timing) : Math.round(fit / 2)) + sum("stop");
  return { score, fit, timing, rankFit, parts: out,
           flags: { recentLoss, newFd, fdWhy, buying, pe: Boolean(pe), peBacked: Boolean(pe || backedBy), funded: Boolean(funded), hit: Boolean(recentLoss && change),
                    moment: moments[0] ? moments[0].s.title : "", holdOff: holdOff ? holdOff.title : "" } };
}

// "Lead score 85: FX loss of £320k +30 · … " — the breakdown in one line.
// The score out of 100 (Zac, 24 Nov 2026: "so it's impossible for a lead to be 100?" — he chose this scale): where a
// lead stands among every company the scanner has ranked, the share of the others it scores at or above, so the best
// lead reads 100 and 95 means the top 5%. Only the number shown changes: the ranking underneath (lead_score, 20 + 0.3 ×
// Fit + 0.3 × Now, at most 89) and so the order stay exactly as they were. The scale is every lead's lead_score, set
// once the page (or the daily ranking) has them all — marks don't change it, so a lead's number stays put as he works
// through the list. With no scale (a test, a lone row) the raw score shows.
let scoreScale = [];
export function setScoreScale(scores = []) {
  scoreScale = scores.map(Number).filter((v, i) => scores[i] !== null && scores[i] !== undefined && scores[i] !== "" && Number.isFinite(v)).sort((a, b) => a - b);
}
export function score100(raw) {
  if (raw === null || raw === undefined || raw === "") return "";
  const v = Number(raw), n = scoreScale.length;
  if (!Number.isFinite(v)) return "";
  if (n < 2) return v;
  let lo = 0, hi = n;   // how many score at or below it
  while (lo < hi) { const mid = (lo + hi) >> 1; if (scoreScale[mid] <= v) lo = mid + 1; else hi = mid; }
  return Math.max(0, Math.min(100, Math.floor((100 * (lo - 1)) / (n - 1))));
}
export const leadLine = (s) => `Score ${score100(s.score)}${s.fit !== undefined ? ` (Fit ${s.fit} · Now ${s.timing})` : ""}: ${s.parts.map(([why, p]) => `${why} ${p > 0 ? "+" : "−"}${Math.abs(p)}`).join(" · ")}`;

// Rows with lead_score / lead_parts / lead_reasons attached (sorted by SORTS.lead; lead_reasons for the exports).
export const withLeadScores = (rows, ctx) => rows.map((r) => {
  if (r.dropped) return r;
  const s = leadScore(r, ctx);
  return { ...r, lead_score: s.score, lead_fit: s.fit, lead_timing: s.timing, lead_parts: s.parts, lead_flags: s.flags, lead_reasons: s.parts.map(([why, p]) => `${why} ${p > 0 ? "+" : "−"}${Math.abs(p)}`).join("; ") };
});

// --- The outreach plan (Zac, 14 Nov 2026: "the best leads ranked top 40, which we send our outreach letter to … then
// rank the rest by either email sequence or cold call") ----------------------------------------------------------------
// Every lead not contacted, not qualified out and with no serious reason not to progress, one per group (a group with
// any company contacted is left out: one approach per group), by lead score: the top `letters` get the Investec letter;
// the rest go to a cold call when there's something timely to say (a moment, a recently filed FX loss, a new FD, a deal,
// a trigger) or to the email sequence when there isn't (a good fit with no news: the sequence warms them up).
export const OUTREACH = { letters: 40 };
export function timelyReason(r) {
  const f = r.lead_flags || {};
  const loss = -Number(r.fx_gain_loss_gbp) || 0;
  return f.moment || (f.recentLoss && `FX loss of ${money(loss)} in accounts filed ${filedLabel(r)}`)
    || (f.newFd && (f.fdWhy || "New finance director")) || (f.buying && `Buying companies${r.acquisitions ? `: ${r.acquisitions}` : ""}`)
    || (f.pe && "Private-equity deal") || (f.funded && "Just raised funding") || parts(r.triggers)[0] || "";
}
// --- Who a Mail-list letter goes to: one rule for the card and the Excel export (15 Dec 2026: the card named the
// finance lookup's pick while the export kept the record's contact, so one gift could have two recipients). `found` is
// the finance-people lookup (tools/finance_people.py: {best: {name, role, source, url, confidence}}).
//   * one of them only, or both the same person → that person;
//   * the record's contact is Confirmed / Verified and the lookup's isn't → the record's (keep the confirmed contact
//     over an unverified lookup);
//   * the lookup's is backed (Confirmed, or from older lookups a finance title on the register / the company's own
//     website) and the record's isn't → the lookup's;
//   * both backed → the record's, flagged `review` with both names to check by hand before it goes out;
//   * neither backed → the record's.
// {name, role, from: "record" | "lookup" | "", review: "" | why} — no name means address the role.
const STRONG = new Set(["Confirmed", "Verified"]);
const personKey = (name = "") => {
  const words = String(name).replace(/\(.*?\)/g, " ").split(/\s+/).map((w) => w.replace(/[.,]/g, "").toUpperCase())
    .filter((w) => w && !TITLES.test(w));
  return words.length >= 2 ? [words[0][0], words[words.length - 1]] : ["", words[words.length - 1] || ""];
};
export const samePerson = (a, b) => {
  const [fa, la] = personKey(a), [fb, lb] = personKey(b);
  return Boolean(la) && la === lb && (!fa || !fb || fa === fb);
};
const lookupBacked = (best) => (best.confidence ? STRONG.has(best.confidence)
  : /Companies House occupation|company website|filed accounts/i.test(best.source || ""));
export function mailRecipient(r = {}, found = null) {
  const record = presentedContact(r) ? { name: r.finance_contact, role: r.finance_contact_role || "", from: "record" } : null;
  const best = found?.best?.name ? found.best : null;
  const lookup = best && { name: best.name, role: best.role || "", from: "lookup" };
  if (!record && !lookup) return { name: "", role: r.no_fd_likely ? "Managing Director" : "Finance Director", from: "", review: "" };
  if (!lookup || (record && samePerson(record.name, lookup.name))) return { ...record, role: record.role || lookup?.role || "", review: "" };
  if (!record) return { ...lookup, review: "" };
  const recordBacked = STRONG.has(r.finance_contact_confidence);
  if (lookupBacked(best) && !recordBacked) return { ...lookup, review: "" };
  const review = recordBacked && lookupBacked(best)
    ? `Two names: ${record.name}${record.role ? ` (${record.role})` : ""} on the record, ${lookup.name}${lookup.role ? ` (${lookup.role})` : ""} from ${best.source || "the finance lookup"} — check who it goes to`
    : "";
  return { ...record, review };
}
export const mailAddressee = (r, found) => {
  const to = mailRecipient(r, found);
  return to.name ? `${to.name}${to.role ? `, ${to.role}` : ""}` : `The ${to.role}`;
};
export const letterAddressee = (r) => (presentedContact(r)
  ? `${r.finance_contact}${r.finance_contact_role ? `, ${r.finance_contact_role}` : ""}`
  : r.no_fd_likely ? "The Managing Director" : "The Finance Director");
export function outreachPlan(rows = [], { contacted = {}, letters = OUTREACH.letters, today = new Date() } = {}) {
  const touched = new Set(rows.filter((r) => contacted[r.company_number]).map(groupKey));
  const live = rows.filter((r) => !r.dropped && !contacted[r.company_number] && !isOut(r) && !touched.has(groupKey(r)));
  const ready = [];
  const held = [];
  for (const r of live) (reasonsNotToProgress(r, { today }).some((x) => x.serious) ? held : ready).push(r);
  const ranked = collapseGroups([...ready].sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0)
    || String(a.company_name).localeCompare(String(b.company_name))));
  const all = ranked.map((r, i) => ({ ...r, why_now: timelyReason(r), outreach_rank: i + 1 }));
  const list = (r) => (r.outreach_rank <= letters ? "letter" : r.why_now ? "call" : "email");
  const out = { letter: [], call: [], email: [], held };
  for (const r of all) {
    const k = list(r);
    out[k].push({ ...r, outreach_list: k, outreach_why: outreachWhy(r, k, { letters, total: all.length }) });
  }
  return out;
}

// Why a lead sits in its outreach list, in words: its place in the ranking, the lead score's biggest reasons, and the
// timely reason (or its absence) that decided cold call v email sequence. [{label, text}] for the card and the export.
export function outreachWhy(r, list, { letters = OUTREACH.letters, total = 0 } = {}) {
  const reasons = (r.lead_parts || []).filter(([, p]) => p > 0).slice(0, 4).map(([w, p]) => `${w} (+${p})`);
  const minus = (r.lead_parts || []).filter(([, p]) => p < 0).map(([w, p]) => `${w} (${p})`);
  const place = `#${r.outreach_rank}${total ? ` of ${total}` : ""} by lead score (${score100(r.lead_score) || 0} out of 100)`;
  const out = [];
  if (list === "letter") {
    out.push({ label: "Why the letter", text: `In the top ${letters}: ${place}, one per group, nothing serious against it.` });
  } else if (list === "call") {
    out.push({ label: "Why a cold call", text: `Something timely to raise: ${r.why_now}. ${place} — outside the letter's top ${letters}, so a call while it's fresh.` });
  } else {
    out.push({ label: "Why the email sequence", text: `A good fit (${place}, outside the letter's top ${letters}) but nothing timely to call about yet — no recent FX loss filing, new finance director, deal, trigger or moment. The sequence keeps them warm; a trigger moves them to a cold call.` });
  }
  if (reasons.length) out.push({ label: "What scores it", text: reasons.join(" · ") });
  if (minus.length) out.push({ label: "Against it", text: minus.join(" · ") });
  if (list === "letter" && r.why_now) out.push({ label: "Timely too", text: r.why_now });
  if (r.group_members?.length) out.push({ label: "Group", text: `Stands for ${r.group_members.length} other group compan${r.group_members.length === 1 ? "y" : "ies"} on the list: ${r.group_members.map((m) => m.company_name).join("; ")}` });
  return out;
}
export const outreachWhyLine = (r) => (r.outreach_why || []).map((w) => `${w.label}: ${w.text}`).join(" | ");

// The card's summary (Zac, 16 Nov 2026: "the key points on the cards need to be summarised — looks like a lot of
// info"): at most four one-line points — why call now, the FX in its records, who decides, what to pitch — each [label,
// text]; everything else stays one click away.
export function keyPoints(r, pitch = "") {
  const out = [];
  const cut = (t, n = 90) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));
  const why = timelyReason(r);
  out.push(["Why now", why ? cut(why) : "Nothing timely — a good fit to work in the sequence"]);
  const loss = -Number(r.fx_gain_loss_gbp) || 0;
  const cur = r.main_currency && !/niche default/.test(r.currency_source || "") ? r.main_currency : "";
  const fx = [loss >= 10000 ? `FX loss ${money(loss)}` : "", cur || (r.currencies_in_accounts ? cut(r.currencies_in_accounts, 40) : ""),
    r.fx_forwards ? "uses forwards" : /^Uses/.test(r.fx_today || "") ? cut(r.fx_today.toLowerCase(), 40) : naturallyHedged(r) ? "naturally hedged"
      : partlyHedged(r) ? "only partly naturally hedged"
      : (cur || loss) ? "no hedging named" : "",
    r.overseas_turnover_share ? `${r.overseas_turnover_share} of sales abroad` : ""].filter(Boolean);
  out.push(["FX", fx.length ? fx.join(" · ") : r.hmrc_trade ? cut(r.hmrc_trade) : "Nothing in the filings yet"]);
  const own = ownership(r);
  const seat = financeSeat(r);
  const who = own.status === "unknown" ? "Owner not known — check who owns it"
    : `${OWNERSHIP_LABEL[own.status]}${own.owner && own.owner !== r.company_name ? ` — ${cut(own.owner, 40)}${own.status === "foreign" ? ` (${own.country})` : ""}` : ""}`;
  const extra = own.status === "foreign" ? ` · ${seat.verdict}` : r.pe_backed ? ` · PE-backed (${cut(r.pe_backed, 30)})` : "";
  out.push(["Owner", who + extra, own.searches[0][1]]);
  if (pitch) out.push(["Pitch", cut(pitch)]);
  return out;
}

// How good a good lead is (Zac, 23 Nov 2026: "when you click the green add to lead button, it will offer me a 1-3 button
// so I can rank how good it is"): saved on his verdict as `rating`. A fourth star, Extra good, from 8 Dec 2026 (Zac:
// "another section which is 4 stars extra good"). [rating, stars, label]
export const RATINGS = [[1, "★", "Worth a call"], [2, "★★", "Good"], [3, "★★★", "One of the best"], [4, "★★★★", "Extra good"]];
export const MAX_RATING = 4;
export const EXTRA_GOOD = 4;
export const ratingOf = (verdicts, n) => { const x = Number(verdicts?.[n]?.rating); return x >= 1 && x <= MAX_RATING ? x : 0; };
export const stars = (rating) => (rating ? "★".repeat(rating) + "☆".repeat(MAX_RATING - rating) : "");

// How many ways in he has to a good lead (Zac, 8 Dec 2026: "every time we click good lead we fill in how many points of
// contact it has like a drop down, ie email + 2-3 phone numbers or just email and 1 phone number"): saved on his verdict
// as `contacts`, picked as he marks it. Only which kinds he found — never the email or the numbers (they stay in Cognism).
// His four labels from 8 Dec 2026 (Notion, "Contact Coverage Summary": "for your prospecting, I'd use these four labels"):
// 🟢 Direct contact (email + mobile), 🟡 Switchboard (email + office / landline), 🟠 Email outreach only, 🔴 Phone
// outreach only — plus email + mobile + office, and none yet. The first set's keys (email + 2–3 / 1 phone numbers, phones
// only) still read and rank, but aren't offered. [key, label, colour]
export const CONTACT_POINTS = [
  ["email_mobile_office", "🟢 Direct — email + mobile + office", "direct"], ["email_mobile", "🟢 Direct — email + mobile", "direct"],
  ["email_office", "🟡 Switchboard — email + office / landline", "switchboard"], ["email", "🟠 Email outreach only", "email"],
  ["phone", "🔴 Phone outreach only", "phone"], ["none", "None found yet", "none"],
];
const OLD_CONTACT_POINTS = [["email_phones", "Email + 2–3 phone numbers", "direct"], ["email_phone", "Email + 1 phone number", "switchboard"],
  ["phones", "2–3 phone numbers, no email", "phone"]];
const ALL_CONTACT_POINTS = [...CONTACT_POINTS, ...OLD_CONTACT_POINTS];
export const CONTACT_GROUPS_OF_LEADS = [["direct", "🟢 Direct"], ["switchboard", "🟡 Switchboard"], ["email", "🟠 Email only"], ["phone", "🔴 Phone only"]];
export const contactPointsOf = (verdicts, n) => (ALL_CONTACT_POINTS.some(([k]) => k === verdicts?.[n]?.contacts) ? verdicts[n].contacts : "");
export const contactPointsLabel = (key) => ALL_CONTACT_POINTS.find(([k]) => k === key)?.[1] || "";
export const contactGroupOf = (key) => ALL_CONTACT_POINTS.find(([k]) => k === key)?.[2] || "";

// A good lead written up (Zac, 23 Nov 2026: "on the good lead section we will take the lead and write a description, use
// key findings that we found in the company, ie the facts say new finance director"): the key findings from its own
// records, each with where it came from, and a few plain sentences built only from them. Rule-based, no AI; what the
// records don't say is left out, never guessed. → {text, facts: [{label, text, url}]}
export const priorFx = (r) => (r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === null || r.fx_gain_loss_prior_gbp === ""
  || !Number.isFinite(Number(r.fx_gain_loss_prior_gbp)) ? null : Number(r.fx_gain_loss_prior_gbp));
export function leadBrief(r = {}) {
  const facts = [];
  const add = (label, text, url = "") => { if (text) facts.push({ label, text: String(text).trim(), url: url || "" }); };
  const f = r.lead_flags || {};
  const short = naturalCompany(r.company_name || "") || r.company_name || "It";
  const cut = (t, n = 140) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));
  // what it is and how big
  const t = Number(r.turnover_gbp) || 0, tf = Number(r.turnover_foreign_gbp) || 0, g = growthPct(r);
  const grew = Number.isFinite(g) && Math.round(g) ? `${g > 0 ? "up" : "down"} ${Math.abs(Math.round(g))}% on the year before` : "";
  const size = t ? `${money(t)}${r.turnover_basis === "group" ? " (the group's)" : ""}` : tf ? `about ${money(tf)} (accounts in ${String(r.reporting_currency || "another currency").slice(0, 3)})` : "";
  add("Size", size ? `Turnover ${size}${grew ? `, ${grew}` : ""}` : r.size_estimate || "", r.turnover_url || r.accounts_url);
  const industry = industryOf(r);
  // why now: a new finance director first (his example), then the rest of the timely reasons
  if (f.newFd) add("New finance director", String(f.fdWhy || "").replace(/^New finance director:?\s*/i, "") || "Named in the last few months");
  else if (r.new_fd_in_accounts) add("Finance director", `Appointed per its accounts: ${r.new_fd_in_accounts}`, r.accounts_url);
  if (presentedContact(r)) add("Finance contact", `${r.finance_contact}${r.finance_contact_role ? `, ${r.finance_contact_role}` : ""}${r.finance_contact_confidence ? ` (${r.finance_contact_confidence})` : ""}`);
  const loss = -Number(r.fx_gain_loss_gbp) || 0;
  const filed = filedIso(r);
  if (loss >= 10000) add("FX loss", `${money(loss)} FX loss${filed ? ` in accounts filed ${filedLabel(r)}` : ""}${priorFx(r) > 0 ? ` — a ${money(priorFx(r))} gain the year before` : priorFx(r) !== null && -priorFx(r) < loss ? " — worse than the year before" : ""}`, r.fx_gain_loss_url || r.accounts_url);
  else if (-loss >= 10000) add("FX gain", `${money(-loss)} FX gain${filed ? ` in accounts filed ${filedLabel(r)}` : ""} — currency moves are big enough to show`, r.fx_gain_loss_url || r.accounts_url);
  const cur = r.main_currency && !/niche default/.test(r.currency_source || "") ? r.main_currency : "";
  if (cur) add("Main currency", `${cur}${r.currency_direction ? ` (${r.currency_direction})` : ""}${r.currency_source ? ` — from ${r.currency_source}` : ""}`, r.fx_notes_url || r.accounts_url);
  else if (r.currencies_in_accounts) add("Currencies", cut(r.currencies_in_accounts), r.fx_notes_url || r.accounts_url);
  const hedged = r.fx_forwards ? `Forward contracts: ${cut(r.fx_forwards, 100)}` : /^Uses/.test(r.fx_today || "") ? cut(r.fx_today, 100) : "";
  if (hedged) add("Hedging", hedged, r.fx_notes_url || r.accounts_url);
  else if (naturallyHedged(r)) add("Hedging", "Naturally hedged, its accounts say — little need for an FX desk", r.fx_today_url || r.accounts_url);
  else if (partlyHedged(r)) add("Hedging", "Only partly naturally hedged — exposure remains", r.fx_today_url || r.accounts_url);
  else if (loss >= 10000 || cur || r.currencies_in_accounts || r.overseas_turnover_share) add("Hedging", "No hedging named in its accounts");
  if (r.overseas_turnover_share) add("Sales abroad", `${r.overseas_turnover_share} of sales abroad${r.turnover_regions ? ` (${cut(r.turnover_regions, 90)})` : ""}`, r.turnover_regions_url || r.accounts_url);
  else if (r.turnover_regions) add("Sales by region", cut(r.turnover_regions, 120), r.turnover_regions_url || r.accounts_url);
  if (r.subsidiaries_abroad) add("Subsidiaries abroad", cut(r.subsidiaries_abroad, 120), r.accounts_url);
  if (r.fx_borrowings) add("Borrowing in another currency", cut(r.fx_borrowings, 120), r.accounts_url);
  if (!cur && !r.currencies_in_accounts && r.hmrc_trade) add("Customs", cut(r.hmrc_trade, 120));
  if (f.buying || r.acquisitions) add("Buying companies", cut(r.acquisitions || "in the ownership register", 120), r.accounts_url);
  const pe = peBackedOf(r);
  if (pe) add("Private equity", `Backed by ${pe.name}`);
  const why = timelyReason(r);
  if (why && !facts.some((x) => why.includes(x.text) || x.text.includes(why))
      && !(f.newFd && why === (f.fdWhy || "New finance director")) && !/^FX loss of/.test(why)) add("Why now", cut(why));
  const bank = (r.incumbent_bank || r.main_bank || "").split(":")[0].trim();
  if (bank) add("Bank", `${bank}${r.bank_type ? ` (${r.bank_type})` : ""}`, r.incumbent_bank_url || bankUrl(r));
  // who owns it (the accounts, the LEI register, Companies House and the daily owner search — Gemini first)
  const own = ownership(r);
  const ownerText = own.status === "unknown" ? (own.owner ? `${own.owner} — where it's based not known yet` : "Not known yet — the daily owner search checks every good lead")
    : `${OWNERSHIP_LABEL[own.status]}${own.owner && own.owner !== r.company_name ? `: ${own.owner}${own.country ? ` (${own.country})` : ""}` : ""}${own.source ? ` — ${own.source}` : ""}`;
  add("Owner", ownerText, own.evidence?.url || "");
  if (own.chain.length > 2) add("Ownership chain", own.chain.join(" → "));
  if (own.status === "foreign") add("Where FX is decided", financeSeat(r).verdict);
  const hidden = hiddenFromFilters(r);
  if (hidden.length) add("Few bankers see it", hidden.map((h) => h.label.toLowerCase()).join("; "));
  if (r.fx_niche) add("Niche", r.fx_niche);
  // the description: who it is, why now, the FX, what else stands out
  const ownerLine = own.status === "uk" ? (pe ? `, UK-owned and backed by ${pe.name}` : ", UK-owned")
    : own.status === "foreign" ? `, owned by ${own.owner || "a parent"}${own.country ? ` (${own.country})` : ""}` : pe ? `, backed by ${pe.name}` : "";
  const lower = (t) => t.replace(/\b[A-Z][a-z]\w*/g, (w) => w.toLowerCase());   // keeps IT, UK, PE as they are
  const kind = !industry || /^other|not known/i.test(industry) ? "" : /^manufacturing: /i.test(industry) ? `${lower(industry.slice(15))} manufacturer`
    : /^wholesale: /i.test(industry) ? `${lower(industry.slice(11))} wholesaler` : `${lower(industry)} business`;
  const what = kind ? `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}` : "a company";
  const sentences = [`${short} is ${size ? `${what} with ${size} turnover${grew ? ` (${grew})` : ""}` : what}${ownerLine}.`];
  const timely = facts.find((x) => /^(New finance director|Why now)$/.test(x.label));
  if (timely) sentences.push(timely.label === "New finance director" ? `${/^(Hiring|New)/.test(timely.text) ? timely.text : `New finance director: ${timely.text}`}.` : `Why now: ${timely.text}.`);
  const fxBits = [loss >= 10000 ? `a ${money(loss)} FX loss${filed ? ` (filed ${filedLabel(r)})` : ""}` : "",
    cur ? `${cur} as its main currency` : r.currencies_in_accounts ? `exposure to ${cut(r.currencies_in_accounts, 60).toLowerCase()}` : "",
    r.overseas_turnover_share ? `${r.overseas_turnover_share} of sales abroad` : ""].filter(Boolean);
  if (fxBits.length) sentences.push(`Its accounts show ${fxBits.join(", ").replace(/, ([^,]*)$/, " and $1")}${hedged ? `; it hedges (${hedged.toLowerCase().startsWith("forward") ? "forward contracts" : cut(r.fx_today, 50).toLowerCase()})` : " — and no hedging named"}.`);
  else if (r.hmrc_trade) sentences.push(`Its customs records show trade abroad (${cut(r.hmrc_trade, 80)}).`);
  const extra = [r.subsidiaries_abroad ? `subsidiaries in ${cut(r.subsidiaries_abroad.replace(/\s*\([^)]*\)/g, ""), 60)}` : "",
    (f.buying || r.acquisitions) ? "buying companies" : "", hidden.length ? "it's hidden from the usual database filters" : ""].filter(Boolean);
  if (extra.length) sentences.push(`Also: ${extra.join("; ")}.`);
  return { text: sentences.join(" "), about: sentences[0], facts };
}

// Why it's a good lead (Zac, 24 Nov 2026: "add a description like why they're a good — ie FX loss things which makes them
// a good lead"): the reasons it's worth a call, FX first — the loss and whether anything hedges it, how much of its
// money is in another currency — then why now (a new finance director, buying companies, private equity, a moment),
// size and growth, money moving between its companies abroad, who decides, how few bankers will have seen it and the
// good lead it's like. Plain sentences from its own records (the facts leadBrief lists), never a guess; "" when its
// records show none of them. → {text, reasons: [sentence]}
export function whyGood(r = {}) {
  const f = r.lead_flags || {};
  const reasons = [];
  const say = (t) => { if (t) reasons.push(t.charAt(0).toUpperCase() + t.slice(1)); };
  const cut = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));
  const loss = -Number(r.fx_gain_loss_gbp) || 0;
  const filed = filedIso(r);
  const prior = priorFx(r);
  const hedged = hedgingNamed(r);
  const hedge = r.fx_forwards ? "forward contracts" : cut(String(r.fx_today || "").replace(/^Uses\s+/i, ""), 50);
  // the FX: the loss (or a gain big enough to show), and whether anything hedges it
  if (loss >= 10000) {
    const before = prior === null ? "" : prior > 0 ? `, after a ${money(prior)} gain the year before`
      : -prior > 0 && -prior < loss ? `, worse than the ${money(-prior)} loss the year before` : "";
    say(`it lost ${money(loss)} on currency in ${filed ? `the accounts it filed ${filedOnIn(r)}` : "its latest accounts"}${before}`
      + (hedged ? `, even with ${hedge} in place — worth a competing quote.` : ", with no hedging named — the clearest need for forwards."));
  } else if (-loss >= 10000) {
    say(`currency moved its results by ${money(-loss)} (an FX gain${filed ? ` in the accounts filed ${filedOnIn(r)}` : ""}) — the exposure is big enough to show.`);
  }
  // how much of its money is in another currency
  const cur = r.main_currency && !/niche default/.test(r.currency_source || "") ? r.main_currency : "";
  const dir = String(r.currency_direction || "");
  const inCur = cur ? (/^Buys/.test(dir) ? `it pays suppliers in ${cur}` : /^Sells/.test(dir) ? `it sells in ${cur}` : /^Both/.test(dir) ? `it buys and sells in ${cur}`
    : `its main currency is ${cur}`) : r.currencies_in_accounts ? `its accounts show exposure to ${cut(r.currencies_in_accounts, 60).toLowerCase()}` : "";
  const exposure = [r.overseas_turnover_share ? `${r.overseas_turnover_share} of its sales are abroad` : "", inCur].filter(Boolean).join(" and ");
  const unhedged = !hedged && loss < 10000 ? ", with no hedging named" : "";
  if (exposure) say(`${exposure}${unhedged}.`);
  else if (r.hmrc_trade) say(`its customs records show trade abroad (${cut(r.hmrc_trade, 80)})${unhedged}.`);
  if (hedged && loss < 10000) say(`it already hedges (${hedge}), so it buys FX and can take a competing quote.`);
  if (r.fx_sensitivity) say(`its accounts put a figure on the risk: ${cut(r.fx_sensitivity, 110).replace(/\.$/, "")}.`);
  if (r.reporting_currency) say(`it keeps its accounts in ${String(r.reporting_currency).slice(0, 3)}, so its UK wages, rent and tax are paid in pounds out of foreign income.`);
  // nothing above, but its filings prove FX all the same: what they show (filed_fx, without the points)
  if (!reasons.length && r.filed_fx) {
    const shown = String(r.filed_fx).split("; ").map((x) => x.replace(/\s*\(\+\d+\)$/, "").trim()).filter(Boolean).slice(0, 3);
    if (shown.length) say(`its filings show FX: ${cut(shown.join("; "), 160)}.`);
  }
  // why now
  if (f.newFd) say(`${String(f.fdWhy || "a new finance director").replace(/\.$/, "")} — the moment to review how it handles FX.`);
  else if (r.new_fd_in_accounts) say(`its accounts name a new finance director (${cut(r.new_fd_in_accounts, 70)}) — the moment to review how it handles FX.`);
  const pe = peBackedOf(r);
  const deals = [(f.buying || r.acquisitions) ? `it's buying companies${r.acquisitions ? ` (${cut(r.acquisitions, 70)})` : ""}${r.acquired_abroad ? ", including abroad" : ""}` : "",
    pe ? `backed by private equity (${pe.name})` : ""].filter(Boolean);
  if (deals.length) say(`${deals.join(" and it's ")}.`);
  if (f.moment && !/finance director|FX loss/i.test(f.moment)) say(`why now: ${cut(f.moment, 100)}.`);
  // size and growth
  const t = Number(r.turnover_gbp) || 0, g = growthPct(r), group = r.turnover_basis === "group" ? " (the group's)" : "";
  if (t && g >= 20) say(`turnover ${money(t)}${group}, up ${Math.round(g)}% on the year before — its currency needs grow with it.`);
  else if (t && inCoreBand(r)) say(`turnover ${money(t)}${group} — in the desk's £20m–£300m range.`);
  // money moving between its companies abroad
  const structure = [r.subsidiaries_abroad ? `subsidiaries in ${cut(r.subsidiaries_abroad.replace(/\s*\([^)]*\)/g, ""), 70)}` : "",
    r.fx_borrowings ? `borrowing in another currency (${cut(r.fx_borrowings, 60)})` : ""].filter(Boolean);
  if (structure.length) say(`${structure.join(" and ")} — money moving across borders.`);
  // who decides, and how few bankers will have found it
  const own = ownership(r);
  if (own.status === "uk") say("UK-owned, so FX is decided here.");
  else if (own.status === "foreign" && financeSeat(r).lean === "uk") say(`owned from ${own.country || "abroad"}, but its own records show finance run in the UK.`);
  const hidden = hiddenFromFilters(r);
  if (hidden.length) say(`hidden from the usual database filters (${hidden.map((h) => h.label.toLowerCase()).join("; ")}), so fewer banks will have found it.`);
  const like = (r.lead_parts || []).map(([w]) => /^Like your good lead (.+?)(?: \(|$)/.exec(String(w))).find(Boolean);
  if (like) say(`like your good lead ${naturalCompany(like[1]) || like[1]}.`);
  return { text: reasons.join(" "), reasons };
}

export { financeSeat, SEAT_LABEL, ownershipOf, OWNERSHIP_LABEL };
let knownLei = {};
export const setKnownLei = (map) => { knownLei = map || {}; setKnownParentRegister(knownLei); };
// the daily owner search's answers (store key `owners`, via ?view=signals): {number: {owner, kind, country, quote, url}}
// the ultimate parent each lead's own latest accounts name (tools/parents_from_accounts.py, best leads first): used when
// the row itself doesn't carry one yet
let knownParents = {};
export const setKnownParents = (map) => { knownParents = map || {}; };
const withParent = (r) => {
  const p = knownParents[r?.company_number];
  return p && !r.ultimate_parent ? { ...r, ultimate_parent: p.ultimate_parent, ultimate_parent_country: p.country, ultimate_parent_evidence: p.evidence } : r;
};
let knownOwnerSearch = {};
export const setKnownOwnerSearch = (map) => { knownOwnerSearch = map || {}; };
// owned from abroad by any source (accounts, LEI register, Companies House, the owner search): the Foreign-owned tab
export const foreignOwned = (r) => ownership(r).status === "foreign";
// Family-run (two directors or owners share a surname, the finder's flag), but never a company owned from abroad, by
// private equity, or by another company with no person among its owners — a US group's UK arm whose directors shared a
// surname was called "a family-run business" in its email opener (Zac, 17 Dec 2026)
export const familyRun = (r) => {
  if (!r?.family_run || r.pe_backed || foreignOwned(r)) return "";
  const owners = String(r.owners || "");
  return owners && /\((?:corporate|other)/i.test(owners) && !/\(individual/i.test(owners) ? "" : r.family_run;
};
// in a tab of its own, out of every other list
export const elsewhere = (r) => ukNamed(r) || foreignOwned(r);
export const ownership = (r) => ownershipOf(withParent(r), groupOf(r), knownLei[r.company_number] || null, knownOwnerSearch[r.company_number] || null);

// Today's niche (8 Dec 2026): the block at the top of Today's list (TodaysList, useTodaysNiche in AccountsApp.jsx).
// Several at once (8 Dec 2026, Zac: "put it on today as a today's niche" — rugby clubs, beside subsea): each its own block,
// newest first. A niche with `search` (customs codes) also lists the traders its Niche search found; one with `nameWords`
// takes the leads whose company name says so (rugby clubs share football's sector code) as well as those the finder filed
// under it.
export const TODAYS_NICHE = { name: "Marine robotics & subsea technology", search: "901480, 901490, 90158040, 890520, 890590, 890690, 900630",
  note: "Customs records show sonar and marine navigation kit, hydrographic instruments, subsea platforms, underwater vehicles or cameras — paid in dollars, euros and kroner. Ask how they fix the sterling on subsea contracts and kit.",
  shown: 15 };
export const TODAYS_NICHES = [
  { name: "Rugby clubs", nameWords: ["rugby", "rfc", "rufc", "rlfc"], shown: 15,
    note: "Professional rugby clubs: overseas signings and coaches, tours and European fixtures, and owners or investors funding from abroad in euros or dollars. Ask who looks after the currency side.",
    empty: "No rugby club left to mark yet — the nightly finder files rugby clubs from tonight's run." },
  TODAYS_NICHE,
];
const NICHE_SIZE_ORDER = { group: 0, full: 1, medium: 2 };
export function nicheTraders(result, listed, n = TODAYS_NICHE.shown) {
  const rows = (result?.rows || []).filter((r) => r.accounts_category in NICHE_SIZE_ORDER);
  return rows.map((r) => ({ ...r, isNew: !listed.has(r.company_number) }))
    .sort((a, b) => (b.isNew - a.isNew) || (NICHE_SIZE_ORDER[a.accounts_category] - NICHE_SIZE_ORDER[b.accounts_category]) || (b.months - a.months) || (b.share - a.share))
    .slice(0, n);
}
// The block: the leads on the lists in the niche or trading its kit, then the sized traders not on the lists yet (New),
// each left out once marked — the same as the rest of Today's list.
export function nicheBlock(rows, { contacted = {}, checks = {}, verdicts = {}, lists = {} } = {}, result, listed, niche = TODAYS_NICHE) {
  const marked = (n) => contacted[n] || checks[n]?.review || checks[n]?.personal || verdicts[n]?.verdict || lists[n];
  const trading = new Set((result?.rows || []).map((r) => r.company_number));
  const named = niche.nameWords?.length ? new RegExp(`\\b(?:${niche.nameWords.join("|")})\\b`, "i") : null;
  const leads = rows.filter((r) => !r.dropped && !isOut(r) && !marked(r.company_number)
      && (r.fx_niche === niche.name || trading.has(r.company_number) || (named && named.test(r.company_name || ""))))
    .sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0)).slice(0, niche.shown);
  const fresh = nicheTraders(result, listed, Infinity).filter((r) => r.isNew && !marked(r.company_number)).slice(0, niche.shown);
  return { leads, fresh };
}
const FLOW_WORDS = { import: "Imports", export: "Exports", "import and export": "Imports and exports" };
export const nicheTradeLine = (r) => `${FLOW_WORDS[r.flow] || "Trades"} the kit — ${r.share}% of everything it declares to customs; trading ${r.months} of the last 12 months`;
