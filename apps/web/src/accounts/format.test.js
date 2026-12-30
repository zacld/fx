import { describe, expect, it } from "vitest";
import { contactPointsOf, contactPointsLabel, CONTACT_POINTS, FIT, ukNamed, industryOf, peBackedOf, outreachPlan, letterAddressee, timelyReason, accountsMoments, fade, movesByCurrency, ownCurrency, setKnownSignals, appointedIso, leadLine, leadScore, nicheTiers, withLeadScores, parseMoney, regionBars, sizePosition, turnoverYears, cognismCsv, cognismRow, ukArmName, cognismCompanyRows, setKnownSites, setKnownGroups, collapseGroups, domainOf, splitName, checklistLine, leadChecklist, reasonsNotToProgress, callToday, companyAndFd, searchBlocked, inCoreBand, searchAllowance, statusLines, filterLosses, hedgingNamed, lossGrew, lossRows, sortLosses, askFor, monthLabel, chCompanyUrl, isGroupFiling, turnoverSearch, filedWhen, filingRow, filterFilings, sortFilings, bankUrl, companyPath, fxFacts, fxGroup, contactClues, contactGroup, presentedContact, detailSections, numberFromPath, roleGroup, sourceDocuments, factUrl, filterRows, fxLine, fxShare, googleFd, hasConfirmedFd, isFinanceDirector, isNew, money, sortRows, toCsv, wallet , lookalike, addedOn, newLead, SIMPLE_COLUMNS, leadSource, reviewLearnings, leadScore, overseasOps, markClass, goodLeadsList, ratingOf, stars, leadBrief, todaysList, whyHere, score100, setScoreScale, recentFxLoss, byRecentLoss, whyGood, leadBrief, fxSizeOf, fxSizeLine, deskSized, fxBigEnough, fxLikelyBig, TODAYS_MARKS, topGoodLeads, rankGoodLeads, topGoodScore, topGoodLine, TOP_GOOD, filedLabel, filedOnIn, leadFacts, likeGoodLeads, modelProfile, modelMatch, todaysBlocks, blockResults, setKnownLei, elsewhere, cardTrigger, ukRecruiter, alsoGoodLeads, worthCallNote, overseasHire, seedGroups, searchLeads, markLabel, matchCompanies, markedToday, pasteComparison, comparisonLine, recentPastes } from "./format.js";
import { markActions } from "./wrapped.js";

const rows = [
  { rank: 1, section: "Core", company_name: "L.J. FAIRBURN AND SON LIMITED", finance_contact: "Sam Whitfield",
    finance_contact_role: "Finance Director", finance_contact_confidence: "Confirmed", turnover_gbp: "116362737",
    fx_wallet_low_gbp: "43700000", fx_wallet_high_gbp: "94400000", currency_pairs: "GBP/EUR|GBP/USD",
    triggers: "HSBC facility from 2022-10 — renewal is near" },
  { rank: 2, section: "Core", company_name: "NATCO FOODS LIMITED", finance_contact: "Devinder Shinh",
    finance_contact_role: "Financial Controller", finance_contact_confidence: "Confirmed", turnover_gbp: "300000000",
    currency_pairs: "GBP/USD" },
  { rank: 3, section: "Above", company_name: "QUATRA UK LTD", currency_pairs: "GBP/EUR", call_angle: 'Say "hi", then' },
];

describe("accounts helpers", () => {
  it("formats money", () => {
    expect(money("116362737")).toBe("£116.4m");
    expect(money("-1925")).toBe("−£2k");
    expect(money("")).toBe("");
    expect(wallet(rows[0])).toBe("£43.7m–£94.4m");
  });

  it("tells a finance director from a controller", () => {
    expect(isFinanceDirector("Finance & Administration Director")).toBe(true);
    expect(isFinanceDirector("Group CFO")).toBe(true);
    expect(isFinanceDirector("Financial Controller")).toBe(false);
    expect(rows.map(hasConfirmedFd)).toEqual([true, false, false]);
  });

  it("filters and sorts", () => {
    expect(filterRows(rows, { fdOnly: true }).map((r) => r.rank)).toEqual([1]);
    expect(filterRows(rows, { pair: "GBP/USD" }).map((r) => r.rank)).toEqual([1, 2]);
    expect(filterRows(rows, { contact: "Ask for the FD" }).map((r) => r.rank)).toEqual([3]);
    expect(filterRows(rows, { query: "natco" }).map((r) => r.rank)).toEqual([2]);
    expect(filterRows(rows, { section: "Above" }).map((r) => r.rank)).toEqual([3]);
    expect(filterRows(rows, { triggersOnly: true }).map((r) => r.rank)).toEqual([1]);
    const withOut = [...rows, { rank: 4, section: "Core", company_name: "OUT LTD", qualified: "Out" }];
    expect(filterRows(withOut).map((r) => r.rank)).toEqual([1, 2, 3]);                    // "Out" hidden by default
    expect(filterRows(withOut, { showOut: true }).map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(sortRows(rows, "turnover").map((r) => r.rank)).toEqual([2, 1, 3]);
    expect(sortRows(rows, "confidence").map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it("groups by who is named, hottest confirmed first, then our score", () => {
    const list = [
      { rank: 1, finance_contact: "A", finance_contact_confidence: "Likely" },
      { rank: 2 },
      { rank: 3, finance_contact: "C", finance_contact_confidence: "Verified" },
      { rank: 4, finance_contact: "D", finance_contact_confidence: "Guess" },
      { rank: 5, finance_contact: "E", finance_contact_confidence: "Confirmed" },
    ];
    // a Guess is never presented as the contact: it's a clue, and the page says who to ask for instead
    expect(list.map(contactGroup)).toEqual(["Likely", "Ask for the FD", "Confirmed", "Ask for the FD", "Confirmed"]);
    expect(sortRows(list, "contactFirst").map((r) => r.rank)).toEqual([3, 5, 1, 2, 4]);
    expect(sortRows(list, "rank").map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(filterRows(list, { contact: "Confirmed" }).map((r) => r.rank)).toEqual([3, 5]);
  });

  it("leads with what their filings prove about FX, strongest first", () => {
    const list = [
      { rank: 1, filed_fx_score: "0", main_currency: "EUR", currency_source: "HMRC customs (estimated mix)" },
      { rank: 2, filed_fx_score: "95", currencies_in_accounts: "USD (buys), EUR", fx_notes_url: "https://x/doc#page=31",
        fx_forwards: "Forward contracts to buy US$5.2m (prior year US$3.1m)", fx_today: "Uses forward contracts",
        fx_forwards_evidence: "\"…to purchase US$5.2m (2023: US$3.1m)\" (filed accounts, p31)",
        fx_sensitivity: "10% move in sterling against USD: £450k on profit — \"If sterling had weakened…\"",
        turnover_regions: "United Kingdom £40.1m · Europe £12m", turnover_regions_url: "https://x/doc#page=22" },
      { rank: 3, filed_fx_score: "25", fx_today: "Uses an FX provider: Ebury", fx_today_url: "https://ch/charges" },
    ];
    expect(sortRows(list).map((r) => r.rank)).toEqual([2, 3, 1]);
    expect(list.map(fxGroup)).toEqual(["No FX in the filings yet", "Strong FX proof", "Some FX proof"]);
    const facts = Object.fromEntries(fxFacts(list[1]).map(([k, v, url, quote]) => [k, [v, url, quote]]));
    expect(facts.Currencies).toEqual(["USD (buys), EUR", "https://x/doc#page=31", undefined]);
    expect(facts["How they do FX"][0]).toBe("Forward contracts to buy US$5.2m (prior year US$3.1m)");   // policy not repeated
    expect(facts["How they do FX"][2]).toMatch(/US\$5\.2m/);
    expect(facts["Currency sensitivity"][0]).toBe("10% move in sterling against USD: £450k on profit");
    expect(facts["Sales by region"][1]).toBe("https://x/doc#page=22");
    expect(fxFacts(list[0])).toEqual([["Currencies", "EUR (HMRC customs (estimated mix))", "", undefined]]);
    expect(fxFacts(list[2])[0]).toEqual(["How they do FX", "Uses an FX provider: Ebury", "https://ch/charges", undefined]);
    expect(toCsv([list[1]]).split("\n")[0]).toContain("filed_fx_score,filed_fx,currencies_in_accounts,fx_forwards");
    const sub = { group_fx: "Forward contracts to buy US$5m; FX loss £250k", group_fx_url: "https://p/doc#page=30",
                  group_parent_accounts: "ACME HOLDINGS LIMITED (01234567): group turnover £120m" };
    expect(fxFacts(sub)).toEqual([["Group", sub.group_fx, sub.group_fx_url, sub.group_parent_accounts]]);
    expect(sourceDocuments(sub).map(([label]) => label)).toContain("Parent company's accounts");
  });

  it("links the turnover to its page and says when it isn't disclosed", () => {
    const r = { company_number: "07810330", accounts_url: "https://x/doc", turnover_url: "https://x/doc#page=13",
                turnover_gbp: "80354000", turnover_source: "accounts p13: company profit and loss account, £'000 — \"Turnover 2 80,354 70,650\"" };
    expect(sourceDocuments(r).map(([label]) => label)).toContain("Accounts at the turnover line");
    const company = Object.fromEntries(detailSections(r).find(([s]) => s === "Company")[1].map(([k, v, u]) => [k, [v, u]]));
    expect(company["Turnover source"]).toEqual([r.turnover_source, r.turnover_url]);
    const none = { turnover_check: "turnover not disclosed: the profit and loss account starts at gross profit (abridged accounts)" };
    expect(Object.fromEntries(detailSections(none).find(([s]) => s === "Company")[1].map(([k, v]) => [k, v])).Turnover)
      .toMatch(/not disclosed/);
  });

  it("shows who to ask for, with research clues, when nobody is confirmed", () => {
    const guess = { finance_contact: "Sally Sec", finance_contact_role: "Company Secretary", finance_contact_confidence: "Guess",
                    finance_contact_clues: "Bob Jones — signed the accounts" };
    expect(presentedContact(guess)).toBe(false);
    expect(contactClues(guess)).toEqual(["Sally Sec (Company Secretary) — not confirmed", "Bob Jones — signed the accounts"]);
    expect(askFor(guess)).toBe("Ask for the Finance Director");
    expect(askFor({ no_fd_likely: "no finance director …" })).toBe("Ask for the Managing Director");
    const likely = { finance_contact: "Ann Lee", finance_contact_role: "Director (FCA)", finance_contact_confidence: "Likely" };
    expect([presentedContact(likely), contactClues(likely)]).toEqual([true, []]);
    expect(filterRows([{ rank: 1, ...guess }], { query: "bob jones" }).length).toBe(1);   // clues are searchable
  });

  it("sorts and filters by the finance contact's job role, most senior first", () => {
    const person = (rank, role, conf = "Confirmed") => ({ rank, finance_contact: `P${rank}`, finance_contact_role: role, finance_contact_confidence: conf });
    const list = [
      person(1, "Finance Manager"), person(2, "Director"), person(3, "Group Finance Director", "Guess"),
      person(4, "Financial Controller"), { rank: 5 }, person(6, "Chief Financial Officer"),
      person(7, "Management Accountant"), person(8, "Head of Finance"), person(9, "Assistant Financial Controller"),
      person(10, "Commercial Finance Manager"), person(11, "Head of Logistics"),
    ];
    expect(list.map(roleGroup)).toEqual([
      "Finance Manager", "Other director", "No one named", "Financial Controller", "No one named",
      "CFO / Finance Director", "Accountant", "Head of Finance / Treasurer", "Financial Controller", "Finance Manager", "Other role",
    ]);
    // CFO/FD first, then head of finance, controllers, managers, accountants, other directors… (a Guess counts as no one)
    expect(sortRows(list, "role").map((r) => r.rank)).toEqual([6, 8, 4, 9, 1, 10, 7, 2, 11, 3, 5]);
    expect(filterRows(list, { role: "Finance Manager" }).map((r) => r.rank)).toEqual([1, 10]);
  });

  it("labels the latest scan's additions new and filters recent FX losses", () => {
    const list = [
      { rank: 1, first_seen: "2026-10-28T06:00:00+00:00", recent_fx_loss: "£150,512 FX loss, accounts filed 2026-09-12" },
      { rank: 2, first_seen: "2026-10-20T06:00:00+00:00" },
      { rank: 3 },
    ];
    const madeAt = "2026-10-28T06:00:00+00:00";
    expect(list.map((r) => isNew(r, madeAt))).toEqual([true, false, false]);
    expect(isNew(list[0], "")).toBe(false);
    expect(filterRows(list, { newOnly: true, madeAt }).map((r) => r.rank)).toEqual([1]);
    expect(filterRows(list, { fxLossOnly: true }).map((r) => r.rank)).toEqual([1]);
  });

  it("moves contacted companies off the list into the contacted view", () => {
    const list = [{ rank: 1, company_number: "01" }, { rank: 2, company_number: "02" }, { rank: 3, company_number: "03" }];
    const contacted = { "01": { at: "2026-10-27T09:00:00Z" }, "03": { at: "2026-10-28T09:00:00Z" } };
    expect(filterRows(list, { contacted }).map((r) => r.rank)).toEqual([2]);
    expect(filterRows(list, { query: "call back", notes: { "02": { text: "Call back in January" } } }).map((r) => r.rank)).toEqual([2]);
    expect(filterRows(list, { contacted, view: "contacted" }).map((r) => r.rank)).toEqual([1, 3]);
  });

  it("sorts by largest FX loss, then gains, then no figure", () => {
    const rows = [
      { rank: 1, fx_gain_loss_gbp: "-50000", turnover_gbp: "40000000" },
      { rank: 2, fx_gain_loss_gbp: "" },
      { rank: 3, fx_gain_loss_gbp: "120000" },
      { rank: 4, fx_gain_loss_gbp: "-900000", turnover_gbp: "60000000" },
      { rank: 5, fx_gain_loss_gbp: "30000" },
    ];
    expect(sortRows(rows, "fxLoss").map((r) => r.rank)).toEqual([4, 1, 3, 5, 2]);
    expect(fxShare(rows[3])).toBe("1.5% of turnover");
    expect(fxShare(rows[0])).toBe("0.1% of turnover");
    expect(fxShare({ fx_gain_loss_gbp: "-1000", turnover_gbp: "50000000" })).toBe("<0.1% of turnover");
    expect(fxShare(rows[2])).toBe("");
    expect(fxLine({ ...rows[3], fx_gain_loss_prior_gbp: "-400000" })).toBe("−£900k loss (1.5% of turnover; prior year −£400k)");
  });

  it("links each fact to the record it came from", () => {
    const r = {
      accounts_url: "https://ch/acc", fx_gain_loss_url: "https://ch/acc#page=22", incumbent_bank_url: "https://ch/charge",
      main_bank: "HSBC", incumbent_bank: "HSBC: all-assets debenture since 1 Jan 2020 (Companies House charges register)",
    };
    expect(bankUrl(r)).toBe("https://ch/charge");                                 // the bank holding the debenture
    expect(bankUrl({ ...r, main_bank: "Barclays" })).toBe("https://ch/acc");      // named in the accounts' Bankers line
    expect(factUrl(r, "FX loss of £420k on the latest accounts")).toBe("https://ch/acc#page=22");
    expect(factUrl(r, "New charge to Lloyds registered 3 months ago")).toBe("https://ch/charge");
    expect(factUrl(r, "Turnover grew 24% last year")).toBe("https://ch/acc");
    expect(factUrl(r, "New finance director appointed")).toBe("");
    expect(factUrl({}, "FX loss of £420k")).toBe("");                              // older lists: no link
  });

  it("gives each company its own page with every detail and the documents behind it", () => {
    expect(companyPath("SC123456")).toBe("/accounts/SC123456");
    expect(numberFromPath("/accounts/sc123456")).toBe("SC123456");
    expect(numberFromPath("/accounts")).toBe("");
    expect(numberFromPath("/accounts/../x")).toBe("");
    const r = {
      main_bank: "HSBC", incumbent_bank: "HSBC: all-assets debenture", incumbent_bank_url: "https://ch/charge",
      accounts_url: "https://ch/acc", fx_gain_loss_url: "https://ch/acc#page=22", fx_gain_loss_gbp: "-150512",
      turnover_gbp: "120000000", finance_contact_evidence: "CH occupation", companies_house_url: "https://ch/company/01",
    };
    const sections = Object.fromEntries(detailSections(r));
    expect(Object.keys(sections)).toEqual(["Banking", "FX exposure", "People"]);       // empty sections left out
    expect(sections.Banking[0]).toEqual(["Main bank", "HSBC", "https://ch/charge"]);
    expect(sections["FX exposure"][0]).toEqual(["FX gain/loss", "−£151k loss (0.1% of turnover; prior year n/a)", "https://ch/acc#page=22"]);
    expect(sourceDocuments(r).map(([label]) => label)).toEqual([
      "Latest filed accounts", "Accounts at the FX line", "Charge: HSBC", "Companies House record", "Filing history",
      "Charges register", "Officers", "Owners (PSCs)",
    ]);
    expect(sourceDocuments({ ...r, fx_gain_loss_url: "https://ch/acc" }).map(([l]) => l)).not.toContain("Accounts at the FX line");
  });

  it("searches Google for the company's finance director", () => {
    expect(googleFd(rows[0])).toBe("https://www.google.com/search?q=L.J.+FAIRBURN+AND+SON+finance+director");
    expect(googleFd({ company_name: "Babystyle Ltd." })).toBe("https://www.google.com/search?q=Babystyle+finance+director");
  });

  it("exports CSV that spreadsheets open as text, not formulas", () => {
    const csv = toCsv([{ notes: '=HYPERLINK("http://x","click")', fx_gain_loss_gbp: "-150512", opener: "-2+3", x: "@SUM(A1)" }],
                      ["notes", "fx_gain_loss_gbp", "opener", "x"]);
    expect(csv.split("\n")[1]).toBe(`"'=HYPERLINK(""http://x"",""click"")",-150512,'-2+3,'@SUM(A1)`);
  });

  it("exports CSV with quoting", () => {
    const csv = toCsv([rows[2]], ["company_name", "call_angle"]);
    expect(csv).toBe('company_name,call_angle\nQUATRA UK LTD,"Say ""hi"", then"');
  });
});


describe("recent FX filings", () => {
  const rows = [
    { company_number: "01234567", company_name: "ACME LTD", filed: "2026-11-04", filed_fx_score: 65, fx_gain_loss_gbp: "-420000",
      currencies_in_accounts: "USD (buys)", accounts_url: "https://ch/company/01234567/filing-history", currency: "USD" },
    { company_number: "SC123456", company_name: "GLEN FOODS LTD", filed: "October 2026", filed_fx_score: 20, fx_gain_loss_gbp: "15000" },
  ];
  it("filters by search, strong proof and FX loss", () => {
    expect(filterFilings(rows, { query: "usd" }).map((r) => r.company_number)).toEqual(["01234567"]);
    expect(filterFilings(rows, { query: "sc1234" }).map((r) => r.company_name)).toEqual(["GLEN FOODS LTD"]);
    expect(filterFilings(rows, { strongOnly: true })).toHaveLength(1);
    expect(filterFilings(rows, { lossOnly: true })[0].company_name).toBe("ACME LTD");
    expect(filterFilings(rows)).toHaveLength(2);
    expect(filterFilings([{ moved_up: "Moved up from small accounts (…)" }, {}], { movedOnly: true })).toHaveLength(1);
    expect(filterFilings([{ fx_mentions: ["Purchases are paid in US dollars."] }], { query: "dollars" })).toHaveLength(1);
  });
  it("puts owned-abroad companies (no local FX) a little lower when sorting strongest first", () => {
    const list = [{ company_number: "a", filed: "2026-10-01", filed_fx_score: 65, run_from_abroad: "Owned from Sweden (…) — pitch the UK team" },
      { company_number: "b", filed: "2026-09-01", filed_fx_score: 60, run_from_abroad: "" },
      { company_number: "c", filed: "2026-10-02", rank_score: 30, filed_fx_score: 55 }];
    expect(sortFilings(list).map((r) => r.company_number)).toEqual(["a", "b", "c"]);   // newest: as stored
    expect(sortFilings(list, "strongest").map((r) => r.company_number)).toEqual(["b", "a", "c"]);
    const hot = [{ rank: 1, filed_fx_score: "62", run_from_abroad: "Owned from Sweden — pitch the UK team" },
      { rank: 2, filed_fx_score: "55" }, { rank: 3, filed_fx_score: "20" }];
    expect(sortRows(hot, "hot").map((r) => r.rank)).toEqual([2, 1, 3]);   // lower, but still in its Strong group
  });
  it("links each fact to the filing and says when it was filed", () => {
    const row = filingRow(rows[0]);
    expect(row.fx_gain_loss_url).toBe(rows[0].accounts_url);
    expect(row.main_currency).toBe("USD");
    expect(fxFacts(row).map(([label]) => label)).toEqual(["Currencies", "FX gain/loss"]);
    expect(filedWhen("2026-11-04")).toBe("4 Nov 2026");
    expect(filedWhen("October 2026")).toBe("October 2026");
    expect(monthLabel("2026-09")).toBe("Sep 2026");
    expect(chCompanyUrl("11022760")).toBe("https://find-and-update.company-information.service.gov.uk/company/11022760");
    expect([isGroupFiling({ turnover_basis: "group" }), isGroupFiling({ also_filed: "X LTD (01)" }), isGroupFiling({})]).toEqual([true, true, false]);
    expect(turnoverSearch("CASTOLIN EUTECTIC LIMITED")).toBe("https://www.google.com/search?q=%22CASTOLIN%20EUTECTIC%22%20turnover");
    expect(filterFilings([{ company_name: "X", hmrc_trade: "imports in 9 of the last 12 months" }], { query: "imports" })).toHaveLength(1);
    expect(filterFilings([{ company_number: "A", turnover_gbp: "45000000" }, { company_number: "B", turnover_gbp: "450000000" },
      { company_number: "C", size_low_gbp: "21000000" }], { band: true }).map((r) => r.company_number)).toEqual(["A"]);
  });
});

describe("FX losses", () => {
  const list = [
    { company_number: "01", company_name: "LISTED LTD", fx_gain_loss_gbp: "-150000", fx_gain_loss_prior_gbp: "-40000", turnover_gbp: "30000000", accounts_filed_on: "2026-10-01", finance_contact: "Jane Smith" },
    { company_number: "02", company_name: "GAIN LTD", fx_gain_loss_gbp: "90000" },
  ];
  const filings = [
    { company_number: "01", company_name: "LISTED LTD", fx_gain_loss_gbp: "-150000", filed: "2026-10-01" },
    { company_number: "03", company_name: "NEW FIND LTD", fx_gain_loss_gbp: "-1200000", fx_gain_loss_prior_gbp: "50000", turnover_gbp: "60000000", filed: "September 2026", fx_forwards: "Forward contracts to buy US$2m" },
    { company_number: "04", company_name: "SMALL LOSS LTD", fx_gain_loss_gbp: "-8000", filed: "2026-11-04" },
  ];
  it("merges both lists, the main list's row first, gains left out", () => {
    const rows = lossRows(list, filings);
    expect(rows.map((r) => [r.company_number, r.onList])).toEqual([["01", true], ["03", false], ["04", false]]);
    expect(rows[0]).toMatchObject({ loss: 150000, prior: -40000, share: 0.005, filedOn: "2026-10-01" });
    expect(rows[1].filedOn).toBe("2026-09-01");
  });
  it("filters by size, recency, hedging and growth, and sorts", () => {
    const rows = lossRows(list, filings);
    expect(filterLosses(rows, { min: 50000 }).map((r) => r.company_number)).toEqual(["01", "03"]);
    expect(filterLosses(rows, { recentDays: 40, today: new Date("2026-11-08") }).map((r) => r.company_number)).toEqual(["01", "04"]);
    expect(filterLosses(rows, { unhedged: true }).map((r) => r.company_number)).toEqual(["01", "04"]);
    expect(filterLosses(rows, { grew: true }).map((r) => r.company_number)).toEqual(["01", "03"]);   // 150k > 40k; a loss after a gain
    expect(filterLosses(rows, { query: "jane" }).map((r) => r.company_number)).toEqual(["01"]);
    expect(filterLosses(rows, { band: true }).map((r) => r.company_number)).toEqual(["01", "03"]);   // 04: no turnover
    expect([inCoreBand({ turnover_gbp: "20000000" }), inCoreBand({ turnover_gbp: "300000001" }), inCoreBand({ size_low_gbp: "25000000" })])
      .toEqual([true, false, false]);
    expect(sortLosses(rows).map((r) => r.company_number)).toEqual(["03", "01", "04"]);
    expect(sortLosses(rows, "share").map((r) => r.company_number)).toEqual(["03", "01", "04"]);
    expect(sortLosses(rows, "newest").map((r) => r.company_number)).toEqual(["04", "01", "03"]);
    expect(hedgingNamed({ fx_today: "Uses forward contracts" })).toBe(true);
    expect(lossGrew({ loss: 10, prior: null })).toBe(false);
  });
});

describe("freshness strip", () => {
  const now = new Date("2026-11-09T08:00:00Z");
  it("shows each feed ok, stale, failed or not yet run", () => {
    const status = { jobs: {
      finder: { at: "2026-11-08T21:00:00Z", state: "ok", last_ok: "2026-11-08T21:00:00Z",
                search: [{ name: "tavily", used: 188, cap: 1000 }, { name: "serper", used: 40, cap: 0 }] },
      filings: { at: "2026-11-07T10:00:00Z", state: "failed", last_ok: "2026-11-06T10:00:00Z", run: "https://github.com/r" },
      market: { at: "2026-11-01T06:00:00Z", state: "ok", last_ok: "2026-11-01T06:00:00Z" },
    } };
    const lines = statusLines(status, now);
    expect(lines.map((l) => [l.job, l.level])).toEqual([["finder", "ok"], ["filings", "failed"], ["market", "stale"], ["audit", "unknown"], ["alerts", "unknown"]]);
    expect(lines[0].text).toBe("updated 11h ago");
    expect(lines[1].text).toBe("last run failed 46h ago · last good 3 days ago");
    expect(searchAllowance(status)).toBe("Tavily 812 of 1,000 · Serper 40 used (no cap)");
    expect(searchAllowance({})).toBe("");
  });
  it("turns the finder amber when contact searches are blocked, saying why", () => {
    const finder = { at: "2026-11-08T21:00:00Z", state: "ok", last_ok: "2026-11-08T21:00:00Z", search_waiting: 1296, search_problems: [
      { name: "search1api", why: "HTTP 401 (Unauthorized: Invalid bearer credential)" },
      { name: "tavily", why: "monthly allowance of 1,000 used" },
      { name: "serper", why: "3 temporary failures in a row (last: HTTP 400 (Not enough credits))" }] };
    const [line] = statusLines({ jobs: { finder } }, now);
    expect(line.level).toBe("stale");
    expect(line.text).toBe("updated 11h ago · contact searches blocked (1,296 waiting): Search1api key rejected · Tavily month's allowance used · Serper out of credits");
    expect(line.note).toContain("search1api: HTTP 401");
    expect(searchBlocked({ search_problems: [] })).toBe("");
  });
});

describe("Call today", () => {
  const today = new Date("2026-11-09");
  const list = [
    { company_number: "L1", company_name: "LOSS LTD", turnover_gbp: "40000000", filed_fx_score: 70, recent_fx_loss: "£200,000 FX loss, accounts filed 2026-10-01",
      fx_gain_loss_gbp: "-200000", accounts_filed_on: "2026-10-01", finance_contact: "Jane Smith", finance_contact_role: "Finance Director", finance_contact_confidence: "Verified" },
    { company_number: "L2", company_name: "TRIGGER LTD", turnover_gbp: "90000000", filed_fx_score: 120, triggers: "new owner Acme Bidco Limited (2026-03) | new charge (2026-08)" },
    { company_number: "L3", company_name: "BIG LTD", turnover_gbp: "400000000", filed_fx_score: 120, triggers: "new charge (2026-08)" },
    { company_number: "L4", company_name: "WEAK LTD", turnover_gbp: "40000000", filed_fx_score: 30, recent_fx_loss: "x" },
    { company_number: "L5", company_name: "QUIET LTD", turnover_gbp: "40000000", filed_fx_score: 90 },
    { company_number: "L6", company_name: "OUT LTD", turnover_gbp: "40000000", filed_fx_score: 90, triggers: "t", qualified: "Out" },
  ];
  const filings = [
    { company_number: "F1", company_name: "FILED LTD", turnover_gbp: "30000000", filed_fx_score: 100, fx_gain_loss_gbp: "-80000", filed: "2026-09-15" },
    { company_number: "F2", company_name: "OLD LOSS LTD", turnover_gbp: "30000000", filed_fx_score: 100, fx_gain_loss_gbp: "-80000", filed: "January 2026" },
    { company_number: "L1", company_name: "LOSS LTD", turnover_gbp: "40000000", filed_fx_score: 70, fx_gain_loss_gbp: "-200000", filed: "2026-10-01" },
  ];
  it("keeps £20m–£300m, strong FX proof, a recent loss or trigger; highest lead score first; says why", () => {
    const rows = callToday(list, filings, { today });
    expect(rows.map((r) => r.company_number)).toEqual(["L1", "F1", "L2"]);   // by lead score (FX losses score most)
    expect(rows[0].lead_score).toBeGreaterThanOrEqual(rows[1].lead_score);
    expect(rows[1].lead_score).toBeGreaterThanOrEqual(rows[2].lead_score);
    expect(rows[0].why[0]).toBe("FX loss of £200k in accounts filed 1 Oct 2026");
    expect(rows[2].why[0]).toBe("new owner Acme Bidco Limited (2026-03)");
    expect(rows[1].onList).toBe(false);
    expect(callToday(list, filings, { today, max: 1 })).toHaveLength(1);
  });
  it("fills the lead checklist from the records; CRM checked is a manual tick", () => {
    const items = leadChecklist(list[1], { L2: { crm: "2026-11-10T09:00:00Z" } });
    expect(items.map((i) => [i.key, i.state])).toEqual([["owner", "check"], ["band", "yes"], ["abroad", "check"], ["change", "yes"],
      ["fx", "yes"], ["reason", "yes"], ["crm", "yes"]]);
    expect(items[3].detail).toBe("new owner Acme Bidco Limited (2026-03)");
    const abroad = leadChecklist({ company_number: "X", run_from_abroad: "Owned from Sweden (CLOETTA AB) — pitch the UK team", turnover_gbp: "400000000",
      turnover_regions: "UK £5m · Europe £3m" });
    expect(abroad.map((i) => i.state)).toEqual(["warn", "no", "yes", "no", "no", "no", "check"]);
    expect(checklistLine(abroad)).toBe("! Ownership · ✗ Turnover £20m–£300m or £5m+ FX · ✓ International activity · ✗ Business change / trigger · ✗ Likely FX need · ✗ Reason to contact · ? CRM checked");
  });
  it("lists every reason not to progress; serious ones keep a company off Call today", () => {
    const r = { turnover_gbp: "40000000", filed_fx_score: 60, own_bank_client: "yes", fx_today: "Uses an FX provider: Ebury",
      accounts_filed_on: "2025-06-01", group_companies_in_list: "2", run_from_abroad: "Owned from Sweden (CLOETTA AB) — pitch the UK team" };
    expect(reasonsNotToProgress(r, { today }).map((x) => x.text)).toEqual([
      "Owned from abroad (CLOETTA AB, Sweden) — kept in the Foreign-owned tab, out of the other lists",
      "Owned from Sweden (CLOETTA AB) — FX may be run by the parent",
      "Already banks with Investec — check the CRM owner before contact",
      "Already uses an FX provider: Ebury — a competitive pitch",
      "Latest accounts filed 1 Jun 2025 — look for newer ones",
      "2 group companies on your list — one call for the group"]);
    expect(reasonsNotToProgress({ turnover_gbp: "40000000" }).filter((x) => x.serious).map((x) => x.text)).toEqual(["No FX in its filed accounts"]);
    const usd = { turnover_foreign_gbp: "60000000", reporting_currency: "Accounts kept in dollars (turnover US$77m)", filed_fx_score: 35 };
    expect(inCoreBand(usd)).toBe(true);
    expect(reasonsNotToProgress(usd).map((x) => x.text)).toEqual(["Turnover filed in another currency — the £ size is an estimate at a rough rate"]);
    expect(leadChecklist(usd)[1].detail).toBe("≈£60.0m (filed in dollars)");
    const held = { ...list[1], company_number: "L9", turnover_check: "x", qualified: "Out" };
    expect(callToday([held], [], { today })).toEqual([]);
  });
  it("exports the columns Cognism matches on", () => {
    expect(splitName("Mr Samuel James Whitfield")).toEqual({ first: "Samuel", last: "Whitfield" });
    expect(domainOf("https://www.acme.co.uk/about")).toBe("acme.co.uk");
    const row = cognismRow({ ...list[0], website: "www.loss.co.uk", postcode: "LS1 4AP", finance_contact_linkedin: "https://uk.linkedin.com/in/jane-smith" });
    expect(row).toMatchObject({ company_name: "LOSS LTD", domain: "loss.co.uk", first_name: "Jane", last_name: "Smith", job_title: "Finance Director",
      linkedin_url: "https://uk.linkedin.com/in/jane-smith", role_to_find: "Finance Director / CFO", country: "United Kingdom" });
    const guess = cognismRow({ company_number: "X1", company_name: "G LTD", finance_contact: "A B", finance_contact_confidence: "Guess", no_fd_likely: "yes",
      finance_contact_linkedin: "https://www.google.com/search?q=x" });
    expect([guess.first_name, guess.linkedin_url, guess.role_to_find]).toEqual(["", "", "Managing Director"]);
    expect(cognismCsv([list[0]]).split("\n")[0]).toBe("company_and_fd,company_name,domain,first_name,last_name,job_title,linkedin_url,email,direct_phone,mobile,role_to_find,country,postcode,company_number,turnover_gbp,why_fx,notes,companies_house_url");
  });
  it("gives one copy-ready cell: company and finance director, or who to ask for", () => {
    expect(companyAndFd(list[0])).toBe("LOSS LTD – Jane Smith, Finance Director");
    expect(companyAndFd({ company_name: "X LTD" })).toBe("X LTD – ask for the Finance Director");
    expect(companyAndFd({ company_name: "Y LTD", no_fd_likely: "yes", finance_contact: "A B", finance_contact_confidence: "Guess" })).toBe("Y LTD – ask for the Managing Director");
  });
});

describe("finance charts", () => {
  it("reads figures, regions, turnover years and the size scale", () => {
    expect([parseMoney("£56m"), parseMoney("£3.3m"), parseMoney("£850k"), parseMoney("£1.2bn"), parseMoney("12,000")]).toEqual([56e6, 3.3e6, 850e3, 1.2e9, 12000]);
    expect(Number.isNaN(parseMoney("n/a"))).toBe(true);
    expect(regionBars({ turnover_regions: "Europe £3.3m · United Kingdom £56m · Rest of the world £0" })).toEqual(
      [{ region: "United Kingdom", value: 56e6 }, { region: "Europe", value: 3.3e6 }]);
    expect(turnoverYears({ turnover_gbp: "46000000", turnover_growth: "+15%" })).toEqual({ now: 46e6, prior: 40e6, growth: 15 });
    expect(turnoverYears({ turnover_gbp: "46000000" }).prior).toBe(0);
    expect([sizePosition(1e6), sizePosition(1e9), sizePosition(5e10), sizePosition(0)]).toEqual([0, 1, 1, null]);
    expect(sizePosition(31.6227766e6)).toBeCloseTo(0.5, 3);
  });
});

describe("Lead score", () => {
  const today = new Date("2026-11-10T12:00:00Z");
  const niches = nicheTiers({ a: { name: "Nut, seed & dried fruit importers", score: 22.8, hit_rate: 34.8, verdict: "keep" },
                              b: { name: "Slow niche", score: 1.0, hit_rate: 1.0, verdict: "keep" } });
  it("adds points for an FX loss, a recent filing, the niche, a new FD, subsidiaries and the band, and says why", () => {
    const r = { company_number: "N1", filed_fx_score: 60, fx_gain_loss_gbp: "-320000", accounts_filed_on: "2026-10-01",
      fx_niche: "Nut, seed & dried fruit importers", subsidiaries_abroad: "Spain (EUR)", turnover_gbp: "45000000", fx_today: "Doesn't hedge" };
    const signals = { N1: [{ kind: "news_fd", at: "2026-11-01T07:00:00", title: "In the news: new finance director" }] };
    const s = leadScore(r, { today, niches, signals });
    expect(Object.fromEntries(s.parts.map(([why, p]) => [why.split(" (")[0].split(":")[0], p]))).toEqual({
      "Strong FX proof in its filings": 12, "FX loss of £320k": 30, "… in accounts filed 1 Oct 2026": 10, "Niche": 15,
      "FX loss with no hedging named — the clearest need": 10,
      "New finance director": 20, "Subsidiaries abroad": 10, "Turnover £20m–£300m": 10, "No hedging named — probably on the bank's rate": 5,
      "Hit list": 15 });
    expect([s.fit, s.timing, s.score]).toEqual([92, 45, 61]);   // fit 12+30+15+10+10+5+10, now 10+20+15; 20 + 0.3×92 + 0.3×45 (strong FX proof 20 until 1 Dec 2026)
    expect(s.flags).toMatchObject({ recentLoss: true, newFd: true, hit: true });
    expect(leadLine(s)).toMatch(/^Score 61 \(Fit 92 · Now 45\): Strong FX proof in its filings \(60\) \+12 · FX loss of £320k \+30/);
  });
  it("counts a new FD from the triggers, other changes once, and owned abroad lower", () => {
    const r = { company_number: "N2", filed_fx_score: 20, triggers: "New finance director appointed 2026-10-12 | new charge to HSBC (2026-09)",
      run_from_abroad: "Owned from Sweden (X AB) — pitch the UK team", fx_niche: "Slow niche", accounts_filed_on: "2026-09-20" };
    const s = leadScore(r, { today, niches });
    const why = s.parts.map(([w]) => w);
    expect(why).toContain("New finance director: New finance director appointed 2026-10-12");
    expect(why).toContain("New borrowing / lender: new charge to HSBC (2026-09)");   // a new lender counts 15 (16 Nov 2026)
    expect(why).toContain(`Accounts just filed (${filedWhen("2026-09-20")})`);
    expect(s.parts.find(([w]) => w.startsWith("Owned abroad"))[1]).toBe(-10);
    expect(s.parts.some(([w]) => w.startsWith("Niche"))).toBe(false);   // a poorly measured niche adds nothing
  });
  it("ignores alerts older than the window and sorts the list by score", () => {
    const old = { N3: [{ kind: "new_fd", at: "2026-01-01T00:00:00", title: "x" }] };
    expect(leadScore({ company_number: "N3" }, { today, signals: old }).score).toBe(0);
    const rows = withLeadScores([{ company_number: "A", rank: 1 }, { company_number: "B", rank: 2, filed_fx_score: 55 }], { today });
    expect(sortRows(rows, "lead").map((r) => r.company_number)).toEqual(["B", "A"]);
    expect(rows[1].lead_reasons).toBe("Strong FX proof in its filings (55) +12; No hedging named — probably on the bank's rate +5");
  });
});

describe("Deals in the lead score", () => {
  const today = new Date("2026-11-12T12:00:00Z");
  it("scores buying companies, PE deals, funding and a new FD named in the accounts; the hit list needs a recent loss", () => {
    const r = { company_number: "D1", fx_gain_loss_gbp: "-120000", accounts_filed_on: "2026-10-20", acquisitions: "Hoffmann GmbH (abroad)",
      new_fd_in_accounts: "Finance director appointed 2 June 2026" };
    const signals = { D1: [{ kind: "pe_buyout", at: "2026-10-01", title: "Bought by private equity: WIDGET BIDCO LIMITED" },
                           { kind: "news_funding", at: "2026-11-01T07:00:00", title: "In the news: just raised funding" }] };
    const s = leadScore(r, { today, signals });
    const why = Object.fromEntries(s.parts.map(([w, p]) => [w.split(":")[0], p]));
    expect(why).toMatchObject({ "New finance director": 20, "Buying companies": 15, "Private-equity deal": 15, "Just raised funding": 10, "Hit list": 15 });
    expect(s.flags.hit).toBe(true);
    const old = leadScore({ ...r, accounts_filed_on: "2025-12-01", new_fd_in_accounts: "Finance director appointed 2 June 2024" }, { today });
    expect(old.flags).toMatchObject({ recentLoss: false, newFd: false, buying: true, hit: false });
    expect(appointedIso("appointed 3rd March 2026")).toBe("2026-03-03");
    expect(appointedIso("appointed 03/04/2026")).toBe("2026-04-03");
  });
});

describe("Fit and Timing (15 Nov 2026)", () => {
  const today = new Date("2026-11-15T12:00:00Z");
  it("splits the reasons: who fits ranks on timing, one that doesn't fit ranks below them all", () => {
    const fits = { company_number: "A", filed_fx_score: 60, turnover_gbp: "50000000", fx_gain_loss_gbp: "-80000" };
    const s = leadScore(fits, { today });
    expect([s.fit, s.timing]).toEqual([57, 0]);   // strong proof 12, loss 20, band 10, no hedging named 5, loss + no hedging 10
    expect(s.parts.every(([, , c]) => c === "fit")).toBe(true);
    const now = leadScore({ ...fits, accounts_filed_on: "2026-10-20" }, { today });
    expect(now.fit).toBe(57);
    expect(now.timing).toBe(10);   // the FX loss filed lately
    expect(now.score).toBeGreaterThan(s.score);
    const news = leadScore({ company_number: "B" }, { today, signals: { B: [{ kind: "news_fd", at: "2026-11-10T07:00:00", title: "new FD" }] } });
    expect([news.fit, news.timing]).toEqual([0, 20]);
    expect(news.score).toBeLessThan(s.score);   // news without fit stays below a lead that fits
    expect(FIT.min).toBeGreaterThan(0);
  });
});

describe("Private equity and new finance directors (15 Nov 2026)", () => {
  const today = new Date("2026-11-15T12:00:00Z");
  it("scores PE-backed companies from the register, the accounts, buyout debt or the owner chain — once", () => {
    const own = { company_number: "P1", pe_backed: "ACME BIDCO LIMITED", pe_backed_evidence: "its owner ACME BIDCO LIMITED is a buyout vehicle" };
    expect(leadScore(own, { today }).parts.map((p) => p.slice(0, 2))).toContainEqual(["PE-backed: ACME BIDCO LIMITED — buyout lenders usually require a hedging policy", 10]);
    expect(leadScore(own, { today }).flags.peBacked).toBe(true);
    expect(peBackedOf({ company_number: "P2", pe_sponsor: "LDC (Managers) Limited", pe_sponsor_evidence: "ultimately controlled by funds managed by LDC" }).why)
      .toContain("accounts: ultimately controlled");
    setKnownGroups({ P3: { top: "T1", hops: 2, pe: { name: "WIDGET TOPCO LIMITED", hops: 3 } } });
    expect(peBackedOf({ company_number: "P3" })).toEqual({ name: "WIDGET TOPCO LIMITED", why: "WIDGET TOPCO LIMITED owns it, 3 levels up the ownership register" });
    expect(filterRows([{ company_number: "P3" }, { company_number: "P4" }], { peOnly: true }).map((r) => r.company_number)).toEqual(["P3"]);
    setKnownGroups({});
    expect(peBackedOf({ company_number: "P5", owner: "Owned by ACME TOPCO LIMITED (UK, 01234567) — private-equity backed" }).name).toBe("ACME TOPCO LIMITED");
    expect(peBackedOf({ company_number: "P6", owner: "Owned by ACME HOLDINGS LIMITED (UK, 01234567)" })).toBeNull();
    // a fresh PE deal scores 15 instead, not both
    const deal = leadScore(own, { today, signals: { P1: [{ kind: "pe_debt", at: "2026-11-10", title: "Buyout-style debt: a new charge to private-credit lender" }] } });
    const why = deal.parts.map(([w]) => w.split(":")[0]);
    expect(why).toContain("Private-equity deal");
    expect(why).not.toContain("PE-backed");
  });
  it("counts a finance director advert as a new FD, with its own reason and timely line", () => {
    const signals = { F1: [{ kind: "hiring_fd", at: "2026-11-10T07:00:00", title: "Hiring a finance director: Finance Director" }] };
    const s = leadScore({ company_number: "F1" }, { today, signals });
    expect(s.flags.newFd).toBe(true);
    expect(s.parts.map((p) => p.slice(0, 2))).toContainEqual(["Hiring a finance director (Finance Director, 2026-11-10)", 20]);
    expect(timelyReason({ lead_flags: s.flags })).toBe("Hiring a finance director (Finance Director, 2026-11-10)");
    expect(filterRows([{ company_number: "F1", lead_flags: s.flags }, { company_number: "F2", lead_flags: {} }], { newFdOnly: true }).length).toBe(1);
  });
});

describe("Industry from the sector code", () => {
  it("names the industry, wholesale by what it sells, for list and filings rows", () => {
    expect(industryOf({ sic_codes: "46310 | 10890" })).toBe("Wholesale: food, drink & tobacco");
    expect(industryOf({ sic: ["28290"] })).toBe("Manufacturing: machinery");
    expect(industryOf({ sic: ["01110"] })).toBe("Farming, forestry & fishing");
    expect(industryOf({ sic_codes: "52290" })).toBe("Transport, logistics & freight");
    expect(industryOf({})).toBe("Other / not known");
    expect(filterRows([{ company_number: "1", sic: ["28290"] }, { company_number: "2", sic: ["47110"] }], { industry: "Retail" })
      .map((r) => r.company_number)).toEqual(["2"]);
  });
});

describe("Websites for Cognism", () => {
  it("Known websites fill the Cognism exports; the company list keeps only companies with a website", () => {
    setKnownSites({ "01234567": "https://www.acme.co.uk/" });
    const rows = [{ company_number: "01234567", company_name: "ACME LIMITED", lead_score: 90 }, { company_number: "07654321", company_name: "NOSITE LIMITED" }];
    expect(cognismRow(rows[0]).domain).toBe("acme.co.uk");
    expect(cognismRow({ ...rows[0], website: "https://own.com/" }).domain).toBe("own.com");
    const list = cognismCompanyRows(rows);
    expect(list.length).toBe(1);
    expect(list[0].domain).toBe("acme.co.uk");
    expect(list[0].role_to_find).toMatch(/Finance Director; CFO/);
    setKnownSites({});
});
});

describe("UK in the name (15 Nov 2026)", () => {
  it("finds UK as a word anywhere in the name, and holds those leads out of the other lists", () => {
    for (const n of ["ACME UK LIMITED", "ACME (UK) LTD", "ACME U.K. LIMITED", "UK FOODS LIMITED", "ACME UK HOLDINGS LTD"]) expect(ukNamed({ company_name: n }), n).toBe(true);
    for (const n of ["UKAY LIMITED", "PUK FOODS LTD", "DUKE STREET LTD", "ACME LIMITED"]) expect(ukNamed({ company_name: n }), n).toBe(false);
    expect(reasonsNotToProgress({ company_name: "ACME UK LIMITED", filed_fx_score: 60, turnover_gbp: "50000000" }).some((x) => x.serious)).toBe(true);
  });
});

describe("A name ending in UK scores lower", () => {
  const base = { company_number: "1", fx_gain_loss_gbp: "-300000", filed_fx_score: 60 };
  const score = (r) => leadScore({ ...base, ...r }).fit;
  it("takes 10 off ACME UK LIMITED / (UK) LTD / (GB) LIMITED, not ACME LIMITED", () => {
    const plain = score({ company_name: "ACME LIMITED" });
    for (const name of ["ACME UK LIMITED", "ACME (UK) LTD", "ACME U.K. LIMITED", "ACME (GB) LIMITED"]) expect(score({ company_name: name })).toBe(plain - 10);
    expect(score({ company_name: "UKAY LIMITED" })).toBe(plain);
  });
  it("not twice when the register already shows the overseas owner, and not for a family-owned company", () => {
    const abroad = score({ company_name: "ACME LIMITED", run_from_abroad: "Owned from Germany (ACME GMBH)" });
    expect(score({ company_name: "ACME UK LIMITED", run_from_abroad: "Owned from Germany (ACME GMBH)" })).toBe(abroad);
    expect(score({ company_name: "PEERS HARDY (UK) LIMITED", owner: "Owned by 3 individuals" })).toBe(score({ company_name: "ACME LIMITED" }));
    expect(ukArmName({ company_name: "ACME UK LIMITED", owners: "J Smith (individual, England)" })).toBe(false);
  });
});

describe("Groups", () => {
  it("one row per group, the best lead standing for it; the Cognism list named and addressed as the group", () => {
    setKnownGroups({ "1": { top: "9", top_name: "ACME GROUP LIMITED", hops: 1, abroad: "" }, "2": { top: "9", top_name: "ACME GROUP LIMITED", hops: 2, abroad: "" } });
    setKnownSites({ "9": "https://www.acmegroup.com/", "1": "https://acme-uk.co.uk/" });
    const rows = [{ company_number: "1", company_name: "ACME UK LIMITED", lead_score: 50 },
                  { company_number: "2", company_name: "ACME FOODS LIMITED", lead_score: 80 },
                  { company_number: "3", company_name: "SOLO LIMITED", lead_score: 60, website: "https://solo.co.uk" }];
    const one = collapseGroups(rows);
    expect(one.map((r) => r.company_number)).toEqual(["2", "3"]);
    expect(one[0].group_members).toEqual([{ company_number: "1", company_name: "ACME UK LIMITED" }]);
    const list = cognismCompanyRows(rows);
    expect(list.map((r) => [r.company_name, r.domain, r.registered_company])).toEqual([
      ["ACME GROUP LIMITED", "acmegroup.com", "ACME FOODS LIMITED"], ["SOLO LIMITED", "solo.co.uk", "SOLO LIMITED"]]);
    expect(list[0].group_companies).toBe("ACME UK LIMITED");
    setKnownGroups({}); setKnownSites({});
  });
});

describe("Moments in the lead score", () => {
  const today = new Date("2026-11-14T12:00:00Z");
  const sig = (kind, at, title, detail = "") => ({ kind, at, title, detail });
  it("fades a moment with age: full for 30 days, half by 90, gone after 120", () => {
    expect(fade("2026-11-01", today)).toBe(1);
    expect(fade("2026-08-16", today)).toBeCloseTo(0.5, 1);
    expect(fade("2026-08-01", today)).toBe(0.5);
    expect(fade("2026-06-01", today)).toBe(0);
    expect(fade("", today)).toBe(0);
  });
  it("counts a funding round once (not its parts), a bank switch, customs and register moments", () => {
    const signals = { M1: [
      sig("funding_round", "2026-11-05T09:00:00", "Funding round likely: new shares + new articles"),
      sig("shares_allotted", "2026-11-05T09:00:00", "New shares issued (money coming in)"),
      sig("articles_changed", "2026-10-20T09:00:00", "New articles / share classes (often a funding round or deal)"),
      sig("bank_switch", "2026-11-02T09:00:00", "Changed bank: Barclays → HSBC"),
      sig("new_charge", "2026-11-02T09:00:00", "New bank charge (refinancing)"),
      sig("new_trader", "2026-11-01", "New to importing / exporting (HMRC)", "imports from Aug 2026"),
      sig("trade_up", "2026-11-01", "Customs trade growing (HMRC)"),
      sig("auditor_changed", "2026-09-01T09:00:00", "Auditor resigned or changed"),
    ] };
    const s = leadScore({ company_number: "M1" }, { today, signals });
    const got = Object.fromEntries(s.parts.map(([w, p]) => [w.split(":")[0], p]));
    expect(got).toMatchObject({ "Funding round likely": 15, "Changed bank": 15, "New to importing / exporting (HMRC)": 20 });
    expect(got["Auditor resigned or changed (2026-09-01)"]).toBe(5);    // 74 days old: 8 faded to 5
    expect(s.parts.some(([w]) => /^New shares|^New articles|^Customs trade growing|^Change: /.test(w))).toBe(false);
    expect(s.flags.moment).toBe("New to importing / exporting (HMRC)");
  });
  it("reads the accounts' own changes and the company's currency moving", () => {
    const r = { company_number: "M2", overseas_turnover_share: "38%", overseas_turnover_share_prior: "20%", fx_gain_loss_gbp: "-60000",
      fx_gain_loss_prior_gbp: "15000", fx_forwards: "Forward contracts to buy US$4m",
      fx_forwards_evidence: '"The forward contracts mature within one year" (p23)', main_currency: "USD", currency_source: "forward contracts in the accounts" };
    expect(accountsMoments(r).map(([p, w]) => [p, w.split(":")[0]])).toEqual([[10, "Overseas sales up"], [10, "FX swung from a £15k gain to a £60k loss"],
      [5, "Forward contracts maturing within a year — renewal coming"]]);
    const moves = movesByCurrency({ as_of: "2026-11-13", currencies: [{ code: "USD", changes: { "1w": -3.4, "1m": -1 } }, { code: "EUR", changes: { "1w": 1, "1m": 2 } }] });
    const s = leadScore(r, { today, moves });
    expect(s.parts.find(([w]) => w.startsWith("Its currency moved")).slice(0, 2)).toEqual(["Its currency moved: the pound down 3.4% against USD in a week", 10]);
    expect(ownCurrency({ main_currency: "USD", currency_source: "niche default (not the company's documents)" })).toBe("");
    expect(leadScore({ ...r, main_currency: "EUR" }, { today, moves }).parts.some(([w]) => w.startsWith("Its currency"))).toBe(false);
  });
  it("holds off a company with an insolvency filing or a winding-up petition", () => {
    const signals = { M3: [sig("petition", "2026-11-06T07:00:00", "Winding-up petition (Gazette)")] };
    const r = { company_number: "M3", filed_fx_score: 70, turnover_gbp: "40000000" };
    expect(leadScore(r, { today, signals }).parts.find(([w]) => w.includes("hold off"))[1]).toBe(-60);
    setKnownSignals(signals);
    expect(reasonsNotToProgress(r, { today }).find((x) => x.serious).text).toMatch(/^Winding-up petition \(Gazette\) \(2026-11-06\) — hold off/);
    setKnownSignals({});
    expect(reasonsNotToProgress(r, { today }).some((x) => /hold off/.test(x.text))).toBe(false);
  });
  it("lists every factor as a chip: reasons to call now first, the minuses last (Zac, 29 Nov 2026)", () => {
    const r = { lead_parts: [["Strong FX proof in its filings (70)", 20, "fit"], ["FX loss of £96k", 20, "fit"],
      ["… in accounts filed 3 Nov 2026", 10, "timing"], ["FX loss with no hedging named — the clearest need", 10, "fit"],
      ["New finance director (Sam Whitfield, appointed 2026-10-01)", 20, "timing"], ["Owned abroad: ask where FX is decided", -10, "fit"],
      ["Naturally hedged, its accounts say — little need for an FX desk", -99, "stop"]] };
    expect(leadFacts(r).map((f) => [f.text, f.points, f.kind])).toEqual([
      ["New FD: Sam Whitfield, appointed 2026-10-01", 20, "now"],
      ["£96k FX loss (filed 3 Nov), no hedging", 40, "fit"],
      ["Strong FX proof (70)", 20, "fit"],
      ["Naturally hedged", -99, "minus"],
      ["Owned abroad: ask where FX is decided", -10, "minus"]]);
    expect(leadFacts({})).toEqual([]);
  });
  it("scores a UK hub for other countries and money run here (strategic review, 29 Nov 2026)", () => {
    const r = { company_number: "H1", filed_fx_score: 60, turnover_gbp: "40000000",
      regional_role: "Spare parts / service hub | Intercompany settlements", regional_role_kind: "treasury hub" };
    const parts = leadScore(r, { today }).parts;
    expect(parts.find(([w]) => w.startsWith("UK hub for other countries"))).toEqual(["UK hub for other countries: Spare parts / service hub", 10, "fit"]);
    expect(parts.find(([w]) => w.startsWith("Runs money here"))).toEqual(["Runs money here: Intercompany settlements", 12, "fit"]);
    const signals = { H1: [sig("hiring_treasury", "2026-11-10T07:00:00", "Hiring with treasury duties (executes FX): Financial Controller")] };
    expect(leadScore(r, { today, signals }).parts.find(([w]) => w.startsWith("Hiring with treasury duties"))[1]).toBe(12);
  });
  it("finds a lookalike by business model in another industry (strategic review, 29 Nov 2026)", () => {
    const base = { turnover_gbp: "60000000", overseas_turnover_share: "55%", subsidiaries_abroad: "Germany, USA",
      regional_role: "Spare parts / service hub", regional_role_kind: "hub", fx_forwards: "Forward contracts of $3m", turnover_growth: "+25%" };
    const good = { ...base, company_number: "G1", company_name: "ACME MACHINERY LIMITED", sic_codes: ["28290"], fx_niche: "Machinery" };
    const other = { ...base, company_number: "C1", company_name: "EXAMPLE LAB SYSTEMS LIMITED", sic_codes: ["26511"], fx_niche: "Lab instruments", turnover_gbp: "75000000" };
    const domestic = { company_number: "C2", company_name: "EXAMPLE BUILDERS LIMITED", sic_codes: ["41201"], turnover_gbp: "60000000", fx_forwards: "Forward contracts of £1m" };
    const verdicts = { G1: { verdict: "good", at: "2026-11-20T10:00:00Z" } };
    const likes = likeGoodLeads([good, other, domestic], {}, verdicts, {});
    expect(likes.C1).toMatchObject({ like: "G1", by: "model" });
    expect(likes.C1.same).toEqual(expect.arrayContaining(["30%+ of sales abroad", "subsidiaries abroad", "a UK hub for other countries"]));
    expect(likes.C2).toBeUndefined();   // no international traits shared: size and hedging alone aren't a business model
    const parts = leadScore(other, { today, likes }).parts;
    expect(parts.find(([w]) => w.startsWith("Same business model"))[1]).toBe(6);
    expect(modelMatch(modelProfile(good), modelProfile(domestic)).score).toBe(0);
  });
  it("splits Today's list into blocks of each kind of lead and counts how each block's leads were marked (Zac, 29 Nov 2026)", () => {
    const lead = (n, score, extra = {}) => ({ company_number: n, company_name: `CO ${n} LIMITED`, lead_score: score, lead_fit: 60,
      filed_fx_score: 60, turnover_gbp: 40e6, ...extra });
    const niche = [["Niche: Timber (40% of its companies prove FX)", 15, "fit"]];
    const rows = [lead("A", 90, { lead_parts: niche, lead_flags: { newFd: true } }), lead("B", 80, { lead_parts: niche }),
      lead("C", 70, { found_via: "job advert: Financial Controller", lead_parts: niche }), lead("D", 60, { lead_parts: niche, lead_flags: { recentLoss: true } }),
      lead("E", 50, { lead_parts: niche })];
    const blocks = todaysBlocks(rows, {}, 2);
    expect(blocks.map((b) => [b.key, b.rows.map((r) => r.company_number)])).toEqual([
      ["niche", ["B", "E"]], ["fd", ["A"]], ["jobs", ["C"]], ["loss", ["D"]]]);   // each lead once, narrowest sign first
    const verdicts = { A: { verdict: "good", at: "2026-11-30T10:00:00Z" }, B: { verdict: "not_fit", at: "2026-11-30T10:05:00Z" } };
    const checks = { C: { review: "skip", review_at: "2026-11-30T10:10:00Z" }, D: { review: "open", review_at: "2026-11-20T10:00:00Z" } };
    const res = Object.fromEntries(blockResults(rows, { checks, verdicts }, "2026-11-30").map((b) => [b.key, b]));
    expect(res.fd).toMatchObject({ marked: 1, good: 1, rate: 100 });
    expect(res.niche).toMatchObject({ marked: 3, good: 1, bad: 1, neutral: 1, rate: 50 });   // A, B, C all top of a niche
    expect(res.loss).toMatchObject({ marked: 0, rate: null });   // D was marked before the date
  });
  it("matches rows copied straight from Excel, and keeps a whole pasted list off the day's counts (Zac, 2 Dec 2026)", () => {
    const rows = [{ company_number: "01234567", company_name: "ACME TRADING LIMITED" }, { company_number: "SC123456", company_name: "KUMO WIDGETS LTD" },
      { company_number: "07654321", company_name: "LONDONDERRY FOODS LIMITED" }];
    const paste = ["Company name\tCompany number\tTown", "Acme Trading Ltd\t1234567\tLeeds", "Kumo Widgets Limited\t\tLondon",
      "Unknown Co Ltd\t09999999\tLondon", "Someone Else\t\tLondon"].join("\n");
    const { matched, unmatched } = matchCompanies(paste, rows);
    expect(matched.map((m) => [m.text, m.row.company_number])).toEqual([["Acme Trading Ltd", "01234567"], ["Kumo Widgets Limited", "SC123456"]]);
    // the header and the unknowns stay unmatched — a town in another column never prefix-matches "LONDONDERRY …"
    expect(unmatched).toEqual(["Company name", "Unknown Co Ltd", "Someone Else"]);
    expect(matchCompanies("Londonderry", rows).matched.map((m) => m.row.company_number)).toEqual(["07654321"]);   // one name on its own still can
    const today = "2026-12-03";
    const checks = { "01234567": { review: "open", review_at: `${today}T08:00:00Z`, bulk: true }, SC123456: { review: "open", review_at: `${today}T09:00:00Z` } };
    const verdicts = { "07654321": { verdict: "not_fit", reason: "Too small", at: `${today}T08:00:00Z`, bulk: true } };
    expect(markedToday({ checks, verdicts }, today)).toBe(1);
    expect(markActions({ checks, verdicts }).map((a) => a.n)).toEqual(["SC123456"]);
    expect(reviewLearnings(rows, checks, verdicts).reviewed).toBe(1);   // the pasted ones don't lean the score
    const res = blockResults(rows.map((r) => ({ ...r, lead_score: 50, lead_fit: 60 })), { checks, verdicts }, "");
    expect(res.reduce((n, b) => n + b.marked, 0)).toBeLessThanOrEqual(1);   // only his own click can count
    // the comparison he asked for: his lines on / not on our lists, and our leads not on his list
    const live = [...rows.map((r, i) => ({ ...r, lead_fit: i === 2 ? 70 : 40 })), { company_number: "00000009", company_name: "OTHER LIMITED", lead_fit: 80 }];
    // a ruled-out company and a repeated row don't count towards Fit 60+ or the top 500
    const extra = [{ ...live[0], lead_fit: 90 }, { company_number: "00000010", company_name: "OUT LIMITED", lead_fit: 99, lead_score: 999, qualified: "Out" }];
    expect(pasteComparison({ matched, unmatched }, [...live, ...extra], {})).toMatchObject({ matchedFit: 0, matchedTop: 2 });
    const c = pasteComparison({ matched, unmatched }, live, { checks: { "00000009": { review: "mine" } } });
    expect(c).toEqual({ lines: 5, matched: 2, unmatched: 3, matchedFit: 0, matchedTop: 2, ours: 4, notOnList: 2, notOnListFit: 2, notOnListUnmarked: 1 });
    expect(comparisonLine(c)).toBe("Your list: 5 lines — 2 on our lists (0 of them Fit 60+, 2 in our top 500), 3 not. Our leads: 4 — 2 not on your list (2 of them Fit 60+, 1 not marked by you yet).");
    // a paste saves its marks at one time; a click never shares it — so the undo finds the pastes, not his clicks
    const now = Date.parse("2026-12-02T12:00:00Z"), t = "2026-12-02T11:30:00.000Z";
    const pastes = recentPastes({ checks: { a: { review: "mine", review_at: t }, b: { review: "mine", review_at: t }, c: { review: "open", review_at: "2026-12-02T11:31:00.000Z" },
      d: { review: "open", review_at: "2026-12-02T11:40:00.000Z", bulk: true }, e: { review: "mine", review_at: "2026-12-01T11:30:00.000Z" }, f: { review: "mine", review_at: "2026-12-01T11:30:00.000Z" } },
      verdicts: { g: { verdict: "good", at: t } } }, now);
    expect(pastes).toEqual([{ at: "2026-12-02T11:40:00.000Z", n: 1 }, { at: t, n: 3 }]);   // yesterday's paste is outside the 3 hours
  });
  it("puts this week's niche first — owned abroad, run from the UK — with twice the leads, the looser ones under it", () => {
    const lead = (n, score, extra = {}) => ({ company_number: n, company_name: `CO ${n} LIMITED`, lead_score: score, lead_fit: 60,
      filed_fx_score: 60, turnover_gbp: 40e6, ...extra });
    const abroad = { ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States" };
    const rows = [lead("F1", 50, { ...abroad, main_bank: "Barclays Bank UK PLC", board_line: "3 of 3 directors live in the UK", lead_flags: { newFd: true } }),
      lead("F2", 40, { ...abroad, main_bank: "Lloyds Bank plc", board_line: "2 of 3 directors live in the UK" }),
      lead("F3", 30, { ...abroad, main_bank: "NatWest", board_line: "1 of 1 directors live in the UK" }),
      lead("P1", 90, { ...abroad, main_bank: "HSBC UK Bank plc", board_line: "0 of 2 directors live in the UK" }),
      lead("U1", 95, { main_bank: "HSBC UK Bank plc", board_line: "2 of 2 directors live in the UK" })];
    const blocks = todaysBlocks(rows, {}, 1);   // per 1: the focus block takes 3 (60 at the usual 20)
    expect(blocks[0]).toMatchObject({ key: "focus", label: "This week: owned abroad, run from the UK" });
    expect(blocks[0].note).toMatch(/its own UK bank/);
    expect(blocks.map((b) => [b.key, b.rows.map((r) => r.company_number)])).toEqual([["focus", ["F1", "F2", "F3"]], ["ukdecides", ["P1"]]]);
    expect(todaysBlocks(rows, {}).find((b) => b.key === "focus").rows.map((r) => r.company_number)).toEqual(["F1", "F2", "F3", "P1"]);   // up to 60: the 3 full matches, topped up with the partly matched
    // as on the page: its lists leave the owned-abroad and "UK"-named companies to their own tabs, so the blocks get every
    // lead as `abroadRows` — the owned-abroad blocks fill, the others still never show one
    const named = lead("N1", 99, { company_name: "ACME UK LIMITED", ...abroad, main_bank: "Lloyds Bank plc", board_line: "2 of 2 directors live in the UK", lead_flags: { newFd: true } });
    const all = [...rows, named];
    const page = todaysBlocks(all.filter((r) => !elsewhere(r)), {}, 1, { abroadRows: all });
    expect(page.map((b) => [b.key, b.rows.map((r) => r.company_number)])).toEqual([["focus", ["N1", "F1", "F2"]], ["ukdecides", ["P1"]]]);
    expect(todaysBlocks(all.filter((r) => !elsewhere(r)), {}, 1).map((b) => b.key)).not.toContain("focus");   // without them: empty
    // marked ones leave it; too small still keeps one off
    const marked = todaysBlocks([], { checks: { N1: { review: "open" } } }, 1, { abroadRows: all });
    expect(marked[0].rows.map((r) => r.company_number)).toEqual(["F1", "F2", "F3"]);
    const small = todaysBlocks([], {}, 1, { abroadRows: [{ ...named, turnover_gbp: 2e6 }] });
    expect(small.find((b) => b.key === "focus")).toBeUndefined();
  });
  it("finds a lead from anywhere: by number, name, contact, niche, bank or his note — best match first (1 Dec 2026)", () => {
    const rows = [
      { company_number: "02282643", company_name: "ACME EUROPE LIMITED", lead_score: 50, main_bank: "HSBC" },
      { company_number: "11111111", company_name: "EUROPA TRADING LIMITED", lead_score: 90, finance_contact: "Sam Whitfield" },
      { company_number: "SC123456", company_name: "ACME SCOTLAND LIMITED", lead_score: 70, fx_niche: "Timber & panel importers" },
      { company_number: "22222222", company_name: "GONE LIMITED", dropped: true },
    ];
    const names = (q, o) => searchLeads(rows, q, o).map((r) => r.company_number);
    expect(names("2282643")).toEqual(["02282643"]);           // without the leading zero
    expect(names("sc123456")).toEqual(["SC123456"]);
    expect(names("acme")).toEqual(["SC123456", "02282643"]);  // both start with it: the higher score first
    expect(names("europe")).toEqual(["02282643"]);            // "EUROPA" doesn't contain "EUROPE"
    expect(names("acme limited scotland")).toEqual(["SC123456"]);   // every word, any order
    expect(names("sam whitfield")).toEqual(["11111111"]);     // the finance contact
    expect(names("timber")).toEqual(["SC123456"]);            // the niche
    expect(names("hsbc")).toEqual(["02282643"]);              // the bank
    expect(names("call back thursday", { notes: { 11111111: { text: "Call back Thursday, FD on holiday" } } })).toEqual(["11111111"]);
    expect(names("gone")).toEqual([]);                        // a dropped lead isn't found
    expect(names("a")).toEqual([]);                           // two letters at least
  });
  it("says how he has marked a lead", () => {
    const marks = { verdicts: { A: { verdict: "good", rating: 2 }, B: { verdict: "not_fit", reason: "Not enough FX" } },
      checks: { C: { review: "open" } }, lists: { A: { list: "call" } }, contacted: { D: { at: "x" } } };
    expect(["A", "B", "C", "D", "E"].map((n) => markLabel(n, marks))).toEqual(
      ["Good lead ★★☆☆ · Call list", "Not a fit (Not enough FX)", "Open lead", "Contacted", "Not marked"]);
  });
  it("picks the groups to find sister companies of: his good leads and the run-from-UK matches, owned abroad", () => {
    const abroad = { ultimate_parent: "Acme Holdings KK", ultimate_parent_country: "Japan" };
    const rows = [
      { company_number: "G1", ...abroad },                                                       // marked good
      { company_number: "S1", ultimate_parent: "Zebra AG", ultimate_parent_country: "Germany", main_bank: "HSBC", board_line: "2 of 2 directors live in the UK" },   // strict, unmarked
      { company_number: "S2", ultimate_parent: "Yak SA", ultimate_parent_country: "France", main_bank: "Lloyds", board_line: "1 of 1 directors live in the UK" },  // strict, Not a fit
      { company_number: "O1", ultimate_parent: "Ox Inc", ultimate_parent_country: "United States", main_bank: "Barclays", board_line: "3 of 3 directors live in the UK" }, // strict, open: still counts
      { company_number: "U1" },                                                                   // UK-owned good lead: its number only
      { company_number: "N1", ...abroad },                                                       // neither
    ];
    const marks = { verdicts: { G1: { verdict: "good" }, U1: { verdict: "good" }, S2: { verdict: "not_fit" } }, checks: { O1: { review: "open" } } };
    expect(seedGroups(rows, marks)).toEqual({ numbers: ["G1", "O1", "S1", "U1"], names: ["Acme Holdings KK", "Ox Inc", "Zebra AG"], good: 2, strict: 2 });
  });
  it("counts a hiring advert only when it shows the company dealing abroad (Zac, 30 Nov 2026: not a builder)", () => {
    expect(overseasHire({ kind: "hiring", title: "Hiring: Site Builder", detail: "advertised 2026-11-20" })).toBe(false);
    expect(overseasHire({ kind: "hiring", title: "Hiring: HGV Driver", detail: "advertised 2026-11-20" })).toBe(false);
    expect(overseasHire({ kind: "hiring", title: "Hiring for work abroad (an export role): Export Coordinator" })).toBe(true);
    expect(overseasHire({ kind: "hiring", title: "Hiring: Purchase Ledger Clerk", detail: "advertised 2026-11-20, names EUR, USD" })).toBe(true);
    expect(overseasHire({ kind: "hiring", title: "Hiring: Export Sales Manager", detail: "advertised 2026-11-20" })).toBe(true);
    const today = new Date("2026-11-30T12:00:00Z");
    const r = { company_number: "H1", filed_fx_score: 60, turnover_gbp: "40000000" };
    const at = "2026-11-25T07:00:00";
    const builder = leadScore(r, { today, signals: { H1: [{ kind: "hiring", at, title: "Hiring: Site Builder", detail: "advertised 2026-11-25" }] } });
    expect(builder.parts.some(([w]) => /Builder/.test(w))).toBe(false);
    const exporter = leadScore(r, { today, signals: { H1: [{ kind: "hiring", at, title: "Hiring for work abroad (an export role): Export Coordinator" }] } });
    expect(exporter.parts.find(([w]) => /Export Coordinator/.test(w))[1]).toBe(5);
  });
  it("flags Call list companies also marked Good lead, keeping the ones his note says are worth a call (Zac, 30 Nov 2026)", () => {
    const lists = { A: { list: "call" }, B: { list: "call" }, C: { list: "call" }, D: { list: "email" }, E: { list: "call" } };
    const verdicts = { A: { verdict: "good", rating: 3 }, B: { verdict: "good", rating: 2 }, D: { verdict: "good" }, E: { verdict: "not_fit" } };
    const notes = { A: { text: "good lead defo worth a call, FD is Sam Whitfield" }, B: { text: "good lead fd is Sam Whitfield" } };
    expect(alsoGoodLeads(lists, verdicts, notes)).toEqual({
      A: { rating: 3, note: "good lead defo worth a call, FD is Sam Whitfield", worthCall: true },
      B: { rating: 2, note: "good lead fd is Sam Whitfield", worthCall: false } });   // C not good, D on the email list, E not a fit
    for (const t of ["worth a ring", "worth a shot", "good lead worth a touch", "worth giving them a call", "would give her a ring to clarify"]) expect([t, worthCallNote(t)]).toEqual([t, true]);
    for (const t of ["defo worth a send out", "good lead", "called them last week"]) expect([t, worthCallNote(t)]).toEqual([t, false]);
  });
  it("learns from Zac's day of 30 Nov 2026: growth up, strong FX proof down, food, retail and UK recruitment pushed down", () => {
    const base = { company_number: "L1", filed_fx_score: 60, turnover_gbp: "40000000" };
    const pts = (r) => Object.fromEntries(leadScore(r).parts.map(([w, p]) => [w.split(":")[0].split(" (")[0], p]));
    expect(pts(base)["Strong FX proof in its filings"]).toBe(12);
    expect(pts({ ...base, turnover_growth: "+25%" })["Growing fast"]).toBe(15);
    expect(pts({ ...base, turnover_growth: "+60%" })["Growing fast"]).toBe(20);
    expect(pts({ ...base, sic: "10890" })["Manufacturing"]).toBe(-10);            // food maker
    expect(pts({ ...base, sic: "46390" })["Wholesale"]).toBe(-10);                // food wholesaler
    expect(pts({ ...base, sic: "47190" })["Retail"]).toBe(-10);
    expect(Object.values(pts({ ...base, sic: "28290" })).some((p) => p === -10)).toBe(false);   // a machinery maker: untouched
    const agency = { ...base, sic: "78109" };
    expect(ukRecruiter(agency)).toBe(true);
    expect(pts(agency)["UK recruitment agency, nothing abroad — turnover is mostly UK wages"]).toBe(-15);
    expect(ukRecruiter({ ...agency, fx_niche: "International Recruitment Agencies" })).toBe(false);
    expect(ukRecruiter({ ...agency, subsidiaries_abroad: "ACME BV (Netherlands)" })).toBe(false);
    expect(ukRecruiter({ ...agency, overseas_turnover_share: "30%" })).toBe(false);
    expect(ukRecruiter({ ...agency, turnover_regions: "UK £20m; Europe £5m" })).toBe(false);
    expect(ukRecruiter({ ...agency, turnover_regions: "United Kingdom £40m" })).toBe(true);
  });
  it("tops this week's niche up with the best partly-matched leads when the full matches run out (30 Nov 2026)", () => {
    const lead = (n, score, extra = {}) => ({ company_number: n, company_name: `CO ${n} LIMITED`, lead_score: score, lead_fit: 60,
      filed_fx_score: 60, turnover_gbp: 40e6, ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States", ...extra });
    const rows = [lead("S1", 40, { main_bank: "Barclays", board_line: "2 of 2 directors live in the UK" }),
      lead("P1", 90, { main_bank: "HSBC", board_line: "0 of 2 directors live in the UK" }),
      lead("P2", 80, { board_line: "3 of 3 directors live in the UK" }),
      lead("P3", 70, { main_bank: "Lloyds" })];
    const blocks = todaysBlocks(rows, {}, 1);   // the focus block takes 3: one full match, then the best two partly matched
    expect(blocks.map((b) => [b.key, b.rows.map((r) => r.company_number)])).toEqual([["focus", ["S1", "P1", "P2"]], ["ukdecides", ["P3"]]]);
    expect(blocks[0].note).toMatch(/— 1 full matches left, then the best 2 partly matched/);
    expect(blocks[0].rows.map((r) => cardTrigger(r).key)).toEqual(["focus", "ukdecides", "ukdecides"]);   // each card says which
    const full = todaysBlocks([...rows, lead("S2", 30, { main_bank: "NatWest", board_line: "1 of 1 directors live in the UK" }),
      lead("S3", 20, { main_bank: "TSB", board_line: "1 of 1 directors live in the UK" })], {}, 1);
    expect(full[0].rows.map((r) => r.company_number)).toEqual(["S1", "S2", "S3"]);   // full: no top-up, no extra note
    expect(full[0].note).not.toMatch(/partly matched/);
  });
  it("says on each card of Today's list what kind of lead it is and the record that makes it one (Zac, 30 Nov 2026)", () => {
    const abroad = { ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States" };
    expect(cardTrigger({ ...abroad, main_bank: "Barclays", board_line: "3 of 3 directors live in the UK" })).toEqual({ key: "focus", focus: true,
      label: "This week's niche: owned abroad, run from the UK",
      detail: "owned by Acme Holdings Inc (United States) · banks with Barclays · 3 of 3 directors live in the UK" });
    expect(cardTrigger({ ...abroad, main_bank: "HSBC", board_line: "1 of 3 directors live in the UK" })).toMatchObject({ key: "ukdecides",
      detail: "owned by Acme Holdings Inc (United States) · banks with HSBC · 1 of 3 directors in the UK" });
    expect(cardTrigger({ ...abroad, board_line: "2 of 2 directors live in the UK" }).detail).toMatch(/no UK bank in its own name found · 2 of 2 directors live in the UK$/);
    const fd = { lead_flags: { newFd: true }, lead_parts: [["New finance director: Sam Whitfield (2026-10)", 20, "timing"], ["Niche: Timber (40% of its companies prove FX)", 15, "fit"]] };
    expect(cardTrigger(fd)).toEqual({ key: "fd", label: "New finance director", detail: "New FD: Sam Whitfield (2026-10)", focus: false });
    const loss = { lead_flags: { recentLoss: true }, lead_parts: [["FX loss of £420k", 15, "fit"], ["… in accounts filed 12 Nov 2026", 10, "timing"]] };
    expect(cardTrigger(loss)).toMatchObject({ key: "loss", label: "Recent FX loss", detail: expect.stringMatching(/^£420k FX loss \(filed 12 Nov/) });
    expect(cardTrigger({ lead_parts: [["Niche: Timber (40% of its companies prove FX)", 15, "fit"]] })).toMatchObject({ key: "niche", detail: "Timber" });
    expect(cardTrigger({})).toBeNull();
  });
  it("never buries a lead whose accounts show its natural hedge isn't complete (Zac, 29 Nov 2026)", () => {
    // shaped like a good lead: says natural hedge, yet a £901k FX loss — exposure clearly remains
    const r = { company_number: "S1", filed_fx_score: 70, turnover_gbp: "83700000", fx_gain_loss_gbp: "-901227", fx_today: "Natural hedge" };
    const parts = leadScore(r, { today }).parts;
    expect(parts.some(([w]) => w.startsWith("Naturally hedged"))).toBe(false);
    expect(parts.find(([w]) => w.startsWith("Only partly naturally hedged"))).toEqual(
      ["Only partly naturally hedged — exposure remains (an FX loss of £901k in its accounts)", 5, "fit"]);
    expect(parts.find(([w]) => w.startsWith("FX loss despite a natural hedge"))[1]).toBe(10);
    // the finder's own "Partly naturally hedged" (the wording had limits): no penalty either
    const partly = leadScore({ ...r, fx_gain_loss_gbp: "", fx_today: "Partly naturally hedged" }, { today }).parts;
    expect(partly.some(([w, p]) => p < 0)).toBe(false);
  });
  it("names a new owner abroad and gives an LEI holder its points (29 Nov 2026)", () => {
    const r = { company_number: "S2", filed_fx_score: 60, turnover_gbp: "60000000", triggers: "new owner ACME HOLDINGS KK (2025-03)",
      ultimate_parent: "ACME HOLDINGS KK", ultimate_parent_country: "Japan" };
    setKnownLei({ S2: { lei: 1 } });
    const parts = leadScore(r, { today }).parts;
    setKnownLei({});
    expect(parts.find(([w]) => w.startsWith("New owner abroad"))).toEqual(["New owner abroad: ACME HOLDINGS KK (2025-03) (Japan) — banking and treasury under review", 10, "timing"]);
    expect(parts.find(([w]) => w.startsWith("Holds an LEI"))[1]).toBe(5);
  });
  it("takes 99 off a company whose accounts say it's naturally hedged (Zac, 29 Nov 2026)", () => {
    const r = { company_number: "N1", filed_fx_score: 70, turnover_gbp: "40000000", fx_gain_loss_gbp: "-90000" };
    const plain = leadScore(r, { today });
    const hedged = leadScore({ ...r, fx_today: "Natural hedge" }, { today });
    expect(hedged.parts.find(([w]) => w.startsWith("Naturally hedged"))[1]).toBe(-99);
    expect(hedged.parts.some(([w]) => /no hedging named/i.test(w))).toBe(false);   // not "unhedged" either
    expect(hedged.score).toBeLessThan(plain.score - 99);
    // forwards named as well: it hedges with contracts, so no penalty
    expect(leadScore({ ...r, fx_today: "Natural hedge", fx_forwards: "Forward contracts of £2m" }, { today }).parts
      .some(([w]) => w.startsWith("Naturally hedged"))).toBe(false);
  });
});

describe("Outreach plan", () => {
  const row = (n, score, extra = {}) => ({ company_number: n, company_name: `CO ${n} LIMITED`, lead_score: score, filed_fx_score: 60,
    turnover_gbp: "40000000", ...extra });
  it("puts the top leads in the letter, then the rest to a cold call (something timely) or the email sequence", () => {
    const rows = [row("A", 90), row("B", 80, { lead_flags: { moment: "Changed bank: Barclays → HSBC" } }), row("C", 70),
      row("D", 60, { triggers: "new charge to HSBC (2026-10)" }), row("E", 95, { qualified: "Out" }), row("F", 85),
      row("G", 50, { turnover_gbp: "5000000" })];
    const plan = outreachPlan(rows, { contacted: { F: { contacted: true } }, letters: 2 });
    expect(plan.letter.map((r) => r.company_number)).toEqual(["A", "B"]);
    expect(plan.call.map((r) => [r.company_number, r.why_now])).toEqual([["D", "new charge to HSBC (2026-10)"]]);
    expect(plan.email.map((r) => r.company_number)).toEqual(["C"]);
    expect(plan.held.map((r) => r.company_number)).toEqual(["G"]);          // below £20m: a serious reason not to progress
    const why = (r) => Object.fromEntries(r.outreach_why.map((w) => [w.label, w.text]));
    expect(why(plan.letter[0])["Why the letter"]).toBe("In the top 2: #1 of 4 by lead score (90 out of 100), one per group, nothing serious against it.");
    expect(why(plan.call[0])["Why a cold call"]).toMatch(/^Something timely to raise: new charge to HSBC \(2026-10\)\. #4 of 4/);
    expect(why(plan.email[0])["Why the email sequence"]).toMatch(/^A good fit \(#3 of 4 by lead score \(70 out of 100\), outside the letter's top 2\) but nothing timely/);
    expect(why(plan.letter[1])["Timely too"]).toBe("Changed bank: Barclays → HSBC");
  });
  it("keeps one per group and leaves out a group already contacted", () => {
    setKnownGroups({ A: { top: "P1", hops: 1 }, B: { top: "P1", hops: 1 }, C: { top: "P2", hops: 1 }, D: { top: "P2", hops: 1 } });
    const plan = outreachPlan([row("A", 90), row("B", 80), row("C", 70), row("D", 60)], { contacted: { D: { contacted: true } }, letters: 5 });
    expect(plan.letter.map((r) => [r.company_number, (r.group_members || []).map((m) => m.company_number)])).toEqual([["A", ["B"]]]);
    setKnownGroups({});
  });
  it("addresses the letter to the named finance contact, else the role", () => {
    expect(letterAddressee({})).toBe("The Finance Director");
    expect(letterAddressee({ no_fd_likely: "yes" })).toBe("The Managing Director");
    expect(timelyReason({ lead_flags: { newFd: true } })).toBe("New finance director");
  });
});

describe("From Zac's first review (16 Nov 2026)", () => {
  it("lifts a lead like the best one so far: growing fast, an FX loss with no hedging named, a new lender", () => {
    const gc = { company_number: "G1", turnover_gbp: "46800000", turnover_growth: "+54%", fx_gain_loss_gbp: "-96000", filed_fx_score: 65,
      triggers: "new charge to Bpce Equipment Solutions UK Limited (2026-03) — new borrowing or a new bank" };
    const s = leadScore(gc, { today: new Date("2026-11-16T12:00:00Z") });
    const why = Object.fromEntries(s.parts.map(([w, p]) => [w.split(":")[0], p]));
    expect(why).toMatchObject({ "Growing fast": 20, "FX loss with no hedging named — the clearest need": 10, "New borrowing / lender": 15 });
    expect(lookalike(gc)).toBe(true);
    expect(lookalike({ ...gc, fx_today: "Uses forward contracts" })).toBe(false);
    expect(lookalike({ ...gc, turnover_gbp: "150000000" })).toBe(false);
  });
});

describe("new leads", () => {
  const today = new Date("2026-11-18T12:00:00Z");
  it("dates a company by when it joined the lists", () => {
    expect(addedOn({ first_seen: "2026-11-15T19:43:00Z", accounts_filed_on: "2026-01-02" })).toBe("2026-11-15");
    expect(addedOn({ filed: "2026-11-16" })).toBe("2026-11-16");     // an FX filings row: the day its accounts were filed
    expect(addedOn({})).toBe("");
  });
  it("keeps those added within the window", () => {
    expect(newLead({ first_seen: "2026-11-12" }, 7, today)).toBe(true);
    expect(newLead({ first_seen: "2026-11-05" }, 7, today)).toBe(false);
    expect(newLead({ filed: "2026-11-01" }, 30, today)).toBe(true);
    expect(newLead({}, 30, today)).toBe(false);
  });
});

describe("simplified dash", () => {
  const cell = (r, key) => SIMPLE_COLUMNS.find(([k]) => k === key)[2](r);
  const r = { company_name: "ACME LIMITED", company_number: "01234567", sic_codes: "46310", turnover_gbp: "40000000",
              turnover_growth: "+25%", cost_of_sales_gbp: "30000000", fx_gain_loss_gbp: "-96000", employees: "120", lead_score: 61 };
  it("lays the filed figures out like a P&L", () => {
    expect(cell(r, "number")).toBe("01234567");
    expect(cell(r, "turnover")).toBe("£40.0m");
    expect(cell(r, "prior")).toBe("£32.0m");                      // worked back from the growth
    expect(cell(r, "gp")).toBe("£10.0m");
    expect(cell(r, "margin")).toBe("25%");
    expect(cell(r, "fx")).toBe("−£96k");
    expect(cell(r, "staff")).toBe("120");
  });
  it("leaves blanks rather than guessing", () => {
    const bare = { company_name: "BARE LTD", company_number: "02" };
    expect(["turnover", "prior", "gp", "margin", "fx", "cash"].map((k) => cell(bare, k))).toEqual(["", "", "", "", "", ""]);
  });
});

describe("lead source", () => {
  it("says where a new lead came from", () => {
    expect(leadSource({ found_via: "job advert: Purchase Ledger Clerk — “pay growers in EUR and USD”" })).toBe("Job advert");
    expect(leadSource({ found_via: "news: Acme raises £20m" })).toBe("News");
    expect(leadSource({ found_via: "New charge to an FX provider" })).toBe("Charge / owner alert");
    expect(leadSource({ found_via: "Niche search: marble" })).toBe("Your niche search");
    expect(leadSource({ found_via: "Like ACME LTD (3 goods in common)" })).toBe("Like your good leads");
    expect(leadSource({ from_filings: true })).toBe("FX filings");
    expect(leadSource({ fx_niche: "Supply chain abroad (modern slavery statement)" })).toBe("Modern slavery register");
    expect(leadSource({ hmrc_import_months: 8 })).toBe("Customs records");
    expect(leadSource({ fx_niche: "Coffee importers" })).toBe("Niche search");
  });
});

describe("feedback loop", () => {
  // Zac, 23 Nov 2026: Open lead = already open (not new); Skip = no FD found (no judgement); a list alone = mostly already
  // open, not new ("the only good ones are the ones I put in good")
  const rows = Array.from({ length: 12 }, (_, i) => ({ company_number: String(i).padStart(2, "0"), company_name: `C${i}`,
    fx_niche: i < 6 ? "Cut flowers" : "Fasteners", found_via: i < 6 ? "job advert: Clerk" : "" }));
  const checks = { "01": { review: "mine" }, "02": { review: "research" }, "03": { review: "skip" }, "04": { review: "open" },
                   "06": { review: "open" }, "08": { review: "open" }, "09": { review: "abroad" }, 10: { review: "open" } };
  const verdicts = { "05": { verdict: "good" }, "07": { verdict: "not_fit" }, 11: { verdict: "good" } };
  const lists = { "00": { list: "call" } };
  it("says what each mark means", () => {
    const m = { checks, verdicts, lists };
    expect(["00", "01", "02", "03", "04", "05", "07", "09", "99"].map((n) => markClass(n, m)))
      .toEqual(["taken", "good", "good", "neutral", "taken", "good", "bad", "bad", null]);
    expect(markClass("04", { checks, verdicts, lists: { "04": { list: "call" } } })).toBe("taken");   // Open, and on the call list
    expect(markClass("05", { checks, verdicts, lists: { "05": { list: "call" } } })).toBe("good");   // a Good lead to call
    expect(markClass("02", { checks, verdicts, lists: { "02": { list: "call" } } })).toBe("good");   // researched, contact found
  });
  it("learns which niches give new prospects from Zac's own marks", () => {
    const l = reviewLearnings(rows, checks, verdicts, undefined, lists);
    expect([l.reviewed, l.usual]).toEqual([11, 36]);   // the skip isn't a judgement
    const flowers = l.niche.find((g) => g.key === "Cut flowers"), fasteners = l.niche.find((g) => g.key === "Fasteners");
    expect([flowers.good, flowers.taken, flowers.not, flowers.good_share, flowers.points]).toEqual([3, 2, 0, 60, 8]);
    expect([fasteners.good, fasteners.taken, fasteners.not, fasteners.good_share, fasteners.points]).toEqual([1, 3, 2, 17, -8]);
    const leaned = leadScore({ ...rows[7], fx_niche: "Cut flowers" }, { reviews: l });
    expect(leaned.parts.some(([w, p]) => /Your checks: 60% of Cut flowers leads were new prospects \(5 judged; your usual 36%\)/.test(w) && p === 8)).toBe(true);
  });
  it("open leads no longer count as good, and the old way's numbers would have", () => {
    const opens = { "00": { review: "open" }, "01": { review: "open" }, "02": { review: "open" }, "03": { review: "open" }, "04": { review: "open" } };
    expect(reviewLearnings(rows, opens, {}).niche.find((g) => g.key === "Cut flowers").good).toBe(0);
  });
  it("leaves the score alone with no marks", () => {
    expect(reviewLearnings(rows, {}, {}).reviewed).toBe(0);
    expect(leadScore(rows[0], { reviews: reviewLearnings(rows, {}, {}) }).parts.some(([w]) => /Your checks/.test(w))).toBe(false);
  });
});

describe("overseas operations", () => {
  it("spots teams in offshore hubs and adverts naming them", () => {
    expect(overseasOps({ subsidiaries_abroad: "Poland (PLN), Germany (EUR), India (INR)" }).countries).toEqual(["Poland", "India"]);
    expect(overseasOps({ subsidiaries_abroad: "Germany (EUR), France (EUR)" })).toBeNull();
    expect(overseasOps({ found_via: "job advert: Payroll Manager — “run international payroll for our teams”" }).text).toMatch(/payroll abroad/);
    const s = leadScore({ company_number: "01", company_name: "A", subsidiaries_abroad: "Philippines (PHP)" });
    expect(s.parts.some(([w, p]) => /Overseas operations: teams in Philippines/.test(w) && p === 8)).toBe(true);
  });
});

describe("hidden from the usual filters", () => {
  it("says which standard database filter drops a company", async () => {
    const { hiddenFromFilters, leadScore } = await import("./format.js");
    const today = new Date("2026-11-21T00:00:00Z");
    const keys = (r) => hiddenFromFilters(r, today).map((h) => h.key);
    expect(keys({ turnover_gbp: "45000000", sic_codes: ["46310"], accounts_format: "ixbrl", incorporated_on: "2001-01-01" })).toEqual([]);
    expect(keys({ turnover_basis: "group", turnover_gbp: "90000000" })).toEqual(["group"]);
    expect(keys({ turnover_check: "turnover not disclosed: no profit and loss account", size_estimate: "Size likely £16m–£26m — estimate" })).toEqual(["no_turnover"]);
    expect(keys({ turnover_check: "turnover not read yet: this run's OCR time for scanned accounts was used up" })).toEqual([]);   // ours, not theirs
    expect(keys({ turnover_gbp: "30000000", reporting_currency: "USD (functional currency)", turnover_foreign_gbp: "30000000" })).toEqual(["foreign"]);
    expect(keys({ turnover_gbp: "30000000", accounts_format: "pdf" })).toEqual(["scanned"]);
    expect(keys({ turnover_gbp: "30000000", sic_codes: ["70100"] })).toEqual(["sector"]);
    expect(keys({ turnover_gbp: "30000000", sic_codes: ["70100", "46310"] })).toEqual([]);          // a trading code too
    expect(keys({ turnover_gbp: "30000000", moved_up: "Moved up from small accounts" })).toEqual(["new"]);
    expect(keys({ turnover_gbp: "30000000", incorporated_on: "2025-02-01" })).toEqual(["new"]);
    expect(keys({ turnover_gbp: "30000000", found_via: "Niche search: marble" })).toEqual(["found"]);
    const scored = leadScore({ turnover_gbp: "30000000", accounts_format: "pdf" }, { today });
    expect(scored.parts.some(([why, p, cat]) => /Hidden from the usual filters: scanned accounts/.test(why) && p === 10 && cat === "fit")).toBe(true);
  });
});


describe("good leads: rating and the written brief", () => {
  it("lists every new prospect, best rated then newest, with what put it there", () => {
    const rows = ["1", "2", "3", "4", "5"].map((n) => ({ company_number: n, company_name: `CO ${n} LTD` }));
    const marks = {
      checks: { 2: { review: "research", review_at: "2026-11-23T10:00:00Z" }, 4: { review: "open", review_at: "2026-11-23T11:00:00Z" }, 5: { review: "skip", review_at: "2026-11-23T11:30:00Z" } },
      verdicts: { 1: { verdict: "good", at: "2026-11-23T09:00:00Z", rating: 3 }, 2: { rating: 1 }, 4: { verdict: "good", at: "2026-11-22T09:00:00Z" } },
      lists: { 3: { list: "call", at: "2026-11-23T12:00:00Z" } },
    };
    // a call list alone isn't a new prospect (mostly already open), so 3 isn't listed
    expect(goodLeadsList(rows, marks).map((x) => [x.r.company_number, x.mark.label, x.rating])).toEqual([["1", "Good lead", 3], ["2", "Research harder", 1]]);
    expect([ratingOf(marks.verdicts, "1"), ratingOf(marks.verdicts, "3"), stars(2)]).toEqual([3, 0, "★★☆☆"]);
    expect(markClass("2", marks)).toBe("good");
    const lead = { company_number: "9", company_name: "X LTD", lead_fit: 50, lead_score: 60, filed_fx_score: 60, turnover_gbp: 40e6 };
    expect(todaysList([lead], { verdicts: { 9: { rating: 2 } } })).toHaveLength(1);   // a rating alone isn't a mark
    expect(todaysList([lead], { verdicts: { 9: { verdict: "good", rating: 2 } } })).toHaveLength(0);
  });

  it("writes the brief from the company's own records — a new finance director first — and leaves out what they don't say", () => {
    const r = { company_name: "SKYLARK CHARTER SERVICES LIMITED", company_number: "01234567", sic_codes: ["51102"], turnover_gbp: 48e6, turnover_growth: "+54%",
      fx_gain_loss_gbp: -96000, fx_gain_loss_prior_gbp: 12000, accounts_filed_on: "2026-10-12", main_currency: "USD", currency_source: "currency named in accounts",
      overseas_turnover_share: "62%", subsidiaries_abroad: "Poland (sales), India", ultimate_parent: "SKYLARK CHARTER HOLDINGS LIMITED", ultimate_parent_country: "England",
      lead_flags: { newFd: true, fdWhy: "New finance director: Jane Smith appointed 3 Sep 2026" }, accounts_url: "https://example.org/accounts" };
    const b = leadBrief(r);
    expect(b.text).toBe("Skylark Charter Services is a transport, logistics & freight business with £48.0m turnover (up 54% on the year before), UK-owned. "
      + "New finance director: Jane Smith appointed 3 Sep 2026. Its accounts show a £96k FX loss (filed 12 Oct 2026), USD as its main currency and 62% of sales abroad"
      + " — and no hedging named. Also: subsidiaries in Poland, India.");
    expect(b.facts.map((f) => f.label)).toEqual(["Size", "New finance director", "FX loss", "Main currency", "Hedging", "Sales abroad", "Subsidiaries abroad", "Owner"]);
    expect(b.facts.find((f) => f.label === "FX loss")).toEqual({ label: "FX loss", text: "£96k FX loss in accounts filed 12 Oct 2026 — a £12k gain the year before", url: "https://example.org/accounts" });
    const bare = leadBrief({ company_name: "ACME LTD", company_number: "00000001" });
    expect(bare.text).toBe("Acme is a company.");
    expect(bare.facts).toEqual([{ label: "Owner", text: "Not known yet — the daily owner search checks every good lead", url: "" }]);
  });
});

describe("Today's list: why it's here", () => {
  const year = new Date().getFullYear();
  it("gives the strongest reasons that say something about this company, not the ones every lead shares", () => {
    const r = { lead_parts: [["Strong FX proof in its filings (60)", 20, "fit"], ["FX loss of £859k", 30, "fit"], [`… in accounts filed 29 Sept ${year}`, 10, "timing"],
      ["FX loss with no hedging named — the clearest need", 10, "fit"], ["Turnover £20m–£300m", 10, "fit"],
      ["Like your good lead MERIDIAN RESEARCH GROUP HOLDINGS LIMITED (industry, size band)", 8, "fit"], ["Your checks: 33% of X leads were new prospects", 8, "fit"]] };
    expect(whyHere(r)).toEqual(["£859k FX loss (filed 29 Sept), no hedging", "Like your good lead Meridian Research"]);
  });
  it("puts a new finance director first and shortens what it can", () => {
    const r = { lead_parts: [["Niche: Clothing importers (12% of its companies prove FX)", 15, "fit"], ["New finance director: Jane Smith appointed 3 Sep 2026", 20, "timing"],
      ["PE-backed: Bridgepoint — buyout lenders usually require a hedging policy", 10, "fit"]] };
    expect(whyHere(r)).toEqual(["New FD: Jane Smith appointed 3 Sep 2026", "Clothing importers"]);
    expect(whyHere({ lead_parts: [["Hidden from the usual filters: sized by its group, filed as head office", 10, "fit"], ["Growing fast: turnover +54% on last year", 15, "fit"]] }))
      .toEqual(["Growing 54%", "Hidden from filters: sized by its group"]);
  });
  it("falls back to the top reason when every reason is a shared one", () => {
    expect(whyHere({ lead_parts: [["Turnover £20m–£300m", 10, "fit"], ["Strong FX proof in its filings (55)", 20, "fit"], ["Owned abroad: ask where FX is decided", -10, "fit"]] }))
      .toEqual(["Strong FX proof in its filings (55)", "Turnover £20m–£300m"]);
    expect(whyHere({})).toEqual([]);
  });
});

describe("the score out of 100: where a lead stands among every lead ranked", () => {
  it("reads 100 for the best, 0 for the lowest, ties alike, and the raw score with no scale", () => {
    try {
      setScoreScale([45, 48, 50, 52, 60, 64, 66, 70, 75, null, ""]);   // blanks aren't leads
      expect([75, 70, 66, 64, 60, 52, 50, 48, 45].map(score100)).toEqual([100, 87, 75, 62, 50, 37, 25, 12, 0]);
      expect(score100(54)).toBe(37);   // a score between two leads reads as the one below it
      expect([score100(""), score100(undefined), score100("x")]).toEqual(["", "", ""]);
      setScoreScale([20, 20, 30, 30]);
      expect([score100(30), score100(20)]).toEqual([100, 33]);   // ties at the top all read 100
    } finally { setScoreScale([]); }
    expect(score100(54)).toBe(54);   // no scale: the raw score
  });
});

describe("Call list: recent FX loss first (Zac, 24 Nov 2026)", () => {
  const today = new Date("2026-11-24T09:00:00Z");
  const big = { company_number: "1", company_name: "BIG LOSS LTD", fx_gain_loss_gbp: "-2900000", accounts_filed_on: "2026-10-02", lead_score: 40 };
  const small = { company_number: "2", company_name: "SMALL LOSS LTD", fx_gain_loss_gbp: "-60000", filed: "2026-11-10", lead_score: 66 };
  const old = { company_number: "3", company_name: "OLD LOSS LTD", fx_gain_loss_gbp: "-900000", accounts_filed_on: "2026-03-01", lead_score: 64 };
  const tiny = { company_number: "4", company_name: "TINY LOSS LTD", fx_gain_loss_gbp: "-20000", accounts_filed_on: "2026-11-01", lead_score: 61 };
  const gain = { company_number: "5", company_name: "GAIN LTD", fx_gain_loss_gbp: "300000", accounts_filed_on: "2026-11-01", lead_score: 70 };

  it("is the loss when £50k+ in accounts filed in the last 6 months, else 0", () => {
    expect(recentFxLoss(big, today)).toBe(2900000);
    expect(recentFxLoss(small, today)).toBe(60000);   // a filings row's own filed date
    expect(recentFxLoss(old, today)).toBe(0);          // filed over 6 months ago
    expect(recentFxLoss(tiny, today)).toBe(0);         // under £50k
    expect(recentFxLoss(gain, today)).toBe(0);
    expect(recentFxLoss(undefined, today)).toBe(0);
  });
  it("orders the biggest recent loss first, then the rest by lead score", () => {
    const order = [gain, tiny, old, small, big].sort(byRecentLoss(today)).map((r) => r.company_number);
    expect(order).toEqual(["1", "2", "5", "3", "4"]);
    // a company on the list that's no longer on either list (no row): after any with a recent loss
    expect(byRecentLoss(today)(undefined, small)).toBeGreaterThan(0);
    expect(byRecentLoss(today)(undefined, undefined)).toBe(0);
  });
});

describe("Why it's a good lead (Zac, 24 Nov 2026)", () => {
  const base = { company_number: "09000001", company_name: "SKYLARK CHARTER SERVICES LIMITED", sic_codes: ["51102"] };
  it("leads with the FX loss and whether anything hedges it, then the rest of its reasons", () => {
    const r = { ...base, fx_gain_loss_gbp: "-96000", fx_gain_loss_prior_gbp: "12000", accounts_filed_on: "2026-09-28", overseas_turnover_share: "62%",
      main_currency: "USD", currency_direction: "Sells (exporter)", currency_source: "currency named in accounts", turnover_gbp: "48000000", turnover_growth: "+54%",
      subsidiaries_abroad: "Poland (sales), India", lead_flags: { newFd: true, fdWhy: "New finance director (Jane Smith appointed 3 Nov 2026)" },
      lead_parts: [["Like your good lead MERIDIAN RESEARCH GROUP HOLDINGS LIMITED (Professional services)", 8, "fit"]] };
    const w = whyGood(r);
    expect(w.reasons[0]).toBe("It lost £96k on currency in the accounts it filed on 28 Sept 2026, after a £12k gain the year before, with no hedging named — the clearest need for forwards.");
    expect(w.reasons[1]).toBe("62% of its sales are abroad and it sells in USD.");
    expect(w.reasons[2]).toBe("New finance director (Jane Smith appointed 3 Nov 2026) — the moment to review how it handles FX.");
    expect(w.text).toContain("Turnover £48.0m, up 54% on the year before — its currency needs grow with it.");
    expect(w.text).toContain("Subsidiaries in Poland, India — money moving across borders.");
    expect(w.reasons.at(-1)).toBe("Like your good lead Meridian Research.");
    expect(leadBrief(r).about).toMatch(/^Skylark Charter Services is /);
  });
  it("a hedged company: a competing quote; a worse loss than last year says so", () => {
    expect(whyGood({ ...base, fx_forwards: "to purchase US$5.2m", main_currency: "USD", currency_source: "forward contracts", turnover_gbp: "80000000" }).reasons)
      .toEqual(["Its main currency is USD.", "It already hedges (forward contracts), so it buys FX and can take a competing quote.", "Turnover £80.0m — in the desk's £20m–£300m range."]);
    expect(whyGood({ ...base, fx_gain_loss_gbp: "-400000", fx_gain_loss_prior_gbp: "-150000", fx_today: "Uses forward contracts with Barclays" }).reasons[0])
      .toBe("It lost £400k on currency in its latest accounts, worse than the £150k loss the year before, even with forward contracts with Barclays in place — worth a competing quote.");
  });
  it("the risk figure the accounts give, accounts kept in another currency, else what the filings show", () => {
    const w = whyGood({ ...base, fx_sensitivity: "a 10% weakening of sterling would reduce profit by £450,000.", reporting_currency: "USD (tagged figures)" });
    expect(w.reasons).toEqual(["Its accounts put a figure on the risk: a 10% weakening of sterling would reduce profit by £450,000.",
      "It keeps its accounts in USD, so its UK wages, rent and tax are paid in pounds out of foreign income.",
      "Hidden from the usual database filters (accounts in another currency), so fewer banks will have found it."]);
    expect(whyGood({ ...base, filed_fx: "foreign-currency balances (+15); HMRC customs: imports in 12 of the last 12 months (+20)" }).reasons)
      .toEqual(["Its filings show FX: foreign-currency balances; HMRC customs: imports in 12 of the last 12 months."]);
  });
  it("says nothing it can't show: no reasons, no text", () => {
    expect(whyGood(base)).toEqual({ text: "", reasons: [] });
    expect(whyGood({ ...base, main_currency: "EUR", currency_source: "niche default" }).text).toBe("");   // a niche default isn't its own currency
  });
});

describe("Sized by £5m+ FX a year, not turnover (Zac, 25 Nov 2026: \"it doesn't have to be 25 mill turnover, it's 5 mil FX\")", () => {
  const today = new Date("2026-11-25T12:00:00Z");
  // a £12m importer the finder kept on its FX: customs imports year-round, 40–80% of £9m cost of sales
  const importer = { company_number: "F1", company_name: "SMALL IMPORTER LIMITED", turnover_gbp: "12000000", filed_fx_score: 55,
    fx_wallet_low_gbp: "3600000", fx_wallet_high_gbp: "7200000", fx_wallet_basis: "imports 40–80% of cost of sales (12 months in customs)" };
  it("estimates FX a year from the finder's wallet, else filed sales abroad", () => {
    expect(fxSizeOf(importer)).toMatchObject({ low: 3_600_000, high: 7_200_000, wallet: true });
    expect(fxSizeLine(fxSizeOf(importer))).toBe("£3.6m–£7.2m");
    const exporter = fxSizeOf({ turnover_gbp: "16000000", overseas_turnover_share: "40%" });
    expect([exporter.low, exporter.high, exporter.wallet, fxSizeLine(exporter)]).toEqual([6_400_000, 6_400_000, false, "£6.4m"]);
    expect(fxSizeOf({ turnover_gbp: "16000000" })).toBeNull();
  });
  it("counts a company under £20m with up to £5m+ FX as the desk's size, never one over £300m", () => {
    expect([deskSized(importer), fxBigEnough(importer), fxLikelyBig(importer)]).toEqual([true, true, true]);   // middle £5.4m
    const loose = { ...importer, fx_wallet_low_gbp: "1500000", fx_wallet_high_gbp: "5600000" };
    expect([deskSized(loose), fxLikelyBig(loose)]).toEqual([true, false]);   // could reach £5m, middle £3.55m
    expect(deskSized({ ...importer, fx_wallet_high_gbp: "4000000", fx_wallet_low_gbp: "1000000" })).toBe(false);
    expect(deskSized({ turnover_gbp: "40000000" })).toBe(true);   // in the £20m–£300m band as before
    expect(deskSized({ turnover_gbp: "400000000", fx_wallet_low_gbp: "90000000", fx_wallet_high_gbp: "150000000" })).toBe(false);
  });
  it("holds it off when its £5m+ FX is only an estimate, not when its own accounts show it (Zac's day of 30 Nov 2026: none under £20m was new)", () => {
    const why = reasonsNotToProgress(importer, { today, signals: {} });
    expect(why.find((x) => x.text.startsWith("Turnover £12.0m"))).toEqual(
      { text: "Turnover £12.0m — under £20m; its FX could be £3.6m–£7.2m a year, but only as an estimate", serious: true });
    const shown = { company_number: "F2", turnover_gbp: "15000000", overseas_turnover_share: "60%", filed_fx_score: 55 };   // £9m sold abroad, its filed split
    expect(reasonsNotToProgress(shown, { today, signals: {} }).find((x) => x.text.startsWith("Turnover £15.0m"))).toEqual(
      { text: "Turnover £15.0m — under £20m, but its accounts show £9.0m of sales abroad a year: check it's £5m+ of FX", serious: false });
    const small = reasonsNotToProgress({ ...importer, fx_wallet_low_gbp: "500000", fx_wallet_high_gbp: "1400000" }, { today, signals: {} });
    expect(small.find((x) => x.text.startsWith("Turnover £12.0m"))).toEqual(
      { text: "Turnover £12.0m — below £20m, and its FX about £500k–£1.4m a year (estimate)", serious: true });
    const parts = leadScore(importer, { today }).parts.map(([w, p]) => [w, p]);
    expect(parts).toContainEqual(["Likely £5m+ FX a year (£3.6m–£7.2m, estimate)", 10]);
    expect(leadScore({ ...importer, fx_wallet_low_gbp: "1500000", fx_wallet_high_gbp: "5600000" }, { today }).parts
      .some(([w]) => /^Likely £5m\+ FX|^Turnover £20m/.test(w))).toBe(false);
    const items = leadChecklist(importer, {});
    expect(items.find((i) => i.key === "band")).toMatchObject({ label: "Turnover £20m–£300m or £5m+ FX", state: "yes" });
  });
  it("renames the red ✕ on Today's list: not enough FX", () => {
    expect(TODAYS_MARKS.find(([k]) => k === "small")).toEqual(["small", "✕", "Not enough FX (under £5m a year)"]);
  });
});


describe("the top 20 good leads (Zac, 25 Nov 2026: \"rank top 20 best leads\")", () => {
  const filed = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
  const rows = [
    { company_number: "01", company_name: "ACME LTD", lead_score: 60, turnover_gbp: 45e6, fx_gain_loss_gbp: -120000, accounts_filed_on: filed,
      ultimate_parent: "Acme Holdings Ltd", ultimate_parent_country: "England", finance_contact: "Jane Smith", finance_contact_confidence: "Confirmed" },
    { company_number: "02", company_name: "BETA LTD", lead_score: 40, turnover_gbp: 8e6 },
    { company_number: "03", company_name: "GAMMA UK LTD", lead_score: 50, turnover_gbp: 60e6, ultimate_parent: "Gamma GmbH", ultimate_parent_country: "Germany" },
    { company_number: "04", company_name: "DELTA LTD", lead_score: 30, turnover_gbp: 30e6 },
    { company_number: "05", company_name: "EPSILON LTD", lead_score: 60, turnover_gbp: 50e6, qualified: "Out" },
  ];
  const marks = {
    verdicts: { "01": { verdict: "good", rating: 3, at: "2026-11-25" }, "02": { verdict: "good", at: "2026-11-24" }, "03": { verdict: "good", rating: 2, at: "2026-11-23" },
      "05": { verdict: "good", rating: 3, at: "2026-11-25" } },
    checks: { "04": { review: "research", review_at: "2026-11-22" } },
  };
  const list = () => { setScoreScale([10, 20, 30, 40, 50, 60]); return goodLeadsList(rows, marks); };
  it("ranks by points, each with its reason: stars, score, owner, size, why now, contact", () => {
    const top = topGoodLeads(list());
    expect(top.map((x) => x.r.company_number)).toEqual(["01", "03", "04", "02"]);
    expect(top[0].top.parts.map(([w]) => w)).toEqual(["Your rating ★★★☆", "Score 100 of 100", "UK-owned: Acme Holdings Ltd",
      "Sized for the desk: £45.0m turnover", expect.stringMatching(/^FX loss of £120k in accounts filed /), "Finance contact: Jane Smith"]);
    expect(top[0].top.score).toBe(30 + 40 + 15 + 10 + 10 + 5);
    expect(topGoodLine(top[1].top)).toContain("Owned abroad (Germany): Gamma GmbH — ask where FX is decided −10");
    expect(topGoodLine(top[3].top)).toContain("Small: £8.0m turnover −10");
    expect(topGoodLine(top[2].top)).toContain("Good lead, no contact found yet (not rated) +5");
  });
  it("counts a fourth star (extra good) and his points of contact (8 Dec 2026)", () => {
    const m = { ...marks, verdicts: { ...marks.verdicts, "03": { verdict: "good", rating: 4, contacts: "email_phones", at: "2026-11-23" } } };
    setScoreScale([10, 20, 30, 40, 50, 60]);
    const top = topGoodLeads(goodLeadsList(rows, m));
    const gamma = top.find((x) => x.r.company_number === "03");
    expect(gamma.contacts).toBe("email_phones");
    expect(topGoodLine(gamma.top)).toContain("Your rating ★★★★ +40");
    expect(topGoodLine(gamma.top)).toContain("Contact: Email + 2–3 phone numbers +10");
  });
  it("ranks every good lead by the same points, leaving none out (his open leads are his good leads)", () => {
    const all = rankGoodLeads(list());
    expect(all.map((x) => x.r.company_number)).toEqual(["01", "05", "03", "04", "02"]);   // all five, the out one too
    expect(all.every((x) => x.top && Number.isFinite(x.top.score))).toBe(true);
  });
  it("leaves out contacted and qualified-out leads, so the next one moves up", () => {
    expect(topGoodLeads(list(), { contacted: { "01": { at: "2026-11-25" } } }).map((x) => x.r.company_number)).toEqual(["03", "04", "02"]);
    expect(topGoodLeads(list()).some((x) => x.r.company_number === "05")).toBe(false);
  });
  it("keeps to 20, and why now is capped", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ r: { company_number: String(i), company_name: `CO ${i}`, lead_score: i }, mark: { kind: "good", label: "Good lead" }, rating: 1 }));
    expect(topGoodLeads(many)).toHaveLength(TOP_GOOD.n);
    const busy = { r: { company_number: "9", company_name: "BUSY LTD", lead_score: 10, fx_gain_loss_gbp: -90000, accounts_filed_on: filed, lead_flags: { newFd: true, fdWhy: "New FD: Jo Bloggs" }, triggers: "New charge" },
      mark: { kind: "good", label: "Good lead" }, rating: 0 };
    const now = topGoodScore(busy).parts.filter(([w]) => /FX loss|New FD|New charge/.test(w));
    expect(now.reduce((n, [, p]) => n + p, 0)).toBeLessThanOrEqual(TOP_GOOD.nowMax);
  });
  it("a foreign owner whose records show the UK deciding counts a little; one run from abroad counts against", () => {
    const decides = { r: { company_number: "7", company_name: "SEVEN LTD", ultimate_parent: "Seven AB", ultimate_parent_country: "Sweden",
      fx_forwards: "to purchase US$5m", incumbent_bank: "Barclays Bank PLC" }, mark: { kind: "good" }, rating: 1 };
    expect(topGoodLine(topGoodScore(decides))).toContain("Owned abroad (Sweden), but decides in the UK +15");
    const abroad = { r: { company_number: "8", company_name: "EIGHT LTD", ultimate_parent: "Eight Inc", ultimate_parent_country: "United States",
      control_clues: "accounts|fx_by_group|Foreign exchange risk is managed by the parent" }, mark: { kind: "good" }, rating: 1 };
    expect(topGoodLine(topGoodScore(abroad))).toContain("Likely run from abroad (United States) −25");
    const unclear = { r: { company_number: "6", company_name: "SIX LTD", ultimate_parent: "Six Inc", ultimate_parent_country: "United States" }, mark: { kind: "good" }, rating: 1 };
    expect(topGoodLine(topGoodScore(unclear))).toContain("Owned abroad (United States): Six Inc — ask where FX is decided −10");
  });
});

describe("When the accounts were filed, as shown (a monthly-archive filing knows only its month)", () => {
  const today = new Date("2026-11-25T12:00:00Z");
  const month = { company_number: "06331190", company_name: "COBALT LTD", filed: "September 2026", fx_gain_loss_gbp: "-370000", filed_fx_score: 40 };
  it("says the month, never the 1st of it; a known day stays a day", () => {
    expect(filedLabel(month)).toBe("Sept 2026");
    expect(filedOnIn(month)).toBe("in Sept 2026");
    expect(filedLabel({ accounts_filed_on: "2026-09-29" })).toBe("29 Sept 2026");
    expect(filedOnIn({ filed: "2026-11-04" })).toBe("on 4 Nov 2026");
    expect(filedLabel({})).toBe("");
  });
  it("the lead score's reasons and the good-lead write-up use it", () => {
    const parts = leadScore(month, { today }).parts.map(([w]) => w);
    expect(parts).toContain("… in accounts filed Sept 2026");
    expect(whyGood(month).reasons[0]).toMatch(/^It lost £370k on currency in the accounts it filed in Sept 2026/);
  });
});

describe("today's niche", () => {
  it("lists the sized traders, new ones first, then group > full > medium, then the longest trading", async () => {
    const { nicheTraders, TODAYS_NICHE } = await import("./format.js");
    const result = { rows: [
      { company_number: "00000001", company_name: "ACME SUBSEA LIMITED", accounts_category: "medium", months: 12, share: 40 },
      { company_number: "00000002", company_name: "ACME SONAR LIMITED", accounts_category: "group", months: 6, share: 20 },
      { company_number: "00000003", company_name: "ACME MARINE LIMITED", accounts_category: "full", months: 12, share: 90 },
      { company_number: "00000004", company_name: "ACME TINY LIMITED", accounts_category: "micro-entity", months: 12, share: 99 },
    ] };
    const got = nicheTraders(result, new Set(["00000002"]));
    expect(got.map((r) => r.company_number)).toEqual(["00000003", "00000001", "00000002"]);
    expect(got.map((r) => r.isNew)).toEqual([true, true, false]);
    expect(nicheTraders(null, new Set())).toEqual([]);
    expect(TODAYS_NICHE.search.split(", ")).toContain("901480");
  });
  it("takes rugby clubs by their company name as well as by the finder's niche (8 Dec 2026)", async () => {
    const { nicheBlock, TODAYS_NICHES } = await import("./format.js");
    const rugby = TODAYS_NICHES.find((n) => n.name === "Rugby clubs");
    const rows = [{ company_number: "1", company_name: "ACME RUGBY CLUB LIMITED", lead_score: 3 },
      { company_number: "2", company_name: "ACME RFC LTD", lead_score: 5 }, { company_number: "3", company_name: "ACME RUGBYWEAR LTD" },
      { company_number: "4", company_name: "ACME SAINTS PLC", fx_niche: "Rugby clubs", lead_score: 1 }];
    expect(nicheBlock(rows, {}, null, new Set(), rugby).leads.map((r) => r.company_number)).toEqual(["2", "1", "4"]);
    expect(TODAYS_NICHES.map((n) => n.name)).toEqual(["Rugby clubs", "Marine robotics & subsea technology"]);
  });
  it("puts the niche's leads first, then the new traders, leaving out whatever he has marked", async () => {
    const { nicheBlock, nicheTradeLine, TODAYS_NICHE } = await import("./format.js");
    const rows = [
      { company_number: "00000010", company_name: "ACME ROV LIMITED", fx_niche: TODAYS_NICHE.name, lead_score: 2 },
      { company_number: "00000011", company_name: "ACME CABLE LIMITED", fx_niche: "Clothing importers", lead_score: 9 },
      { company_number: "00000012", company_name: "ACME HYDRO LIMITED", fx_niche: "Clothing importers", lead_score: 5 },
      { company_number: "00000013", company_name: "ACME DONE LIMITED", fx_niche: TODAYS_NICHE.name, lead_score: 8 },
    ];
    const result = { rows: [
      { company_number: "00000012", company_name: "ACME HYDRO LIMITED", accounts_category: "full", months: 12, share: 30, flow: "import" },
      { company_number: "00000020", company_name: "ACME SONAR LIMITED", accounts_category: "medium", months: 9, share: 60, flow: "import and export" },
      { company_number: "00000021", company_name: "ACME MARKED LIMITED", accounts_category: "full", months: 9, share: 60, flow: "export" },
    ] };
    const listed = new Set(rows.map((r) => r.company_number));
    const got = nicheBlock(rows, { verdicts: { "00000013": { verdict: "good" } }, checks: { "00000021": { review: "skip" } } }, result, listed);
    expect(got.leads.map((r) => r.company_number)).toEqual(["00000012", "00000010"]);
    expect(got.fresh.map((r) => r.company_number)).toEqual(["00000020"]);
    expect(nicheTradeLine(got.fresh[0])).toBe("Imports and exports the kit — 60% of everything it declares to customs; trading 9 of the last 12 months");
    expect(nicheBlock(rows, {}, null, listed).leads.map((r) => r.company_number)).toEqual(["00000013", "00000010"]);
  });
});

describe("points of contact on a good lead", () => {
  it("reads only the kinds he picked, never details", () => {
    expect(contactPointsOf({ "1": { verdict: "good", contacts: "email_phone" } }, "1")).toBe("email_phone");
    expect(contactPointsOf({ "1": { verdict: "good", contacts: "0207 000 0000" } }, "1")).toBe("");
    expect(contactPointsLabel("email")).toBe("🟠 Email outreach only");
    expect(contactPointsLabel("email_phone")).toBe("Email + 1 phone number");   // the first set still reads
    expect(CONTACT_POINTS.map(([k]) => k)).toEqual(["email_mobile_office", "email_mobile", "email_office", "email", "phone", "none"]);
  });
});

describe("contact coverage labels (8 Dec 2026)", () => {
  it("groups each kind into Direct / Switchboard / Email only / Phone only", async () => {
    const { contactGroupOf, topGoodScore } = await import("./format.js");
    expect(["email_mobile", "email_office", "email", "phone", "email_phones", "none"].map(contactGroupOf))
      .toEqual(["direct", "switchboard", "email", "phone", "direct", "none"]);
    const s = topGoodScore({ r: { lead_score: 0 }, rating: 2, contacts: "email_mobile", mark: { kind: "good" } });
    expect(s.parts.find(([w]) => w.startsWith("Contact"))).toEqual(["Contact: Direct — email + mobile", 10]);
  });
});

describe("Today's list leaves out a company sent a personalised message (30 Dec 2026)", async () => {
  const { todaysList } = await import("./format.js");
  it("treats the personalised message as done with", () => {
    const rows = [{ company_number: "1", company_name: "ACME LIMITED", lead_fit: 50, lead_score: 60, filed_fx_score: 60, turnover_gbp: 40e6 }, { company_number: "2", company_name: "BRAMBLE LIMITED", lead_fit: 50, lead_score: 50, filed_fx_score: 60, turnover_gbp: 40e6 }];
    const names = (marks) => todaysList(rows, marks).map((r) => r.company_name);
    expect(names({})).toEqual(["ACME LIMITED", "BRAMBLE LIMITED"]);
    expect(names({ checks: { 1: { personal: "email", personal_at: "2026-12-30T10:00:00Z" } } })).toEqual(["BRAMBLE LIMITED"]);
  });
});
