import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { FILINGS_SECTION, learningRows } from "./ranking.js";
import ParentAudit from "./ParentAudit.jsx";
import ProspectCohorts from "./ProspectCohorts.jsx";
import { callSheet, phoneScript, scriptText } from "./callsheet.js";
import { agoLabel, fdProfile, fdWhereSearch, FD_BASED_NAME, setKnownFinancePeople, linkedinPeople, newFdPerson, movesList, MOVES_DAYS, MOVES_DEFAULT_DAYS, MOVE_TYPES, callMoments, familyRun, setKnownAbroad, todayAlarms, setKnownWins, todaysPlan, TODAY_PLAN, RISING, sourceHealth, openHint, OPEN_HINT, groupKey, markClass, rankGoodLeads, findPhrase, searchLeads, markLabel, pasteComparison, comparisonLine, recentPastes, MARK_HEADINGS, alsoGoodLeads, cardTrigger, leadFacts, todaysBlocks, blockResults, TEST_BLOCKS, fxSizeOf, fxSizeLine, byRecentLoss, recentFxLoss, whyGood, score100, setScoreScale, TODAYS_NICHES, nicheBlock, nicheTradeLine, whyHere, RATINGS, MAX_RATING, EXTRA_GOOD, CONTACT_POINTS, CONTACT_GROUPS_OF_LEADS, contactGroupOf, contactPointsOf, contactPointsLabel, ratingOf, stars, leadBrief, goodLeadsList, topGoodLeads, topGoodLine, TOP_GOOD, GOOD_MARKS, markSections, matchCompanies, scoreboard, likeGoodLeads, goodLeads, groupActivity, activityLine, FIT, HIDDEN_KINDS, hiddenFromFilters, overseasOps, LEAD_SOURCES, leadSource, reviewLearnings, SIMPLE_COLUMNS, NEW_LEAD_DAYS, addedOn, newLead, TODAYS_LIST, TODAYS_MARKS, todaysList, researchList, markedToday, googleCompany, FRESH_DAYS, FRESH_KINDS, freshFind, setKnownLei, setKnownOwnerSearch, setKnownParents, foreignOwned, elsewhere, keyPoints, ownership, OWNERSHIP_LABEL, financeSeat, ukNamed, filedIso, filedLabel, leadLine, setKnownSites, setKnownSignals, movesByCurrency, siteOf, setKnownGroups, groupOf, groupName, peBackedOf, industryOf, INDUSTRIES, collapseGroups, nicheTiers, withLeadScores, SHEET_COLUMNS, regionBars, sizePosition, turnoverYears, COGNISM_COLUMNS, COGNISM_COMPANY_COLUMNS, cognismCompanyRows, zintCsv, zintRows, mailRecipient, mailAddressee, EXPORT_FIELDS, cognismRow, checklistLine, leadChecklist, reasonsNotToProgress, companyAndFd, searchAllowance, statusLines, LOSS_SORTS, filterLosses, lossGrew, lossRows, sortLosses, CONTACT_GROUPS, ROLE_GROUPS, SORTS, askFor, chCompanyUrl, monthLabel, filedWhen, filingRow, filterFilings, sortFilings, isGroupFiling, turnoverSearch, fxFacts, fxGroup, fxScore, companyPath, contactClues, presentedContact, detailSections, numberFromPath, roleGroup, sourceDocuments, bankUrl, contactGroup, factUrl, filterRows, fxShare, googleFd, isNew, isOut, money, parts, sortRows, wallet } from "./format.js";
import { abroadCheck, setKnownArmClues, setKnownArmRead, parentCheck, ukArmFit, UK_RUN } from "./control.js";
import { FX_SIGNAL_WEIGHTS, OGL_CREDIT, fxInsight, fxSignals, fxSignalScore } from "./fxsignals.js";
import { glance } from "./glance.js";
import { pitchFor, pitchLine } from "./pitch.js";
import { crmDetail, crmNote } from "./crm.js";
import { TEMPLATES, fillTemplate, stepTemplate } from "./templates.js";
import { GRID_COLUMNS, ROLES, SEQUENCE, callScript, gridCells, nextStep, plan, sequenceRank, todayQueue } from "./sequence.js";
import { firstName } from "./email.js";
import { columnsFor, downloadSheet } from "./xlsx.js";
import { chooseWeek, goodMarkedToday, onSendoutAlready, pendingSendout, CEDAR_COLUMNS, DEFAULT_MESSAGE, SENDOUT, addWeeks, addressFlags, cedarRow, companyLabel, contactFor, handWeek, matchSent, sendoutBatch, sendoutCheck, sendoutLive, sentOut, sendoutPick, sendoutWeek, sendTo, splitAddress } from "./sendout.js";
import { emailDraft } from "./email.js";
import { openingLines } from "./opener.js";
import { mailtoFor, personalMessage } from "./message.js";
import { actionLabel, addToNote, commandCompanies, readCommand } from "./commands.js";
import { VERDICT_REASONS, applyEmail } from "../../api/accounts.mjs";
import { CHANNELS, RESPONSES, STATES, applyContact, followUp, sortFollowUps, touchesOf } from "./followups.js";
import { OUTCOMES, dayReport, dayWrap, depthTables, localDay, outcomeLabel, reportHtml, reportMarkdown, shiftDay, siteHref, wrapText } from "./wrapped.js";

// The standing account list from the company finder (lead-sourcer), behind a
// password: the list is fetched from /api/accounts, which checks it.
const API = "/api/accounts";
const PW_KEY = "fx-accounts-password";
const PAGE = 50;
const EMAILS_KEY = "fx-email-generator";   // where the Email generator tab kept its companies before they moved to the site

const remembered = () => { try { return sessionStorage.getItem(PW_KEY) || ""; } catch { return ""; } };
const remember = (pw) => { try { pw ? sessionStorage.setItem(PW_KEY, pw) : sessionStorage.removeItem(PW_KEY); } catch { /* private mode */ } };

const ago = (iso) => {
  if (!iso) return "";
  const h = Math.floor((Date.now() - new Date(iso)) / 3600000);
  return h < 1 ? "under an hour ago" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)} days ago`;
};

const CONF_COLOUR = { Verified: "#188038", Confirmed: "#0b6aa2", Likely: "#a87b00", Guess: "#6f6e69" };   // on white
const GROUP_NOTE = { Confirmed: "finance contact verified or confirmed", Likely: "a likely finance lead — check before calling",
                     "Ask for the FD": "no finance contact confirmed — ask for the Finance Director by title" };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

export default function AccountsApp() {
  const [password, setPassword] = useState(remembered);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (pw) => {
    if (!pw) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(API, { headers: { authorization: `Bearer ${pw}` }, cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        // a list past one store item comes in parts (api/accounts.mjs splitList): the rest of the companies, in rank
        // order, each part tried up to three times; a part that still won't come leaves the best-ranked ones showing
        const part = async (n) => {
          for (let i = 0; i < 3; i++) {
            const r = await fetch(`${API}?view=part&n=${n}`, { headers: { authorization: `Bearer ${pw}` }, cache: "no-store" }).catch(() => null);
            if (r?.ok) return r.json().catch(() => null);
          }
          return null;
        };
        const more = Number(body.parts) > 1 ? await Promise.all(Array.from({ length: body.parts - 1 }, (_, i) => part(i + 1))) : [];
        setData({ ...body, rows: [...(body.rows || []), ...more.flatMap((p) => p?.rows || [])], parts_missing: more.filter((p) => !p).length });
        remember(pw);
      }
      else { setError(body.error || `HTTP ${res.status}`); if (res.status === 401) { remember(""); setPassword(""); } }
    } catch {
      setError("Couldn't reach the site — check your connection.");
    }
    setLoading(false);
  }, []);

  useEffect(() => { if (password) load(password); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const lock = () => { remember(""); setPassword(""); setData(null); };

  return (
    <>
      <style>{CSS}</style>
      <div className="tb">
        <div className="tb-l">
          <div className="tb-logo"><div className="tb-mark">FX</div>Discovery Engine</div>
          <div className="tb-sep" />
          <div className="tb-tag">Accounts</div>
        </div>
        <div className="tb-r">
          {data && <span className="tb-time">list made {ago(data.made_at)}{data.parts_missing ? " · part of the list didn't load — refresh" : ""}</span>}
          <a className="btn-sm" href="/moves">Market moves</a>
          {data && <FeedButton password={password} />}
          {data && <button className="btn-sm" onClick={lock}>Lock</button>}
        </div>
      </div>
      {data ? <Accounts data={data} password={password} /> : (
        <Gate password={password} setPassword={setPassword} onSubmit={() => load(password)} error={error} loading={loading} />
      )}
      <p className="ogl-credit">Company and trade data from Companies House and HMRC. {OGL_CREDIT}</p>
    </>
  );
}

function Gate({ password, setPassword, onSubmit, error, loading }) {
  return (
    <div className="gate">
      <form className="gate-card" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <div className="gate-title">Account list</div>
        <p className="gate-sub">UK companies with proven FX flows and their finance directors, from the daily company finder.</p>
        <label className="gate-label" htmlFor="pw">Password</label>
        <input id="pw" className="input" type="password" autoComplete="current-password" autoFocus
               value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <div className="gate-error" role="alert">{error}</div>}
        <button className="btn-primary" type="submit" disabled={!password || loading}>{loading ? "Opening…" : "Open"}</button>
      </form>
    </div>
  );
}

function Accounts({ data, password }) {
  const [contacted, setContacted] = useState(data.contacted || {});
  // Companies contacted but no longer in the latest scan stay on the Contacted tab (their follow-ups still matter),
  // shown with what the marks remember.
  // Every other lead we've scanned, ranked (leads/ranked: the Recent FX filings list's companies not on this list, and
  // the absurd ones — banks, funds, FX providers, dissolved — qualified Out on both).
  const [ranked, setRanked] = useState({ rows: [], ruled_out: {}, niches: [] });
  // The gift send-out's weeks (src/accounts/sendout.js), shared by Good leads (which leaves out every company already sent a
  // gift), Send-out and Sent out.
  const [sendoutBatches, setSendoutBatches] = useState(null);
  const [sendoutAddresses, setSendoutAddresses] = useState({});   // {number: the send-to address he saved}
  const [sendoutError, setSendoutError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=sendout`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body) => { if (live) { setSendoutBatches((body?.batches || []).map(sendoutBatch)); setSendoutAddresses(body?.addresses || {}); } })
      // a failed load leaves the history unknown (null), never empty: nothing is picked or saved without it
      .catch(() => { if (live) setSendoutError("Couldn't load the send-out history — reload the page. Nothing is picked until it loads."); });
    return () => { live = false; };
  }, [password]);
  const sent = useMemo(() => sentOut(sendoutBatches || []), [sendoutBatches]);
  // Today's "Add to send-out" (29 Dec 2026): his own picks onto this week's send-out (next week's once it's marked sent)
  const onSendoutSet = useMemo(() => onSendoutAlready(sendoutBatches || []), [sendoutBatches]);
  const addToSendout = useCallback(async (numbers) => {
    if (!sendoutBatches) return { error: "The send-out history is still loading — try again in a moment." };
    const week = chooseWeek(sendoutBatches);
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ sendout_choose: { week, companies: numbers } }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) return { error: got?.error || "Couldn't save — try again." };
    setSendoutBatches((got.batches || []).map(sendoutBatch));
    return { week };
  }, [password, sendoutBatches]);
  // his base: the open leads he owns, from the export he pastes on Good leads → My open leads (company numbers only)
  const [base, setBase] = useState({ numbers: [], at: "" });
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=base`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => { if (live && body?.base) setBase(body.base); }).catch(() => {});
    return () => { live = false; };
  }, [password]);
  const baseSet = useMemo(() => new Set(base.numbers || []), [base]);
  // the good leads he's targeting now (Good leads → Targeted): {number: at}
  const [targets, setTargets] = useState({});
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=targets`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => { if (live && body?.targets) setTargets(body.targets); }).catch(() => {});
    return () => { live = false; };
  }, [password]);
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=ranked`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => { if (live && body) { setKnownGroups(body.group_of); setKnownLei(body.gleif_of); setRanked(body); } }).catch(() => {});
    return () => { live = false; };
  }, [password]);
  const baseRows = useMemo(() => {
    // each company once (ranking.js learningRows — the nightly ranking learns from the same rows): the list's own rows,
    // their niche corrected and the absurd ones Out, then the FX filings companies not on it
    const list = data.rows || [];
    const listed = learningRows(list, ranked)
      .map((r, i) => (i < list.length ? r : { ...r, rank: 100000 + i - list.length, companies_house_url: chCompanyUrl(r.company_number) }));
    const known = new Set(listed.map((r) => r.company_number));
    const dropped = Object.entries(contacted).filter(([n]) => !known.has(n)).map(([n, mark]) => ({
      company_number: n, company_name: mark.name || `Company ${n}`, rank: 99999, dropped: true,
      companies_house_url: `https://find-and-update.company-information.service.gov.uk/company/${n}`,
    }));
    return [...listed, ...dropped];
  }, [data.rows, contacted, ranked]);
  // The lead score's inputs: each measured niche's tier and each company's recent alerts (?view=signals).
  const [signals, setSignals] = useState({ niches: {}, signals: {} });
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=signals`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => {
        if (live && body) { setKnownSites(body.websites); setKnownOwnerSearch(body.owners_search); setKnownParents(body.parents_of); setKnownArmClues(body.arm_clues); setKnownArmRead(body.arm_read); setKnownAbroad(body.going_abroad); setKnownFinancePeople(body.finance_people); setKnownSignals(body.signals); setSignals(body); }
      }).catch(() => {});
    return () => { live = false; };
  }, [password]);
  // The pound's moves (official ECB rates, /api/market — public): a company's own currency moving is a reason to call.
  const [moves, setMoves] = useState({});
  useEffect(() => {
    let live = true;
    fetch("/api/market", { cache: "no-store" }).then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (live && body) setMoves(movesByCurrency(body)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // Zac's own marks (verdicts, the review buttons, his lists): read by the lead score's feedback loop
  const [verdicts, setVerdicts] = useState(data.verdicts || {});
  const [checks, setChecks] = useState(data.checks || {});
  const [lists, setLists] = useState(data.lists || {});   // Zac's call / chocolate-mailing / email lists
  const reviews = useMemo(() => reviewLearnings(baseRows, checks, verdicts, undefined, lists), [baseRows, checks, verdicts, lists]);
  // lookalikes by profile: the unmarked leads most like the ones Zac marked good (new prospects)
  // … and the ones he booked a meeting with (contacted → Meeting booked) first: what turned into a meeting teaches most
  // … his wins: a meeting booked ("booked") or one that became an opportunity ("opportunity") — 13 Dec 2026
  const meetings = useMemo(() => Object.fromEntries(Object.entries(contacted).filter(([, v]) => ["booked", "opportunity"].includes(v?.response)).map(([n, v]) => [n, v.response])), [contacted]);
  useMemo(() => setKnownWins(meetings, baseRows), [meetings, baseRows]);
  const likes = useMemo(() => likeGoodLeads(baseRows, checks, verdicts, lists, meetings), [baseRows, checks, verdicts, lists, meetings]);
  const leadCtx = useMemo(() => ({ niches: nicheTiers(signals.niches), signals: signals.signals || {}, moves, madeAt: data.made_at, reviews, likes }),
                          [signals, moves, data.made_at, reviews, likes]);
  // Zac's Good lead / Not a fit verdicts: declared before the rows that read them
  const allRows = useMemo(() => withLeadScores(baseRows.map((r) => (verdicts[r.company_number]?.verdict === "not_fit"
    ? { ...r, qualified: "Out", qualify_reason: `Not a fit: ${verdicts[r.company_number].reason || "your review"}` } : r)), leadCtx),
  [baseRows, leadCtx, verdicts]);
  // on a send-out list — gifted already, or on this week's send-out — and every company in the same group (Zac, 8 Dec 2026:
  // "any on send-out lists, remove off the others; we have clarified this before"): left off his Call / Email / Mail lists and Good leads
  // on the send-out: sent, or in a batch not yet marked sent (this week's or an earlier one still waiting — 14 Dec 2026)
  const onSendout = useMemo(() => coveredBy([...sent.keys(), ...pendingSendout(sendoutBatches || [])], allRows),
    [sent, sendoutBatches, allRows]);
  // the score out of 100 is where a lead stands among all of them (format.js score100): set before anything shows one
  useMemo(() => setScoreScale(allRows.filter((r) => !r.dropped).map((r) => r.lead_score)), [allRows]);
  // Companies with "UK" in the name live in their own tab only (contacted ones stay in Contacted).
  const ukRows = useMemo(() => allRows.filter(ukNamed), [allRows]);
  // Owned from abroad (an American parent, a German group …): their own tab too (Zac, 16 Nov 2026: "if it's owned by an
  // American company or something like that put it in a different section"); `signals` brings the owner search's answers
  const markedAbroad = (r) => checks[r.company_number]?.review === "abroad";   // Zac's own "Owned abroad" button
  const foreignRows = useMemo(() => allRows.filter((r) => !ukNamed(r) && (foreignOwned(r) || markedAbroad(r))), [allRows, signals, checks]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => allRows.filter((r) => (!elsewhere(r) && !markedAbroad(r)) || contacted[r.company_number]), [allRows, contacted, signals, checks]);   // eslint-disable-line react-hooks/exhaustive-deps
  // The section of tabs shown (TAB_SECTIONS): remembered (an older layout's name maps to its new home, OLD_SECTIONS);
  // opens on Today when none is
  const [tabSection, setTabSection] = useState(() => {
    try {
      const saved = localStorage.getItem("fx-tab-section"), v = OLD_SECTIONS[saved] || saved;
      if (TAB_SECTIONS.some(([k]) => k === v)) return v;
    } catch { /* storage off */ }
    return "today";
  });
  // Fresh finds: the leads he hasn't marked yet (contacted, a review button or a verdict take a lead out of it)
  const freshRows = useMemo(() => rows.filter((r) => !contacted[r.company_number] && !checks[r.company_number]?.review && !verdicts[r.company_number]?.verdict),
                            [rows, contacted, checks, verdicts]);
  const [filters, setFilters] = useState({ section: "", view: TAB_SECTIONS.find(([k]) => k === tabSection)[2][0], query: "", contact: "", role: "", fdOnly: false, pair: "",
                                            triggersOnly: false, showOut: false, newOnly: false, fxLossOnly: false, oneGroup: true,
                                            peOnly: false, opsOnly: false, newFdOnly: false, industry: "", ownership: "", lookalikeOnly: false, fxMin: 0 });
  const [sort, setSort] = useState("lead");
  // Sheet (a dense, sortable grid) or Cards; remembered in this browser
  const [layout, setLayout] = useState(() => { try { return localStorage.getItem("fx-layout") || "sheet"; } catch { return "sheet"; } });
  const pickLayout = (v) => { setLayout(v); try { localStorage.setItem("fx-layout", v); } catch { /* storage off */ } };
  const [shown, setShown] = useState(PAGE);
  const [notes, setNotes] = useState(data.notes || {});
  const [saveError, setSaveError] = useState("");
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch, ...(GONE_VIEWS[patch.view] ? { view: GONE_VIEWS[patch.view] } : {}) })); setShown(PAGE); };
  const [finishing, setFinishing] = useState(false);   // "Finish day" pressed on Today's list: Your day opens on its report
  const pickSection = (k) => {
    setTabSection(k);
    try { localStorage.setItem("fx-tab-section", k); } catch { /* storage off */ }
    const views = TAB_SECTIONS.find(([x]) => x === k)[2];
    if (!views.includes(filters.view)) set({ section: "", view: views[0] });
  };
  // a tab in another section (a stat, the alert banner, a link) brings its section along
  useEffect(() => {
    if (sectionOf(filters.view) !== tabSection) setTabSection(sectionOf(filters.view));
  }, [filters.view]);   // eslint-disable-line react-hooks/exhaustive-deps
  const goodCount = useMemo(() => goodLeadsList(allRows, { checks, verdicts, lists }).filter((x) => !onSendout(x.r.company_number)).length,
    [allRows, checks, verdicts, lists, onSendout]);
  // the New FD & PE tab's count: its default window; signals arrive after the list, so they're a dependency too
  const movesCount = useMemo(() => movesList(allRows, { contacted, checks, verdicts, lists }).length, [allRows, contacted, checks, verdicts, lists, signals]);   // eslint-disable-line react-hooks/exhaustive-deps
  const inTabs = (view) => !["today", "leads"].includes(tabSection) && TAB_SECTIONS.find(([k]) => k === tabSection)[2].includes(view);
  // When the Alerts tab was last opened (this browser): the banner counts hot alerts newer than that.
  const [alertsSeen, setAlertsSeen] = useState(() => { try { return localStorage.getItem("fx-alerts-seen") || ""; } catch { return ""; } });
  useEffect(() => {
    if (filters.view !== "alerts") return;
    const now = new Date().toISOString().slice(0, 19);
    try { localStorage.setItem("fx-alerts-seen", now); } catch { /* private window */ }
    setAlertsSeen(now);
  }, [filters.view]);   // eslint-disable-line react-hooks/exhaustive-deps

  // A company's own page at /accounts/<number>; the browser's back button returns to the list where it was.
  const [pageNo, setPageNo] = useState(() => numberFromPath(window.location.pathname));
  const [listScroll, setListScroll] = useState(0);
  useEffect(() => {
    const onPop = () => setPageNo(numberFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // The company page's long text (quoted evidence, wallet basis, directors…): kept apart from the list, loaded when opened
  const [details, setDetails] = useState({});
  useEffect(() => {
    if (!pageNo || details[pageNo]) return undefined;
    let live = true;
    fetch(`${API}?view=details&company=${encodeURIComponent(pageNo)}`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (live && body) setDetails((d) => ({ ...d, [pageNo]: body.details || {} })); }).catch(() => {});
    return () => { live = false; };
  }, [pageNo, password]);   // eslint-disable-line react-hooks/exhaustive-deps
  // The company's corporate structure (UK parents, owners abroad, subsidiaries, sister companies): loaded when opened
  const [structures, setStructures] = useState({});
  useEffect(() => {
    if (!pageNo || pageNo in structures) return undefined;
    let live = true;
    fetch(`${API}?view=structure&company=${encodeURIComponent(pageNo)}`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (live && body) setStructures((d) => ({ ...d, [pageNo]: body.structure || null })); }).catch(() => {});
    return () => { live = false; };
  }, [pageNo, password]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo(0, pageNo ? 0 : listScroll); }, [pageNo]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Today's list and Your day are the whole screen, on white: no top bar (logo, Market moves, Event leads, feed, Lock) —
  // Zac, 23 Nov 2026: "remove the bar at the top", "make the page white"
  useEffect(() => {
    document.body.classList.toggle("daily-view", ["daily", "today", "wrapped", "goodleads", "sendout", "research"].includes(filters.view) && !pageNo);
    return () => document.body.classList.remove("daily-view");
  }, [filters.view, pageNo]);
  const openCompany = useCallback((number) => {
    setListScroll(window.scrollY);
    window.history.pushState({ fromList: true }, "", companyPath(number));
    setPageNo(number);
  }, []);
  const backToList = useCallback(() => {
    if (window.history.state?.fromList) window.history.back();
    else { window.history.pushState(null, "", "/accounts"); setPageNo(""); }
  }, []);

  // Saves a change for one company ({contacted} or {notes}) to the site's store; the server's copy comes back.
  // One save at a time, in click order: two quick clicks would otherwise race on the server's read-modify-write.
  const queue = useRef(Promise.resolve());
  const save = useCallback((number, change) => {
    const run = queue.current.catch(() => {}).then(async () => {
      const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
                                     body: JSON.stringify({ company_number: number, ...change }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      if (body.contacted) setContacted(body.contacted);
      if (body.notes) setNotes(body.notes);
      if (body.checks) setChecks(body.checks);
      if (body.emails) setEmails(body.emails);
      if (body.lists) setLists(body.lists);
    });
    queue.current = run;
    return run;
  }, [password]);

  // A follow-up change for one company ({contacted, channel} logs a touch, {contacted: false} takes it off the
  // contacted list, {response}, {follow_up_at}): shown at once, undone if the save fails.
  const contact = useCallback(async (number, change) => {
    const before = contacted;
    setContacted(applyContact(contacted, number, change));
    setSaveError("");
    try { await save(number, change); } catch (e) {
      setContacted(before);
      setSaveError(`Couldn't save that (${e.message}) — try again.`);
    }
  }, [contacted, save]);

  // Saves a company's notes; true when saved (the editor then closes), false with the reason shown when not.
  // The Email generator tab's companies: kept on the site (any device), newest first; an edit is saved when its box
  // loses focus. Drafts kept in this browser before they moved to the site are moved over once.
  const [emails, setEmails] = useState(data.emails || {});
  const emailItems = useMemo(() => Object.entries(emails).map(([number, e]) => ({ number, ...e }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at))), [emails]);
  const saveEmail = useCallback(async (number, email) => {
    setSaveError("");
    try { await save(number, { email }); return true; } catch (e) {
      setSaveError(`Couldn't save the email (${e.message}) — try again.`);
      return false;
    }
  }, [save]);
  const toEmail = useCallback((row) => {
    setEmails((e) => applyEmail(e, row.company_number, { row }, new Date().toISOString()));
    saveEmail(row.company_number, { row });
    if (numberFromPath(window.location.pathname)) { window.history.pushState(null, "", "/accounts"); setPageNo(""); }
    setListScroll(0);
    setFilters((f) => ({ ...f, section: "", view: "email" }));
    window.scrollTo(0, 0);
  }, [saveEmail]);
  const editEmail = useCallback((number, text) => {
    setEmails((e) => applyEmail(e, number, { text }, new Date().toISOString()));
    return saveEmail(number, { text });
  }, [saveEmail]);
  const removeEmail = useCallback((number) => {
    setEmails((e) => applyEmail(e, number, null));
    return saveEmail(number, null);
  }, [saveEmail]);
  useEffect(() => {
    let old = [];
    try { old = JSON.parse(localStorage.getItem(EMAILS_KEY) || "[]"); } catch { return; }
    if (!Array.isArray(old) || !old.length) return;
    (async () => {
      for (const it of [...old].reverse()) {
        if (!it?.number || !it.row || (data.emails || {})[it.number]) continue;
        await save(it.number, { email: { row: it.row } }).catch(() => {});
        if (it.text) await save(it.number, { email: { text: it.text } }).catch(() => {});
      }
      try { localStorage.removeItem(EMAILS_KEY); } catch { /* storage off */ }
    })();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // The lead checklist's "CRM checked" tick: shown at once, undone if the save fails.
  const setCrm = useCallback(async (number, value) => {
    setSaveError("");
    const before = checks;
    setChecks((c) => { const next = { ...c, [number]: { ...(c[number] || {}) } }; if (value) next[number].crm = new Date().toISOString(); else delete next[number].crm; return next; });
    try { await save(number, { crm_checked: value }); } catch (e) {
      setChecks(before);
      setSaveError(`Couldn't save the CRM tick (${e.message}).`);
    }
  }, [save, checks]);

  // The Simplified dash's buttons — Open lead / Added to mine / Owned abroad (one at a time; again clears it). Owned abroad
  // moves the company to the Foreign-owned tab. Shown at once, undone if the save fails.
  const setReview = useCallback(async (number, review) => {
    setSaveError("");
    const before = checks;
    const value = checks[number]?.review === review ? null : review;
    setChecks((c) => { const e = { ...(c[number] || {}) }; delete e.bulk; if (value) { e.review = value; e.review_at = new Date().toISOString(); } else { delete e.review; delete e.review_at; } return { ...c, [number]: e }; });
    try { await save(number, { review: value }); } catch (e) {
      setChecks(before);
      setSaveError(`Couldn't save that (${e.message}).`);
    }
  }, [save, checks]);

  // Many at once (the Scoreboard's paste box): one bulk save (POST {marks}) — saving them one by one lost marks, each
  // save reading the store before the last one's write had reached it. Sets marks, never toggles one off.
  const markMany = useCallback(async (items, { bulk = false } = {}) => {
    setSaveError("");
    const todo = items.filter(({ number, mark }) => (mark.review ? checks[number]?.review !== mark.review
      : !(verdicts[number]?.verdict === mark.verdict && (verdicts[number]?.reason || "") === (mark.reason || ""))));
    if (!todo.length) return { saved: 0, already: items.length, failed: 0 };
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ marks: todo.map(({ number, mark }) => ({ company_number: number, ...mark })), ...(bulk ? { bulk: true } : {}) }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok || !got) {
      setSaveError(`The marks didn't save (${got?.error || (res ? res.status : "no connection")}) — try again.`);
      return { saved: 0, already: items.length - todo.length, failed: todo.length };
    }
    setChecks(got.checks || {});
    setVerdicts(got.verdicts || {});
    return { saved: todo.length, already: items.length - todo.length, failed: 0 };
  }, [password, checks, verdicts]);

  // Undo whole pastes (the Scoreboard's paste box): every mark saved at those times goes back to what it replaced.
  const undoPastes = useCallback(async (times) => {
    setSaveError("");
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ undo_pastes: times }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok || !got) { setSaveError(`Couldn't undo (${got?.error || (res ? res.status : "no connection")}) — try again.`); return null; }
    setChecks(got.checks || {});
    setVerdicts(got.verdicts || {});
    return got.undone;
  }, [password]);

  // Zac's review of a lead (Good lead / Not a fit + reason): shown at once, undone if the save fails. Not a fit drops it
  // from every list like "qualified Out"; the daily ranking measures each source and niche against these.
  // A Good lead can carry a rating, 1–4 (the fourth star, Extra good, from 8 Dec 2026) (Zac, 23 Nov 2026: "a 1-3 button so I can rank how good it is"); the same verdict
  // again keeps the time it was judged (as the API does), so Your day doesn't move it.
  // Every Good lead also carries his points of contact (8 Dec 2026), picked as he marks it.
  const setVerdict = useCallback(async (number, verdict, reason = "", rating = 0, contacts = "") => {
    setSaveError("");
    const before = verdicts;
    setVerdicts((v) => {
      const next = { ...v }, was = v[number] || {}, now = new Date().toISOString();
      const same = was.verdict === verdict && (was.reason || "") === (reason || "");
      const keep = verdict === "good" ? (rating || was.rating) : 0;
      const points = verdict === "good" ? (contacts || was.contacts) : "";
      if (verdict) next[number] = { verdict, ...(reason ? { reason } : {}), ...(keep ? { rating: keep, rated_at: rating ? now : was.rated_at } : {}), ...(points ? { contacts: points } : {}), at: same && was.at ? was.at : now };
      else delete next[number];
      return next;
    });
    try { await save(number, { verdict: verdict || null, ...(reason ? { reason } : {}), ...(rating ? { rating } : {}), ...(contacts ? { contacts } : {}) }); } catch (e) {
      setVerdicts(before);
      setSaveError(`Couldn't save the verdict (${e.message}).`);
    }
  }, [save, verdicts]);
  // a rating on its own: for a lead on a list, Research harder or Added to mine (no verdict, so no new mark is counted)
  const setRating = useCallback(async (number, rating) => {
    setSaveError("");
    const before = verdicts;
    setVerdicts((v) => {
      const was = { ...(v[number] || {}) };
      if (rating) Object.assign(was, { rating, rated_at: new Date().toISOString() }); else { delete was.rating; delete was.rated_at; }
      const next = { ...v };
      if (Object.keys(was).length) next[number] = was; else delete next[number];
      return next;
    });
    try { await save(number, { rating: rating || null }); } catch (e) {
      setVerdicts(before);
      setSaveError(`Couldn't save the rating (${e.message}).`);
    }
  }, [save, verdicts]);
  // a good lead's points of contact changed on its own (its card or its page)
  const setContacts = useCallback(async (number, contacts) => {
    setSaveError("");
    const before = verdicts;
    setVerdicts((v) => {
      const was = { ...(v[number] || {}) };
      if (contacts) was.contacts = contacts; else delete was.contacts;
      const next = { ...v };
      if (Object.keys(was).length) next[number] = was; else delete next[number];
      return next;
    });
    try { await save(number, { contacts: contacts || null }); } catch (e) {
      setVerdicts(before);
      setSaveError(`Couldn't save the points of contact (${e.message}).`);
    }
  }, [save, verdicts]);
  const setList = useCallback(async (number, list, missing = false) => {
    setSaveError("");
    const before = lists;
    setLists((l) => {
      const next = { ...l };
      if (list) next[number] = { list, at: l[number]?.list === list ? l[number].at : new Date().toISOString(), ...(missing ? { missing: true } : {}) };
      else delete next[number];
      return next;
    });
    try { await save(number, { list: list || null, ...(missing ? { missing: true } : {}) }); } catch (e) {
      setLists(before);
      setSaveError(`Couldn't save the list (${e.message}).`);
    }
  }, [save, lists]);
  const setSequence = useCallback(async (number, seq) => {
    setSaveError("");
    const before = lists;
    setLists((l) => (l[number] ? { ...l, [number]: seq ? { ...l[number], seq } : (({ seq: _s, ...rest }) => rest)(l[number]) } : l));
    try { await save(number, { sequence: seq }); } catch (e) {
      setLists(before);
      setSaveError(`Couldn't save the sequence (${e.message}).`);
    }
  }, [save, lists]);
  const todayDue = useMemo(() => { const q = todayQueue(allRows, lists, { perDay: 0 }); return q.calls.length + q.emails.length + q.linkedin.length; }, [allRows, lists]);
  // a personalised message he sent (30 Dec 2026): its own record, not a follow-up — "email" | "linkedin" | null
  const setPersonal = useCallback(async (number, channel) => {
    setSaveError("");
    const before = checks;
    setChecks((c) => { const e = { ...(c[number] || {}) }; if (channel) Object.assign(e, { personal: channel, personal_at: new Date().toISOString() }); else { delete e.personal; delete e.personal_at; } return { ...c, [number]: e }; });
    try { await save(number, { personal_sent: channel }); } catch (e) { setChecks(before); setSaveError(`Couldn't save the personalised message (${e.message}) — try again.`); }
  }, [save, checks]);
  const verdictCtx = useMemo(() => ({ verdicts, setVerdict, setRating, setContacts, lists, setList, setSequence, moves, checks, setPersonal }), [verdicts, setVerdict, setRating, setContacts, lists, setList, setSequence, moves, checks, setPersonal]);

  // where a new FD is based, from his LinkedIn check on New FD & PE (29 Dec 2026): "UK" | "US" | null
  const setFdBased = useCallback(async (number, value) => {
    setSaveError("");
    const before = checks;
    setChecks((c) => { const e = { ...(c[number] || {}) }; if (value) e.fd_based = value; else delete e.fd_based; return { ...c, [number]: e }; });
    try { await save(number, { fd_based: value }); } catch (e) { setChecks(before); setSaveError(`Couldn't save where the FD is based (${e.message}) — try again.`); }
  }, [save, checks]);
  const saveNote = useCallback(async (number, text) => {
    setSaveError("");
    try { await save(number, { notes: text }); return true; } catch (e) {
      setSaveError(`Couldn't save the note (${e.message}) — your text is still in the box.`);
      return false;
    }
  }, [save]);

  const ctx = { ...filters, madeAt: data.made_at, contacted, notes };
  const pairs = useMemo(() => [...new Set(rows.flatMap((r) => parts(r.currency_pairs)))].sort(), [rows]);
  const visible = useMemo(() => {
    const matched = filterRows(rows, ctx).filter((r) => !filters.fxMin || fxSignalScore(r) >= filters.fxMin);
    if (filters.view === "contacted") return sortFollowUps(matched, contacted);
    const sorted = sortRows(matched, sort);
    return filters.oneGroup ? collapseGroups(sorted) : sorted;   // one row per group, its best lead standing for it
  }, [rows, filters, sort, contacted, notes, data.made_at, ranked]);   // eslint-disable-line react-hooks/exhaustive-deps
  const open = rows.filter((r) => !contacted[r.company_number]);
  // the Leads tab's Show list: how many each view holds (the counts its tabs carried); FX filings / losses / emerging load
  // their own lists when opened, so they show none here
  const leadCounts = {
    "": open.length,
    fit: open.filter((r) => (r.lead_fit || 0) >= FIT.min && !isOut(r)).length,
    now: open.filter((r) => (r.lead_fit || 0) >= FIT.min && (r.lead_timing || 0) > 0 && !isOut(r)).length,
    hits: open.filter((r) => r.lead_flags?.hit && !isOut(r)).length,
    new: rows.filter((r) => !contacted[r.company_number] && !isOut(r) && newLead(r, 7)).length,
    fresh: freshRows.filter((r) => !isOut(r) && !r.dropped && freshFind(r).length).length,
    hidden: rows.filter((r) => !contacted[r.company_number] && !isOut(r) && hiddenFromFilters(r).length).length,
    shy: open.filter((r) => ranked.shy_of?.[r.company_number] && !isOut(r)).length,
    foreign: foreignRows.filter((r) => !contacted[r.company_number] && !isOut(r)).length,
    uk: ukRows.filter((r) => !contacted[r.company_number] && !isOut(r)).length,
  };
  const listedNumbers = useMemo(() => new Set(allRows.filter((r) => !r.dropped).map((r) => r.company_number)), [allRows]);
  const rowsByNumber = useMemo(() => new Map(allRows.filter((r) => !r.dropped).map((r) => [r.company_number, r])), [allRows]);
  const groupCounts = useMemo(() => {
    const base = filterRows(rows, { ...ctx, contact: "" });
    return Object.fromEntries(["", ...CONTACT_GROUPS].map((g) => [g, g ? base.filter((r) => contactGroup(r) === g).length : base.length]));
  }, [rows, filters, contacted, data.made_at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const roleCounts = useMemo(() => {
    const base = filterRows(rows, { ...ctx, role: "" });
    return Object.fromEntries(ROLE_GROUPS.map((g) => [g, base.filter((r) => roleGroup(r) === g).length]));
  }, [rows, filters, contacted, notes, data.made_at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ownCounts = useMemo(() => {
    const counts = {};
    for (const r of filterRows(rows, { ...ctx, ownership: "" })) { const k = ownership(r).status; counts[k] = (counts[k] || 0) + 1; }
    return counts;
  }, [rows, filters, contacted, notes, data.made_at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const industryCounts = useMemo(() => {
    const counts = {};
    for (const r of filterRows(rows, { ...ctx, industry: "" })) counts[industryOf(r)] = (counts[industryOf(r)] || 0) + 1;
    return counts;
  }, [rows, filters, contacted, notes, data.made_at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const contactedCount = rows.length - open.length;
  const followUpsDue = rows.filter((r) => ["overdue", "due", "replied"].includes(followUp(contacted[r.company_number], r)?.state)).length;
  const stats = [
    { n: open.length, l: "Accounts", s: "Not yet contacted", c: "#3949ab" },
    { n: open.filter((r) => fxScore(r) >= 50).length, l: "Strong FX proof", s: "Forwards, FX loss, regions… in their filings", c: "#4338ca" },
    { n: open.filter((r) => contactGroup(r) === "Confirmed").length, l: "Confirmed contact", s: "Verified or confirmed", c: "#188038" },
    { n: open.filter((r) => r.recent_fx_loss).length, l: "Recent FX loss", s: "Accounts filed in the last 6 months", c: "#c5221f", view: "losses" },
    { n: open.filter((r) => isNew(r, data.made_at)).length, l: "New", s: "Added by the latest scan", c: "#0b6aa2" },
    { n: followUpsDue, l: "Follow-ups due", s: `Today or overdue · ${contactedCount} contacted`, c: followUpsDue ? "#c5221f" : "#4338ca" },
    { n: open.filter((r) => r.triggers).length, l: "With triggers", s: "New owner, charges, directors", c: "#a87b00" },
  ];
  // Headings between groups: follow-up state on the Contacted tab, FX proof bands in the hottest order, contact
  // groups in the confirmed-first order, job roles in the role order.
  const stateOf = (r) => STATES[followUp(contacted[r.company_number], r)?.state] || "";
  const hasFxScores = rows.some((r) => r.filed_fx_score !== undefined);   // lists made before the score existed: no headings
  const groupOf = filters.view === "contacted" ? stateOf
    : sort === "hot" && hasFxScores ? fxGroup : sort === "contactFirst" && !filters.contact ? contactGroup
    : sort === "role" && !filters.role ? roleGroup : null;

  const exportCsv = () => {
    const out = visible.map((r) => ({ ...r, lead_score: score100(r.lead_score), company_and_fd: companyAndFd(r), industry: industryOf(r), hidden_from_filters: hiddenFromFilters(r).map((h) => h.text).join("; "), finance_decided: financeSeat(r).verdict, ...(() => { const o = ownership(r); return { ownership: OWNERSHIP_LABEL[o.status], ultimate_owner: o.owner, owner_country: o.country }; })(), what_to_pitch: pitchLine(r), my_list: LIST_NAMES[lists[r.company_number]?.list] || "",
      lead_checklist: checklistLine(leadChecklist(r, checks)), reasons_not_to_progress: reasonsNotToProgress(r).map((x) => x.text).join(" | "), notes: notes[r.company_number]?.text || "", email_draft: emailDraft(r).text }));
    downloadSheet(out, columnsFor(EXPORT_FIELDS, { company_and_fd: "Company – Finance Director" }, NUMBER_FIELDS), `fx-accounts-${new Date().toISOString().slice(0, 10)}.xlsx`, "Accounts");
  };

  if (pageNo) {
    const found = allRows.find((x) => x.company_number === pageNo);
    const r = found && details[pageNo] ? { ...found, ...details[pageNo] } : found;
    return (
      <VerdictContext.Provider value={verdictCtx}>
      <CompanyPage r={r} number={pageNo} madeAt={data.made_at} mark={contacted[pageNo]} onContact={contact}
                   note={notes[pageNo]} onSaveNote={(text) => saveNote(pageNo, text)} onBack={backToList} saveError={saveError} onEmail={toEmail}
                   checks={checks} onCrm={setCrm} structure={structures[pageNo]} rowsByNumber={rowsByNumber} onOpen={openCompany} />
      </VerdictContext.Provider>
    );
  }

  return (
    <VerdictContext.Provider value={verdictCtx}>
    <main>
      {/* Today's list starts straight at the sections (Zac, 23 Nov 2026: "when on this page remove the banner at top"); since
          9 Dec 2026 ("the dashboard is so so so messy") the run status, alerts and counts show on Leads and Sources only */}
      {["leads", "sources"].includes(tabSection) && <>
      <StatusStrip status={data.status} />
      {tabSection === "sources" && signals.alerts_summary && <MomentFigures rows={rows} allRows={allRows}
        contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} />}
      <AlertBanner summary={signals.alerts_summary} seen={alertsSeen} onOpen={() => set({ section: "", view: "alerts" })} />
      <div className="stats">
        {stats.map(({ n, l, s, c, view }) => {
          const inner = <><div className="stat-n" style={{ color: c }}>{n}</div>
            <div><span className="stat-l">{l}</span><span className="stat-s">{s}</span></div></>;
          return view
            ? <button className="stat stat-go" key={l} onClick={() => set({ section: "", view })} title="Open the FX losses tab">{inner}</button>
            : <div className="stat" key={l}>{inner}</div>;
        })}
      </div>
      {/* below the alerts and counts, folded (13 Dec 2026) */}
      {tabSection === "sources" && ranked.gleif_of && <ParentAudit rows={baseRows} register={ranked.gleif_of} password={password}
        checks={checks} verdicts={verdicts} lists={lists} meetings={meetings} onOpen={openCompany} />}
      </>}

      <div className="controls">
        <LeadSearch rows={allRows} notes={notes} marks={{ contacted, checks, verdicts, lists }} onOpen={openCompany}
                    act={{ contact, setVerdict, setReview, setList, saveNote }} />
        <nav className="sections" aria-label="Sections">
          {TAB_SECTIONS.map(([k, label]) => (
            <button key={k} aria-pressed={tabSection === k} className={`section-btn${tabSection === k ? " on" : ""}`} onClick={() => pickSection(k)}>{label}</button>
          ))}
        </nav>
        <div className={`tabs${tabSection === "leads" ? " tabs-leads" : ""}`} role="tablist">
          {tabSection === "leads" && (
            <label className="show-pick">Show
              <select className="input" value={filters.view} onChange={(e) => set({ section: "", view: e.target.value })} aria-label="Which leads">
                {LEAD_VIEWS.map(([v, label]) => <option key={v || "all"} value={v}>{label}{leadCounts[v] !== undefined ? ` (${leadCounts[v].toLocaleString("en-GB")})` : ""}</option>)}
              </select>
            </label>)}
          <button role="tab" hidden={!inTabs("wrapped")} style={{ order: tabOrder(tabSection, "wrapped") }} aria-selected={filters.view === "wrapped"} className={`tab${filters.view === "wrapped" ? " on" : ""}`}
                  title="Your day, Wrapped-style: how many leads you looked through, how you marked them, the sectors that worked and didn't, your pace"
                  onClick={() => set({ section: "", view: "wrapped" })}>
            Your day
          </button>
          <button role="tab" hidden={!inTabs("alerts")} style={{ order: tabOrder(tabSection, "alerts") }} aria-selected={filters.view === "alerts"} className={`tab alerts-tab${filters.view === "alerts" ? " on" : ""}`}
                  title="New finance directors, refinancing, new owners, charges to FX providers — from Companies House, every 3 hours"
                  onClick={() => set({ section: "", view: "alerts" })}>
            Alerts
          </button>
          <button role="tab" hidden={!inTabs("goodleads")} style={{ order: tabOrder(tabSection, "goodleads") }} aria-selected={GOOD_KINDS.some(([k]) => k === filters.view)} className={`tab${GOOD_KINDS.some(([k]) => k === filters.view) ? " on" : ""}`}
                  title="Every new prospect you marked, rated 1–4, each written up from its own records"
                  onClick={() => set({ section: "", view: "goodleads" })}>
            Good leads <span className="tab-n">{goodCount}</span>
          </button>
          <button role="tab" hidden={!inTabs("base")} style={{ order: tabOrder(tabSection, "base") }} aria-selected={filters.view === "base"} className={`tab${filters.view === "base" ? " on" : ""}`}
                  title="The open leads on the sheet you pasted from your base, ranked best first — none on this week's send-out"
                  onClick={() => set({ section: "", view: "base" })}>
            My open leads <span className="tab-n">{baseSet.size}</span>
          </button>
          <button role="tab" hidden style={{ order: tabOrder(tabSection, "notbase") }} aria-selected={filters.view === "notbase"} className={`tab${filters.view === "notbase" ? " on" : ""}`}
                  title="Good leads that aren't on the sheet from your base — add them, or they've gone"
                  onClick={() => set({ section: "", view: "notbase" })}>
            Not on your sheet
          </button>
          <button role="tab" hidden style={{ order: tabOrder(tabSection, "targeted") }} aria-selected={filters.view === "targeted"} className={`tab${filters.view === "targeted" ? " on" : ""}`}
                  title="The good leads you pressed Target on — export them for Copilot to draft the emails"
                  onClick={() => set({ section: "", view: "targeted" })}>
            Targeted <span className="tab-n">{Object.keys(targets).length}</span>
          </button>
          <button role="tab" hidden style={{ order: tabOrder(tabSection, "extragood") }} aria-selected={filters.view === "extragood"} className={`tab${filters.view === "extragood" ? " on" : ""}`}
                  title="The good leads you rated four stars — extra good"
                  onClick={() => set({ section: "", view: "extragood" })}>
            Extra good ★★★★ <span className="tab-n">{Object.values(verdicts).filter((v) => Number(v?.rating) === EXTRA_GOOD).length}</span>
          </button>
          <button role="tab" hidden={!inTabs("sendout")} style={{ order: tabOrder(tabSection, "sendout") }} aria-selected={filters.view === "sendout"} className={`tab${filters.view === "sendout" ? " on" : ""}`}
                  title={`Every Wednesday from 6pm: ${SENDOUT.n} of your good leads for the gift send-out, with their registered office in the Cedar sheet's columns`}
                  onClick={() => set({ section: "", view: "sendout" })}>
            Send-out
          </button>
          <button role="tab" hidden={!inTabs("sent")} style={{ order: tabOrder(tabSection, "sent") }} aria-selected={filters.view === "sent"} className={`tab${filters.view === "sent" ? " on" : ""}`}
                  title="Every company already sent a gift: off Good leads, never picked again"
                  onClick={() => set({ section: "", view: "sent" })}>
            Sent out <span className="tab-n">{sent.size}</span>
          </button>
          <button role="tab" hidden={!inTabs("personal")} style={{ order: tabOrder(tabSection, "personal") }} aria-selected={filters.view === "personal"} className={`tab${filters.view === "personal" ? " on" : ""}`}
                  title="Every company you've sent a personalised first message to (the button on the cards) — its own list, not a follow-up"
                  onClick={() => set({ section: "", view: "personal" })}>
            Personalised messages <span className="tab-n">{Object.values(checks).filter((c) => c?.personal).length}</span>
          </button>
          {Object.entries(LIST_NAMES).map(([key, name]) => (
            <button key={key} role="tab" hidden={!inTabs(`list-${key}`) || (!Object.values(lists).some((v) => v.list === key) && filters.view !== `list-${key}`)} style={{ order: tabOrder(tabSection, `list-${key}`) }} aria-selected={filters.view === `list-${key}`} className={`tab${filters.view === `list-${key}` ? " on" : ""}`}
                    title={`Your ${name.toLowerCase()} — sent here from any card's “+ ${name}” button`}
                    onClick={() => set({ section: "", view: `list-${key}` })}>
              {name} <span className="tab-n">{Object.values(lists).filter((v) => v.list === key).length}</span>
            </button>
          ))}
          <button role="tab" hidden style={{ order: tabOrder(tabSection, "research") }} aria-selected={filters.view === "research"} className={`tab${filters.view === "research" ? " on" : ""}`}
                  title="Good leads with no contact info yet — marked ? on Today's list"
                  onClick={() => set({ section: "", view: "research" })}>
            Research harder <span className="tab-n">{researchList(allRows, { checks, lists, contacted }).length}</span>
          </button>
          <button role="tab" hidden={!inTabs("fdpe")} style={{ order: tabOrder(tabSection, "fdpe") }} aria-selected={filters.view === "fdpe"} className={`tab${filters.view === "fdpe" ? " on" : ""}`}
                  title="Your leads with a new finance director, a private equity buyer or a new owner — newest first, with the record"
                  onClick={() => set({ section: "", view: "fdpe" })}>
            New FD & PE <span className="tab-n">{movesCount}</span>
          </button>
          <button role="tab" hidden={!inTabs("money")} style={{ order: tabOrder(tabSection, "money") }} aria-selected={filters.view === "money"} className={`tab money-tab${filters.view === "money" ? " on" : ""}`}
                  title="Every deal on the ownership register and in the news — including companies not on your lists yet"
                  onClick={() => set({ section: "", view: "money" })}>
            New money
          </button>
          {/* Good leads' kinds on one picker, not five more tabs (9 Dec 2026: "it's the sub categories") */}
          {GOOD_KINDS.some(([k]) => k === filters.view) && (
            <label className="show-pick" style={{ order: 1 }}>
              <select className="input" value={filters.view} onChange={(e) => set({ section: "", view: e.target.value })} aria-label="Which good leads">
                {GOOD_KINDS.map(([k, label]) => {
                  const n = k === "extragood" ? Object.values(verdicts).filter((v) => Number(v?.rating) === EXTRA_GOOD).length : k === "targeted" ? Object.keys(targets).length
                    : k === "research" ? researchList(allRows, { checks, lists, contacted }).length : k === "goodleads" ? goodCount
                    : k === "later" ? goodLeadsList(allRows, { checks, verdicts, lists }, { held: "only" }).length : null;
                  return <option key={k} value={k}>{label}{n !== null ? ` (${n})` : ""}</option>;
                })}
              </select>
            </label>)}
          {tabSection === "leads" && filters.view === "" && (
            <label className="show-pick">Size
              <select className="input" value={filters.section} onChange={(e) => set({ section: e.target.value, view: "" })} aria-label="Section">
                {["", ...(data.sections || []), ...(ranked.rows?.length ? [FILINGS_SECTION] : [])].map((x) => (
                  <option key={x || "all"} value={x}>{x || "Every section"} ({(x ? open.filter((r) => r.section === x).length : open.length).toLocaleString("en-GB")})</option>))}
              </select>
            </label>)}
          <button role="tab" hidden={!inTabs("contacted")} style={{ order: tabOrder(tabSection, "contacted") }} aria-selected={filters.view === "contacted"} className={`tab contacted-tab${filters.view === "contacted" ? " on" : ""}`}
                  onClick={() => set({ section: "", view: "contacted" })}>
            Contacted <span className="tab-n">{contactedCount}</span>
            {followUpsDue > 0 && <span className="due-n" title="Follow-ups due today or overdue">{followUpsDue} due</span>}
          </button>
          <button role="tab" hidden={!inTabs("niches")} style={{ order: tabOrder(tabSection, "niches") }} aria-selected={filters.view === "niches"} className={`tab niches-tab${filters.view === "niches" ? " on" : ""}`}
                  title="Which niches prove FX most often, and how their leads score" onClick={() => set({ section: "", view: "niches" })}>
            Niches
          </button>
          <button role="tab" hidden={!inTabs("search")} style={{ order: tabOrder(tabSection, "search") }} aria-selected={filters.view === "search"} className={`tab niches-tab${filters.view === "search" ? " on" : ""}`}
                  title="Type a product or trade — every UK company whose customs records show it trading those goods" onClick={() => set({ section: "", view: "search" })}>
            Niche search
          </button>
          <button role="tab" hidden={!inTabs("scoreboard")} style={{ order: tabOrder(tabSection, "scoreboard") }} aria-selected={filters.view === "scoreboard"} className={`tab niches-tab${filters.view === "scoreboard" ? " on" : ""}`}
                  title="Where your good leads come from — by source, niche and industry — and the leads like them" onClick={() => set({ section: "", view: "scoreboard" })}>
            Scoreboard
          </button>
          <button role="tab" hidden={!inTabs("jobs")} style={{ order: tabOrder(tabSection, "jobs") }} aria-selected={filters.view === "jobs"} className={`tab niches-tab${filters.view === "jobs" ? " on" : ""}`}
                  title="Employers whose job adverts name currency work, trade roles, treasury or a new finance director — most not on anyone's list" onClick={() => set({ section: "", view: "jobs" })}>
            Job adverts
          </button>
          <button role="tab" hidden={!inTabs("email")} style={{ order: tabOrder(tabSection, "email") }} aria-selected={filters.view === "email"} className={`tab email-tab${filters.view === "email" ? " on" : ""}`}
                  title="The Investec email for each company you send here" onClick={() => set({ section: "", view: "email" })}>
            Email drafts <span className="tab-n">{emailItems.length}</span>
          </button>
        </div>
        {!["daily", "wrapped", "goodleads", "sendout", "research", "cohorts", "fresh", "filings", "email", "losses", "alerts", "niches", "search", "emerging", "jobs", "scoreboard", "hits", "money", "fdpe", "shy", "fit", "now", "uk", "foreign", "today", "new", "hidden", "simple", "personal"].includes(filters.view) && !filters.view?.startsWith("list-") && <>
        <div className="filters">
          <input className="input search" placeholder="Search company, person, niche, bank…" value={filters.query}
                 onChange={(e) => set({ query: e.target.value })} aria-label="Search" />
          <select className="input" value={filters.contact} onChange={(e) => set({ contact: e.target.value })} aria-label="Finance contact" title={GROUP_NOTE[filters.contact] || "Everyone"}>
            {["", ...CONTACT_GROUPS].map((g) => <option key={g || "any"} value={g}>{g ? `Finance contact: ${g}` : "Any finance contact"} ({groupCounts[g]})</option>)}
          </select>
          <select className="input" value={filters.pair} onChange={(e) => set({ pair: e.target.value })} aria-label="Currency pair">
            <option value="">Any currency</option>
            {pairs.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="input" value={filters.industry} onChange={(e) => set({ industry: e.target.value })} aria-label="Industry">
            <option value="">Any industry</option>
            {INDUSTRIES.filter((g) => industryCounts[g]).sort((a, b) => industryCounts[b] - industryCounts[a])
              .map((g) => <option key={g} value={g}>{g} ({industryCounts[g]})</option>)}
          </select>
          <select className="input" value={filters.ownership} onChange={(e) => set({ ownership: e.target.value })} aria-label="Ownership"
                  title="Who owns it at the top: the accounts' ultimate parent, else the register's chain of owners">
            <option value="">Any owner</option>
            {Object.entries(OWNERSHIP_LABEL).map(([k, label]) => <option key={k} value={k}>{label} ({ownCounts[k] || 0})</option>)}
          </select>
          <select className="input" value={filters.role} onChange={(e) => set({ role: e.target.value })} aria-label="Job role">
            <option value="">Any job role</option>
            {ROLE_GROUPS.map((g) => <option key={g} value={g} disabled={!roleCounts[g]}>{g} ({roleCounts[g]})</option>)}
          </select>
          <select className="input" value={filters.fxMin || 0} onChange={(e) => set({ fxMin: Number(e.target.value) })} aria-label="FX score"
                  title="FX score from public records: HMRC trader, FX gain/loss, hedging, currencies, size — open a company for the breakdown">
            {[[0, "Any FX score"], [40, "FX score 40+"], [60, "FX score 60+"], [80, "FX score 80+"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" disabled={filters.view === "contacted"}>
            {Object.entries(SORTS).map(([k, { label }]) => <option key={k} value={k}>Sort: {label}</option>)}
          </select>
          <details className="more-filters">
            <summary>More filters{(() => { const n = ["newOnly", "fxLossOnly", "fdOnly", "triggersOnly", "lookalikeOnly", "peOnly", "opsOnly", "newFdOnly", "showOut"].filter((k) => filters[k]).length + (filters.oneGroup ? 0 : 1);
              return n ? ` (${n} changed)` : ""; })()}</summary>
          <label className="check"><input type="checkbox" checked={filters.newOnly} onChange={(e) => set({ newOnly: e.target.checked })} /> New</label>
          <label className="check"><input type="checkbox" checked={filters.fxLossOnly} onChange={(e) => set({ fxLossOnly: e.target.checked })} /> Recent FX loss</label>
          <label className="check"><input type="checkbox" checked={filters.fdOnly} onChange={(e) => set({ fdOnly: e.target.checked })} /> FD named</label>
          <label className="check"><input type="checkbox" checked={filters.triggersOnly} onChange={(e) => set({ triggersOnly: e.target.checked })} /> Triggers</label>
          <label className="check" title="Like your best lead from the first review: UK-owned, £20m–£100m, an FX loss of £50k+, no hedging named, still growing"><input type="checkbox" checked={filters.lookalikeOnly} onChange={(e) => set({ lookalikeOnly: e.target.checked })} /> Like your best lead</label>
          <label className="check" title="A private-equity owner anywhere up the chain, a PE house or fund named in the accounts, or buyout-style debt"><input type="checkbox" checked={filters.peOnly} onChange={(e) => set({ peOnly: e.target.checked })} /> PE-backed</label>
          <label className="check" title="Subsidiaries in an offshore hub (Poland, India, the Philippines, South Africa …) or a job advert naming a team or payroll abroad: monthly payroll and supplier payments in another currency"><input type="checkbox" checked={filters.opsOnly} onChange={(e) => set({ opsOnly: e.target.checked })} /> Teams abroad</label>
          <label className="check" title="A new finance director: appointed (accounts, alerts, news) or being hired (job adverts)"><input type="checkbox" checked={filters.newFdOnly} onChange={(e) => set({ newFdOnly: e.target.checked })} /> New FD</label>
          <label className="check"><input type="checkbox" checked={filters.showOut} onChange={(e) => set({ showOut: e.target.checked })} /> Show qualified out ({rows.filter(isOut).length})</label>
          <label className="check" title="Companies in the same group (one top UK parent) shown once, as the group's best lead"><input type="checkbox" checked={filters.oneGroup} onChange={(e) => set({ oneGroup: e.target.checked })} /> One per group</label>
          </details>
          <div className="seg" role="group" aria-label="Layout">
            {[["sheet", "Sheet"], ["cards", "Cards"]].map(([v, label]) => (
              <button key={v} aria-pressed={layout === v} className={layout === v ? "on" : ""} onClick={() => pickLayout(v)}>{label}</button>
            ))}
          </div>
          <button className="btn-sm export" onClick={exportCsv} disabled={!visible.length}>Export Excel ({visible.length})</button>
          <button className="btn-sm" onClick={() => downloadCognism(visible, "accounts")} disabled={!visible.length}
                  title="Company, domain, postcode and the finance contact's first / last name — the columns Cognism matches on">Export for Cognism</button>
          <button className="btn-sm" onClick={() => downloadCognismCompanies(visible, "accounts")} disabled={!cognismCompanyRows(visible).length}
                  title="Only companies with a confirmed website, one row each — upload as a company list in Cognism, then search people by job title">
            Cognism company list ({cognismCompanyRows(visible).length})</button>
          <ZintButton rows={visible} name="accounts" />
        </div>
        </>}
      </div>

      {filters.view === "daily" || filters.view === "today" ? <>
          {todayDue > 0 && <details className="due-block" open>
            <summary>Follow-ups due today <span className="tab-n">{todayDue}</span></summary>
            <Today rows={allRows} lists={lists} onOpen={openCompany} />
          </details>}
          <TodaysList onSendout={addToSendout} onSendoutSet={onSendoutSet} sendoutBatches={sendoutBatches} password={password} status={data.status} onSearchTab={() => set({ section: "", view: "search" })} rows={rows} allRows={allRows} contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} onOpen={openCompany}
                      setVerdict={setVerdict} setReview={setReview} setList={setList} notes={notes} saveNote={saveNote}
                      onWrap={() => set({ section: "", view: "wrapped" })}
                      onFinish={() => { setFinishing(true); set({ section: "", view: "wrapped" }); }} />
        </>
       : filters.view === "wrapped" ? <YourDay rows={allRows} contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} notes={notes}
                                              onOpen={openCompany} onBack={() => set({ section: "", view: "daily" })}
                                              startReport={finishing} onReportClosed={() => setFinishing(false)} />
       : ["goodleads", "extragood", "base", "notbase", "targeted", "later"].includes(filters.view) ? <GoodLeads key={filters.view} scope={filters.view === "goodleads" ? "" : filters.view}
                                              targets={targets} setTargets={setTargets} onContact={contact}
                                              base={baseSet} baseAt={base.at} setBase={setBase} password={password} setChecks={setChecks} setVerdicts={setVerdicts}
                                              sendoutNow={pendingSendout(sendoutBatches || [])}
                                              rows={allRows} contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} notes={notes} sent={sent}
                                              saveNote={saveNote} setRating={setRating} setContacts={setContacts} onSendout={onSendout} onOpen={openCompany} />
       : filters.view === "sendout" ? <SendOut rows={allRows} contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} notes={notes} password={password}
                                              batches={sendoutBatches} setBatches={setSendoutBatches} loadError={sendoutError} sent={sent}
                                              addresses={sendoutAddresses} setAddresses={setSendoutAddresses}
                                              sharedOf={ranked.shared_of || {}} ready={Boolean(ranked.made_at) && Boolean(signals.alerts_summary)} onOpen={openCompany} />
       : filters.view === "personal" ? <PersonalSent rows={allRows} checks={checks} onOpen={openCompany} />
       : filters.view === "sent" ? <SentOut rows={allRows} batches={sendoutBatches} setBatches={setSendoutBatches} sent={sent} password={password} loadError={sendoutError} onOpen={openCompany} />
       : filters.view === "research" ? <ResearchHarder rows={allRows} contacted={contacted} checks={checks} lists={lists} onOpen={openCompany}
                                              setVerdict={setVerdict} setReview={setReview} setList={setList} notes={notes} saveNote={saveNote} />
       : filters.view === "hits" ? <HitList rows={open} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view?.startsWith("list-") ? <MyLists which={filters.view.slice(5)} rows={allRows} lists={lists} onSendout={onSendout} financePeople={signals.finance_people || {}} notes={notes} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "simple" ? <SimpleDash rows={[...rows, ...allRows.filter((r) => markedAbroad(r) && !elsewhere(r) && !contacted[r.company_number])]} onOpen={openCompany} contacted={contacted} checks={checks} onReview={setReview} reviews={reviews} />
       : filters.view === "fresh" ? <FitTiming mode="fresh" rows={freshRows} onOpen={openCompany} onContact={contact} onEmail={toEmail}
                                               links={<>Also: <button className="linkish" onClick={() => set({ section: "", view: "jobs" })}>Job adverts</button> · <button className="linkish" onClick={() => set({ section: "", view: "emerging" })}>Emerging leads</button> · <button className="linkish" onClick={() => set({ section: "", view: "search" })}>Niche search</button></>} />
       : filters.view === "hidden" ? <FitTiming mode="hidden" rows={rows.filter((r) => !contacted[r.company_number])} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "new" ? <FitTiming mode="new" rows={rows.filter((r) => !contacted[r.company_number])} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "cohorts" ? <ProspectCohorts rows={allRows} onOpen={openCompany} password={password} checks={checks} verdicts={verdicts} lists={lists}
                                              contacted={contacted} sent={sent} />
       : filters.view === "foreign" ? <FitTiming mode="foreign" rows={foreignRows.filter((r) => !contacted[r.company_number])} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "uk" ? <FitTiming mode="uk" rows={ukRows.filter((r) => !contacted[r.company_number])} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "fit" || filters.view === "now" ? <FitTiming mode={filters.view} rows={open} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "shy" ? <HardToBroker rows={open} shyOf={ranked.shy_of || {}} onOpen={openCompany} onContact={contact} onEmail={toEmail} />
       : filters.view === "fdpe" ? <TodaysList moves known={signals} setFdBased={setFdBased} onSendout={addToSendout} onSendoutSet={onSendoutSet} sendoutBatches={sendoutBatches} password={password} status={data.status} rows={rows} allRows={allRows} contacted={contacted} checks={checks} verdicts={verdicts} lists={lists} onOpen={openCompany}
                                              setVerdict={setVerdict} setReview={setReview} setList={setList} notes={notes} saveNote={saveNote} />
       : filters.view === "money" ? <NewMoney password={password} listed={listedNumbers} onOpen={openCompany} rows={rows} />
       : filters.view === "alerts" ? <Alerts password={password} listed={listedNumbers} onOpen={openCompany} />
       : filters.view === "losses" ? <FxLosses password={password} listRows={rows} contacted={contacted} onContact={contact} onOpen={openCompany} onEmail={toEmail} />
       : filters.view === "niches" ? <Niches measured={signals.niches || {}} madeAt={signals.niches_made_at} learned={ranked.niches || []} verdicts={ranked.verdicts}
                                             headings={signals.headings || []} codes={signals.codes || []} onPick={(name) => set({ section: "", view: "", query: name })} />
       : filters.view === "scoreboard" ? <Scoreboard rows={allRows} checks={checks} verdicts={verdicts} lists={lists} likes={likes} onOpen={openCompany} onMarkMany={markMany} onUndoPastes={undoPastes}
                                                     onPick={(name) => set({ section: "", view: "", query: name })} />
       : filters.view === "jobs" ? <JobAdverts password={password} rowsByNumber={rowsByNumber} onOpen={openCompany} checks={checks} onReview={setReview} />
       : filters.view === "emerging" ? <EmergingLeads password={password} listed={listedNumbers} onOpen={openCompany} checks={checks} onReview={setReview} />
       : filters.view === "search" ? <NicheSearch password={password} listed={listedNumbers} onOpen={openCompany} />
       : filters.view === "email" ? <EmailGenerator items={emailItems} onChange={editEmail} onRemove={removeEmail} onOpen={openCompany} />
       : filters.view === "filings" ? <Filings password={password} listed={listedNumbers} onOpen={openCompany} onEmail={toEmail} /> : (
      <div className="list">
        {saveError && <div className="save-error" role="alert">{saveError}</div>}
        {layout === "sheet" && visible.length > 0 && (
          <SheetView rows={visible.slice(0, shown)} onOpen={openCompany} contacted={contacted} />
        )}
        {layout !== "sheet" && visible.slice(0, shown).map((r, i, list) => {
          const group = groupOf ? groupOf(r) : "";
          const heading = groupOf && (i === 0 || groupOf(list[i - 1]) !== group);
          return (
            <Fragment key={r.company_number || r.rank}>
              {heading && (groupOf === contactGroup
                ? <h2 className="group-h">{group} <span>{groupCounts[group]} · {GROUP_NOTE[group]}</span></h2>
                : groupOf === roleGroup ? <h2 className="group-h">{group} <span>{roleCounts[group]}</span></h2>
                : <h2 className="group-h">{group} <span>{list.filter((x) => groupOf(x) === group).length}</span></h2>)}
              <Account r={r} isNew={isNew(r, data.made_at)} mark={contacted[r.company_number]} onContact={contact}
                       note={notes[r.company_number]} onSaveNote={(text) => saveNote(r.company_number, text)} onOpen={openCompany} onEmail={toEmail} />
            </Fragment>
          );
        })}
        {!visible.length && <div className="empty">{filters.view === "contacted" ? "Nobody marked contacted yet — use the Contacted button on a company." : "No accounts match these filters."}</div>}
        {visible.length > shown && (
          <button className="btn-sm more" onClick={() => setShown((n) => n + PAGE)}>Show more ({visible.length - shown} left)</button>
        )}
      </div>
      )}
    </main>
    </VerdictContext.Provider>
  );
}

// The Recent FX filings tab: companies of £20m+ whose accounts, filed online in the last year, show FX — read from
// Companies House's bulk accounts files each morning (lead-sourcer/sourcer/filings.py). Loaded when first opened.
function Filings({ password, listed, onOpen, onEmail }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [strongOnly, setStrongOnly] = useState(false);
  const [lossOnly, setLossOnly] = useState(false);
  const [movedOnly, setMovedOnly] = useState(false);
  const [band, setBand] = useState(false);
  const [order, setOrder] = useState("newest");
  const [shown, setShown] = useState(PAGE);
  // The index lists the months filed (a year runs to ~15,000 companies, so each month is fetched on its own).
  const [month, setMonth] = useState("");
  const [monthRows, setMonthRows] = useState({});
  const get = useCallback(async (query) => {
    const res = await fetch(`${API}?view=filings${query}`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  }, [password]);
  useEffect(() => {
    let live = true;
    get("").then((body) => { if (live) { setData(body); setMonth(body.months?.[0]?.month || ""); } })
      .catch((e) => { if (live) setError(e.message === "Failed to fetch" ? "Couldn't reach the site — check your connection." : e.message); });
    return () => { live = false; };
  }, [get]);
  useEffect(() => {
    if (!month || monthRows[month]) return;
    let live = true;
    get(`&month=${month}`).then((body) => { if (live) setMonthRows((m) => ({ ...m, [month]: body.rows || [] })); })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [month, monthRows, get]);
  const all = (data?.rows || monthRows[month] || []).filter((r) => !elsewhere(r));   // data.rows: the first, single-item version; "UK" names have their own tab
  const rows = useMemo(() => sortFilings(filterFilings(all, { query, strongOnly, lossOnly, movedOnly, band }), order),
                       [all, query, strongOnly, lossOnly, movedOnly, band, order]);
  if (error) return <div className="list"><div className="empty">{error}</div></div>;
  if (!data || (month && !monthRows[month] && !data.rows)) return <div className="list"><div className="empty">Loading recent FX filings…</div></div>;
  return (
    <div className="list">
      {data.months?.length > 0 && (
        <div className="tabs filings-months" role="tablist" aria-label="Month filed">
          {data.months.map(({ month: m, count }) => (
            <button key={m} role="tab" aria-selected={m === month} className={`tab${m === month ? " on" : ""}`}
                    onClick={() => { setMonth(m); setShown(PAGE); }}>
              {monthLabel(m)} <span className="tab-n">{count}</span>
            </button>
          ))}
        </div>
      )}
      <div className="filters filings-bar">
        <input className="input search" placeholder="Search company, currency, region…" value={query}
               onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} aria-label="Search filings" />
        <select className="input" value={order} onChange={(e) => { setOrder(e.target.value); setShown(PAGE); }} aria-label="Order">
          <option value="newest">Newest filed first</option>
          <option value="strongest">Strongest FX proof first (owned abroad lower)</option>
        </select>
        <button className={`btn-sm${band ? " on" : ""}`} aria-pressed={band} onClick={() => { setBand(!band); setShown(PAGE); }}
                title="Only companies whose filed (or group) turnover is £20m–£300m — the desk's sweet spot">
          £20m–£300m only</button>
        <label className="check"><input type="checkbox" checked={strongOnly} onChange={(e) => setStrongOnly(e.target.checked)} /> Strong FX proof ({all.filter((r) => r.filed_fx_score >= 50).length})</label>
        <label className="check"><input type="checkbox" checked={lossOnly} onChange={(e) => setLossOnly(e.target.checked)} /> FX loss ({all.filter((r) => Number(r.fx_gain_loss_gbp) < 0).length})</label>
        <label className="check"><input type="checkbox" checked={movedOnly} onChange={(e) => setMovedOnly(e.target.checked)} /> Moved up from small ({all.filter((r) => r.moved_up).length})</label>
        <span className="muted">{rows.length} of {all.length} · scanned {ago(data.made_at)}</span>
      </div>
      <p className="filings-note">Companies of £{Math.round((data.min_turnover || 20e6) / 1e6)}m+ turnover whose accounts filed online in the last year
        show FX, by the month they filed{data.count ? ` (${data.count.toLocaleString()} in all)` : ""}. Paper (scanned) filings aren't in Companies House's files, so they're found by the main list instead.</p>
      {rows.slice(0, shown).map((r) => <FilingCard key={r.company_number} r={r} listed={listed.has(r.company_number)} onOpen={onOpen} onEmail={onEmail} />)}
      {!rows.length && <div className="empty">{all.length ? "No filings match these filters." : "No FX filings found yet."}</div>}
      {rows.length > shown && <button className="btn-sm more" onClick={() => setShown((n) => n + PAGE)}>Show more ({rows.length - shown} left)</button>}
    </div>
  );
}

function FilingCard({ r, listed, onOpen, onEmail }) {
  return (
    <article className="card">
      <div className="card-top">
        <div className="card-name">
          <span className="new filed">Filed {filedWhen(r.filed)}</span>
          {listed
            ? <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
            : <a className="co" href={chCompanyUrl(r.company_number)} target="_blank" rel="noreferrer"
                 title="Open on Companies House (by company number)">{r.company_name}</a>}
          {isGroupFiling(r) && <span className="new group" title={r.also_filed ? `Also filed by ${r.also_filed}` : "Consolidated group accounts"}>Group</span>}
          <a className="site" href={chCompanyUrl(r.company_number)} target="_blank" rel="noreferrer">{r.company_number}</a>
        </div>
        <div className="figures">
          {r.turnover_gbp ? <span><b>{money(r.turnover_gbp)}</b> {r.turnover_basis === "group" ? "group " : ""}turnover</span>
            : r.size_estimate ? <span className="estimate" title={r.size_estimate_basis}>Size <b>{r.size_estimate}</b> <i>estimate</i></span>
            : <span className="muted">Turnover not stated</span>}
          {r.period_end && <span className="muted">year to {filedWhen(r.period_end)}</span>}
        </div>
      </div>
      <KeyPoints r={filingRow(r)} />
      <details className="more-detail"><summary>More detail</summary>
      <FxStrip r={filingRow(r)} />
      {r.size_estimate && !r.turnover_gbp && <div className="filing-note">No turnover filed: size {r.size_estimate_basis}.</div>}
      {r.hmrc_trade && <div className="filing-note customs">{r.hmrc_trade}</div>}
      {(r.incumbent_bank || r.owner || r.directors) && (
        <div className="filing-research">
          {r.incumbent_bank && <div><span className="fxl">Bank</span> <Src href={r.incumbent_bank_url}>{r.incumbent_bank}</Src>
            {r.lenders && <span className="muted"> · also {r.lenders}</span>}</div>}
          {r.owner && <div><span className="fxl">Owner</span> {r.owner}</div>}
          {r.run_from_abroad && <div className="abroad"><span className="fxl">Owned abroad</span> {r.run_from_abroad}</div>}
          {r.directors && <div><span className="fxl">Directors</span> {r.directors}{r.director_count > 5 ? ` +${r.director_count - 5} more` : ""}</div>}
        </div>
      )}
      {r.triggers && <div className="chips">{r.triggers.split(" | ").map((t) => <span className="chip trig" key={t}>{t}</span>)}</div>}
      {r.fx_mentions?.length > 0 && (
        <details className="fx-mentions">
          <summary>What the accounts say about currency and trade abroad ({r.fx_mention_count || r.fx_mentions.length} mention{(r.fx_mention_count || r.fx_mentions.length) === 1 ? "" : "s"})</summary>
          <ul>{r.fx_mentions.map((m) => <li key={m}>“{m}”</li>)}</ul>
        </details>
      )}
      <div className="chips">
        {listed ? <span className="chip own">On your Accounts list</span> : <span className="chip">Not on your list yet</span>}
        {r.moved_up && <span className="chip trig" title="From the company's filing history on Companies House">{r.moved_up}</span>}
        {r.bank_debt && <span className="chip" title="From the filed accounts">{r.bank_debt}</span>}
        {r.group_parent
          ? <span className="chip" title={r.size_estimate_basis || ""}>Files no turnover — sized by its group, {r.group_parent}</span>
          : isGroupFiling(r) && <span className="chip">Group of companies{r.turnover_basis === "group" ? " — consolidated figures" : ""}{r.also_filed ? `; also filed by ${r.also_filed}` : ""}</span>}
        {r.group_check === "pending" && <span className="chip warn" title="No turnover filed; its UK parent's accounts are read on the next scan">No turnover filed — checking its group</span>}
        {r.accounts_regime && <span className="chip" title="The size regime the accounts were prepared under">Filed as {r.accounts_regime === "small" ? "a small company" : "medium-sized"}</span>}
        {r.auditor && <span className="chip">Auditor {r.auditor}</span>}
        {r.bankers && <span className="chip">Bankers {r.bankers}</span>}
        <a className="chip" href={r.accounts_url} target="_blank" rel="noreferrer">Filing history ↗</a>
        {r.fd_search_url && <a className="chip" href={r.fd_search_url} target="_blank" rel="noreferrer" title="Who's the finance director? A Google search">Google the FD ↗</a>}
        {!r.turnover_gbp && <a className="chip" href={turnoverSearch(r.company_name)} target="_blank" rel="noreferrer"
                                title="Google their turnover: press, the group's accounts, their site (check it's not an estimate)">Search turnover ↗</a>}
      </div>
      </details>
      <div className="card-foot"><EmailButton r={filingRow(r)} onEmail={onEmail} /></div>
    </article>
  );
}

// The card's four key points (keyPoints in format.js): why now, FX, who decides, what to pitch — plus the score.
function KeyPoints({ r }) {
  const points = keyPoints(r, pitchLine(r).split(" · ").slice(0, 2).join(" · "));
  return (
    <ul className="key-points">
      {points.map(([label, text, href]) => <li key={label}><span className="kp-l">{label}</span>
        <span>{text}{href && <> <a href={href} target="_blank" rel="noreferrer" title="Google: who owns it?">Who owns it? ↗</a></>}</span></li>)}
      {r.lead_score !== undefined && <li><span className="kp-l">Score</span>{score100(r.lead_score)}{r.lead_fit !== undefined ? ` · Fit ${r.lead_fit} · Now ${r.lead_timing}` : ""}</li>}
    </ul>
  );
}

// Text that opens its source document when there is one.
function Src({ href, children, className, title }) {
  return href
    ? <a className={`src ${className || ""}`} href={href} target="_blank" rel="noreferrer" title={title || "Open the source document"}>{children}</a>
    : <span className={className} title={title}>{children}</span>;
}

// "FX ~£3.6m–£7.2m a year" on a lead's line (Zac, 25 Nov 2026: the desk sizes a lead by £5m+ FX a year): its estimate,
// from the finder's wallet or its filed sales abroad (format.js fxSizeOf); blank when nothing gives one.
const fxSizeLabel = (r) => { const s = fxSizeOf(r); return s ? `FX ~${fxSizeLine(s)} a year` : ""; };

// For CRM (Zac, 24 Nov 2026): the company in plain text to paste into the bank's CRM — a short summary (25 Nov 2026: what
// it does, size, owner, bank, FX, why now, contact, pitch, then his own note; crm.js crmNote), "Full detail" for every
// fact (crmDetail) — no links. A button opens it, or open.
// The email's opening line (Zac, 16 Dec 2026: "above the CRM … a good 1 liner we can add to the email that shows we have
// taken the time to look at the business"): the best one from its facts (opener.js), copied in a click, its source linked,
// and the other angles one click on.
function EmailOpener({ r, startOpen = false }) {
  const lines = useMemo(() => openingLines(r), [r]);
  const [all, setAll] = useState(startOpen);
  const [copied, setCopied] = useState(-1);
  if (!lines.length) return null;
  const copy = async (i) => { try { await navigator.clipboard.writeText(lines[i].line); setCopied(i); setTimeout(() => setCopied(-1), 1500); } catch { /* no clipboard */ } };
  const shown = all ? lines : lines.slice(0, 1);
  return (
    <div className="opener">
      <span className="opener-h">Email opener{lines.length > 1 ? ` — ${lines.length} options` : ""}</span>
      <ol className="opener-list">
        {shown.map((x, i) => (
          <li key={x.line}>
            <span className="opener-line">{x.line}</span>
            <span className="opener-btns">
              <button className="btn-sm" onClick={() => copy(i)} title="Copy this line to paste into your email">{copied === i ? "Copied ✓" : "Copy"}</button>
              {x.url ? <a className="linkish" href={x.url} target="_blank" rel="noreferrer" title={x.basis}>Source ↗</a> : <span className="muted" title={x.basis}>Source</span>}
            </span>
          </li>))}
      </ol>
      {lines.length > 1 && <button className="linkish opener-more" onClick={() => setAll(!all)}>{all ? "Show one" : `${lines.length - 1} more option${lines.length > 2 ? "s" : ""}`}</button>}
    </div>
  );
}

function CrmNote({ r, note, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const [full, setFull] = useState(false);   // the summary first (Zac, 25 Nov 2026: "way more summarised"); every fact one click away
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => (!open ? "" : (full ? crmDetail : crmNote)(r, { note: note?.text || "" })), [open, full, r, note]);
  if (!open) return <button className="linkish crm-open" onClick={() => setOpen(true)} title="A short plain-text summary for the CRM: what it does, bank, FX, why now, pitch — no links">For CRM</button>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  return (
    <div className="crm-note">
      <div className="crm-h">
        <span><b>For CRM</b> <span className="muted">{full ? "every fact" : "summary"}, plain text, no links — paste it into the CRM</span></span>
        <span className="crm-btns">
          <button className="btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
          <button className="linkish" onClick={() => setFull(!full)}>{full ? "Summary" : "Full detail"}</button>
          {!startOpen && <button className="linkish" onClick={() => setOpen(false)}>Hide</button>}
        </span>
      </div>
      <pre className="crm-text">{text}</pre>
    </div>
  );
}

// Zac's notes on a company: shown on the card, edited in place, kept on the site (any device).
function Notes({ note, onSave }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note?.text || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) setText(note?.text || ""); }, [note, editing]);
  const save = async () => {
    setSaving(true);
    const ok = await onSave(text.trim());
    setSaving(false);
    if (ok) setEditing(false);
  };
  if (editing) {
    return (
      <div className="notes">
        <textarea className="input notes-in" rows={3} maxLength={4000} autoFocus value={text} aria-label="Notes"
                  placeholder="Who you spoke to, what they said, next step…" onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); if (e.key === "Escape") setEditing(false); }} />
        <div className="notes-btns">
          <button className="btn-sm contacted" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save note"}</button>
          <button className="btn-sm" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
        </div>
      </div>
    );
  }
  return note?.text ? (
    <div className="notes has">
      <div className="notes-h"><span>Our notes · {day(note.at)}</span><button className="more-btn" onClick={() => setEditing(true)}>Edit</button></div>
      <p>{note.text}</p>
    </div>
  ) : <button className="more-btn add-note" onClick={() => setEditing(true)}>+ Add note</button>;
}

// Opens the company's page on a plain click; a middle/ctrl-click opens it in a new tab like any link.
function CompanyLink({ r, onOpen, className = "co" }) {
  if (!r.company_number) return <span className={className}>{r.company_name}</span>;
  return (
    <a href={companyPath(r.company_number)} className={className} title="Open this company's page"
       onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); onOpen(r.company_number); } }}>
      {r.company_name}
    </a>
  );
}

const siteUrl = (w) => (w.startsWith("http") ? w : `https://${w}`);
const siteLabel = (w) => w.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

// "Contacted" asks how (phone, email, LinkedIn, in person), then moves the company to the Contacted tab.
function ContactedButton({ number, name, mark, onContact }) {
  const [choosing, setChoosing] = useState(false);
  if (!number) return null;
  if (mark) {
    const f = followUp(mark);
    return <span className={`state st-${f.state}`}>{STATES[f.state]}</span>;
  }
  if (!choosing) {
    return <button className="btn-sm contacted" onClick={() => setChoosing(true)} title="Log how you contacted them and move them to Contacted">Contacted</button>;
  }
  return (
    <span className="channels" role="group" aria-label="How did you contact them?">
      <span className="channels-l">How?</span>
      {Object.entries(CHANNELS).map(([k, label]) => (
        <button key={k} className="btn-sm contacted" onClick={() => { setChoosing(false); onContact(number, { contacted: true, channel: k, company_name: name }); }}>{label}</button>
      ))}
      <button className="btn-sm" onClick={() => setChoosing(false)} aria-label="Cancel">×</button>
    </span>
  );
}

const dayLabel = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");
const whenLabel = (f) => f.inDays === null ? "" : f.inDays < 0 ? `${-f.inDays} day${f.inDays === -1 ? "" : "s"} overdue`
  : f.inDays === 0 ? "today" : f.inDays === 1 ? "tomorrow" : `in ${f.inDays} days`;

// Where a contacted company stands: touches so far, the suggested next step and when, a copy-ready line, and buttons
// to log the next touch, record a reply or meeting, or move the date. Reminders only — nothing is sent.
function FollowUpPanel({ r, mark, onContact }) {
  const [copied, setCopied] = useState(false);
  const f = followUp(mark, r);
  if (!f) return null;
  const number = r.company_number;
  const copy = async () => { try { await navigator.clipboard.writeText(f.line); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ } };
  return (
    <div className={`follow st-${f.state}`}>
      <div className="follow-h">
        <span className={`state st-${f.state}`}>{STATES[f.state]}</span>
        <span className="follow-next"><b>{f.action}</b>{f.nextDay && ` — ${dayLabel(f.nextDay)}${whenLabel(f) ? ` (${whenLabel(f)})` : ""}`}</span>
      </div>
      <div className="follow-touches">
        {f.touches} touch{f.touches === 1 ? "" : "es"}: {touchesOf(mark).map((t) => `${CHANNELS[t.channel] || "Contacted"} ${day(t.at)}`).join(" · ")}
      </div>
      {f.line && (
        <div className="angle">
          <span>{f.line}</span>
          <button className="btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        </div>
      )}
      <div className="follow-btns">
        <span className="channels-l">Log a touch</span>
        {Object.entries(CHANNELS).map(([k, label]) => (
          <button key={k} className="btn-sm" onClick={() => onContact(number, { contacted: true, channel: k, company_name: r.company_name })}>{label}</button>
        ))}
      </div>
      <div className="follow-btns">
        <span className="channels-l">Outcome</span>
        {Object.entries(RESPONSES).map(([k, label]) => (
          <button key={k} className={`btn-sm${mark.response === k ? " on" : ""}`} aria-pressed={mark.response === k}
                  onClick={() => onContact(number, { response: mark.response === k ? "" : k })}>{label}</button>
        ))}
        <label className="follow-date">Next follow-up
          <input className="input" type="date" value={f.nextDay || ""} onChange={(e) => onContact(number, { follow_up_at: e.target.value })} />
        </label>
        <button className="more-btn undo" onClick={() => onContact(number, { contacted: false })} title="Take it off the contacted list">Remove from contacted</button>
      </div>
    </div>
  );
}

function FxFigure({ r }) {
  return r.fx_gain_loss_gbp
    ? <Src href={r.fx_gain_loss_url} title="Open the accounts at the FX line"><b>{money(r.fx_gain_loss_gbp)}</b> FX {Number(r.fx_gain_loss_gbp) < 0 ? "loss" : "gain"}{fxShare(r) && ` (${fxShare(r).replace(" of turnover", "")})`}</Src>
    : null;
}

// What their own filings say about FX, first on the card: currencies, how they do FX (forwards with their size),
// the FX gain/loss, sales by region, sensitivity, balances — each linked to its page, the quote on hover.
function FxStrip({ r, full = false }) {
  const facts = fxFacts(r);
  if (!facts.length) return null;
  return (
    <div className={`fxstrip${full ? " full" : ""}`}>
      {r.filed_fx_score !== undefined && (
        <span className="fxscore" title={r.filed_fx ? r.filed_fx.split(" | ").join("\n") : "Nothing about FX in their filings yet"}>
          FX proof {fxScore(r)}
        </span>
      )}
      {facts.map(([label, value, href, quote]) => (
        <div className="fxfact" key={label}>
          <span className="fxl">{label}</span>
          <Src href={href} title={quote || undefined}>{value}</Src>
          {full && quote && quote !== value && <div className="fxq">{quote}</div>}
          {full && href && /company-information/.test(href) && <FindPhrase text={findPhrase(quote, label === "FX gain/loss" ? "fx" : "")} />}
        </div>
      ))}
    </div>
  );
}

function ContactLine({ r }) {
  const conf = r.finance_contact_confidence;
  return (
    <div className="contact">
      {presentedContact(r) ? (
        <>
          <span className="person">{r.finance_contact}</span>
          <span className="role">{r.finance_contact_role}</span>
          {conf && <span className="badge" style={{ color: CONF_COLOUR[conf], borderColor: CONF_COLOUR[conf] }}>{conf}</span>}
        </>
      ) : <span className="person ask">{askFor(r)}</span>}
      <span className="links">
        {presentedContact(r) && r.finance_contact_linkedin
          ? <a href={r.finance_contact_linkedin} target="_blank" rel="noreferrer">LinkedIn profile</a>
          : r.linkedin_search_url && <a href={r.linkedin_search_url} target="_blank" rel="noreferrer">LinkedIn search</a>}
        {r.company_name && <a href={googleFd(r)} target="_blank" rel="noreferrer">Check on Google</a>}
      </span>
      {!presentedContact(r) && contactClues(r).length > 0 && (
        <div className="clues" title="Research clues: named in the register or accounts, but nothing says they run finance">
          Clues: {contactClues(r).join(" · ")}
        </div>
      )}
      {r.no_fd_likely && (
        <div className="no-fd" title={r.no_fd_likely}>
          <b>Probably no FD</b> — {r.no_fd_likely}.
          {r.lead_director && <> Decision-maker: <b>{r.lead_director}</b>{r.lead_director_occupation ? ` (${r.lead_director_occupation})` : ""}.</>}
        </div>
      )}
    </div>
  );
}

function Chips({ r }) {
  return (
    <div className="chips">
      {r.dropped && <span className="chip warn" title="Contacted earlier; the latest scan didn't list it (its follow-ups are kept)">Not in the latest scan</span>}
      {r.recent_fx_loss && <Src className="chip loss" href={r.fx_gain_loss_url} title={r.recent_fx_loss}>Recent FX loss</Src>}
      {parts(r.currency_pairs).map((p) => <span key={p} className="chip fx">{p}</span>)}
      {r.qualified && r.qualified !== "Yes" && <span className={`chip ${r.qualified === "Out" ? "out" : "warn"}`} title={r.qualify_reason}>{r.qualified}: {r.qualify_reason}</span>}
      {r.warm_route && <span className="chip own">Warm: {r.warm_route}</span>}
      {r.main_bank && <Src className="chip" href={bankUrl(r)} title="Open where this bank is named">{r.main_bank}{r.bank_type ? ` · ${r.bank_type}` : ""}</Src>}
      {r.facility_ends && <Src className="chip trig" href={r.accounts_url} title={r.facility_ends_evidence}>Facility ends {r.facility_ends}</Src>}
      {r.own_bank_client && <span className="chip own">Existing client</span>}
      <span className="chip" title={`Sector code ${(r.sic || r.sic_codes || "").toString() || "not known"}`}>{industryOf(r)}</span>
      {peBackedOf(r) && <span className="chip warn" title={peBackedOf(r).why}>PE-backed: {peBackedOf(r).name}</span>}
      {overseasOps(r) && <span className="chip" title="Payroll and supplier payments abroad every month">Teams abroad: {overseasOps(r).text}</span>}
      {(() => { const seat = financeSeat(r); return seat.lean !== "uk-owned" && <span className={`chip${seat.lean === "abroad" ? " warn" : ""}`} title={seat.signs.map((x) => x.text).join("\n")}>{seat.verdict}</span>; })()}
      {(() => { const c = abroadCheck(r); return c.state === "abroad" && <span className="chip warn" title={c.why.join("\n")}>Marked down: run from abroad</span>; })()}
      {r.lead_flags?.newFd && <span className="chip trig" title={r.lead_flags.fdWhy}>New FD</span>}
      {r.run_from_abroad && <span className="chip warn" title={r.run_from_abroad}>Owned abroad: pitch the UK team</span>}
      {familyRun(r) && <span className="chip">Family-run</span>}
      {parts(r.triggers).map((t) => <span key={t} className="chip trig">{t}</span>)}
    </div>
  );
}

// The FX losses tab: every company whose latest accounts show a loss on currency — the main list's (with its finance
// contact) and the Recent FX filings list's not on it yet — biggest first, each linked to the accounts it came from.
const LOSS_MINS = [[0, "Any size"], [25000, "£25k+"], [50000, "£50k+"], [100000, "£100k+"], [250000, "£250k+"], [1000000, "£1m+"]];
function FxLosses({ password, listRows, contacted, onContact, onOpen, onEmail }) {
  const [filingLosses, setFilingLosses] = useState(null);
  const [error, setError] = useState("");
  const [min, setMin] = useState(50000);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(false);
  const [unhedged, setUnhedged] = useState(false);
  const [grew, setGrew] = useState(false);
  const [band, setBand] = useState(false);
  const [order, setOrder] = useState("biggest");
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=losses`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then(async (res) => { const body = await res.json().catch(() => ({})); if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`); return body; })
      .then((body) => { if (live) setFilingLosses(body.rows || []); })
      .catch((e) => { if (live) { setError(e.message === "Failed to fetch" ? "Couldn't reach the site — check your connection." : e.message); setFilingLosses([]); } });
    return () => { live = false; };
  }, [password]);
  const all = useMemo(() => lossRows(listRows.filter((r) => !contacted[r.company_number]), (filingLosses || []).filter((r) => !elsewhere(r))), [listRows, contacted, filingLosses]);
  const rows = useMemo(() => sortLosses(filterLosses(all, { min, query, recentDays: recent ? 183 : 0, unhedged, grew, band }), order),
                       [all, min, query, recent, unhedged, grew, band, order]);
  const reset = (fn) => (v) => { fn(v); setShown(PAGE); };
  if (filingLosses === null) return <div className="list"><div className="empty">Loading FX losses…</div></div>;
  return (
    <div className="list">
      {error && <div className="save-error" role="alert">FX filings' losses couldn't load ({error}); showing your Accounts list's only.</div>}
      <div className="filters filings-bar">
        <input className="input search" placeholder="Search company, contact, currency, bank…" value={query}
               onChange={(e) => reset(setQuery)(e.target.value)} aria-label="Search FX losses" />
        <button className={`btn-sm${band ? " on" : ""}`} aria-pressed={band} onClick={() => reset(setBand)(!band)}
                title="Only companies whose filed (or group) turnover is £20m–£300m — the desk's sweet spot">
          £20m–£300m only</button>
        <select className="input" value={min} onChange={(e) => reset(setMin)(Number(e.target.value))} aria-label="Loss at least">
          {LOSS_MINS.map(([v, label]) => <option key={v} value={v}>Loss {label}</option>)}
        </select>
        <select className="input" value={order} onChange={(e) => reset(setOrder)(e.target.value)} aria-label="Order">
          {Object.entries(LOSS_SORTS).map(([k, { label }]) => <option key={k} value={k}>Sort: {label}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={recent} onChange={(e) => reset(setRecent)(e.target.checked)} /> Filed in the last 6 months</label>
        <label className="check" title="No forward contracts, options or FX provider named in their accounts"><input type="checkbox" checked={unhedged} onChange={(e) => reset(setUnhedged)(e.target.checked)} /> No hedging named</label>
        <label className="check"><input type="checkbox" checked={grew} onChange={(e) => reset(setGrew)(e.target.checked)} /> Worse than last year</label>
        <span className="muted">{rows.length.toLocaleString()} of {all.length.toLocaleString()} with an FX loss</span>
        <button className="btn-sm export" onClick={() => exportLosses(rows)} disabled={!rows.length}>Export Excel ({rows.length})</button>
        <button className="btn-sm" onClick={() => downloadCognism(rows, "fx-losses")} disabled={!rows.length}>Export for Cognism</button>
        <button className="btn-sm" onClick={() => downloadCognismCompanies(rows, "fx-losses")} disabled={!cognismCompanyRows(rows).length}>Cognism company list ({cognismCompanyRows(rows).length})</button>
      </div>
      <p className="filings-note">Companies whose latest filed accounts show a loss on currency (exchange differences), from your Accounts list and the
        FX filings scan. Each figure links to the accounts it came from; figures that failed the sense checks are left out. Companies you've
        marked contacted are in the Contacted tab.</p>
      {rows.slice(0, shown).map((r) => <LossCard key={r.company_number} r={r} onOpen={onOpen} onEmail={onEmail} onContact={onContact} />)}
      {!rows.length && <div className="empty">No FX losses match these filters.</div>}
      {rows.length > shown && <button className="btn-sm more" onClick={() => setShown((n) => n + PAGE)}>Show more ({rows.length - shown} left)</button>}
    </div>
  );
}

// The FX losses shown, for a spreadsheet: the loss and its context, the finance contact, and the email draft.
const LOSS_EXPORT = ["company_and_fd", "reasons_not_to_progress", "company_name", "company_number", "on_list", "fx_loss_gbp", "fx_prior_gbp", "share_of_turnover", "turnover_gbp",
  "filed", "hedging", "currency", "turnover_regions", "incumbent_bank", "finance_contact", "finance_contact_role",
  "finance_contact_confidence", "accounts_url", "email_draft"];
function exportLosses(rows) {
  const out = rows.map((r) => ({
    company_and_fd: companyAndFd(r), reasons_not_to_progress: reasonsNotToProgress(r).map((x) => x.text).join(" | "),
    company_name: r.company_name, company_number: r.company_number, on_list: r.onList ? "yes" : "",
    fx_loss_gbp: Math.round(r.loss), fx_prior_gbp: r.prior ?? "", share_of_turnover: r.share !== null ? `${(r.share * 100).toFixed(1)}%` : "",
    turnover_gbp: r.turnover_gbp || "", filed: r.filedOn, hedging: r.fx_forwards || r.fx_today || "none named in the accounts",
    currency: r.currencies_in_accounts || r.main_currency || "", turnover_regions: r.turnover_regions || "",
    incumbent_bank: (r.incumbent_bank || "").split(":")[0], finance_contact: r.finance_contact || "",
    finance_contact_role: r.finance_contact_role || "", finance_contact_confidence: r.finance_contact_confidence || "",
    accounts_url: r.fx_gain_loss_url || r.accounts_url || "", email_draft: emailDraft(r).text,
  }));
  downloadSheet(out, columnsFor(LOSS_EXPORT, { company_and_fd: "Company – Finance Director", fx_loss_gbp: "FX loss (£)", fx_prior_gbp: "Prior year (£)", turnover_gbp: "Turnover (£)" }, NUMBER_FIELDS),
                `fx-losses-${new Date().toISOString().slice(0, 10)}.xlsx`, "FX losses");
}

// The list as a sheet: a dense grid, sticky header and company column, row numbers, click a header to sort (again
// to reverse), click a company to open its page. The same rows and filters as the cards.
function SheetView({ rows, onOpen, contacted, columns = SHEET_COLUMNS, actions = null }) {
  const [by, setBy] = useState("");
  const [desc, setDesc] = useState(false);
  const sorted = useMemo(() => {
    if (!by) return rows;
    const col = columns.find(([k]) => k === by);
    const key = col[3];
    const out = [...rows].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
    return desc ? out.reverse() : out;
  }, [rows, by, desc, columns]);
  const sortBy = (k) => { if (by === k) setDesc(!desc); else { setBy(k); setDesc(false); } };
  const open = (n) => (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  return (
    <div className="sheet-wrap">
      <table className="sheet">
        <thead>
          <tr>
            <th className="rownum" aria-label="Row" />
            {columns.map(([k, header, , , num]) => (
              <Fragment key={k}>
                <th className={`${num ? "num" : ""}${k === "company" ? " sticky-col" : ""}`} aria-sort={by === k ? (desc ? "descending" : "ascending") : "none"}>
                  <button onClick={() => sortBy(k)}>{header}{by === k ? (desc ? " ▾" : " ▴") : ""}</button>
                </th>
                {actions && actions.after === k && <th className="actions-col">{actions.header}</th>}
              </Fragment>
            ))}
            {actions && !actions.after && <th className="actions-col">{actions.header}</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={r.company_number || i} className={contacted[r.company_number] ? "done" : ""}>
              <td className="rownum">{i + 1}</td>
              {columns.map(([k, , value, , num]) => {
                const v = value(r);
                const cell = k === "company"
                  ? <td className="sticky-col"><a href={companyPath(r.company_number)} onClick={open(r.company_number)}>{v}</a></td>
                  : <td className={`${num ? "num" : ""}${(k === "fxloss" || k === "fx") && Number(r.fx_gain_loss_gbp) < 0 ? " neg" : ""}${(k === "fxloss" || k === "fx") && Number(r.fx_gain_loss_gbp) > 0 ? " pos" : ""}`}
                        title={typeof v === "string" && v.length > 28 ? v : undefined}>{v}</td>;
                return <Fragment key={k}>{cell}{actions && actions.after === k && <td className="actions-col">{actions.cell(r)}</td>}</Fragment>;
              })}
              {actions && !actions.after && <td className="actions-col">{actions.cell(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The Simplified dash: the Accounts list's own leads (not contacted, not out — the same filtering, nothing re-scored)
// as a P&L-style sheet with a search, an industry filter and an Excel export of exactly what's shown.
// What each means (Zac, 23 Nov 2026): Open lead — already open, not a new prospect; Skip — no finance director found.
const REVIEW_BUTTONS = [["open", "Open lead", "Already open — not a new prospect"], ["mine", "Added to mine", "Added to your own book"],
  ["abroad", "Owned abroad", "Owned from abroad — moves it to the Foreign-owned tab"],
  ["skip", "Skipped", "No finance director found — taken off, no judgement of the company"],
  ["research", "Research harder", "A good lead with no contact info yet — on the Research harder list"],
  ["later", "Colleague contacted", "A good lead, but a colleague contacted them in the last year — held for 12 months, then back in your good leads"]];
// What Zac's own checks are teaching the lead score (the feedback loop, `reviewLearnings`): new-prospect rate by source,
// niche and industry, and the lean each gets once 5+ are judged.
function ReviewLearnings({ reviews }) {
  if (!reviews?.reviewed) return <p className="filings-note">As you mark companies, this shows which sources and niches give new prospects (Good lead, Research harder, Added to mine) rather than ones already open or put on a list — and the lead score leans towards them once 5+ in a group are judged.</p>;
  const table = (title, list) => list.length > 0 && (
    <div className="verdict-table"><b>{title}</b>
      {list.slice(0, 6).map((g) => (
        <div key={g.key}><span className="num">{g.good_share}%</span> new ({g.good}/{g.reviewed}) · {g.key}
          {g.points ? <span className={`chip${g.points < 0 ? " warn" : ""}`}>{g.points > 0 ? "+" : ""}{g.points} to its leads</span> : null}</div>))}
    </div>);
  return (
    <div className="panel verdict-panel">
      <b>What your checks are teaching the score: {reviews.reviewed} judged, {reviews.usual}% new prospects</b>
      <span className="muted"> — new = Good lead, Research harder, Added to mine or on a list; not = Open lead, Owned abroad or Not a fit; skips (no FD found) left out. A group at 1½× your usual rate lifts its leads, at half or less lowers them. Only your clicks here.</span>
      <div className="verdict-tables">{table("By source", reviews.source)}{table("By niche", reviews.niche)}{table("By industry", reviews.industry)}</div>
    </div>
  );
}

function SimpleDash({ rows, onOpen, contacted, checks = {}, onReview, reviews }) {
  const [review, setReview] = useState("none");   // "none" = the main sheet (not marked yet); else that button's own list
  const [query, setQuery] = useState("");
  const [industry, setIndustry] = useState("");
  const base = useMemo(() => rows.filter((r) => !contacted[r.company_number] && !isOut(r) && !r.dropped)
    .sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0)), [rows, contacted]);
  const counts = {};
  for (const r of base) { const k = industryOf(r); counts[k] = (counts[k] || 0) + 1; }
  const q = query.trim().toLowerCase();
  const reviewOf = (r) => checks[r.company_number]?.review || "";
  const reviewed = (k) => base.filter((r) => reviewOf(r) === k).length;
  const list = base.filter((r) => (!industry || industryOf(r) === industry)
    && (review === "none" ? !reviewOf(r) : reviewOf(r) === review)
    && (!q || `${r.company_name} ${r.company_number}`.toLowerCase().includes(q)));
  const exportList = () => downloadSheet(list.map((r) => ({ ...Object.fromEntries(SIMPLE_COLUMNS.map(([k, , , , , out]) => [k, out(r)])),
    review: (REVIEW_BUTTONS.find(([k]) => k === reviewOf(r)) || [])[1] || "" })),
    [...SIMPLE_COLUMNS.map(([k, header, , , numeric]) => ({ key: k, header, number: Boolean(numeric) && !["growth", "margin"].includes(k) })),
     { key: "review", header: "Status" }],
    `pl-sheet-${review === "none" ? "to-check" : review}-${new Date().toISOString().slice(0, 10)}.xlsx`, "P&L sheet");
  return (
    <div className="list">
      <ReviewLearnings reviews={reviews} />
      <div className="filters filings-bar review-lists" role="tablist" aria-label="P&L sheet lists">
        {[["none", "To check", base.length - reviewed("open") - reviewed("mine") - reviewed("abroad")],
          ...REVIEW_BUTTONS.map(([k, label]) => [k, label, reviewed(k)])].map(([k, label, n]) => (
          <button key={k} role="tab" aria-selected={review === k} className={`tab${review === k ? " on" : ""}`} onClick={() => setReview(k)}>
            {label} <span className="tab-n">{n}</span>
          </button>
        ))}
      </div>
      <div className="filters filings-bar">
        <input type="search" placeholder="Search company or number" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
        <select value={industry} onChange={(e) => setIndustry(e.target.value)} aria-label="Type of company">
          <option value="">Any type of company ({base.length})</option>
          {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>
        <span className="muted">{review === "none"
          ? `${list.length} companies to check · a button moves the company to its own list`
          : `${list.length} companies · click the lit button to send one back to To check`} · figures from their latest filed accounts</span>
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
      </div>
      <SheetView rows={list} onOpen={onOpen} contacted={contacted} columns={SIMPLE_COLUMNS} actions={{
        header: "Status",
        after: "number",
        cell: (r) => (
          <span className="review-btns">
            {REVIEW_BUTTONS.map(([k, label, hint]) => (
              <button key={k} className={`btn-sm review-${k}${reviewOf(r) === k ? " on" : ""}`} title={reviewOf(r) === k ? "Click again to clear" : hint}
                      aria-pressed={reviewOf(r) === k} onClick={() => onReview(r.company_number, k)}>{label}</button>
            ))}
          </span>
        ),
      }} />
    </div>
  );
}

// Zint-style figures on the company page: where its size sits against the desk's band, turnover this year v last,
// sales by region, the FX gain/loss this year v last, and the balance sheet. Plain SVG; every bar labelled and
// titled (hover) — one series each, so no legend; gains and losses on the diverging pair (blue / red).
const fmtShort = (n) => money(n);
function SizeBar({ r }) {
  const value = Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
  const x = sizePosition(value);
  const [lo, hi] = [sizePosition(20e6), sizePosition(300e6)];
  const ticks = [1e6, 1e7, 1e8, 1e9];
  return (
    <figure className="viz">
      <figcaption>Company size <span>turnover on a £1m–£1bn scale · shaded: the desk's £20m–£300m band</span></figcaption>
      <svg viewBox="0 0 400 54" className="viz-svg" role="img" aria-label={`Turnover ${money(value)} against the £20m–£300m band`}>
        <rect x="0" y="18" width="400" height="10" rx="5" className="track" />
        <rect x={lo * 400} y="18" width={(hi - lo) * 400} height="10" className="band"><title>£20m–£300m: the desk's sweet spot</title></rect>
        {ticks.map((t) => <text key={t} x={sizePosition(t) * 400} y="46" className="tick" textAnchor={t === 1e6 ? "start" : t === 1e9 ? "end" : "middle"}>{money(t).replace(".0", "")}</text>)}
        {x !== null && <g><circle cx={x * 400} cy="23" r="7" className="marker"><title>{`${money(value)}${r.turnover_gbp ? "" : " (estimate)"}`}</title></circle>
          <text x={Math.min(Math.max(x * 400, 30), 370)} y="11" className="lbl" textAnchor="middle">{money(value)}{r.turnover_gbp ? "" : " est."}</text></g>}
      </svg>
    </figure>
  );
}

function Bars({ title, note, items, diverging = false }) {
  // items: [{label, value}] — horizontal bars from a shared zero
  const shown = items.filter((i) => Number.isFinite(i.value) && i.value !== 0);
  if (!shown.length) return null;
  const max = Math.max(...shown.map((i) => Math.abs(i.value)));
  const hasNeg = diverging && shown.some((i) => i.value < 0);
  const zero = hasNeg ? 240 : 110;   // gains and losses: a label column, then bars either side of zero
  const span = hasNeg ? 115 : 250;
  const rowH = 26;
  return (
    <figure className="viz">
      <figcaption>{title}{note && <span>{note}</span>}</figcaption>
      <svg viewBox={`0 0 400 ${shown.length * rowH + 6}`} className="viz-svg" role="img" aria-label={title}>
        {hasNeg && <line x1={zero} x2={zero} y1="0" y2={shown.length * rowH + 6} className="axis" />}
        {shown.map((i, n) => {
          const w = Math.max(2, (Math.abs(i.value) / max) * span);
          const y = n * rowH + 4;
          const neg = i.value < 0;
          const x = neg ? zero - w : zero;
          return (
            <g key={i.label}>
              <text x={hasNeg ? 4 : zero - 8} y={y + 13} className="cat" textAnchor={hasNeg ? "start" : "end"}>{i.label}</text>
              <rect x={x} y={y + 2} width={w} height="16" rx="4" className={diverging ? (neg ? "neg" : "pos") : "bar"}><title>{`${i.label}: ${neg ? "−" : ""}${fmtShort(Math.abs(i.value))}`}</title></rect>
              {/* a loss's figure sits just right of zero, clear of the labels */}
              <text x={neg ? zero + 6 : x + w + 6} y={y + 14} className="val" textAnchor="start">{neg ? "−" : ""}{fmtShort(Math.abs(i.value))}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function FinanceCharts({ r }) {
  const years = turnoverYears(r);
  const regions = regionBars(r).slice(0, 6);
  const fx = Number(r.fx_gain_loss_gbp);
  const fxPrior = Number(r.fx_gain_loss_prior_gbp);
  const balance = [["Cash", Number(r.cash_gbp)], ["Bank borrowings", Number(r.bank_borrowings_gbp)], ["Net assets", Number(r.net_assets_gbp)]]
    .map(([label, value]) => ({ label, value }));
  return (
    <section className="panel viz-grid">
      <SizeBar r={r} />
      <Bars title="Turnover" note={years.growth !== null ? `${years.growth > 0 ? "+" : ""}${years.growth}% on last year` : "this year"}
            items={[{ label: "Last year", value: years.prior }, { label: "This year", value: years.now }]} />
      <Bars title="Sales by region" note="from the turnover note" items={regions.map((x) => ({ label: x.region, value: x.value }))} />
      <Bars title="FX gain / loss" note="blue gain · red loss" diverging
            items={[{ label: "Last year", value: Number.isFinite(fxPrior) ? fxPrior : 0 }, { label: "This year", value: Number.isFinite(fx) ? fx : 0 }]} />
      <Bars title="Balance sheet" note="latest accounts" items={balance} diverging />
    </section>
  );
}

// The Alerts tab: what changed at the companies on your lists (tools/ch_alerts.py, every 3 hours from Companies
// House's streaming feeds) — hot ones first — and new leads found by a charge to an FX provider or for trade finance.
const ALERT_FILTERS = [["", "All"], ["hot", "Hot"], ["new_fd", "New FD"], ["pe", "Private equity"], ["money", "Money in"], ["charges", "Banks & charges"],
  ["owners", "Owners & deals"], ["directors", "Directors"], ["customs", "Customs"], ["abroad", "Expanding abroad"], ["hiring", "Hiring"],
  ["trouble", "Hold off"]];
const ALERT_GROUPS = {
  money: /^(shares_allotted|articles_changed|funding_round|news_funding)$/, charges: /charge|bank_switch/,
  owners: /owner|auditor_changed|year_end_changed/, customs: /^(new_trader|new_import|new_export|trade_up)$/,
  trouble: /^(insolvency|petition)$/, directors: /director/, pe: /^(pe_buyout|news_pe|new_owner_pe|pe_debt)$/,
};
const alertMatches = (a, f) => !f || (f === "hot" ? a.hot : f === "new_fd" ? /^(new|news|hiring)_fd$/.test(a.kind)
  : f === "abroad" ? a.kind === "news_abroad" : f === "hiring" ? /^hiring(_treasury)?$/.test(a.kind) : ALERT_GROUPS[f]?.test(a.kind));
const alertSource = (a) => (/companieshouse|company-information/.test(a.url || "") ? "Companies House ↗"
  : /uktradeinfo/.test(a.url || "") ? "HMRC lists ↗" : /thegazette/.test(a.url || "") ? "The Gazette ↗"
  : /^hiring/.test(a.kind) ? "Job advert ↗" : /^news/.test(a.kind) ? "Article ↗" : "Source ↗");
function Alerts({ password, listed, onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=alerts`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then(async (res) => { const body = await res.json().catch(() => ({})); if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`); return body; })
      .then((body) => { if (live) setData(body); })
      .catch((e) => { if (live) { setError(e.message); setData({ items: [], discoveries: [] }); } });
    return () => { live = false; };
  }, [password]);
  const items = useMemo(() => (data?.items || []).filter((a) => alertMatches(a, filter) && (!mineOnly || a.tracked))
    .sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || String(b.at).localeCompare(String(a.at))), [data, filter, mineOnly]);
  if (!data) return <div className="list"><div className="empty">Loading alerts…</div></div>;
  const open = (a) => (e) => { if (listed.has(a.company_number) && e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(a.company_number); } };
  return (
    <div className="list">
      {error && <div className="save-error" role="alert">Alerts couldn't load ({error}).</div>}
      <div className="filters filings-bar">
        <div className="groups" role="group" aria-label="Alert kind">
          {ALERT_FILTERS.map(([k, label]) => (
            <button key={k || "all"} aria-pressed={filter === k} className={`grp${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> On my lists only</label>
        <span className="muted">{items.length} alerts{data.made_at ? ` · checked ${filedWhen(String(data.made_at).slice(0, 10))}` : ""}</span>
      </div>
      {(data.discoveries || []).length > 0 && (
        <p className="filings-note">New leads found: <b>{data.discoveries.length}</b> companies not on the lists — a charge to an FX
          provider or for trade finance, a new finance director or a move abroad in the news, a King's Award or UK Export Finance
          backing, or a treasury / FX / export job advert. The finder checks them (size, FX proof, finance contact) in its next run.</p>
      )}
      <div className="sheet-wrap">
        <table className="sheet alerts-sheet">
          <thead><tr><th>When</th><th>Alert</th><th>Company</th><th>Detail</th></tr></thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className={a.hot ? "hot" : ""}>
                <td className="num">{a.at ? filedWhen(String(a.at).slice(0, 10)) : ""}</td>
                <td><span className={`chip${a.hot ? " warn" : ALERT_GROUPS.trouble.test(a.kind) ? " out" : ""}`}>{a.title}</span></td>
                <td><a href={listed.has(a.company_number) ? companyPath(a.company_number) : a.url} onClick={open(a)}
                       target={listed.has(a.company_number) ? undefined : "_blank"} rel="noreferrer">{a.company_name || a.company_number}</a>
                  {!a.tracked && <span className="muted"> · new lead</span>}</td>
                <td>{a.detail} <a href={a.url} target="_blank" rel="noreferrer" className="muted">{alertSource(a)}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!items.length && <div className="empty">No alerts yet — they arrive every 3 hours once the Companies House streaming key is set.</div>}
    </div>
  );
}


// The Niches tab: each niche's measured FX hit rate (tools/niche_hits.py) beside how its leads score (leads/ranked) —
// which niches are worth the time. Clicking a niche searches the list for it.
// Your verdicts (Good lead / Not a fit), measured by the daily ranking: where good leads come from.
function VerdictLearnings({ v }) {
  if (!v?.reviewed) return <p className="filings-note">Mark leads "Good lead" or "Not a fit" as you review them: each morning's ranking measures which sources, niches and score bands give good leads.</p>;
  const table = (title, list) => list.length > 0 && (
    <div className="verdict-table"><b>{title}</b>
      {list.slice(0, 8).map((g) => <div key={g.key}><span className="num">{g.good_share}%</span> good ({g.good}/{g.reviewed}) · {g.key}</div>)}
    </div>);
  return (
    <div className="panel verdict-panel">
      <b>Your verdicts: {v.reviewed} leads reviewed</b>
      {Object.keys(v.reasons).length > 0 && <span className="muted"> — not a fit: {Object.entries(v.reasons).map(([k, n]) => `${k} ${n}`).join(", ")}</span>}
      <div className="verdict-tables">{table("By source", v.source)}{table("By score (out of 100)", v.band)}{table("By niche", v.niche)}{table("Hard to broker", v.sector)}</div>
    </div>
  );
}

function Niches({ measured, madeAt, learned, headings, codes = [], onPick, verdicts }) {
  const [by, setBy] = useState("score");
  const [onlyEmerging, setOnlyEmerging] = useState(false);
  const learnedBy = Object.fromEntries(learned.map((n) => [n.niche, n]));
  const isEmerging = (m) => String(m.kind || "").startsWith("emerging");
  const all = Object.values(measured).filter((m) => m?.name);
  const rows = all.filter((m) => !onlyEmerging || isEmerging(m)).map((m) => ({ ...m, ...(learnedBy[m.name] || {}) }));
  const emergingCount = all.filter(isEmerging).length;
  const key = { score: (r) => -(r.score || 0), avg: (r) => -(r.avg || 0), leads: (r) => -(r.leads || 0), open: (r) => -(r.open_share || 0) }[by];
  rows.sort((a, b) => key(a) - key(b));
  const pct = (v) => (v === undefined ? "" : `${Math.round(v * (v > 1 ? 1 : 100))}%`);
  if (!rows.length) return <div className="list"><div className="empty">No niche measurement yet — it arrives with the next "Niche hits" run.</div></div>;
  return (
    <div className="list">
      <VerdictLearnings v={verdicts} />
      <div className="filters filings-bar">
        <select className="input" value={by} onChange={(e) => setBy(e.target.value)} aria-label="Sort niches">
          <option value="score">Sort: measured score (FX hit rate × open)</option>
          <option value="avg">Sort: average lead score</option>
          <option value="leads">Sort: most leads</option>
          <option value="open">Sort: most still open (no hedging named)</option>
        </select>
        <label className="check" title="Customs goods and sectors no niche covered, found by this week's measuring because their companies prove FX as often as a good niche — the finder searches them until they stop hitting">
          <input type="checkbox" checked={onlyEmerging} onChange={(e) => setOnlyEmerging(e.target.checked)} /> Emerging only ({emergingCount})
        </label>
        <span className="muted">{rows.length} niches · measured {madeAt ? filedWhen(madeAt.slice(0, 10)) : ""} · hit rate = share of the niche's
          full / medium / group-accounts companies whose filings prove FX; open = of those, none naming forwards or an FX provider</span>
      </div>
      <div className="sheet-wrap">
        <table className="sheet">
          <thead><tr><th>Niche</th><th>Kind</th><th className="num">FX hit rate</th><th className="num">Open</th><th className="num">Score</th>
            <th>Verdict</th><th className="num">Leads</th><th className="num" title="Where the niche's average lead stands among all the leads ranked, out of 100">Avg score</th><th className="num" title="Leads with a Fit of 60+">Fit 60+</th><th className="num">£20–300m</th><th className="num">FX loss</th><th className="num">Ruled out</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className={r.verdict === "drop" ? "muted-row" : ""}>
                <td><button className="linkish" onClick={() => onPick(r.name)} title="Show its companies">{r.name}</button></td>
                <td>{isEmerging(r) ? <span className="chip warn" title="A trial niche found by this week's measuring">{r.kind}</span> : r.kind}</td><td className="num">{r.hit_rate}%</td><td className="num">{pct(r.open_share)}</td><td className="num">{r.score}</td>
                <td>{r.verdict === "drop" ? "Skipped by the finder" : r.verdict === "few" ? "Too few to tell" : ""}</td>
                <td className="num">{r.leads ?? ""}</td><td className="num">{r.avg != null && r.avg !== "" ? score100(r.avg) : ""}</td><td className="num">{r.strong ?? ""}</td>
                <td className="num">{r.band ?? ""}</td><td className="num">{r.loss ?? ""}</td><td className="num">{r.ruled_out || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {codes.some((c) => !c.covered) && (
        <p className="filings-note">Narrower: 8-digit customs codes no goods niche covers, best first (the heading's own score in brackets): {codes.filter((c) => !c.covered).slice(0, 12)
          .map((c) => `${c.code} (${c.hit_rate}% prove FX, ${c.strong} companies; heading ${c.heading} ${c.heading_score})`).join(" · ")}</p>
      )}
      {headings.some((h) => !h.covered) && (
        <p className="filings-note">Customs headings no goods niche covers yet, best first: {headings.filter((h) => !h.covered).slice(0, 12)
          .map((h) => `${h.heading} ${h.chapter} (${h.hit_rate}% prove FX, ${h.strong} companies)`).join(" · ")}</p>
      )}
    </div>
  );
}

// The Power Automate feed (api/feed.mjs): the URL with its own read-only key, to paste into a flow's HTTP step; a new
// key retires the old one. Every lead on the site, flat rows, best lead score first, each with its status here.
function FeedButton({ password }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [note, setNote] = useState("");
  const auth = { authorization: `Bearer ${password}` };
  const load = () => fetch(`${API}?view=feedkey`, { headers: auth, cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null)).then((b) => setKey(b?.key || "")).catch(() => setKey(""));
  const rotate = async () => {
    if (!window.confirm("Make a new feed key? Flows using the old URL stop working until you paste the new one.")) return;
    const res = await fetch(API, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ feed_key: "new" }) }).catch(() => null);
    const b = res?.ok ? await res.json() : null;
    if (b?.key) { setKey(b.key); setNote("New key made — paste the new URL into your flow."); }
  };
  const url = key ? `${window.location.origin}/api/feed?key=${key}` : "";
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => setNote("Copied."), () => setNote("Select and copy it by hand."));
  return (
    <>
      <button className="btn-sm" onClick={() => { setOpen(!open); if (!open) load(); }} title="The URL a Power Automate flow reads every lead from">Power Automate feed</button>
      {open && (
        <div className="feed-panel" role="dialog" aria-label="Power Automate feed">
          <b>Power Automate feed</b>
          <p className="muted">Every lead on the site, best lead score first, with its status here (To check / Contacted / Open lead …). Read-only. In your flow: an <b>HTTP</b> step, Method GET, this URL; then <b>Parse JSON</b> on the body; then <b>Apply to each</b> over <code>rows</code>.</p>
          {url ? <>
            <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Feed URL" />
            <div className="feed-actions">
              <button className="btn-sm" onClick={() => copy(url)}>Copy URL</button>
              <button className="btn-sm" onClick={() => copy(`${url}&format=csv`)}>Copy CSV URL</button>
              <button className="btn-sm" onClick={() => copy(`${url}&view=moments`)} title="Today's moments to call — new FD, bought out, funding, bank switch — for a morning workflow">Copy moments URL</button>
              <button className="btn-sm" onClick={rotate}>New key</button>
              <button className="btn-sm" onClick={() => setOpen(false)}>Close</button>
            </div>
          </> : <p className="muted">Loading…</p>}
          <p className="muted"><b>Moments</b> (Copy moments URL): only today's moments to call — new finance director, bought by private equity or from abroad,
            funding round, bank switch, a finance director advertised for — best first, the ones you've already handled left out. For a workflow on a
            schedule each morning (after 07:00): add <code>&amp;days=3</code> on a Monday to catch the weekend.</p>
          {note && <p className="muted">{note}</p>}
          <p className="muted">Keep the URL inside your flow — it reads the whole list. Nothing from the CRM ever goes back through it.</p>
        </div>
      )}
    </>
  );
}

// The Emerging leads tab (Zac, 21 Nov 2026: "sort all of these new leads into a column — I'll check them all today"):
// every full / medium / group-accounts company in this week's emerging niches (niche_hits --emerging-out), strongest FX
// proof first, with the Simplified dash's buttons — Open lead / Added to mine / Owned abroad — so each one checked moves
// off To check (and feeds the lookalikes and the feedback loop).
function EmergingLeads({ password, listed, onOpen, checks, onReview }) {
  const [data, setData] = useState(null);
  const [niche, setNiche] = useState("");
  const [strongOnly, setStrongOnly] = useState(false);
  const [tab, setTab] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch(`${API}?view=emerging`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => setData(body || { rows: [] })).catch(() => setData({ rows: [] }));
  }, [password]);
  if (!data) return <div className="list"><div className="empty">Loading…</div></div>;
  const reviewOf = (r) => checks[r.company_number]?.review || "";
  const rows = data.rows || [];
  const base = rows.filter((r) => (!niche || r.niches.includes(niche)) && (!strongOnly || r.fx_proof === "strong")
    && (!q || `${r.company_name} ${r.company_number}`.toLowerCase().includes(q.toLowerCase())));
  const list = base.filter((r) => reviewOf(r) === tab);
  const counts = {};
  for (const r of rows) for (const n of r.niches) counts[n] = (counts[n] || 0) + 1;
  const short = (n) => n.replace(/^Emerging: /, "");
  const open = (r) => (listed.has(r.company_number) ? onOpen(r.company_number) : window.open(chCompanyUrl(r.company_number), "_blank", "noopener"));
  const exportList = () => downloadSheet(list.map((r, i) => ({ rank: i + 1, company_name: r.company_name, company_number: r.company_number,
      niche: r.niches.map(short).join("; "), accounts_category: r.accounts_category, industry: industryOf({ sic_codes: r.sic_codes }),
      fx_proof: r.fx_proof === "strong" ? "Strong" : r.fx_proof === "some" ? "Some" : "", open: r.open ? "No hedging named" : "",
      customs_months: r.customs_months || "", on_list: listed.has(r.company_number) ? "Yes" : "", postcode: r.postcode,
      status: (REVIEW_BUTTONS.find(([k]) => k === reviewOf(r)) || [])[1] || "", companies_house_url: chCompanyUrl(r.company_number) })),
    columnsFor(["rank", "company_name", "company_number", "status", "niche", "accounts_category", "industry", "fx_proof", "open", "customs_months", "on_list", "postcode", "companies_house_url"],
      { customs_months: "Months in customs records", on_list: "On the lists", fx_proof: "FX proof in filings", open: "Hedging" }, ["rank", "customs_months"]),
    `emerging-leads-${new Date().toISOString().slice(0, 10)}.xlsx`, "Emerging leads");
  if (!rows.length) return <div className="list"><div className="empty">No emerging-niche companies yet — they arrive with the next Niche hits run.</div></div>;
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{rows.length} companies (full / medium / group accounts) in this week's {data.niches?.length || 0} emerging niches · strongest FX proof in their filings first · updated {data.made_at ? filedWhen(data.made_at.slice(0, 10)) : ""}</span>
      </div>
      <div className="groups" role="group" aria-label="Status">
        {[["", "To check"], ...REVIEW_BUTTONS.map(([k, label]) => [k, label])].map(([k, label]) => (
          <button key={k || "todo"} className={`btn-sm${tab === k ? " on" : ""}`} onClick={() => setTab(k)}>
            {label} <span className="tab-n">{base.filter((r) => reviewOf(r) === k).length}</span>
          </button>
        ))}
      </div>
      <div className="filters filings-bar">
        <input className="input search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company or number" aria-label="Search" />
        <select className="input" value={niche} onChange={(e) => setNiche(e.target.value)} aria-label="Emerging niche">
          <option value="">Every emerging niche ({rows.length})</option>
          {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([n, c]) => <option key={n} value={n}>{short(n)} ({c})</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={strongOnly} onChange={(e) => setStrongOnly(e.target.checked)} /> Strong FX proof only ({rows.filter((r) => r.fx_proof === "strong").length})</label>
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
      </div>
      <div className="sheet-wrap">
        <table className="sheet">
          <thead><tr><th className="num">#</th><th>Company</th><th>CH number</th><th className="actions-col">Status</th><th>Niche</th><th>Accounts</th><th>Industry</th>
            <th title="From the FX filings scan of its own accounts">FX proof</th><th className="num" title="Months with customs records in the last year">Customs months</th><th>On the lists</th></tr></thead>
          <tbody>
            {list.slice(0, 1500).map((r, i) => (
              <tr key={r.company_number}>
                <td className="num">{i + 1}</td>
                <td><button className="linkish" onClick={() => open(r)}>{r.company_name}</button></td>
                <td><a href={chCompanyUrl(r.company_number)} target="_blank" rel="noreferrer">{r.company_number}</a></td>
                <td className="actions-col"><span className="review-btns">
                  {REVIEW_BUTTONS.map(([k, label, hint]) => (
                    <button key={k} className={`btn-sm review-${k}${reviewOf(r) === k ? " on" : ""}`} title={reviewOf(r) === k ? "Click again to clear" : hint}
                            aria-pressed={reviewOf(r) === k} onClick={() => onReview(r.company_number, k)}>{label}</button>
                  ))}
                </span></td>
                <td>{r.niches.map(short).join("; ")}</td><td>{r.accounts_category}</td><td>{industryOf({ sic_codes: r.sic_codes })}</td>
                <td>{r.fx_proof === "strong" ? <span className="chip good">Strong{r.open ? " · no hedging named" : ""}</span> : r.fx_proof === "some" ? "Some" : ""}</td>
                <td className="num">{r.customs_months || ""}</td><td>{listed.has(r.company_number) ? "Yes" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <div className="empty">{tab ? "None marked here yet." : "All checked — nice."}</div>}
    </div>
  );
}

// The Scoreboard tab (Zac, 22 Nov 2026: put the finding effort where the good leads come from): his marks (Open lead /
// Added to mine / Good lead count good; Owned abroad / Not a fit count not) against each source, niche and industry,
// the well-fitting leads still waiting there, and each good lead's lookalikes by profile (format.js likeGoodLeads).
function Scoreboard({ rows, checks, verdicts, lists = {}, likes, onOpen, onPick, onMarkMany, onUndoPastes }) {
  const [kind, setKind] = useState("source");
  const [open, setOpen] = useState("");
  const [paste, setPaste] = useState("");
  const [done, setDone] = useState("");
  // a whole list from elsewhere (Zac, 2 Dec 2026: his open leads of the last four months): kept off Your day and the
  // block results — on by itself for a long paste, his to change
  const [bulkPick, setBulkPick] = useState(null);
  const live = useMemo(() => rows.filter((r) => !r.dropped), [rows]);
  // lines with no heading take this mark — Open lead unless he picks another (Zac, 2 Dec 2026: a list pasted with no
  // heading went in as Added to mine, a good lead)
  const [fallback, setFallback] = useState("Open lead");
  const fallbackMark = MARK_HEADINGS.find(([, , label]) => label === fallback)?.[1] || { review: "open" };
  const sections = useMemo(() => (paste.trim() ? markSections(paste, fallbackMark).map((s) => ({ ...s, ...matchCompanies(s.text, live) })) : []),
    [paste, live, fallback]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pastes = useMemo(() => recentPastes({ checks, verdicts }), [checks, verdicts]);
  const undoAll = async () => {
    const n = pastes.reduce((k, p) => k + p.n, 0);
    if (!window.confirm(`Undo ${pastes.length === 1 ? "the paste" : `the ${pastes.length} pastes`} of the last 3 hours (${n} marks)? Each company goes back to the mark it had before.`)) return;
    const undone = await onUndoPastes(pastes.map((p) => p.at));
    if (undone != null) setDone(`Undone: ${undone} mark${undone === 1 ? "" : "s"} taken off.`);
  };
  const total = sections.reduce((n, s) => n + s.matched.length, 0);
  const found = paste.trim() ? { matched: sections.flatMap((s) => s.matched), unmatched: sections.flatMap((s) => s.unmatched) } : null;
  const pasted = found ? found.matched.length + found.unmatched.length : 0;
  const compared = useMemo(() => pasteComparison(found, live, { checks, verdicts, lists }), [found, live, checks, verdicts, lists]);
  const bulk = bulkPick ?? pasted >= 25;
  const markAll = async () => {
    // a pasted reason in any case ("no real fx") becomes the page's own wording; one it doesn't know is Other; a company
    // under two headings takes the last
    const items = new Map();
    for (const s of sections) {
      const mark = s.mark.verdict === "not_fit" && s.mark.reason
        ? { ...s.mark, reason: VERDICT_REASONS.find((r) => r.toLowerCase() === s.mark.reason.toLowerCase()) || "Other" } : s.mark;
      for (const m of s.matched) items.set(m.row.company_number, { number: m.row.company_number, mark });
    }
    // in batches the API takes (MARKS_MAX, 500 a save)
    const all = [...items.values()];
    let saved = 0, already = 0;
    for (let i = 0; i < all.length; i += 500) {
      const res = await onMarkMany(all.slice(i, i + 500), { bulk });
      if (res.failed) { setDone(saved ? `Saved ${saved} before a save failed — paste the list again to finish (marked ones are skipped).` : ""); return; }
      saved += res.saved; already += res.already;
    }
    setDone(`Saved ${saved} mark${saved === 1 ? "" : "s"}${already ? ` (${already} already marked)` : ""}: ${sections.filter((s) => s.matched.length).map((s) => `${s.label} ${s.matched.length}`).join(" · ")}${bulk ? " — kept off Your day" : ""}. ${comparisonLine(compared)}`);
    setPaste(""); setBulkPick(null);
  };
  const board = useMemo(() => scoreboard(rows, checks, verdicts, lists), [rows, checks, verdicts, lists]);
  const good = useMemo(() => goodLeads(rows, checks, verdicts, lists), [rows, checks, verdicts, lists]);
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  const likesOf = {};
  for (const [n, l] of Object.entries(likes || {})) (likesOf[l.like] ||= []).push(n);
  const checked = board.source.reduce((n, g) => n + g.checked, 0);
  const goodN = board.source.reduce((n, g) => n + g.good, 0);
  const fromWhere = board.source.filter((g) => g.good).map((g) => `${g.key} ${g.good}`).join(" · ");
  const lines = board[kind].filter((g) => kind === "source" || g.leads >= 5 || g.checked).slice(0, kind === "source" ? 50 : 40);
  const traits = (p) => Object.entries(p).filter(([k, v]) => v && k !== "source").map(([, v]) => v).join(" · ");
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{checked ? `${checked} lead${checked === 1 ? "" : "s"} checked, ${goodN} good${fromWhere ? ` — from ${fromWhere}` : ""}.` : "Nothing checked yet."}
          {" "}Every Open lead / Added to mine / Good lead mark teaches the score: with 5+ checked, a source or niche that's mostly good lifts its leads (+8), and every lead that shares most of a good lead's profile is lifted too (+8, “Like your good lead …”). About 20 marks a day is enough.</span>
      </div>
      <details className="bulk-mark" open={!good.length}>
        <summary>Mark leads in bulk — paste names or numbers (Added to mine, Open lead, Owned abroad, Not a fit)</summary>
        <textarea className="input" rows={6} value={paste} onChange={(e) => { setPaste(e.target.value); setDone(""); }}
                  placeholder={"One per line (or comma-separated, or rows copied from Excel): registered names or company numbers. A heading line sets the mark for the names under it:\nAdded to mine:\nACME TRADING LIMITED\nOpen lead:\n13582451\nNot a fit (No real FX):\nACME LIMITED"} aria-label="Companies to mark" />
        {found && <div className="muted">
          <div><b>{comparisonLine(compared)}</b></div>
          {sections.map((s) => `${s.label}: ${s.matched.length}`).join(" · ")}{found.unmatched.length ? ` · not on our lists: ${found.unmatched.slice(0, 8).join("; ")}${found.unmatched.length > 8 ? " …" : ""}` : ""}
          {sections.filter((s) => s.matched.length).map((s) => <div key={s.label} className="chips"><b>{s.label}</b>{s.matched.slice(0, 40).map((m) => <span key={m.row.company_number} className="chip">{m.row.company_name}</span>)}</div>)}
        </div>}
        <label className="muted">Lines with no heading: <select value={fallback} onChange={(e) => setFallback(e.target.value)}>
          {["Open lead", "Added to mine", "Owned abroad", "Skipped"].map((l) => <option key={l}>{l}</option>)}</select></label>
        {pastes.length > 0 && <button className="btn-sm" onClick={undoAll}>Undo pastes of the last 3 hours ({pastes.reduce((k, p) => k + p.n, 0)} marks)</button>}
        {found && <label className="muted"><input type="checkbox" checked={bulk} onChange={(e) => setBulkPick(e.target.checked)} /> A list from elsewhere — keep these off Your day and the block results</label>}
        <button className="btn-sm" disabled={!total} onClick={markAll}>Mark {total}</button>
        {done && <span className="muted"> {done}</span>}
        <div className="muted">Only your own mark is kept (with the date) — nothing else from where you copied them. The matching happens here in your browser: lines not on our lists aren't saved anywhere. Rows copied straight from Excel work (the company number column is used first, then the name).</div>
      </details>
      {good.length > 0 && <>
        <h2 className="group-h">Your good leads <span>{good.length} · lookalikes by profile: {Object.keys(likes || {}).length}</span></h2>
        <div className="sheet-wrap">
          <table className="sheet">
            <thead><tr><th>Company</th><th>Found via</th><th>Profile</th><th className="num">Lookalikes</th></tr></thead>
            <tbody>{good.map((g) => (
              <Fragment key={g.company_number}>
                <tr>
                  <td><button className="linkish" onClick={() => onOpen(g.company_number)}>{g.company_name}</button></td>
                  <td>{g.profile.source}</td><td>{traits(g.profile) || "—"}</td>
                  <td className="num">{likesOf[g.company_number]?.length
                    ? <button className="btn-sm" aria-expanded={open === g.company_number} onClick={() => setOpen(open === g.company_number ? "" : g.company_number)}>{likesOf[g.company_number].length} {open === g.company_number ? "▴" : "▾"}</button> : "0"}</td>
                </tr>
                {open === g.company_number && (likesOf[g.company_number] || []).map((n) => byNumber.get(n)).filter(Boolean)
                  .sort((a, b) => (b.lead_fit || 0) - (a.lead_fit || 0) || (b.lead_score || 0) - (a.lead_score || 0)).slice(0, 30).map((r) => (
                  <tr key={r.company_number} className="sub-row">
                    <td>↳ <button className="linkish" onClick={() => onOpen(r.company_number)}>{r.company_name}</button></td>
                    <td>{leadSource(r)}</td><td>{likes[r.company_number].same.join(" · ")}</td>
                    <td className="num">Fit {r.lead_fit ?? "?"} · {score100(r.lead_score)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}</tbody>
          </table>
        </div>
      </>}
      <div className="groups" role="group" aria-label="Scoreboard by">
        {[["source", "By source"], ["niche", "By niche"], ["industry", "By industry"]].map(([k, label]) => (
          <button key={k} className={`btn-sm${kind === k ? " on" : ""}`} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <div className="sheet-wrap">
        <table className="sheet">
          <thead><tr><th>{kind === "source" ? "Source" : kind === "niche" ? "Niche" : "Industry"}</th><th className="num">Leads</th>
            <th className="num" title="Leads with Fit 60+">Fit 60+</th><th className="num">Checked</th><th className="num">Good</th>
            <th className="num">Good %</th><th className="num" title="Fit 60+ leads you haven't marked yet">Waiting</th></tr></thead>
          <tbody>{lines.map((g) => (
            <tr key={g.key}>
              <td>{kind === "niche" ? <button className="linkish" onClick={() => onPick(g.key)}>{g.key}</button> : g.key}</td>
              <td className="num">{g.leads.toLocaleString()}</td><td className="num">{g.fit60.toLocaleString()}</td><td className="num">{g.checked || ""}</td>
              <td className="num">{g.good || ""}</td><td className="num">{g.good_share === null ? "" : `${g.good_share}%`}</td>
              <td className="num">{g.waiting ? g.waiting.toLocaleString() : ""}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

// The Job adverts tab (Zac, 22 Nov 2026: "make our job finder new"): every employer whose adverts on Adzuna and Reed name
// currency work, a treasury / FX role, an import / export role, teams abroad or a new finance director — read by
// sourcer/jobs.py (the sentence, currencies, countries, trade terms, a score), matched to Companies House (cached), the
// strongest not on the lists already sent to the finder as new leads. Agencies' adverts are left out (their client is
// unnamed). Status buttons as on the Simplified dash: his marks teach the score.
const JOB_STATUS = { new_lead: ["New lead", "Matched on Companies House, not on our lists — sent to the finder"],
  on_list: ["On our lists", "Already on the Accounts or FX filings list"], matched: ["Matched", "Found on Companies House; its adverts score under the lead bar"],
  not_found: ["Not matched", "No company of that name on Companies House — search it by hand"],
  waiting: ["Not looked up yet", "This run's name searches were used up — tried next run"],
  excluded: ["Left out", "A recruitment agency, job board, accountancy practice, consultancy or payments firm — its adverts are other companies' work"],
  not_looked_up: ["Weak", "Nothing FX-specific in its adverts"] };
const JOB_KINDS = { currency: "Currency work", treasury: "Treasury / FX role", trade: "Import / export role", fd: "Finance director", abroad: "Teams abroad" };
function JobAdverts({ password, rowsByNumber, onOpen, checks, onReview }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("new_lead");
  const [kind, setKind] = useState("");
  const [currency, setCurrency] = useState("");
  const [worded, setWorded] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [showQueries, setShowQueries] = useState(false);
  useEffect(() => {
    fetch(`${API}?view=jobs`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status))))).then((body) => setData(body || { employers: [] }))
      .catch(() => setData({ employers: [], failed: true }));
  }, [password]);
  if (!data) return <div className="list"><div className="empty">Loading…</div></div>;
  if (data.failed) return <div className="list"><div className="empty">Couldn't load the job adverts — refresh the page to try again.</div></div>;
  const all = (data.employers || []).filter((e) => e.status !== "not_looked_up");
  const statusOf = (e) => (e.company_number && rowsByNumber.has(e.company_number) ? "on_list" : e.status || "");
  const base = all.filter((e) => (!kind || (e.kinds || []).includes(kind)) && (!currency || (e.currencies || []).includes(currency))
    && (!worded || e.quote) && (!q || `${e.employer} ${e.company_name || ""} ${e.company_number || ""} ${e.quote || ""}`.toLowerCase().includes(q.toLowerCase())));
  const list = base.filter((e) => !status || statusOf(e) === status);
  const counts = (fn) => { const c = {}; for (const e of all) for (const k of fn(e)) c[k] = (c[k] || 0) + 1; return c; };
  const kindCounts = counts((e) => e.kinds || []), ccyCounts = counts((e) => e.currencies || []);
  const reviewOf = (e) => (e.company_number ? checks[e.company_number]?.review || "" : "");
  const go = (e) => (e.company_number && rowsByNumber.has(e.company_number) ? onOpen(e.company_number)
    : window.open(e.company_number ? chCompanyUrl(e.company_number) : `https://find-and-update.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(e.employer)}`, "_blank", "noopener"));
  const exportList = () => downloadSheet(list.map((e, i) => {
    const r = e.company_number && rowsByNumber.get(e.company_number);
    return { rank: i + 1, employer: e.employer, company_name: e.company_name || "", company_number: e.company_number || "",
      status: JOB_STATUS[statusOf(e)]?.[0] || "", job_score: e.score, what: (e.kinds || []).map((k) => JOB_KINDS[k] || k).join("; "),
      currencies: (e.currencies || []).join(", "), countries: (e.countries || []).join(", "), terms: (e.terms || []).join(", "),
      quote: e.quote || "", adverts: (e.adverts || []).map((a) => `${a.title} (${a.date}, ${a.source})`).join("; "),
      latest_advert: e.adverts?.[0]?.link || "", last_seen: e.last_seen || "", lead_score: score100(r?.lead_score), industry: r ? industryOf(r) : "",
      my_status: (REVIEW_BUTTONS.find(([k]) => k === reviewOf(e)) || [])[1] || "",
      companies_house_url: e.company_number ? chCompanyUrl(e.company_number) : "" };
  }), columnsFor(["rank", "employer", "company_name", "company_number", "status", "my_status", "job_score", "what", "currencies", "countries", "terms", "quote", "adverts", "latest_advert", "last_seen", "lead_score", "industry", "companies_house_url"],
    { job_score: "Advert score", what: "What the adverts show", quote: "In their words", latest_advert: "Advert link", last_seen: "Latest advert", my_status: "Your mark" }, ["rank", "job_score", "lead_score"]),
    `job-adverts-${new Date().toISOString().slice(0, 10)}.xlsx`, "Job adverts");
  const c = data.counts || {};
  if (!all.length) return <div className="list"><div className="empty">No job adverts yet — they arrive with the next morning's Alerts run{data.boards?.length === 0 ? " (no job-board keys set: ADZUNA_APP_ID / ADZUNA_APP_KEY, REED_API_KEY)" : ""}.</div></div>;
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{all.length} employers from the last {data.days || 14} days of adverts on {(data.boards || []).join(" and ") || "the job boards"}
          {c.adverts ? ` (${c.adverts.toLocaleString()} adverts read this morning, ${c.full_reads || 0} in full)` : ""} — agencies' adverts left out.
          Best first: the advert's own words about currency work, the currencies and countries it names, trade terms, a finance director role. Updated {data.made_at ? filedWhen(data.made_at.slice(0, 10)) : ""}.</span>
      </div>
      <div className="groups" role="group" aria-label="Status">
        {[["", "All", "Every employer"], ...Object.entries(JOB_STATUS).filter(([k]) => k !== "not_looked_up").map(([k, [label, hint]]) => [k, label, hint])].map(([k, label, hint]) => (
          <button key={k || "all"} title={hint} className={`btn-sm${status === k ? " on" : ""}`} onClick={() => setStatus(k)}>
            {label} <span className="tab-n">{k ? base.filter((e) => statusOf(e) === k).length : base.length}</span>
          </button>
        ))}
      </div>
      <div className="filters filings-bar">
        <input className="input search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employer, company or words" aria-label="Search" />
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What the adverts show">
          <option value="">Any kind of advert</option>
          {Object.entries(JOB_KINDS).map(([k, label]) => <option key={k} value={k}>{label} ({kindCounts[k] || 0})</option>)}
        </select>
        <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency named">
          <option value="">Any currency</option>
          {Object.entries(ccyCounts).sort((a, b) => b[1] - a[1]).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={worded} onChange={(e) => setWorded(e.target.checked)} /> Names currency work ({all.filter((e) => e.quote).length})</label>
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
        <button className="btn-sm" onClick={() => setShowQueries((v) => !v)} aria-expanded={showQueries}>Which searches pay</button>
      </div>
      {showQueries && (
        <div className="sheet-wrap">
          <table className="sheet">
            <thead><tr><th>Search</th><th>Kind</th><th className="num">Adverts</th><th className="num">Kept</th><th className="num" title="Adverts naming currency work">Naming FX</th><th className="num" title="Adverts whose employer became a new lead">Leads</th></tr></thead>
            <tbody>{[...(data.queries || [])].sort((a, b) => b.leads - a.leads || b.worded - a.worded).map((x) => (
              <tr key={x.query}><td>{x.query}</td><td>{JOB_KINDS[x.kind] || x.kind}</td><td className="num">{x.adverts}</td><td className="num">{x.kept}</td><td className="num">{x.worded}</td><td className="num">{x.leads}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {list.slice(0, 400).map((e, i) => {
        const r = e.company_number && rowsByNumber.get(e.company_number);
        const st = statusOf(e);
        return (
          <article className="card loss-card" key={e.key}>
            <div className="card-top">
              <div className="card-name">
                <span className="call-n">{i + 1}</span>
                <button className="linkish co" onClick={() => go(e)} title={e.company_number ? "Open the company" : "Search Companies House for it"}>{e.company_name || e.employer}</button>
                {e.company_name && advertisesAs(e) && <span className="muted">advertises as {e.employer}</span>}
                <span className={`chip${st === "new_lead" ? " good" : st === "not_found" ? " warn" : ""}`} title={JOB_STATUS[st]?.[1]}>{JOB_STATUS[st]?.[0] || st}</span>
                {(e.kinds || []).map((k) => <span key={k} className="chip">{JOB_KINDS[k] || k}</span>)}
                {e.first_seen && e.first_seen === data.made_at?.slice(0, 10) && <span className="new">New today</span>}
                {(e.excluded || e.note) && <span className="muted">{e.excluded || e.note}</span>}
              </div>
              <div className="loss-fig" title="Advert score: currency wording 30, each currency 8, each country beside trade words 4, trade terms 6, an FD role 20, treasury 15, an import / export role 8, more adverts naming FX 5 each">
                <b>{e.score}</b><span className="muted"> advert score{r?.lead_score !== undefined ? ` · score ${score100(r.lead_score)}` : ""}</span>
              </div>
            </div>
            {e.quote && <p className="quote">“{e.quote}”</p>}
            <div className="chips">
              {(e.currencies || []).map((x) => <span key={x} className="chip good">{x}</span>)}
              {(e.countries || []).slice(0, 6).map((x) => <span key={x} className="chip">{x}</span>)}
              {(e.terms || []).map((x) => <span key={x} className="chip">{x}</span>)}
              {e.company_number && <a className="chip" href={chCompanyUrl(e.company_number)} target="_blank" rel="noreferrer">{e.company_number}</a>}
              {e.match === "core" && <span className="chip warn" title="Matched on the name without Group / Holdings / UK — check it's the same company">Name matched loosely</span>}
            </div>
            {e.company_number && <span className="review-btns">
              {REVIEW_BUTTONS.map(([k, label, hint]) => (
                <button key={k} className={`btn-sm review-${k}${reviewOf(e) === k ? " on" : ""}`} title={reviewOf(e) === k ? "Click again to clear" : hint}
                        aria-pressed={reviewOf(e) === k} onClick={() => onReview(e.company_number, k)}>{label}</button>
              ))}
            </span>}
            <button className="btn-sm" onClick={() => setOpen(open === e.key ? "" : e.key)} aria-expanded={open === e.key}>
              {(e.adverts || []).length} advert{(e.adverts || []).length === 1 ? "" : "s"} {open === e.key ? "▴" : "▾"}</button>
            {open === e.key && <ul className="adverts">
              {(e.adverts || []).map((a) => (
                <li key={`${a.title}${a.date}`}>
                  {a.link ? <a href={a.link} target="_blank" rel="noreferrer">{a.title}</a> : a.title}
                  <span className="muted"> · {a.date} · {a.source} · {JOB_KINDS[a.kind] || a.kind} · {a.score}{a.why?.length ? ` (${a.why.join("; ")})` : ""}</span>
                  {a.quotes?.length > 1 && <div className="muted">{a.quotes.slice(1).map((x) => `“${x}”`).join(" ")}</div>}
                </li>
              ))}
            </ul>}
          </article>
        );
      })}
      {!list.length && <div className="empty">No employers match these filters.</div>}
    </div>
  );
}
// the employer advertises under a name other than its registered one
const advertisesAs = (e) => e.employer && e.company_name && e.employer.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) !== e.company_name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

// The Niche search tab (Zac, 21 Nov 2026: "focus on finding niche companies — I have paid services for contacts and exact
// financials"): a product or trade typed here is answered by the Niche search workflow within the hour (customs codes
// whose description names it -> every company whose HMRC records carry them, matched to Companies House; sized ones not
// on the lists go to the finder). Below, lookalikes: sized companies trading the same goods as the leads Zac marked good.
const SEARCH_EXPORT = ["company_name", "company_number", "accounts_category", "industry", "flow", "months", "share", "codes", "on_list", "filed_fx_score", "postcode"];
// Moments (Excel) (Zac, 8 Dec 2026: "the easier way is if I just export an Excel sheet then run it through the two agents"):
// the day's moments to call — new FD, bought out, funding, bank switch, hiring an FD … — best first, the ones he has
// handled left out, as a sheet for his Copilot agents (the same rows as the feed's ?view=moments). Mondays default to 3 days.
const MOMENT_SHEET = ["at", "moment", "company_name", "company_number", "headline", "source_url", "status", "lead_score", "niche", "industry",
  "turnover_gbp", "website", "dashboard_url", "companies_house_url"];
function MomentsExport({ password }) {
  const [days, setDays] = useState(() => (new Date().getDay() === 1 ? 3 : 1));
  const [note, setNote] = useState("");
  const get = async () => {
    setNote("Getting the moments…");
    const res = await fetch(`${API}?view=moments&days=${days}`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" }).catch(() => null);
    const body = res?.ok ? await res.json().catch(() => null) : null;
    if (!body) { setNote("Couldn't get the moments — try again."); return; }
    if (!body.rows.length) { setNote(`No new moments in the last ${days === 1 ? "day" : `${days} days`}.`); return; }
    downloadSheet(body.rows, columnsFor(MOMENT_SHEET, { at: "Date", moment: "Moment", company_name: "Company", company_number: "Companies House number",
      headline: "What happened", source_url: "Source", status: "Status", lead_score: "Lead score", turnover_gbp: "Turnover (£)", dashboard_url: "On the dashboard",
      companies_house_url: "Companies House" }, ["lead_score", "turnover_gbp"]), `fx-moments-${new Date().toISOString().slice(0, 10)}.xlsx`, "Moments");
    setNote(`${body.rows.length} moments saved.`);
  };
  return (
    <span className="moments-export">
      <select className="contact-points" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Moments from">
        <option value={1}>Today</option><option value={3}>Last 3 days</option><option value={7}>Last 7 days</option>
      </select>
      <button className="btn-sm" onClick={get} title="The moments to call — new FD, bought out, funding, bank switch, hiring an FD — as an Excel sheet for your agents">Moments (Excel)</button>
      {note && <span className="muted" role="status">{note}</span>}
    </span>
  );
}

// Today's niches (8 Dec 2026): the Niche searches for their customs codes (a niche with `search`), for the blocks at the
// top of Today's list. resultFor(niche): {search, result} — the result only once it answers the latest asking.
function useTodaysNiches(password) {
  const [data, setData] = useState(null);
  const [asking, setAsking] = useState("");
  const auth = { authorization: `Bearer ${password}` };
  useEffect(() => {
    if (!password) return;
    fetch(`${API}?view=search`, { headers: auth, cache: "no-store" }).then((res) => (res.ok ? res.json() : null)).then((b) => b && setData(b)).catch(() => {});
  }, [password]);   // eslint-disable-line react-hooks/exhaustive-deps
  const resultFor = (niche) => {
    if (!niche.search) return { search: null, result: null };
    const search = (data?.searches || []).find((x) => x.text.toLowerCase() === niche.search.toLowerCase());
    const result = search && data.results?.[search.id];
    return { search, result: result && result.asked_at === search.asked_at ? result : null };
  };
  const ask = async (niche) => {
    setAsking(niche.name);
    const res = await fetch(API, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ niche_search: niche.search }) }).catch(() => null);
    const got = res?.ok && (await res.json().catch(() => null));
    if (got) setData((d) => ({ ...(d || {}), searches: got.searches }));
    setAsking("");
  };
  return { loaded: Boolean(data), data, resultFor, ask, asking };
}

function NicheSearch({ password, listed, onOpen }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState("");
  const [pick, setPick] = useState("");
  const [sizedOnly, setSizedOnly] = useState(true);
  const [newOnly, setNewOnly] = useState(false);
  const [error, setError] = useState("");
  const auth = { authorization: `Bearer ${password}` };
  const load = () => fetch(`${API}?view=search`, { headers: auth, cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null)).then((body) => { if (body) setData(body); }).catch(() => {});
  useEffect(() => { load(); }, [password]);   // eslint-disable-line react-hooks/exhaustive-deps
  const post = async (body) => {
    setError("");
    const res = await fetch(API, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) { setError(got?.error || "Couldn't save the search — try again."); return; }
    setData((d) => ({ ...(d || {}), searches: got.searches }));
  };
  const searches = data?.searches || [];
  const results = data?.results || {};
  const current = pick || searches[0]?.id || "";
  const result = results[current];
  const waiting = (s) => (results[s.id]?.asked_at || "") !== s.asked_at;
  const isListed = (n) => listed.has(n);
  const sized = (r) => ["full", "medium", "group"].includes(r.accounts_category);
  const shown = (result?.rows || []).filter((r) => (!sizedOnly || sized(r)) && (!newOnly || !isListed(r.company_number)));
  const alike = (data?.lookalikes?.items || []).filter((r) => !newOnly || !isListed(r.company_number));
  const open = (r) => (isListed(r.company_number) ? onOpen(r.company_number) : window.open(chCompanyUrl(r.company_number), "_blank", "noopener"));
  const exportRows = (rows, name) => downloadSheet(rows.map((r) => ({ ...r, industry: industryOf({ sic_codes: r.sic_codes }), codes: (r.codes || r.shared || []).join(" "),
      on_list: isListed(r.company_number) ? "Yes" : "" })),
    columnsFor(name === "lookalikes" ? ["company_name", "company_number", "like_name", "score", "shared_n", "codes", "accounts_category", "industry", "on_list", "postcode"] : SEARCH_EXPORT,
      { share: "Share of its trade (%)", months: "Months trading", like_name: "Like", score: "Similarity", shared_n: "Goods in common", codes: "Customs codes", on_list: "On the lists" },
      ["months", "share", "score", "shared_n", "filed_fx_score"]),
    `fx-${name}-${new Date().toISOString().slice(0, 10)}.xlsx`, name === "lookalikes" ? "Lookalikes" : "Niche search");
  return (
    <div className="list">
      <form className="filters filings-bar" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { post({ niche_search: text.trim() }); setText(""); setPick(""); } }}>
        <input className="input search" value={text} onChange={(e) => setText(e.target.value)} maxLength={200}
               placeholder="A product or trade — marble, saffron, drone, cut flowers… (commas for several; customs codes work too)" aria-label="Niche search" />
        <button className="btn-sm" type="submit" disabled={!text.trim()}>Search</button>
        <span className="muted">Answered within the hour (the Niche search workflow) · from HMRC's importer / exporter lists, last 12 months</span>
      </form>
      {error && <div className="save-error" role="alert">{error}</div>}
      {!data && <div className="empty">Loading…</div>}
      {data && !searches.length && <div className="empty">No searches yet — type a product or trade above.</div>}
      {searches.length > 0 && (
        <div className="groups" role="group" aria-label="Your searches">
          {searches.map((s) => {
            const r = results[s.id];
            return (
              <span key={s.id} className={`btn-sm${current === s.id ? " on" : ""}`} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                <button className="linkish" onClick={() => setPick(s.id)}>{s.text}</button>
                <span className="muted">{waiting(s) ? "searching…" : `${r.counts.sized} sized · ${r.counts.new_sized} new`}</span>
                {!waiting(s) && <button className="linkish" title="Search again with the latest customs files" onClick={() => post({ niche_search_again: s.id })}>↻</button>}
                <button className="linkish" title="Remove this search" onClick={() => post({ niche_search_remove: s.id })}>×</button>
              </span>
            );
          })}
        </div>
      )}
      {current && !result && <div className="empty">Searching — the results arrive with the next Niche search run (hourly).</div>}
      {result && (
        <>
          <div className="filters filings-bar">
            <b>{result.text}</b>
            <span className="muted">{result.counts.companies} companies trade it · {result.counts.sized} file full / medium / group accounts · {result.counts.new_sized} of those not on the lists (the finder checks them next) · searched {filedWhen(String(result.done_at).slice(0, 10))}</span>
            <label className="check"><input type="checkbox" checked={sizedOnly} onChange={(e) => setSizedOnly(e.target.checked)} /> Full / medium / group accounts only</label>
            <label className="check"><input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> Not on the lists only</label>
            <button className="btn-sm" onClick={() => exportRows(shown, "niche-search")} disabled={!shown.length}>Excel</button>
          </div>
          {result.note && <p className="filings-note">{result.note}</p>}
          {result.codes?.length > 0 && (
            <details className="filings-note"><summary>{result.codes.length} customs codes searched</summary>
              {result.codes.map((c) => <div key={c.code}><b>{c.code}</b> {c.description}</div>)}</details>
          )}
          <div className="sheet-wrap">
            <table className="sheet">
              <thead><tr><th>Company</th><th>Accounts</th><th>Industry</th><th>Trades</th><th className="num">Months</th>
                <th className="num" title="Share of everything it declares to customs">Share of its trade</th><th>Codes</th><th className="num">FX proof</th><th>On the lists</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.company_number}>
                    <td><button className="linkish" onClick={() => open(r)}>{r.company_name}</button> <span className="muted">{r.company_number}</span></td>
                    <td>{r.accounts_category}</td><td>{industryOf({ sic_codes: r.sic_codes })}</td><td>{r.flow}</td>
                    <td className="num">{r.months}</td><td className="num">{r.share}%</td><td>{(r.codes || []).join(" ")}</td>
                    <td className="num">{r.filed_fx_score || ""}</td><td>{isListed(r.company_number) ? "Yes" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!shown.length && <div className="empty">None match these filters.</div>}
        </>
      )}
      <h2 className="group-h" style={{ marginTop: 28 }}>Like your good leads <span>{alike.length} · companies trading the same goods as the leads you marked Open lead / Added to mine / Good lead (rarer goods count more)</span></h2>
      {alike.length > 0 ? (
        <>
          <div className="filters filings-bar">
            <span className="muted">{data.lookalikes.good} leads marked good, {data.lookalikes.leads} with customs records to compare · updated {data.lookalikes.made_at ? filedWhen(data.lookalikes.made_at.slice(0, 10)) : ""} (daily, Niche hits)</span>
            <button className="btn-sm" onClick={() => exportRows(alike, "lookalikes")}>Excel</button>
          </div>
          <div className="sheet-wrap">
            <table className="sheet">
              <thead><tr><th>Company</th><th>Like</th><th className="num">Similarity</th><th className="num">Goods in common</th><th>Accounts</th><th>Industry</th><th>On the lists</th></tr></thead>
              <tbody>
                {alike.map((r) => (
                  <tr key={r.company_number}>
                    <td><button className="linkish" onClick={() => open(r)}>{r.company_name}</button> <span className="muted">{r.company_number}</span></td>
                    <td><button className="linkish" onClick={() => onOpen(r.like)}>{r.like_name}</button></td>
                    <td className="num">{Math.round(100 * r.score)}%</td><td className="num" title={(r.shared || []).join(" ")}>{r.shared_n} of {r.of}</td>
                    <td>{r.accounts_category}</td><td>{industryOf({ sic_codes: r.sic_codes })}</td><td>{isListed(r.company_number) ? "Yes" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <div className="empty">{data?.lookalikes?.made_at ? "None yet — mark leads Good lead, Research harder or Added to mine (P&L sheet); the ones with customs records find their lookalikes in the next daily run." : "Arrives with the next daily Niche hits run."}</div>}
    </div>
  );
}

// The Hit list tab (Zac, 12 Nov 2026): companies whose accounts, filed in the last 6 months, show an FX loss — and that
// have a new finance director, are buying companies, or just had a private-equity deal. Highest lead score first; a
// switch adds the same changes without the loss (filed lately). Every pick shows its reasons.
// The hot alerts on the dashboard: new since the Alerts tab was last opened, the latest few named; opens the tab.
function AlertBanner({ summary, seen, onOpen }) {
  const hot = summary?.hot || [];
  const fresh = hot.filter((a) => String(a.at || "") > (seen || ""));
  if (!hot.length) return null;
  const show = (fresh.length ? fresh : hot).slice(0, 3);
  return (
    <button className={`alert-banner${fresh.length ? " fresh" : ""}`} onClick={onOpen} title="Open the Alerts tab">
      <b>{fresh.length ? `${fresh.length} new hot alert${fresh.length === 1 ? "" : "s"}` : `${hot.length} hot alert${hot.length === 1 ? "" : "s"} this week`}</b>
      {show.map((a) => <span key={`${a.company_number}${a.at}${a.title}`} className="ab-item">{a.title}: {a.company_name || a.company_number}</span>)}
      <span className="ab-go">Alerts →</span>
    </button>
  );
}

function HitList({ rows, onOpen, onContact, onEmail }) {
  const [wider, setWider] = useState(false);
  const recentlyFiled = (r) => { const f = filedIso(r); return f && f >= new Date(Date.now() - 183 * 864e5).toISOString().slice(0, 10); };
  const list = rows.filter((r) => !isOut(r) && !r.dropped && (r.lead_flags?.hit ||
    (wider && recentlyFiled(r) && (r.lead_flags?.newFd || r.lead_flags?.buying || r.lead_flags?.pe))))
    .sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0));
  const change = (r) => [r.lead_flags?.newFd && (r.new_fd_in_accounts || "New finance director"),
    r.lead_flags?.buying && `Buying: ${r.acquisitions || "see the ownership register"}`, r.lead_flags?.pe && "Private-equity deal"].filter(Boolean);
  const exportHits = () => downloadSheet(list.map((r, i) => ({
    rank: i + 1, company_name: r.company_name, company_number: r.company_number, lead_score: score100(r.lead_score),
    fx_loss_gbp: Number(r.fx_gain_loss_gbp) < 0 ? -Number(r.fx_gain_loss_gbp) : "", accounts_filed: filedIso(r),
    change: change(r).join(" | "), acquisitions: r.acquisitions || "", new_fd: r.new_fd_in_accounts || "",
    turnover_gbp: r.turnover_gbp || "", lead_reasons: r.lead_reasons || "", accounts_url: r.accounts_url || "",
    companies_house_url: chCompanyUrl(r.company_number),
  })), columnsFor(["rank", "company_name", "company_number", "lead_score", "fx_loss_gbp", "accounts_filed", "change", "acquisitions",
    "new_fd", "turnover_gbp", "lead_reasons", "accounts_url", "companies_house_url"], { fx_loss_gbp: "FX loss (£)", turnover_gbp: "Turnover (£)" },
    ["rank", "lead_score", "fx_loss_gbp", "turnover_gbp"]), `hit-list-${new Date().toISOString().slice(0, 10)}.xlsx`, "Hit list");
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{list.length} companies: accounts filed in the last 6 months with an FX loss of £50k+, and a new finance
          director, buying companies or a private-equity deal{wider ? " — or one of those changes with a recent filing" : ""}. Highest lead score first.</span>
        <label className="check"><input type="checkbox" checked={wider} onChange={(e) => setWider(e.target.checked)} /> Also without an FX loss</label>
        <button className="btn-sm export" onClick={exportHits} disabled={!list.length}>Export Excel ({list.length})</button>
      </div>
      {list.slice(0, 200).map((r, i) => (
        <article className="card loss-card" key={r.company_number}>
          <div className="card-top">
            <div className="card-name">
              <span className="call-n">{i + 1}</span>
              <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
              {r.section && <span className="chip">{r.section}</span>}
            </div>
            <div className="loss-fig">
              {Number(r.fx_gain_loss_gbp) < 0 && <b className="call-turnover">−{money(-Number(r.fx_gain_loss_gbp))}</b>}
              <span className="muted">FX {Number(r.fx_gain_loss_gbp) < 0 ? "loss" : "result"} · filed {filedLabel(r)}</span>
            </div>
          </div>
          <ul className="call-why">{change(r).map((c) => <li key={c}>{c}</li>)}</ul>
          <LeadScore r={r} />
          {r.acquisitions_evidence && <p className="panel-p muted" title={r.acquisitions_evidence}>“{r.acquisitions_evidence.slice(0, 220)}{r.acquisitions_evidence.length > 220 ? "…" : ""}”</p>}
          <div className="card-foot">
            <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { e.preventDefault(); onOpen(r.company_number); }}>Open company page →</a>
            <EmailButton r={r} onEmail={onEmail} />
            <span className="loss-contacted"><ContactedButton number={r.company_number} name={r.company_name} mark={null} onContact={onContact} /></span>
            <VerdictButtons number={r.company_number} />
          </div>
        </article>
      ))}
      {!list.length && <div className="empty">Nothing yet — the year's filings are being read again for purchases and finance directors (a day or two), and the ownership register's deals arrive each morning.</div>}
    </div>
  );
}

// Best fit (mode "fit": who to call at all — sorted by Fit) and Call now (mode "now": those that fit, with a reason to
// call now — sorted by Timing, then Fit). Each card shows that half's reasons; the export carries both.
function FitTiming({ mode, rows, onOpen, onContact, onEmail, links }) {
  const fresh = mode === "new";
  const hidden = mode === "hidden";
  const finds = mode === "fresh";   // Fresh finds: new, a quiet source or niche, hidden from the usual filters (freshFind)
  const [why, setWhy] = useState("");   // Hidden: which filter drops it
  const [kind, setKind] = useState("");   // Fresh finds: why it's fresh
  const [days, setDays] = useState(7);
  const [source, setSource] = useState("");
  const [seat, setSeat] = useState("");   // Foreign-owned: where finance is decided (financeSeat's lean)
  const foreign = mode === "foreign";
  const uk = mode === "uk" || foreign || fresh || hidden || finds;
  const fitOnly = mode === "fit" || uk;
  const key = uk ? "lead_score" : fitOnly ? "lead_fit" : "lead_timing";
  // Discovery tabs open Fit first (the right company), the timely ones first among equals
  const [order, setOrder] = useState(fresh || hidden || finds ? "fit" : key);
  const [industry, setIndustry] = useState("");
  const base = rows.filter((r) => !isOut(r) && !r.dropped && (!fresh || (newLead(r, days) && (!source || leadSource(r) === source))) && (!foreign || (seat === "down" ? abroadCheck(r).state === "abroad" : abroadCheck(r).state !== "abroad" && (!seat || financeSeat(r).lean === seat))) && (!hidden || hiddenFromFilters(r).some((h) => !why || h.key === why)) && (!finds || ((kind ? freshFind(r).includes(kind) : freshFind(r).length) && (!source || leadSource(r) === source))) && (uk || ((r.lead_fit || 0) >= FIT.min && (fitOnly || (r.lead_timing || 0) > 0))));
  const counts = {};
  for (const r of base) { const k = industryOf(r); counts[k] = (counts[k] || 0) + 1; }
  const list = base.filter((r) => !industry || industryOf(r) === industry)
    .sort(order === "fit" ? (a, b) => (b.lead_fit || 0) - (a.lead_fit || 0) || (b.lead_timing || 0) - (a.lead_timing || 0) || (b.lead_score || 0) - (a.lead_score || 0)
      : (a, b) => (b[order] || 0) - (a[order] || 0) || (b.lead_score || 0) - (a.lead_score || 0));
  const half = (r, cat) => (r.lead_parts || []).filter(([, , c]) => c === cat);
  const line = (parts) => parts.map(([why, p]) => `${why} ${p > 0 ? "+" : "−"}${Math.abs(p)}`).join("; ");
  const exportList = () => downloadSheet(list.map((r, i) => ({
    rank: i + 1, company_name: r.company_name, company_number: r.company_number, fresh_because: finds ? freshFind(r).map((k) => FRESH_KINDS.find(([x]) => x === k)[1]).join("; ") : "", hidden_because: hidden ? hiddenFromFilters(r).map((h) => h.text).join("; ") : "", added_on: addedOn(r), found_via: fresh || finds ? `${leadSource(r)}${r.found_via ? ` — ${r.found_via}` : ""}` : "", industry: industryOf(r), lead_fit: r.lead_fit,
    lead_timing: r.lead_timing, lead_score: score100(r.lead_score), fit_reasons: line(half(r, "fit")), timing_reasons: line(half(r, "timing")),
    turnover_gbp: r.turnover_gbp || "", companies_house_url: chCompanyUrl(r.company_number),
  })), columnsFor(["rank", "company_name", "company_number", ...(finds ? ["fresh_because", "found_via"] : []), ...(hidden || finds ? ["hidden_because"] : []), ...(fresh ? ["added_on", "found_via"] : []), "industry", "lead_fit", "lead_timing", "lead_score", "fit_reasons", "timing_reasons",
    "turnover_gbp", "companies_house_url"], { lead_fit: "Fit", lead_timing: "Now", turnover_gbp: "Turnover (£)", hidden_because: "Hidden from the usual filters because", fresh_because: "Fresh because" },
    ["rank", "lead_fit", "lead_timing", "lead_score", "turnover_gbp"]), `${finds ? "fresh-finds" : hidden ? "hidden-from-filters" : fresh ? "new-leads" : foreign ? "foreign-owned" : uk ? "uk-in-name" : fitOnly ? "best-fit" : "call-now"}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    finds ? "Fresh finds" : hidden ? "Hidden" : fresh ? "New leads" : foreign ? "Foreign-owned" : uk ? "UK in name" : fitOnly ? "Best fit" : "Call now");
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{finds
          ? `${list.length} leads few bankers have seen — new on the lists in the last ${FRESH_DAYS} days, found by a job advert, your niche search, a lookalike of a good lead or an emerging niche, or hidden from the usual Zint / Market IQ filters. Not marked yet; ${order === "fit" ? "best fit first, then the most timely" : order === "lead_timing" ? "most timely first" : "highest lead score first"}.`
          : hidden
          ? `${list.length} companies a standard Zint / Market IQ search can't see — no turnover filed, sized by their group, accounts in another currency or scanned, a sector code that hides what they trade, too new, or found by their goods or a job advert. ${order === "fit" ? "Best fit first, then the most timely" : order === "lead_timing" ? "Most timely first" : "Highest lead score first"}.`
          : fresh
          ? `${list.length} companies new to the lists in the last ${days} days — the finder's new finds and fresh FX filings. ${order === "fit" ? "Best fit first, then the most timely" : order === "lead_timing" ? "Most timely first" : "Highest lead score first"}.`
          : foreign
          ? `${list.length} companies owned from abroad — ask whether FX is decided in the UK or by the parent. Out of every other list; highest lead score first.`
          : uk
          ? `${list.length} companies with “UK” in their name — usually a foreign group's UK arm (ask whether FX is run here or by the parent). Out of every other list; highest lead score first.`
          : fitOnly
          ? `${list.length} companies with Fit ${FIT.min}+ — the right company for the desk (FX proof and FX pain, size, niche, ownership), whatever the news. Best fit first.`
          : `${list.length} of those with a reason to call now — a new FD, a deal, funding, a fresh filing, a customs or bank change. Most timely first (moments fade over 120 days).`}</span>
        {hidden && <select value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Which filter drops it">
          <option value="">Any reason</option>
          {HIDDEN_KINDS.map(([k, label]) => <option key={k} value={k}>{label} ({rows.filter((r) => !isOut(r) && !r.dropped && hiddenFromFilters(r).some((h) => h.key === k)).length})</option>)}
        </select>}
        {finds && <div className="groups fresh-kinds" role="group" aria-label="Why it's fresh">
          {[["", "All"], ...FRESH_KINDS].map(([k, label]) => (
            <button key={k || "all"} aria-pressed={kind === k} className={`grp${kind === k ? " on" : ""}`} onClick={() => setKind(k)}>
              {label} <span className="tab-n">{rows.filter((r) => !isOut(r) && !r.dropped && (k ? freshFind(r).includes(k) : freshFind(r).length)).length}</span>
            </button>))}
        </div>}
        {finds && <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Found via">
          <option value="">Any source</option>
          {LEAD_SOURCES.map((k) => [k, rows.filter((r) => !isOut(r) && !r.dropped && freshFind(r).length && leadSource(r) === k).length]).filter(([, n]) => n)
            .map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>}
        {fresh && <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Added in the last">
          {NEW_LEAD_DAYS.map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>}
        {foreign && <select value={seat} onChange={(e) => setSeat(e.target.value)} aria-label="Where finance is decided"
                            title="From its own records: its own forward contracts or facilities, a UK board, the accounts' words on group treasury">
          <option value="">Wherever finance is decided</option>
          {[["uk", "Decides in the UK"], ["unclear", "Unclear — ask"], ["abroad", "Likely run from abroad"]].map(([k, label]) => (
            <option key={k} value={k}>{label} ({rows.filter((r) => !isOut(r) && !r.dropped && financeSeat(r).lean === k && abroadCheck(r).state !== "abroad").length})</option>))}
          {/* the second check (30 Dec 2026): no UK director, no UK finance, no UK bank — marked down, kept here to look over */}
          <option value="down">Marked down: checked, run from abroad ({rows.filter((r) => !isOut(r) && !r.dropped && abroadCheck(r).state === "abroad").length})</option>
        </select>}
        {fresh && <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Found via">
          <option value="">Any source</option>
          {LEAD_SOURCES.map((k) => <option key={k} value={k}>{k} ({rows.filter((r) => !isOut(r) && newLead(r, days) && leadSource(r) === k).length})</option>)}
        </select>}
        {uk && <select value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Order">
          <option value="fit">Fit first, then Now</option>
          <option value="lead_score">Lead score</option>
          <option value="lead_timing">Now first</option>
        </select>}
        <select value={industry} onChange={(e) => setIndustry(e.target.value)} aria-label="Industry">
          <option value="">Any industry ({base.length})</option>
          {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
        {finds && links && <span className="muted">{links}</span>}
      </div>
      {list.slice(0, 200).map((r, i) => (
        <article className="card loss-card" key={r.company_number}>
          <div className="card-top">
            <div className="card-name">
              <span className="call-n">{i + 1}</span>
              <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
              <span className="chip">{industryOf(r)}</span>
              {fresh && <span className="new">Added {addedOn(r)}</span>}
              {(fresh || finds) && <span className="chip" title={r.found_via || undefined}>{leadSource(r)}</span>}
              {finds && freshFind(r).filter((k) => k !== "source").map((k) => <span key={k} className="chip">{FRESH_KINDS.find(([x]) => x === k)[1]}</span>)}
              {foreign && <span className={`chip${financeSeat(r).lean === "abroad" ? " warn" : ""}`}>{financeSeat(r).verdict}</span>}
            </div>
            <div className="loss-fig">
              <b className="call-turnover">{uk ? `Score ${score100(r.lead_score)}` : fitOnly ? `Fit ${r.lead_fit}` : `Now ${r.lead_timing}`}</b>
              <span className="muted">{fitOnly ? `Now ${r.lead_timing || 0}` : `Fit ${r.lead_fit}`} · score {score100(r.lead_score)}</span>
            </div>
          </div>
          {(hidden || finds) && <ul className="call-why">{hiddenFromFilters(r).map((h) => <li key={h.key}><b>{h.label}:</b> {h.text}</li>)}</ul>}
          <ul className="call-why">{half(r, fitOnly ? "fit" : "timing").map(([why, p]) => <li key={why}>{why} <b>{p > 0 ? "+" : "−"}{Math.abs(p)}</b></li>)}</ul>
          {(fresh || finds) && r.found_via && <p className="panel-p muted">Found via {r.found_via_url
            ? <a href={r.found_via_url} target="_blank" rel="noreferrer">{r.found_via}</a> : r.found_via}</p>}
          {!fitOnly && <p className="panel-p muted">Fits because: {half(r, "fit").map(([w]) => w.replace(/ \(.*\)$/, "")).join(" · ")}</p>}
          <div className="card-foot">
            <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { e.preventDefault(); onOpen(r.company_number); }}>Open company page →</a>
            <EmailButton r={r} onEmail={onEmail} />
            <span className="loss-contacted"><ContactedButton number={r.company_number} name={r.company_name} mark={null} onContact={onContact} /></span>
            <VerdictButtons number={r.company_number} />
          </div>
        </article>
      ))}
      {!list.length && <div className="empty">No company fits yet with these filters.</div>}
    </div>
  );
}

// Every factor in a lead's score as a chip (format.js leadFacts): blue for a reason to call now, grey for the right
// company, red for one counting against it — each with its points, the full reason on hover.
// Search every lead from any tab (Zac, 1 Dec 2026: "a search function on the dash where I can search for specific
// leads"): name, number, contact, niche, bank, owner, postcode or his note (format.js searchLeads); each result with its
// score and how he has marked it; Enter or a click opens the company, Escape clears.
function LeadSearch({ rows, notes, marks, onOpen, act }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState("");       // the company picked when the command's words fit more than one
  const [points, setPoints] = useState("");   // a Good lead's points of contact, when the words didn't say
  const [done, setDone] = useState(null);     // the last command carried out: {n, name, labels, before}
  const [busy, setBusy] = useState(false);
  const found = useMemo(() => searchLeads(rows, q, { notes }), [rows, q, notes]);
  // a command (commands.js): Zac, 18 Dec 2026 — "just put … change this to this … like this is meeting booked"
  const cmd = useMemo(() => readCommand(q), [q]);
  const options = useMemo(() => (cmd && !cmd.undo ? commandCompanies(rows, cmd.query, { notes }) : []), [cmd, rows, notes]);
  const target = options.find((r) => r.company_number === pick) || options[0];
  const good = cmd?.actions.find((a) => a.kind === "verdict" && a.verdict === "good");
  const needPoints = Boolean(target && good && !good.contacts && !contactPointsOf(marks.verdicts, target.company_number));
  const ready = Boolean(target && cmd?.actions.length && (!needPoints || points)) && !busy;
  const clear = () => { setQ(""); setPick(""); setPoints(""); };
  const open = (n) => { clear(); onOpen(n); };
  const run = async () => {
    if (!ready) return;
    const n = target.company_number, name = target.company_name;
    const { contacted, verdicts, checks, lists } = marks;
    const before = { mark: contacted[n] || null, verdict: verdicts[n] || null, review: checks[n]?.review || "", list: lists[n]?.list || "", note: notes[n]?.text || "" };
    setBusy(true);
    // one follow-up change for the touches, reply and next date (the Meeting button's own way: first contact if new)
    const change = {};
    for (const a of cmd.actions) {
      if (a.kind === "touch") Object.assign(change, { contacted: true, channel: a.channel });
      if (a.kind === "response") change.response = a.value;
      if (a.kind === "follow") change.follow_up_at = a.day;
    }
    if (Object.keys(change).length) {
      if (!contacted[n] && !change.contacted) change.contacted = true;
      await act.contact(n, { ...change, company_name: name });
    }
    for (const a of cmd.actions) {
      if (a.kind === "verdict") await act.setVerdict(n, a.verdict, a.reason || "", a.rating || 0, a.verdict === "good" ? (a.contacts || points) : "");
      if (a.kind === "review" && checks[n]?.review !== a.value) await act.setReview(n, a.value);
      if (a.kind === "list" && lists[n]?.list !== a.value) await act.setList(n, a.value);
    }
    const lines = cmd.actions.filter((a) => a.kind === "note").map((a) => a.text);
    if (lines.length) await act.saveNote(n, lines.reduce((text, line) => addToNote(text, line), before.note));
    setDone({ n, name, labels: cmd.actions.map(actionLabel), actions: cmd.actions, before });
    setBusy(false);
    clear();
  };
  // back to how it was: the reply, next date, verdict, review, list and note; a touch it logged on a company already
  // contacted stays in that company's history (said so)
  const undo = async () => {
    if (!done) return;
    const { n, before, actions } = done;
    setBusy(true);
    if (actions.some((a) => ["touch", "response", "follow"].includes(a.kind))) {
      await act.contact(n, before.mark ? { response: before.mark.response || "", follow_up_at: before.mark.follow_up_at || "" } : { contacted: false });
    }
    if (actions.some((a) => a.kind === "verdict")) {
      const v = before.verdict;
      await act.setVerdict(n, v?.verdict || null, v?.reason || "", v?.rating || 0, v?.contacts || "");
    }
    const review = actions.find((a) => a.kind === "review");
    if (review && before.review !== review.value) await act.setReview(n, before.review || review.value);   // the same review again clears it
    if (actions.some((a) => a.kind === "list")) await act.setList(n, before.list || null);
    if (actions.some((a) => a.kind === "note")) await act.saveNote(n, before.note);
    setDone({ ...done, undone: true, keptTouch: Boolean(before.mark && actions.some((a) => a.kind === "touch")) });
    setBusy(false);
    clear();
  };
  const onKey = (e) => {
    if (e.key === "Escape") { clear(); return; }
    if (e.key !== "Enter") return;
    if (cmd?.undo) undo();
    else if (cmd) run();
    else if (found[0]) open(found[0].company_number);
  };
  return (
    <div className="lead-search">
      <input type="search" className="input lead-search-input" value={q} onChange={(e) => { setQ(e.target.value); setPick(""); }}
             placeholder="Find a lead — or tell it what happened: “Acme meeting booked”, “Bramble call back Tuesday”…" aria-label="Find a lead, or type a command"
             onKeyDown={onKey} />
      {cmd?.undo && (
        <div className="cmd" role="dialog" aria-label="Undo">
          {done && !done.undone ? <><span>Undo <b>{done.labels.join(" · ")}</b> on {done.name}?</span>
            <span className="cmd-btns"><button className="btn-sm" onClick={undo} disabled={busy}>Undo it</button><button className="linkish" onClick={clear}>Cancel</button></span></>
            : <span className="muted">Nothing to undo — only the last command typed here can be undone this way.</span>}
        </div>)}
      {cmd && !cmd.undo && (
        <div className="cmd" role="dialog" aria-label="Do this?">
          {target ? <>
            <div className="cmd-what">
              <span className="cmd-h">Do this?</span>
              {options.length > 1
                ? <select className="input cmd-co" value={target.company_number} onChange={(e) => setPick(e.target.value)} aria-label="Which company">
                    {options.map((r) => <option key={r.company_number} value={r.company_number}>{r.company_name} · {r.company_number}</option>)}
                  </select>
                : <b>{target.company_name} <span className="muted">· {target.company_number}</span></b>}
              <span className="cmd-marked muted">now: {markLabel(target.company_number, marks)}</span>
            </div>
            <ul className="cmd-acts">{cmd.actions.map((a, i) => <li key={i} className="chip">{actionLabel(a)}</li>)}</ul>
            {needPoints && <ContactPoints value={points} onChange={(k) => setPoints(k || "")} name={target.company_name} placeholder="Points of contact first…" />}
            <span className="cmd-btns">
              <button className="btn-sm cmd-go" onClick={run} disabled={!ready}>{busy ? "Saving…" : "Do it"}</button>
              <button className="linkish" onClick={clear}>Cancel</button>
              <span className="muted cmd-keys">Enter does it · Esc cancels</span>
            </span>
          </> : <span className="muted">No lead matches “{cmd.query || q.trim()}” — type more of the company's name or its number.</span>}
        </div>)}
      {!q && done && (
        <div className={`cmd-done${done.undone ? " undone" : ""}`} role="status">
          {done.undone
            ? <span>Undone on {done.name}{done.keptTouch ? " — the touch it logged stays in the company's history" : ""}.</span>
            : <><span>✓ {done.name}: {done.labels.join(" · ")}</span>
                <button className="linkish" onClick={undo} disabled={busy}>Undo</button>
                <button className="linkish" onClick={() => open(done.n)}>Open company</button></>}
          <button className="linkish cmd-x" onClick={() => setDone(null)} aria-label="Close">×</button>
        </div>)}
      {!cmd && q.trim().length >= 2 && (
        <ul className="lead-search-results" role="listbox" aria-label="Leads found">
          {found.map((r) => (
            <li key={r.company_number} role="option" aria-selected="false">
              <button className="lead-search-hit" onClick={() => open(r.company_number)}>
                <span className="lsh-name">{r.company_name}</span>
                <span className="lsh-meta">{[r.company_number, industryOf(r), r.turnover_gbp ? money(r.turnover_gbp) : "",
                  r.lead_score !== undefined ? `score ${score100(r.lead_score)}` : ""].filter(Boolean).join(" · ")}</span>
                <span className={`lsh-mark${markLabel(r.company_number, marks) === "Not marked" ? "" : " marked"}`}>{markLabel(r.company_number, marks)}</span>
              </button>
            </li>))}
          {!found.length && <li className="lsh-none">No lead matches “{q.trim()}” — it may not be on any list yet.</li>}
        </ul>)}
    </div>
  );
}

// A snapshot of the current list. Count each company once per type and only judgements
// on or after that trigger. A company can qualify through several independent facts.
export function momentFigures(allRows, marks, picks) {
  const selected = new Set(picks.map(({ r }) => r.company_number));
  const counts = new Map();
  const seen = new Set();
  for (const r of allRows) {
    const n = r.company_number;
    if (r.dropped || seen.has(n)) continue;
    seen.add(n);
    for (const { type, day } of callMoments(r)) {
      if (!counts.has(type)) counts.set(type, { type, fired: 0, reached: 0, good: 0, judged: 0 });
      const entry = counts.get(type);
      entry.fired++;
      if (selected.has(n)) entry.reached++;
      const outcome = markClass(n, marks);
      const check = marks.checks[n], verdict = marks.verdicts[n];
      const mark = check?.review ? check : verdict?.verdict ? verdict : marks.lists[n];
      if (!outcome || outcome === "neutral" || mark?.bulk || String(mark?.review_at || mark?.at || "").slice(0, 10) < day) continue;
      entry.judged++;
      if (outcome === "good") entry.good++;
    }
  }
  return [...counts.values()].sort((a, b) => b.fired - a.fired);
}

function MomentFigures({ rows, allRows, contacted, checks, verdicts, lists }) {
  const figures = useMemo(() => {
    const marks = { contacted, checks, verdicts, lists };
    return momentFigures(allRows, marks, todaysPlan(rows, marks, { abroadRows: allRows }).picks);
  }, [rows, allRows, contacted, checks, verdicts, lists]);
  return <details className="block-results">
    <summary>Moments to call · last 14 days</summary>
    <p className="muted">One company per trigger type. In today’s 60 counts current places across all sources.
      Good rates use individual judgements since the trigger, excluding skips.</p>
    {figures.length ? <table className="sheet block-table">
      <thead><tr><th>Trigger</th><th>Fired</th><th>In today’s 60</th><th>Good / judged</th><th>Good rate</th></tr></thead>
      <tbody>{figures.map(f => <tr key={f.type}><td>{f.type}</td><td>{f.fired}</td><td>{f.reached}</td>
        <td>{f.good} / {f.judged}</td><td>{f.judged ? Math.round(100 * f.good / f.judged) + "%" : "–"}</td></tr>)}</tbody>
    </table> : <p>No recent triggers with a record link.</p>}
  </details>;
}

// The card's trigger line (format.js cardTrigger): what kind of lead it is and the record that makes it one.
function CardTrigger({ r }) {
  const t = cardTrigger(r);
  if (!t) return null;
  return (
    <span className={`daily-trigger${t.focus ? " trigger-focus" : ""}`}>
      <b>{t.label}</b>{t.detail ? <> — {t.detail}</> : null}
      {t.url && <> · <a href={t.url} target="_blank" rel="noreferrer">Record ↗</a></>}
    </span>
  );
}

const FACTS_SHOWN = 3;   // the strongest reasons on the card; the rest on "+N more" (9 Dec 2026, the tidy)
function LeadFacts({ r }) {
  const [all, setAll] = useState(false);
  const facts = leadFacts(r);
  if (!facts.length) return null;
  const shown = all ? facts : facts.slice(0, FACTS_SHOWN);
  return (
    <span className="lead-facts" aria-label="Why it ranks here">
      {facts.length > FACTS_SHOWN && <button className="linkish fact-more" onClick={() => setAll(!all)}>{all ? "less" : `+${facts.length - FACTS_SHOWN} more`}</button>}
      {shown.map((f) => (
        <span key={f.why} className={`fact-chip fact-${f.kind}`} title={f.why}>
          {f.text}<b>{f.points > 0 ? "+" : "−"}{Math.abs(f.points)}</b>
        </span>))}
    </span>
  );
}

// One card layout (phase 3, 13 Dec 2026): the same three short lines on every lead card — its FX, who decides it (where
// finance sits and what kind of group owns it) and who to ask for — from the call sheet's own lines (callsheet.js).
const KEY_LINES = [["FX exposure", "FX"], ["Who decides FX", "Decides"], ["Ask for", "Ask for"]];
function KeyLines({ r, note = "" }) {
  const lines = callSheet(r, { note });
  const shown = KEY_LINES.map(([label, short]) => [short, lines.find((l) => l.label === label)?.text]).filter(([, t]) => t);
  if (!shown.length) return null;
  return (
    <span className="key-lines">
      {shown.map(([short, t]) => <span key={short} className="key-line"><b>{short}:</b> {t.length > 150 ? `${t.slice(0, 149)}…` : t}</span>)}
    </span>
  );
}

// Today's list: the best leads not marked yet, one line each — the company, its Companies House page, a Google search
// for it and for its finance director — and four buttons (TODAYS_MARKS); a mark takes it off and the next moves up.
// Keys on Today (13 Dec 2026, Zac: "day-to-day impacts at number 1" — about 65 marks a day): ↓/↑ or j/k move, 1–9 mark in
// the buttons' order, Enter opens, g Googles it, f searches for its FD, u undoes the last mark, Esc cancels. After ✓ (1):
// its points of contact by number (1–6, the dropdown's order), then how good, 1–4. Never while typing in a box.
const TYPING = (el) => el && (el.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
// moves: the New FD & PE tab (29 Dec 2026) — the same cards, marks and keys as Today, its list every new finance director
// and new owner on the leads in the window picked, newest first
function TodaysList({ password, onSearchTab, rows, allRows = rows, contacted, checks, verdicts, lists, onOpen, setVerdict, setReview, setList, notes = {}, saveNote, onWrap, onFinish, status = null, moves = false, known = null,
  onSendout = null, onSendoutSet = new Set(), sendoutBatches = null, setFdBased = null }) {
  // "Add to send-out" (29 Dec 2026): one lead from its card, or every lead marked good today from the top
  const [sendoutNote, setSendoutNote] = useState({});   // {number | "all": "saving" | "added" | error}
  const addSendout = async (key, numbers) => {
    setSendoutNote((s) => ({ ...s, [key]: "saving" }));
    const got = await onSendout(numbers);
    setSendoutNote((s) => ({ ...s, [key]: got.error || `added:${got.week}:${numbers.length}` }));
  };
  const goodToday = useMemo(() => (sendoutBatches ? goodMarkedToday(verdicts, sendoutBatches) : []), [verdicts, sendoutBatches]);
  const sendoutLink = (r) => {
    const n = r.company_number, st = sendoutNote[n];
    if (!onSendout) return null;
    if (onSendoutSet.has(n)) return <span className="muted" title="On a send-out list already (or sent a gift)">On send-out ✓</span>;
    if (st && st !== "saving" && !st.startsWith("added")) return <span className="save-error">{st}</span>;
    return <button className="linkish" disabled={st === "saving" || !sendoutBatches} onClick={() => addSendout(n, [n])}
      title={`Put ${r.company_name} on this week's gift send-out (next week's if this week's is marked sent)`}>Add to send-out</button>;
  };
  const [moveDays, setMoveDays] = useState(MOVES_DEFAULT_DAYS);
  const [moveType, setMoveType] = useState("");
  const [moveSort, setMoveSort] = useState("new");   // newest first, or most likely run from the UK first (29 Dec 2026)
  const movesNow = useMemo(() => (moves ? movesList(allRows, { contacted, checks, verdicts, lists }, { days: moveDays, type: moveType, sort: moveSort }) : []),
    [moves, allRows, contacted, checks, verdicts, lists, moveDays, moveType, moveSort, known]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(TODAYS_LIST);
  const [last, setLast] = useState(null);   // the last mark, to undo: {number, name, key, rating?}
  const [rating, setRatingFor] = useState("");   // the company whose ✓ asked "how good?" (1–4) and its points of contact
  const [points, setPoints] = useState("");
  const [focusNo, setFocusNo] = useState("");   // the lead the keys act on; shown once a key is used
  const [keys, setKeys] = useState(false);
  const alarms = useMemo(() => todayAlarms(status), [status]);
  const all = useMemo(() => todaysList(rows, { contacted, checks, verdicts, lists }), [rows, contacted, checks, verdicts, lists]);
  const done = markedToday({ checks, verdicts, lists });
  // Ranked (one list, best first) or Blocks of 20 (TEST_BLOCKS: one block a kind of lead, to see which kind works best)
  // Blocks every morning (Zac, 29 Nov 2026: "get the list ready tomorrow with 20 from each … recurring" — he chose the
  // blocks of each kind): a switch to Ranked holds for the rest of that day only.
  const today = new Date().toISOString().slice(0, 10);
  // the block picked on the row (remembered for the day); "" is the first with leads in it
  const [picked, setPicked] = useState(() => {
    try { const s = JSON.parse(localStorage.getItem("fx-today-pick-day-2") || "{}"); return s.day === today ? s.pick || "plan" : "plan"; } catch { return "plan"; }
  });
  const choose = (k) => { setPicked(k); try { localStorage.setItem("fx-today-pick-day-2", JSON.stringify({ pick: k, day: today })); } catch { /* storage off */ } };
  // Today's 60 (13 Dec 2026): every block as a source, places by his hit rate on each — the list he works first
  const plan = useMemo(() => todaysPlan(rows, { contacted, checks, verdicts, lists }, { abroadRows: allRows }), [rows, allRows, contacted, checks, verdicts, lists]);
  // the self-check (phase 4): each source lately, and whether the "probably open" hint has earned its place
  const health = useMemo(() => sourceHealth(allRows, { contacted, checks, verdicts, lists }, plan), [allRows, contacted, checks, verdicts, lists, plan]);
  const hint = useMemo(() => openHint(allRows, { checks, verdicts, lists }), [allRows, checks, verdicts, lists]);
  const blocks = useMemo(() => todaysBlocks(rows, { contacted, checks, verdicts, lists }, undefined, { abroadRows: allRows }), [rows, allRows, contacted, checks, verdicts, lists]);
  const [since, setSince] = useState("today");
  const sinceDay = since === "today" ? new Date().toISOString().slice(0, 10) : since === "week" ? new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10) : "";
  const results = useMemo(() => blockResults(allRows, { checks, verdicts, lists }, sinceDay), [allRows, checks, verdicts, lists, sinceDay]);   // every lead: the owned-abroad blocks' too
  const labelOf = (key, k = 0) => `${TODAYS_MARKS.find(([x]) => x === key)[2]}${k ? ` ${stars(k)}` : ""}`;
  const mark = (r, key, k = 0) => {
    const n = r.company_number;
    if (key === "good" && !k) { setRatingFor(n); setPoints(""); return; }   // ✓ first asks its points of contact and how good it is
    setRatingFor("");
    if (key === "good") setVerdict(n, "good", "", k, points);
    else if (key === "small") setVerdict(n, "not_fit", "Not enough FX");   // the desk's measure: £5m+ FX a year (25 Nov 2026)
    else if (key === "call" || key === "email") setList(n, key);
    else setReview(n, key);   // research / open / abroad / skip / later
    setLast({ number: n, name: r.company_name, key, rating: k });
  };
  const undo = () => {
    if (!last) return;
    if (last.key === "good" || last.key === "small") setVerdict(last.number, null);
    else if (last.key === "call" || last.key === "email") setList(last.number, null);
    else setReview(last.number, last.key);   // the same review again clears it
    setLast(null);
  };
  const open = (e, n) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  // the four mark buttons; ✓ turns them into its points of contact (a must, 8 Dec 2026) and how good it is, 1–4
  const markBtns = (r) => (rating === r.company_number
    ? <span className="daily-btns rate-ask" role="group" aria-label={`Points of contact and how good is ${r.company_name}?`}>
        <ContactPoints value={points} onChange={(k) => setPoints(k || "")} name={r.company_name} placeholder="Points of contact first…" />
        <span className="rate-q">How good?{keys && <span className="muted"> (keys: contact 1–6, then 1–4)</span>}</span>
        {RATINGS.map(([k, st, label]) => (
          <button key={k} className="rate-btn" disabled={!points} title={points ? `${k} — ${label}` : "Pick its points of contact first"}
                  aria-label={`${k} of ${MAX_RATING}, ${label}: ${r.company_name}`} onClick={() => mark(r, "good", k)}>
            <b>{k}</b><span aria-hidden="true">{st}</span></button>))}
        <button className="linkish" onClick={() => setRatingFor("")}>cancel</button>
      </span>
    : <span className="daily-btns" role="group" aria-label={`Mark ${r.company_name}`}>
        {TODAYS_MARKS.map(([k, sym, label]) => (
          <button key={k} className={`dot-btn dot-${k}`} title={k === "good" ? `${label} — then its points of contact and a rating 1–4` : label} aria-label={`${label}: ${r.company_name}`} onClick={() => mark(r, k)}>{sym}</button>))}
      </span>);
  const niches = useTodaysNiches(password);
  const listedNums = useMemo(() => new Set(allRows.filter((r) => !r.dropped).map((r) => r.company_number)), [allRows]);
  const blocks4 = useMemo(() => TODAYS_NICHES.map((n) => { const s = niches.resultFor(n);
    return { niche: n, ...s, nb: nicheBlock(allRows, { contacted, checks, verdicts, lists }, s.result, listedNums, n) }; }),
  [allRows, contacted, checks, verdicts, lists, listedNums, niches.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const picks = [
    { key: "plan", short: `Your ${plan.picks.length}`, n: plan.picks.length, note: "Your best leads today: every source, places by how often each has given you a good lead" },
    ...blocks4.filter(({ niche, search, result, nb }) => nb.leads.length || nb.fresh.length || (niche.search && (!niches.loaded || !search || !result)))
      .map((b) => ({ key: `niche:${b.niche.name}`, short: b.niche.name, n: b.nb.leads.length + b.nb.fresh.length, note: `Today's niche: ${b.niche.name}`, niche: b })),
    ...blocks.filter((b) => b.rows.length).map((b) => ({ key: b.key, short: b.label.replace(/^This week(?:'s niche)?: (.)/, (m, c) => c.toUpperCase()), n: b.rows.length, note: b.note, block: b })),
    { key: "ranked", short: "All, ranked", n: all.length, note: "Every lead you haven't marked, best first" },
  ];
  const pickNow = picks.find((p) => p.key === picked) || picks.find((p) => p.n) || picks[picks.length - 1];
  // the leads on screen, in order — what the keys move through
  const visible = moves ? movesNow.map((x) => x.r) : pickNow?.key === "plan" ? plan.picks.map((x) => x.r) : pickNow?.block ? pickNow.block.rows
    : pickNow?.niche ? [...pickNow.niche.nb.leads, ...pickNow.niche.nb.fresh] : pickNow?.key === "ranked" ? all.slice(0, shown) : [];
  const focused = visible.some((r) => r.company_number === focusNo) ? focusNo : visible[0]?.company_number || "";
  const keyState = useRef({});
  keyState.current = { visible, focused, rating, points, mark, undo, onOpen, keys };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || TYPING(e.target)) return;
      const { visible: vis, focused: f, rating: rt, points: pt, mark: mk, undo: un, onOpen: op } = keyState.current;
      const i = vis.findIndex((r) => r.company_number === f), r = vis[i];
      const go = (j) => { const n = vis[Math.max(0, Math.min(vis.length - 1, j))]?.company_number; if (n) { setFocusNo(n); setKeys(true);
        setTimeout(() => document.getElementById(`today-${n}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0); } };
      const next = () => { const n = vis[i + 1]?.company_number || vis[i - 1]?.company_number || ""; setFocusNo(n); };
      const k = e.key;
      const first = !keyState.current.keys;   // the first move only shows where the keys are
      if (k === "ArrowDown" || k === "j") { e.preventDefault(); go(first ? i : i + 1); return; }
      if (k === "ArrowUp" || k === "k") { e.preventDefault(); go(first ? i : i - 1); return; }
      if (!r) return;
      setKeys(true);
      if (k === "Escape") { setRatingFor(""); return; }
      if (rt === r.company_number && /^[1-6]$/.test(k)) {   // after ✓: its points of contact, then how good
        e.preventDefault();
        if (!pt) setPoints(CONTACT_POINTS[Number(k) - 1]?.[0] || "");
        else if (Number(k) <= MAX_RATING) { mk(r, "good", Number(k)); next(); }
        return;
      }
      if (/^[1-9]$/.test(k)) { e.preventDefault(); const key = TODAYS_MARKS[Number(k) - 1]?.[0]; if (!key) return; mk(r, key); if (key !== "good") next(); return; }
      if (k === "Enter") { e.preventDefault(); op(r.company_number); return; }
      if (k === "g") { window.open(googleCompany(r), "_blank", "noopener"); return; }
      if (k === "f") { window.open(googleFd(r), "_blank", "noopener"); return; }
      if (k === "l") { const m = linkedinFor(r, ""); navigator.clipboard?.writeText(m.text).catch(() => {}); window.open(m.url, "_blank", "noopener"); return; }
      if (k === "u") un();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // a company the customs records show trading the kit but not on the lists yet: the same row, from what the search knows
  const traderRow = (r, i) => (
          <li className={`daily-row${keys && focused === r.company_number ? " kb-focus" : ""}${rating === r.company_number ? " rating" : ""}`} key={r.company_number} id={`today-${r.company_number}`}>
            <span className="daily-n">{i + 1}</span>
            <div className="daily-main">
              <span className="daily-name">
                <a className="co" href={chCompanyUrl(r.company_number)} target="_blank" rel="noreferrer">{r.company_name}</a>
                <span className="chip" title="Not on the lists yet: the finder checks it next">New</span>
              </span>
              <span className="daily-trigger"><b>Customs records:</b> {nicheTradeLine(r)}</span>
              <span className="daily-sub">{[industryOf({ sic_codes: r.sic_codes }), r.turnover_gbp ? money(r.turnover_gbp) : "", `${r.accounts_category} accounts`, r.filed_fx_score ? `FX proof ${r.filed_fx_score}` : ""].filter(Boolean).join(" · ")}</span>
              <span className="daily-links">
                <span className="daily-number" title="Companies House number">{r.company_number}</span>
                <a href={googleCompany(r)} target="_blank" rel="noreferrer">Google it ↗</a>
                <a href={googleFd(r)} target="_blank" rel="noreferrer">Check for FD ↗</a>
                <LinkedInButton r={r} note={notes[r.company_number]?.text || ""} />
              </span>
              <LineNote note={notes[r.company_number]} onSave={(text) => saveNote(r.company_number, text)} r={r} />
            </div>
            {markBtns(r)}
          </li>
  );
  const row = (r, i, why = null) => (
          <li className={`daily-row${keys && focused === r.company_number ? " kb-focus" : ""}${rating === r.company_number ? " rating" : ""}`} key={r.company_number} id={`today-${r.company_number}`}>
            <span className="daily-n">{i + 1}</span>
            <div className="daily-main">
              <span className="daily-name">
                <a className="co" href={companyPath(r.company_number)} onClick={(e) => open(e, r.company_number)}>{r.company_name}</a>
                {r.lead_score !== undefined && <span className="daily-score" title={`Score ${score100(r.lead_score)} out of 100: better than ${score100(r.lead_score)}% of all the leads ranked`}>{score100(r.lead_score)}</span>}
              </span>
              {why?.node || (why ? <span className="daily-trigger trigger-focus"><b>{why.label}</b> — {why.detail}</span> : <CardTrigger r={r} />)}
              <span className="daily-sub">{[industryOf(r), r.turnover_gbp ? `${money(r.turnover_gbp)}${r.turnover_basis === "group" ? " (group)" : ""}` : "no turnover filed", fxSizeLabel(r)].filter(Boolean).join(" · ")}
                {hint.on && hint.predict(r) >= OPEN_HINT.threshold && <span className="chip chip-double" title="A hint from your own marks: companies like this were mostly already open. Your mark decides.">Probably open</span>}</span>
              <KeyLines r={r} note={notes[r.company_number]?.text || ""} />
              <LeadFacts r={r} />
              <span className="daily-links">
                <span className="daily-number" title="Companies House number">{r.company_number}</span>
                <a href={googleCompany(r)} target="_blank" rel="noreferrer">Google it ↗</a>
                <a href={googleFd(r)} target="_blank" rel="noreferrer">Check for FD ↗</a>
                <LinkedInButton r={r} note={notes[r.company_number]?.text || ""} />
                {sendoutLink(r)}
              </span>
              <LineNote note={notes[r.company_number]} onSave={(text) => saveNote(r.company_number, text)} r={r} />
            </div>
            {markBtns(r)}
          </li>
  );
  return (
    <div className="list daily">
      <div className="daily-head">
        <span className="muted">{all.length.toLocaleString()} waiting{done ? ` · ${done} marked today` : ""} — a mark takes the company off.
          {onWrap && <> <button className="linkish" onClick={onWrap}>Your day so far →</button></>}</span>
        <details className="daily-key-box"><summary>What the buttons mean</summary>
        <span className="daily-key">{TODAYS_MARKS.map(([k, sym, label], i) => (
          <span key={k}><kbd>{i + 1}</kbd><span className={`dot-btn dot-${k} dot-key`} aria-hidden="true">{sym}</span>{label}</span>))}</span>
        <span className="daily-key">Keys: <kbd>↓</kbd>/<kbd>↑</kbd> move · <kbd>1</kbd>–<kbd>9</kbd> mark · after ✓, contact <kbd>1</kbd>–<kbd>6</kbd> then <kbd>1</kbd>–<kbd>4</kbd> ·
          <kbd>Enter</kbd> open · <kbd>g</kbd> Google · <kbd>f</kbd> find FD · <kbd>l</kbd> LinkedIn (note copied) · <kbd>u</kbd> undo · <kbd>Esc</kbd> cancel</span></details>
        <MomentsExport password={password} />
        <ZintButton rows={visible} name="today" />
        {onSendout && !moves && (() => {
          const st = sendoutNote.all || "";
          const [, week, k] = st.startsWith("added") ? st.split(":") : [];
          return <>
            {goodToday.length > 0 && <button className="btn-sm" disabled={st === "saving"} title="Every lead you marked ✓ good today, onto this week's gift send-out"
              onClick={() => { if (window.confirm(`Add the ${goodToday.length} lead${goodToday.length === 1 ? "" : "s"} you marked good today to the send-out?`)) addSendout("all", goodToday); }}>
              Add today's {goodToday.length} good lead{goodToday.length === 1 ? "" : "s"} to send-out</button>}
            {week && <span className="muted" role="status">{k} added to the send-out for the week of {weekLabel(week)} — on the Send-out tab.</span>}
            {st && st !== "saving" && !week && <span className="save-error" role="alert">{st}</span>}
          </>;
        })()}
        {onFinish && <button className="btn-sm wrap-primary" onClick={onFinish} title="Compile today's report and a document of the good leads to paste into Notion">Finish day</button>}
      </div>
      {alarms.length > 0 && <div className="today-alarm" role="alert">
        {alarms.map((a) => <div key={a.label}>⚠ <b>{a.label}:</b> {a.text}{a.run && <> · <a href={a.run} target="_blank" rel="noreferrer">the run ↗</a></>}</div>)}
      </div>}
      {last && <div className="daily-undo" role="status">{last.name}: {labelOf(last.key, last.rating)}. <button className="linkish" onClick={undo}>Undo</button></div>}
      {moves && <>
        <div className="filters filings-bar">
          <div className="seg" role="group" aria-label="Which changes">
            {[["", "All"], ...Object.entries(MOVE_TYPES)].map(([k, l]) => (
              <button key={k || "all"} className={moveType === k ? "on" : ""} aria-pressed={moveType === k} onClick={() => setMoveType(k)}>{l}</button>))}
          </div>
          <div className="seg" role="group" aria-label="How recent">
            {MOVES_DAYS.map((d) => (
              <button key={d} className={moveDays === d ? "on" : ""} aria-pressed={moveDays === d} onClick={() => setMoveDays(d)}>{d} days</button>))}
          </div>
          <div className="seg" role="group" aria-label="Order">
            {[["new", "Newest first"], ["uk", "Most likely UK-run first"]].map(([k, l]) => (
              <button key={k} className={moveSort === k ? "on" : ""} aria-pressed={moveSort === k} onClick={() => setMoveSort(k)}>{l}</button>))}
          </div>
        </div>
        <p className="muted block-note">{movesNow.length} leads with a new finance director or a new owner in the last {moveDays} days, {moveSort === "uk" ? "most likely run from the UK first" : "newest first"}.
          Each has a score out of 100 for how likely its finance is run from the UK, from its owner, its bank, its own hedging, its board
          and where the new FD lives; an estimate from public records, with its reasons.
          A new FD or owner usually reviews the bank and how the business handles currency in their first 100 days: call early.
          Not on your lists yet? See <b>New money</b> beside this tab.</p>
        <ol className="daily-rows">{movesNow.map(({ r, moves: ms, uk, fd }, i) => row(r, i, { node: (
          <span className="daily-trigger trigger-focus moves-line">
            <span><b className={`uk-run uk-run-${uk.score >= UK_RUN.likely ? "yes" : uk.score <= UK_RUN.unlikely ? "no" : "ask"}`}>UK-run {uk.score}/100</b> {uk.band}
              <details className="uk-run-why"><summary>Why</summary><ul>{uk.why.map(([t, p]) => <li key={t}>{p > 0 ? "+" : ""}{p} {t}</li>)}</ul></details></span>
            {ms.map((m) => <span key={m.type}><b>{m.label}</b> {agoLabel(m.ago)} — {m.detail} · <a href={m.url} target="_blank" rel="noreferrer">Record ↗</a>
              {/* the new FD by name on LinkedIn (29 Dec 2026, Zac: "have it naming the new FD etc with a LinkedIn link"): a search, made not fetched */}
              {m.type === "fd" && m.kind !== "fd_left" && <> · <a href={fdProfile(m, r) || linkedinPeople(m.person, r)} target="_blank" rel="noreferrer"
                title={m.person ? `Search LinkedIn for ${m.person} at ${r.company_name}` : `Search LinkedIn for ${r.company_name}'s finance director`}>
                {m.person ? `${m.person} on LinkedIn ↗` : "Find the FD on LinkedIn ↗"}</a>
                {m.named && <span className="muted"> (named from {m.named})</span>}</>}</span>)}
            {/* where the new FD is based (29 Dec 2026, Zac: "a simple Google search … it will appear on LinkedIn. It'll be either UK or
                America"): he searches, reads it, and clicks — the score takes his answer over the register's */}
            {fd && setFdBased && <span className="fd-based">Based: {["UK", "US"].map((k) => (
              <button key={k} className={`btn-xs${checks[r.company_number]?.fd_based === k ? " on" : ""}`} aria-pressed={checks[r.company_number]?.fd_based === k}
                title={`The new FD is based in the ${FD_BASED_NAME[k]}`} onClick={() => setFdBased(r.company_number, checks[r.company_number]?.fd_based === k ? null : k)}>{k}</button>))}
              {" "}{checks[r.company_number]?.fd_based ? <span className="muted">you checked</span> : fd.based ? <span className="muted">register: {fd.based}</span> : null}
              {" · "}<a href={fdWhereSearch(fd.person, r)} target="_blank" rel="noreferrer" title="A Google search for their LinkedIn, which shows where they're based">Check on Google ↗</a></span>}
          </span>) }))}</ol>
        {!movesNow.length && <div className="empty">No new finance directors or owners on your unmarked leads in the last {moveDays} days{moveDays < 120 ? " — try a longer window" : ""}.</div>}
      </>}
      {!moves && <>
      {/* One block at a time, picked from one row (9 Dec 2026, Zac: "it's the sub categories"): today's niches, the blocks
          of each kind, and the whole list ranked — not nine sections stacked down the page */}
      <div className="seg today-pick" role="group" aria-label="Which leads">
        {picks.map((p) => (
          <button key={p.key} className={pickNow?.key === p.key ? "on" : ""} aria-pressed={pickNow?.key === p.key} onClick={() => choose(p.key)}
                  title={p.note || ""}>{p.short} <span className="tab-n">{p.n}</span></button>))}
      </div>
      {pickNow?.key === "plan" && <>
        <p className="muted block-note">Today: {plan.picks.length} — {plan.sources.filter((x) => x.places).map((x) => `${x.places} ${x.label.replace(/^This week: /, "")}`).join(" · ")}.
          The blocks above show each source in full.</p>
        <details className="block-results">
          <summary>How the {plan.picks.length} were chosen</summary>
          <table className="sheet block-table">
            <thead><tr><th>Source</th><th title="Good lead, not for us or already open — skips aside">You judged</th><th>Good</th><th title="Good out of judged; a source with few marks leans to your overall rate">Good rate</th><th title="The last 14 days against its own record">Lately</th><th>Places today</th><th>Waiting</th></tr></thead>
            <tbody>{plan.sources.filter((x) => x.niche).map((x) => (
              <tr key={x.key}><td>{x.label}</td><td>{x.judged}</td><td>{x.good}</td><td><b>{Math.round(x.smoothed * 100)}%</b> ({Math.round(x.rate * 100)}% raw)</td>
                <td className="health-rising">Promoted</td><td>{x.places}</td><td>{x.available}</td></tr>))}
              {health.map((hh) => { const x = plan.sources.find((y) => y.key === hh.key);
              return (
              <tr key={hh.key}><td>{hh.label}</td><td>{x ? x.judged : "–"}</td><td>{x ? x.good : "–"}</td>
                <td>{x ? <><b>{Math.round(x.smoothed * 100)}%</b>{x.rate !== null && Math.round(x.rate * 100) !== Math.round(x.smoothed * 100) ? ` (${Math.round(x.rate * 100)}% raw)` : ""}</> : hh.rate === null ? "–" : `${Math.round(hh.rate * 100)}%`}</td>
                <td className={`health-${hh.status}`} title={hh.recentRate === null ? "" : `${Math.round(hh.recentRate * 100)}% good on the ${hh.recentJudged} you judged in the last 14 days`}>
                  {{ ok: "Steady", rising: "↑ Rising", slipping: "↓ Slipping", dry: "Dry — none left", untested: "Untested" }[hh.status]}</td>
                <td>{x ? x.places : 0}</td><td>{hh.available}</td></tr>); })}
            </tbody>
          </table>
          <p className="muted panel-p">Your overall rate is {Math.round(plan.overall * 100)}%. Places follow each source's rate squared, every source keeps {TODAY_PLAN.floor} so it's still tested,
            and a source with few marks counts {TODAY_PLAN.prior} at your overall rate until it has its own. It re-weighs itself as you mark.</p>
          <p className="muted panel-p">Rising niches: a niche joins the 60 by itself once you've judged {RISING.minJudged}+ of its leads, {RISING.minGood}+ of them good, at {RISING.lift}× your usual rate
            — the best {RISING.max} at once, up to {RISING.cap} places each — and leaves when its last {RISING.recentDays} days fall under your usual rate.
            {plan.rising.retired.length > 0 ? ` Retired lately: ${plan.rising.retired.map((x) => x.niche).join(", ")}.` : ""}</p>
          <p className="muted panel-p">“Probably open” hint: <b>{hint.on ? "on" : "off"}</b>{hint.tested ? <> — tested on your newest {hint.tested} marks, it was right {Math.round(hint.right * 100)}% of the
            time against {Math.round(hint.base * 100)}% already open overall. It turns itself on when it's {Math.round(OPEN_HINT.lift * 100)} points better than that, and never moves or hides a lead.</> : " — not enough of your marks to test it yet."}</p>
        </details>
        <ol className="daily-rows">{plan.picks.map(({ r, source, label }, i) => {
          const n = source.startsWith("niche:") ? plan.rising.promoted.find((x) => `niche:${x.niche}` === source) : null;
          return row(r, i, n ? { label, detail: `you've marked ${n.good} of its ${n.judged} good (${Math.round(n.rate * 100)}%, your usual ${Math.round(plan.rising.usual * 100)}%)` } : null);
        })}</ol>
        {!plan.picks.length && <div className="empty">Nothing left to mark today — every source is empty.</div>}
      </>}
      {pickNow?.niche && (() => { const { niche, search, result, nb } = pickNow.niche; return (
      <section className="daily-block">
        <p className="muted block-note">{niche.note}
          {result && <> · {result.counts.sized} sized companies trade the kit, {result.counts.new_sized} not on the lists · <button className="linkish" onClick={onSearchTab}>all {result.counts.companies} on Niche search →</button></>}</p>
        {(nb.leads.length > 0 || nb.fresh.length > 0) && <ol className="daily-rows">{nb.leads.map((r, i) => row(r, i))}{nb.fresh.map((r, i) => traderRow(r, nb.leads.length + i))}</ol>}
        {!niche.search ? (!nb.leads.length && <div className="empty">{niche.empty || "Nothing left to mark in this niche today."}</div>)
          : !niches.loaded ? <div className="empty">Loading…</div>
          : !search ? <div className="empty">Not searched yet. <button className="btn-sm" disabled={niches.asking === niche.name} onClick={() => niches.ask(niche)}>{niches.asking === niche.name ? "Asking…" : "Search the customs records"}</button></div>
          : !result ? <div className="empty">Searching the customs records — the companies trading the kit arrive with the next Niche search run (hourly).</div>
          : !nb.leads.length && !nb.fresh.length && <div className="empty">Nothing left to mark in this niche today.</div>}
      </section>); })()}
      {pickNow?.block && (
        <section className="daily-block">
          {pickNow.block.note && <p className="muted block-note">{pickNow.block.note}</p>}
          <ol className="daily-rows">{pickNow.block.rows.map((r, i) => row(r, i))}</ol>
        </section>)}
      {pickNow?.key === "ranked" && <>
      <ol className="daily-rows">
        {all.slice(0, shown).map((r, i) => row(r, i))}
      </ol>
      {all.length > shown && <button className="btn-sm daily-more" onClick={() => setShown(shown + TODAYS_LIST)}>Show {TODAYS_LIST} more</button>}
      {!all.length && <div className="empty">Nothing left to mark — every ranked lead has a mark.</div>}
      </>}
      <details className="block-results">
        <summary>How each block is doing</summary>
        <div className="seg" role="group" aria-label="Marked since">
          {[["today", "Today"], ["week", "Last 7 days"], ["all", "All time"]].map(([k, l]) => <button key={k} className={since === k ? "on" : ""} onClick={() => setSince(k)}>{l}</button>)}
        </div>
        <table className="sheet block-table">
          <thead><tr><th>Block</th><th>Marked</th><th title="Good lead, research harder, added to yours">New prospects</th><th title="Open lead or on a list">Already open</th><th title="Not enough FX or owned abroad">Not for us</th><th title="No FD found">Skipped</th><th title="New prospects out of those judged (skips aside)">Good %</th></tr></thead>
          <tbody>{results.map((b) => (
            <tr key={b.key}><td>{b.label}</td><td>{b.marked}</td><td>{b.good}</td><td>{b.taken}</td><td>{b.bad}</td><td>{b.neutral}</td><td><b>{b.rate === null ? "–" : `${b.rate}%`}</b></td></tr>))}
          </tbody>
        </table>
        <p className="muted panel-p">A company counts in every block whose sign it has, read from the lead again — nothing extra is saved. Mark the blocks evenly for a fair test.</p>
      </details>
      </>}
    </div>
  );
}

// Your day (Zac, 23 Nov 2026: "a tracker of what I do each day … like a Spotify Wrapped of the day"): the day's marks
// told as a few big facts — how many leads, how he marked them, the sectors that worked and didn't, the best find, his
// pace, the day against the others, and what else got done. Worked out in the browser from his marks' own times
// (`dayWrap`, src/accounts/wrapped.js); any earlier day by the arrows or by clicking its column.
const WRAP_ICON = { good: ["✓", "good"], research: ["?", "research"], later: ["↻", "later"], open: ["●", "open"], call: ["☎", "call"], mine: ["★", "open"],
  email: ["✉", "call"], post: ["✉", "call"], smallfx: ["✕", "small"], small: ["✕", "small"], abroad: ["✈︎", "abroad"], notfit: ["✕", "small"], skip: ["»", "skip"] };
const WRAP_BY = [["sector", "Sectors"], ["niche", "Niches"], ["source", "Where they came from"]];
function WrapIcon({ kind }) {
  const [sym, cls] = WRAP_ICON[kind] || ["•", "skip"];
  return <span className={`dot-btn dot-${cls} dot-key`} aria-hidden="true">{sym}</span>;
}
const clock = (d) => (d ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
// One of the day's tables (depthTables in wrapped.js): counts, share of the day and kept %, with a small meter on kept %.
const WIDE_TABLES = new Set(["sector", "signals", "niche"]);
function DepthTable({ t }) {
  const last = t.head.length - 1;
  const cls = (i) => [i ? "num" : "", t.minor?.includes(i) ? "minor" : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`depth${WIDE_TABLES.has(t.key) ? " depth-wide" : ""}`}>
      <h4>{t.title}</h4>
      {t.note && <p className="depth-note">{t.note}</p>}
      <div className="depth-scroll">
        <table className="depth-table">
          <thead><tr>{t.head.map((h, i) => <th key={i} className={cls(i)}>{h}</th>)}</tr></thead>
          <tbody>{t.rows.map((r, i) => (
            <tr key={i}>{r.cells.map((c, j) => (
              <td key={j} className={cls(j)}>
                {j === last && t.meter && r.rate != null
                  ? <span className="depth-rate"><span className="depth-meter" aria-hidden="true"><span style={{ width: `${Math.round(100 * r.rate)}%` }} /></span>{c}</span>
                  : c}
              </td>))}
            </tr>))}
          </tbody>
          {t.foot && <tfoot><tr>{t.foot.map((c, i) => <th key={i} className={cls(i)}>{c}</th>)}</tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
const span = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
function YourDay({ rows, contacted, checks, verdicts, lists, notes = {}, onOpen, onBack, startReport = false, onReportClosed }) {
  const today = localDay(new Date().toISOString());
  const [day, setDay] = useState(today);
  const [by, setBy] = useState("sector");
  const [tip, setTip] = useState(null);   // the hovered / focused day column
  const [copied, setCopied] = useState(false);
  const w = useMemo(() => dayWrap(rows, { checks, verdicts, lists, contacted, notes }, day), [rows, checks, verdicts, lists, contacted, notes, day]);
  // Finish day: the day's report and its good leads as one document — copied for Notion (formatted, with the Markdown
  // underneath), downloaded as a .md file, or the good leads in Excel. Worked out from the marks; nothing is saved.
  const [report, setReport] = useState(!!startReport);
  const [docNote, setDocNote] = useState("");
  const reportRef = useRef(null);
  const rep = useMemo(() => (report ? dayReport(w, notes, { verdicts }) : null), [report, w, notes, verdicts]);
  const tables = useMemo(() => depthTables(w).filter((t) => t.key !== "marks"), [w]);
  useEffect(() => () => onReportClosed?.(), []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (report) reportRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [report]);
  const closeReport = () => { setReport(false); onReportClosed?.(); };
  const flash = (text) => { setDocNote(text); setTimeout(() => setDocNote(""), 3000); };
  const copyDoc = async () => {
    const md = reportMarkdown(rep);
    try {
      if (window.ClipboardItem && navigator.clipboard?.write) {
        await navigator.clipboard.write([new window.ClipboardItem({ "text/html": new Blob([reportHtml(rep)], { type: "text/html" }), "text/plain": new Blob([md], { type: "text/plain" }) })]);
      } else await navigator.clipboard.writeText(md);
      flash("Copied — paste it into Notion");
    } catch {
      try { await navigator.clipboard.writeText(md); flash("Copied — paste it into Notion"); } catch { flash("Couldn't copy here — use Download"); }
    }
  };
  const downloadDoc = () => {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([reportMarkdown(rep)], { type: "text/markdown" })), download: `fx-day-${day}.md` });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const REPORT_COLUMNS = ["mark", "rating", "company_name", "company_number", "industry", "turnover_gbp", "lead_score", "website", "why_good", "brief", "key_findings", "note", "marked_at", "companies_house"];
  const excelDoc = () => downloadSheet(rep.keepers.map((it) => ({ mark: it.mark, rating: it.rating || "", company_name: it.name, company_number: it.number, industry: it.industry,
    turnover_gbp: it.turnover, lead_score: score100(it.lead_score), website: it.website, why_good: it.why, brief: it.brief, key_findings: it.findings.join(" | "), note: it.note, marked_at: it.at,
    companies_house: it.url })),
  columnsFor(REPORT_COLUMNS, { rating: "Rating (1–4)", company_name: "Company", company_number: "Companies House number", turnover_gbp: "Turnover (£)", lead_score: "Score",
    why_good: "Why it's a good lead", key_findings: "Key findings", marked_at: "Marked at", companies_house: "Companies House" }, ["rating", "turnover_gbp", "lead_score"]), `fx-good-leads-${day}.xlsx`, "Good leads");
  const isToday = day === today;
  const PCT = (x) => `${w.looked ? Math.round((100 * x) / w.looked) : 0}%`;
  const bars = OUTCOMES.filter(([k]) => w.counts[k]);
  const barMax = Math.max(1, ...bars.map(([k]) => w.counts[k]));
  const colMax = Math.max(1, ...w.history.map((h) => h.count));
  const vs = w.before.count ? w.looked - w.before.count : null;
  const top = w.worked[by][0], flop = w.didnt[by][0];
  const thing = { sector: "sector", niche: "niche", source: "best source" }[by];
  const copy = async () => {
    try { await navigator.clipboard.writeText(wrapText(w)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard: nothing to do */ }
  };
  const open = (e, n) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  const scoreLine = w.scores.keep != null && w.scores.drop != null
    ? (w.scores.keep > w.scores.drop + 2 ? "The score is pointing the right way."
      : w.scores.drop > w.scores.keep + 2 ? "The score liked some you didn't — your marks are teaching it."
        : "The score couldn't tell them apart today — your marks are teaching it.")
    : "";
  const done = [["call", "calls"], ["email", "emails"], ["linkedin", "LinkedIn touches"]].filter(([k]) => w.done[k]);
  return (
    <div className="wrap">
      <div className="wrap-top">
        <div className="wrap-nav">
          <button className="btn-sm" aria-label="The day before" onClick={() => setDay(shiftDay(day, -1))}>‹</button>
          <strong>{isToday ? "Today" : dayLabel(day)}</strong>{isToday && <span className="muted">{dayLabel(day)}</span>}
          <button className="btn-sm" aria-label="The day after" disabled={isToday} onClick={() => setDay(shiftDay(day, 1))}>›</button>
          {!isToday && <button className="linkish" onClick={() => setDay(today)}>Back to today</button>}
        </div>
        <div className="wrap-actions">
          <button className="btn-sm wrap-primary" onClick={() => setReport(true)}>{isToday ? "Finish day" : "Day report"}</button>
          <button className="btn-sm" onClick={copy} disabled={!w.looked}>{copied ? "Copied" : "Copy summary"}</button>
          <button className="btn-sm" onClick={onBack}>Today's list →</button>
        </div>
      </div>

      {rep && <section className="wrap-card wrap-report" ref={reportRef} aria-label="Day report">
        <div className="wrap-card-top">
          <h3>{isToday ? "Day finished — your report" : "Day report"}</h3>
          <button className="linkish" onClick={closeReport}>Close</button>
        </div>
        <div className="wrap-report-btns">
          <button className="btn-sm wrap-primary" onClick={copyDoc}>Copy for Notion</button>
          <button className="btn-sm" onClick={downloadDoc}>Download (.md)</button>
          <button className="btn-sm" onClick={excelDoc} disabled={!rep.keepers.length}>Good leads in Excel ({rep.keepers.length})</button>
          {docNote && <span className="wrap-tile-s" role="status">{docNote}</span>}
        </div>
        <article className="wrap-doc">
          <h1>{rep.title}</h1>
          <ul>{rep.summary.map((x) => <li key={x}>{x}</li>)}</ul>
          {rep.tables.length > 0 && <>
            <h2>The day in numbers</h2>
            <div className="depth-grid">{rep.tables.map((t) => <DepthTable key={t.key} t={t} />)}</div>
            <h2>The companies</h2>
          </>}
          {!rep.sections.length && <p className="muted">No new prospects {isToday ? "yet today" : "that day"}.</p>}
          {rep.sections.map((sec) => (
            <Fragment key={sec.key}>
              <h2>{sec.title} ({sec.items.length})</h2>
              <ul>{sec.items.map((it) => (
                <li key={it.number}><strong>{it.name}</strong>{it.rating ? <span className="report-stars" aria-label={`rated ${it.rating} of ${MAX_RATING}`}> {stars(it.rating)}</span> : null} — <a href={it.url} target="_blank" rel="noreferrer">{it.number}</a>
                  {it.website && <> · <a href={siteHref(it.website)} target="_blank" rel="noreferrer">website</a></>}{it.meta && ` · ${it.meta}`}
                  {(it.why || it.brief || it.note) && <ul>{it.why && <li><b>Why it's a good lead:</b> {it.why}</li>}{(it.why ? it.about : it.brief) && <li>{it.why ? it.about : it.brief}</li>}{it.note && <li>Note: {it.note}</li>}</ul>}</li>))}</ul>
            </Fragment>))}
          {(rep.notFor.length > 0 || rep.open > 0) && <>
            <h2>Not new prospects</h2>
            <ul>{rep.notFor.map((x) => <li key={x.label}>{x.label} ({x.count}): {x.names.join(", ")}</li>)}
              {rep.open > 0 && <li>Already open or on a list: {rep.open}{rep.openParts ? ` (${rep.openParts})` : ""}</li>}</ul>
          </>}
        </article>
      </section>}

      <section className="wrap-hero" aria-label="Leads looked through">
        <div className="wrap-kicker">{isToday ? "Your day so far" : `Your ${dayLabel(day)}`}</div>
        <div className="wrap-big">{w.looked.toLocaleString()}</div>
        <div className="wrap-hero-l">{w.looked === 1 ? "lead looked through" : "leads looked through"}</div>
        {w.looked > 0
          ? <div className="wrap-hero-s">{w.keep} new prospects · {w.taken} already open or on a list · {w.drop} not for us · {w.skip} skipped (no FD found)</div>
          : <div className="wrap-hero-s">{isToday ? "Nothing marked yet — " : "Nothing marked that day. "}{isToday && <button className="wrap-hero-btn" onClick={onBack}>start on Today's list</button>}</div>}
        {vs != null && w.looked > 0 && <div className="wrap-hero-s">{vs > 0 ? `${vs} more than` : vs < 0 ? `${-vs} fewer than` : "The same as"} {dayLabel(w.before.day)} ({w.before.count})</div>}
      </section>

      <div className="wrap-tiles">
        <div className="wrap-tile"><div className="wrap-tile-l">New prospects</div><div className="wrap-tile-v">{w.keep}</div>
          <div className="wrap-tile-s">{w.keepRate == null ? "none judged yet" : `${w.keepRate}% of ${w.keep + w.taken + w.drop} judged`}</div></div>
        <div className="wrap-tile"><div className="wrap-tile-l">Good leads</div><div className="wrap-tile-v">{w.counts.good + w.counts.research}</div>
          <div className="wrap-tile-s">{w.counts.research ? `${w.counts.research} to research harder` : "✓ and ?"}</div></div>
        <div className="wrap-tile"><div className="wrap-tile-l">Already open or on a list</div><div className="wrap-tile-v">{w.taken}</div>
          <div className="wrap-tile-s">{w.looked ? `${Math.round((100 * w.taken) / w.looked)}% of the day — not new` : "●"}</div></div>
        <div className="wrap-tile"><div className="wrap-tile-l">To the call list</div><div className="wrap-tile-v">{w.counts.call}</div>
          <div className="wrap-tile-s">{w.counts.email + w.counts.post ? `+ ${w.counts.email + w.counts.post} email / mail` : "mostly already open"}</div></div>
        <div className="wrap-tile"><div className="wrap-tile-l">Pace</div><div className="wrap-tile-v">{w.pace.perHour ?? "–"}</div>
          <div className="wrap-tile-s">{w.pace.perHour ? "leads an hour" : "a few marks needed"}</div></div>
        <div className="wrap-tile"><div className="wrap-tile-l">Streak</div><div className="wrap-tile-v">{w.streak}</div>
          <div className="wrap-tile-s">{w.streak === 1 ? "day" : "days in a row"}</div></div>
      </div>

      {w.looked > 0 && <section className="wrap-card">
        <h3>How you marked them</h3>
        <div className="wrap-bars">
          {bars.map(([k, label]) => (
            <div className="wrap-bar" key={k} title={`${label}: ${w.counts[k]} (${Math.round((100 * w.counts[k]) / w.looked)}%)`}>
              <span className="wrap-bar-l"><WrapIcon kind={k} />{label}</span>
              <span className="wrap-bar-t"><span className="wrap-bar-f" style={{ width: `${(70 * w.counts[k]) / barMax}%` }} />
                <span className="wrap-bar-n">{w.counts[k]}</span><span className="wrap-bar-p">{Math.round((100 * w.counts[k]) / w.looked)}%</span></span>
            </div>
          ))}
        </div>
      </section>}

      {w.looked > 0 && <section className="wrap-card">
        <div className="wrap-card-top">
          <h3>What worked</h3>
          <span className="seg" role="group" aria-label="Group by">
            {WRAP_BY.map(([k, label]) => <button key={k} className={by === k ? "on" : ""} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}
          </span>
        </div>
        {top && <p className="wrap-head">{top.key} was your {thing} — {top.keep} new prospects of {top.judged} judged.</p>}
        {!top && <p className="wrap-head">No new prospects {isToday ? "yet today" : "that day"}.</p>}
        <div className="wrap-cols2">
          <div>
            <div className="wrap-sub">Worked</div>
            {w.worked[by].map((e) => (
              <div className="wrap-item" key={e.key}>
                <div className="wrap-item-t"><span>{e.key}</span><span className="wrap-item-n">{e.keep} new of {e.judged}{e.skip ? ` · ${e.skip} skipped` : ""}</span></div>
                <div className="wrap-meter" title={`${Math.round(100 * (e.rate ?? 1))}% new`}><span style={{ width: `${Math.round(100 * (e.rate ?? 1))}%` }} /></div>
              </div>))}
            {!w.worked[by].length && <div className="muted">—</div>}
          </div>
          <div>
            <div className="wrap-sub">Didn't land</div>
            {w.didnt[by].map((e) => (
              <div className="wrap-item" key={e.key}>
                <div className="wrap-item-t"><span>{e.key}</span><span className="wrap-item-n">{e.keep} new of {e.judged}{e.mainDrop ? ` · mostly ${outcomeLabel(e.mainDrop).toLowerCase()}` : ""}</span></div>
                <div className="wrap-meter" title={`${Math.round(100 * e.rate)}% new`}><span style={{ width: `${Math.round(100 * e.rate)}%` }} /></div>
              </div>))}
            {!w.didnt[by].length && <div className="muted">Nothing fell flat (three or more judged, half your usual new-prospect rate or less).</div>}
          </div>
        </div>
        {flop && <p className="wrap-foot">{flop.key} didn't land: {flop.keep} new of {flop.judged} judged{flop.mainDrop ? `, mostly ${outcomeLabel(flop.mainDrop).toLowerCase()}` : ""}.</p>}
      </section>}

      {tables.length > 0 && <section className="wrap-card" aria-label="The day in numbers">
        <h3>The day in numbers</h3>
        <p className="wrap-head">{w.looked} looked through · {w.keep} new ({PCT(w.keep)}) · {w.taken} already open or on a list ({PCT(w.taken)}) · {w.drop} not for us ({PCT(w.drop)}) · {w.skip} skipped, no FD ({PCT(w.skip)})</p>
        <div className="depth-grid">{tables.map((t) => <DepthTable key={t.key} t={t} />)}</div>
      </section>}

      {w.looked > 0 && <div className="wrap-grid">
        {w.best && <section className="wrap-card">
          <h3>Best find</h3>
          <a className="wrap-find" href={companyPath(w.best.company_number)} onClick={(e) => open(e, w.best.company_number)}>{w.best.company_name}</a>
          <div className="wrap-tile-s">{[w.best.industry, w.best.turnover ? `${money(w.best.turnover)}${w.best.turnover_basis === "group" ? " (group)" : ""}` : "",
            `score ${score100(w.best.lead_score)}`].filter(Boolean).join(" · ")}</div>
          <div className="wrap-tile-s"><WrapIcon kind={w.best.kind} /> {outcomeLabel(w.best.kind)}</div>
        </section>}
        {(w.scores.keep != null || w.sizes.keep) && <section className="wrap-card">
          <h3>The score and you</h3>
          {w.scores.keep != null && <p className="wrap-line">Your new prospects scored <strong>{w.scores.keep}</strong> on average{w.scores.drop != null ? <>, the rest you judged (open, not for us) <strong>{w.scores.drop}</strong></> : ""}.</p>}
          {scoreLine && <p className="wrap-line">{scoreLine}</p>}
          {w.sizes.keep && <p className="wrap-line muted">Median size: new prospects {money(w.sizes.keep)}{w.sizes.drop ? `, the rest ${money(w.sizes.drop)}` : ""}.</p>}
        </section>}
        {w.pace.first && <section className="wrap-card">
          <h3>Your pace</h3>
          <p className="wrap-line">First mark <strong>{clock(w.pace.first)}</strong>{w.pace.minutes ? <>, last <strong>{clock(w.pace.last)}</strong> ({span(w.pace.minutes)})</> : ""}.</p>
          {w.pace.perHour && <p className="wrap-line">About <strong>{w.pace.perHour}</strong> leads an hour.</p>}
          {w.pace.busyHour != null && w.pace.busyCount > 1 && <p className="wrap-line muted">Busiest hour: {String(w.pace.busyHour).padStart(2, "0")}:00–{String(w.pace.busyHour + 1).padStart(2, "0")}:00, {w.pace.busyCount} marked.</p>}
        </section>}
        <section className="wrap-card">
          <h3>Also done</h3>
          {done.length || w.done.contacted || w.done.notes ? <>
            {done.length > 0 && <p className="wrap-line">Ticked off: {done.map(([k, label]) => `${w.done[k]} ${label}`).join(", ")}.</p>}
            {w.done.contacted > 0 && <p className="wrap-line">Contacted <strong>{w.done.contacted}</strong> {w.done.contacted === 1 ? "company" : "companies"}{w.done.touches > w.done.contacted ? ` (${w.done.touches} touches)` : ""}{Object.keys(w.done.channels).length ? ` — ${Object.entries(w.done.channels).map(([c, n]) => `${n} ${c === "in_person" ? "in person" : c}`).join(", ")}` : ""}.</p>}
            {w.done.notes > 0 && <p className="wrap-line muted">{w.done.notes} {w.done.notes === 1 ? "note" : "notes"} written.</p>}
          </> : <p className="wrap-line muted">No calls, emails or contacts ticked off {isToday ? "yet" : "that day"}.</p>}
        </section>
      </div>}

      <section className="wrap-card">
        <div className="wrap-card-top">
          <h3>Leads looked through, last 14 days</h3>
          <span className="wrap-tile-s">{w.average != null ? `Your average day ${w.average}` : ""}{w.bestDay ? ` · best ${w.bestDay.count} on ${dayLabel(w.bestDay.day)}` : ""}</span>
        </div>
        <div className="wrap-chart" onMouseLeave={() => setTip(null)}>
          {tip != null && <div className="wrap-tip" style={{ left: `${((tip + 0.5) / w.history.length) * 100}%` }}>
            <strong>{w.history[tip].count}</strong><span>{dayLabel(w.history[tip].day)}</span></div>}
          <div className="wrap-colset">
            {w.history.map((h, i) => (
              <button key={h.day} className={`wrap-col${h.day === day ? " on" : ""}`} aria-label={`${dayLabel(h.day)}: ${h.count} looked through`}
                      onMouseEnter={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)} onClick={() => setDay(h.day)}>
                {(h.day === day || (w.bestDay && h.day === w.bestDay.day)) && h.count > 0 && <span className="wrap-col-v">{h.count}</span>}
                <span className="wrap-col-f" style={{ height: `${(100 * h.count) / colMax}%` }} />
              </button>))}
          </div>
          <div className="wrap-x" aria-hidden="true">{w.history.map((h) => <span key={h.day}>{dayLabel(h.day).split(" ")[1]}</span>)}</div>
        </div>
        <details className="wrap-table"><summary>As a table</summary>
          <table><tbody>{w.history.filter((h) => h.count).map((h) => <tr key={h.day}><td>{dayLabel(h.day)}</td><td>{h.count}</td></tr>)}</tbody></table>
        </details>
      </section>

      {w.looked > 0 && <details className="wrap-card wrap-all">
        <summary>Every company you marked {isToday ? "today" : "that day"} ({w.looked})</summary>
        <ol>
          {[...w.marked].reverse().map((a) => (
            <li key={a.n}>
              <WrapIcon kind={a.kind} />
              {a.r ? <a href={companyPath(a.n)} onClick={(e) => open(e, a.n)}>{a.r.company_name}</a> : <span>{a.n}</span>}
              <span className="muted">{[outcomeLabel(a.kind), a.r ? industryOf(a.r) : "", /T\d/.test(String(a.at)) ? clock(new Date(a.at)) : ""].filter(Boolean).join(" · ")}</span>
            </li>))}
        </ol>
      </details>}
    </div>
  );
}

// A company's note on a Today's list / Research harder line: shown when there is one, "✎ Add note" opens a box (saved to
// the store key `notes`, the same note the cards and the company page show).
function LineNote({ note, onSave, r = null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(note?.text || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!open) setText(note?.text || ""); }, [note, open]);
  const save = async () => {
    setSaving(true);
    const ok = await onSave(text);
    setSaving(false);
    if (ok) setOpen(false);
  };
  if (open) {
    return (
      <div className="daily-note">
        <textarea className="input" rows={3} value={text} autoFocus maxLength={4000} placeholder="Who you spoke to, what to check, when to try again…"
                  onChange={(e) => setText(e.target.value)} aria-label="Note" />
        <span className="daily-note-btns">
          <button className="btn-sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save note"}</button>
          <button className="linkish" onClick={() => setOpen(false)}>Cancel</button>
        </span>
      </div>
    );
  }
  return (
    <div className="daily-note">
      {note?.text && <span className="daily-note-text">{note.text}</span>}
      {r && <EmailOpener r={r} />}
      <span className="daily-note-acts">
        <button className="linkish" onClick={() => setOpen(true)}>✎ {note?.text ? "Edit note" : "Add note"}</button>
        {r && <CrmNote r={r} note={note} />}
      </span>
    </div>
  );
}

// Research harder (Zac, 23 Nov 2026): the good leads he marked ? on Today's list because nobody to call was found yet.
// The same line as Today's list, with a LinkedIn people search, and buttons to move it on: ☎ Call list once a contact
// turns up, ✕ Not enough FX, » Skip, or back to Today's list.
function ResearchHarder({ rows, contacted, checks, lists, onOpen, setVerdict, setReview, setList, notes = {}, saveNote }) {
  const list = researchList(rows, { contacted, checks, lists });
  const open = (e, n) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  const linkedin = (r) => "https://www.google.com/search?" + new URLSearchParams({ q: `site:linkedin.com/in "${r.company_name}" (finance director OR CFO OR financial controller)` });
  const exportList = () => downloadSheet(list.map((r) => ({
    company_name: r.company_name, company_number: r.company_number, industry: industryOf(r), turnover_gbp: r.turnover_gbp || "",
    lead_score: score100(r.lead_score), marked_on: String(checks[r.company_number]?.review_at || "").slice(0, 10), note: notes[r.company_number]?.text || "",
    google: googleCompany(r), check_for_fd: googleFd(r), companies_house_url: chCompanyUrl(r.company_number),
  })), columnsFor(["company_name", "company_number", "industry", "turnover_gbp", "lead_score", "marked_on", "note", "google", "check_for_fd", "companies_house_url"],
    { turnover_gbp: "Turnover (£)", marked_on: "Marked on", check_for_fd: "Check for FD" }, ["turnover_gbp", "lead_score"]),
    `research-harder-${new Date().toISOString().slice(0, 10)}.xlsx`, "Research harder");
  const moves = [["call", "☎", "Found a contact: Call list"], ["small", "✕", "Not enough FX (under £5m a year)"], ["skip", "»", "Skip (no FD found)"],
    ["back", "↺", "Back to Today's list"]];
  const move = (r, key) => {
    const n = r.company_number;
    if (key === "call") setList(n, "call");
    else if (key === "small") setVerdict(n, "not_fit", "Not enough FX");
    else if (key === "skip") setReview(n, "skip");
    else setReview(n, "research");   // the same review again clears it: back to Today's list
  };
  return (
    <div className="list daily">
      <div className="daily-head">
        <span className="muted">{list.length} good leads with no contact info yet, newest first. Found someone? ☎ puts it on your Call list.</span>
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
      </div>
      <ol className="daily-rows">
        {list.map((r, i) => (
          <li className="daily-row" key={r.company_number}>
            <span className="daily-n">{i + 1}</span>
            <div className="daily-main">
              <a className="co" href={companyPath(r.company_number)} onClick={(e) => open(e, r.company_number)}>{r.company_name}</a>
              <span className="daily-sub" title={`Score ${score100(r.lead_score)} out of 100: better than ${score100(r.lead_score)}% of all the leads ranked`}>{[industryOf(r), r.turnover_gbp ? money(r.turnover_gbp) : "no turnover filed",
                fxSizeLabel(r), `marked ${String(checks[r.company_number]?.review_at || "").slice(0, 10)}`].filter(Boolean).join(" · ")}</span>
              <span className="daily-why">{whyHere(r).join(" · ")}</span>
              <span className="daily-links">
                <span className="daily-number" title="Companies House number">{r.company_number}</span>
                <a href={googleCompany(r)} target="_blank" rel="noreferrer">Google it ↗</a>
                <a href={googleFd(r)} target="_blank" rel="noreferrer">Check for FD ↗</a>
                <a href={linkedin(r)} target="_blank" rel="noreferrer">Finance people on LinkedIn ↗</a>
              </span>
              <LineNote note={notes[r.company_number]} onSave={(text) => saveNote(r.company_number, text)} r={r} />
            </div>
            <span className="daily-btns" role="group" aria-label={`Move ${r.company_name} on`}>
              {moves.map(([k, sym, label]) => (
                <button key={k} className={`dot-btn dot-${k}`} title={label} aria-label={`${label}: ${r.company_name}`} onClick={() => move(r, k)}>{sym}</button>))}
            </span>
          </li>
        ))}
      </ol>
      {!list.length && <div className="empty">Nothing to research — mark a good lead with no contact info ? on Today's list.</div>}
    </div>
  );
}

// How good a good lead is, 1–4 (4 extra good): four stars, the one clicked sets it, the lit one clicked again clears it.
function RatingStars({ value = 0, onChange, name = "" }) {
  return (
    <span className="stars" role="group" aria-label={`How good is ${name || "it"}? ${value ? `${value} of ${MAX_RATING}` : "not rated"}`}>
      {RATINGS.map(([k, , label]) => (
        <button key={k} className={`star${k <= value ? " on" : ""}`} title={`${k} — ${label}${k === value ? " (click to clear)" : ""}`}
                aria-label={`${k} of ${MAX_RATING}, ${label}`} aria-pressed={k === value} onClick={() => onChange(k === value ? null : k)}>★</button>))}
    </span>
  );
}
// Just an email (8 Dec 2026): puts the company on the Email list (Pipeline), or takes it off — exported for Copilot there
function EmailListButton({ number }) {
  const { lists = {}, setList } = useContext(VerdictContext);
  const on = lists[number]?.list === "email";
  return <button className={`btn-sm${on ? " on" : ""}`} aria-pressed={on} onClick={() => setList(number, on ? null : "email")}
    title={on ? "On your Email list — click to take it off" : "Just an email: put it on your Email list, exported for Copilot at the end of the day"}>{on ? "✓ Email list" : "✉ Email list"}</button>;
}
// A good lead's points of contact (8 Dec 2026): which kinds he has — email, phone numbers — never the details themselves.
function ContactPoints({ value = "", onChange, name = "", placeholder = "Points of contact…" }) {
  return (
    <select className={`contact-points${value ? "" : " unset"}`} value={value} aria-label={`Points of contact for ${name || "it"}`} title="Points of contact you have"
            onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{placeholder}</option>
      {CONTACT_POINTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      {value && !CONTACT_POINTS.some(([k]) => k === value) && <option value={value}>{contactPointsLabel(value)}</option>}
    </select>
  );
}

// Good leads (Zac, 23 Nov 2026: "on the good lead section we will take the lead and write a description, use key findings
// that we found in the company"): every new prospect he marked — Good lead, Research harder, Added to mine (a list alone
// isn't: "the call ones were majority open leads", 23 Nov 2026) — best
// rated first, then newest. Each with why it's a good lead (whyGood: the FX loss and the rest of its reasons, FX first —
// Zac, 24 Nov 2026) and written up from its own records (leadBrief: who it is, then the key findings with
// where each came from), who owns it (the accounts, the LEI register, Companies House and the daily owner search, which
// checks every good lead first), its rating, his note and the links. Copy brief puts it on the clipboard; Excel exports all.
// scope (7 Dec 2026, Zac: "I want this list as well so it's clearer, also make a tab which is in good leads but not on the
// sheet I sent you"): "" every good lead; "base" the open leads on the sheet he pasted from his base, ranked, leaving out
// this week's send-out and its group's companies; "notbase" good leads not on that sheet.
const BASE_BEST = 30;   // My open leads: the best 30 first, then the rest
// a company's name without its legal and group words: "WHITFIELD GROUP HOLDINGS LIMITED" → "WHITFIELD" (one word is kept
// only when it's at least 5 letters, so "ACME" alone doesn't tie unrelated companies)
const nameStem = (name = "") => {
  const words = String(name || "").toUpperCase().replace(/\(.*?\)/g, " ").replace(/[^A-Z0-9& ]/g, " ").split(/\s+/)
    .filter((w) => w && !/^(LIMITED|LTD|PLC|LLP|HOLDINGS?|GROUP|TOPCO|BIDCO|MIDCO|UK|THE|INTERNATIONAL|TRADING|COMPANY|CO)$/.test(w));
  const stem = words.slice(0, 2).join(" ");
  return words.length > 1 || stem.length >= 5 ? stem : "";
};
// A test for "covered by these companies": the same number, the same group on the register (a company the list doesn't hold
// is its own group), or the same name before "Holdings / Group / Ltd".
function coveredBy(numbers = [], rows = []) {
  const byNumber = new Map(rows.map((r) => [r.company_number, r]));
  const row = (n) => byNumber.get(n) || { company_number: n };
  const nums = new Set(numbers), groups = new Set(numbers.map((n) => groupKey(row(n))).filter(Boolean));
  const names = new Set(numbers.map((n) => nameStem(byNumber.get(n)?.company_name)).filter(Boolean));
  return (n) => nums.has(n) || groups.has(groupKey(row(n))) || names.has(nameStem(byNumber.get(n)?.company_name));
}
function GoodLeads({ rows, contacted, checks, verdicts, lists, notes = {}, sent = new Map(), onSendout = (n) => sent.has(n), saveNote, setRating, setContacts = () => {}, onOpen,
  scope = "", base = new Set(), baseAt = "", setBase = () => {}, password = "", setChecks = () => {}, setVerdicts = () => {}, sendoutNow = [],
  targets = {}, setTargets = () => {}, onContact = null }) {
  // "top" (the best 20, ranked), "" (all), a mark kind, "rated3" / "unrated"; on My open leads "best" (the best 30) / "rest"
  const [only, setOnly] = useState(scope === "base" ? "best" : scope ? "" : "top");
  // his contact coverage (8 Dec 2026): Direct / Switchboard / Email only / Phone only / not set — on top of the view
  const [reach, setReach] = useState("");
  const [copied, setCopied] = useState("");
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  // this week's send-out, and every company in the same group as one on it — by the register's group (a company the
  // finder's list doesn't hold is its own group) or, where the register doesn't link them, the same name before
  // "Holdings / Group / Ltd" ("Whitfield Group Holdings" and "Whitfield Group Ltd")
  const outNow = useMemo(() => {
    const row = (n) => byNumber.get(n) || { company_number: n };
    const nums = new Set(sendoutNow), groups = new Set(sendoutNow.map((n) => groupKey(row(n))).filter(Boolean));
    const names = new Set(sendoutNow.map((n) => nameStem(byNumber.get(n)?.company_name)).filter(Boolean));
    return (n) => nums.has(n) || groups.has(groupKey(row(n))) || names.has(nameStem(byNumber.get(n)?.company_name));
  }, [sendoutNow, byNumber]);
  // a targeted company moves to Targeted, off My open leads and Not on your sheet
  // Extra good (8 Dec 2026, Zac: "another section which is 4 stars extra good"): the four-star ones, wherever else they are
  const inScope = (n) => (scope === "extragood" ? ratingOf(verdicts, n) === EXTRA_GOOD : scope === "targeted" ? Boolean(targets[n]) : scope === "base" ? base.has(n) && !outNow(n) && !targets[n]
    : scope === "notbase" ? !base.has(n) && !targets[n] : true);
  // a company already sent a gift is on Sent out, not here; every good lead (his base), ranked best first by the Top 20's points
  const all = useMemo(() => rankGoodLeads(goodLeadsList(rows, { checks, verdicts, lists }, { held: scope === "later" ? "only" : false })
    .filter((x) => !onSendout(x.r.company_number) && inScope(x.r.company_number))), [rows, checks, verdicts, lists, onSendout, base, outNow, scope, targets]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the sheet from his base, pasted: names or numbers, one a line, or the export's rows. Saved as company numbers; any on
  // it not yet a good lead becomes one (he: every lead on it is a good lead), an Open / Skip mark over it cleared.
  const [targetNote, setTargetNote] = useState("");
  const toggleTarget = async (n) => {
    setTargetNote("");
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ target: { company: n, on: !targets[n] } }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (res?.ok && got?.targets) setTargets(got.targets); else setTargetNote(got?.error || "Couldn't save the target — try again.");
  };
  // Export for Copilot (Zac, 7 Dec 2026: "a button at the top which will export the company names, contact info, i.e. the
  // email, and instructions to send these for Copilot"): the sheet of company, name, subject and email, and the
  // instructions copied to paste in with it. Copilot drafts; he checks and sends each one (no email address is stored
  // here — the column is for the address from Cognism).
  const exportCopilot = async () => setTargetNote(await copilotSheet(list.map((x) => x.r), notes));
  const [paste, setPaste] = useState({ text: "", note: "", saving: false });
  const pasted = useMemo(() => (scope === "base" && paste.text.trim() ? matchCompanies(paste.text, rows) : null), [scope, paste.text, rows]);
  const saveBase = async () => {
    const numbers = [...new Set(pasted.matched.map((m) => m.row.company_number))];
    setPaste((p) => ({ ...p, saving: true, note: "" }));
    const send = (body) => fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(async (res) => (res.ok ? res.json() : Promise.reject(new Error((await res.json().catch(() => ({})))?.error || "Couldn't save"))));
    try {
      const got = await send({ base_set: numbers });
      setBase(got.base);
      const marks = { checks, verdicts, lists };
      const notGood = numbers.filter((n) => markClass(n, marks) !== "good");
      for (const n of notGood.filter((x) => ["open", "skip", "abroad"].includes(checks[x]?.review))) setChecks((await send({ company_number: n, review: null })).checks);
      if (notGood.length) { const m = await send({ marks: notGood.map((company_number) => ({ company_number, verdict: "good" })) }); setChecks(m.checks); setVerdicts(m.verdicts); }
      setPaste({ text: "", saving: false, note: `${numbers.length} on your sheet saved${notGood.length ? ` · ${notGood.length} marked Good lead` : ""}`
        + `${pasted.unmatched.length ? ` · ${pasted.unmatched.length} line${pasted.unmatched.length === 1 ? "" : "s"} not found among our leads` : ""}.` });
    } catch (e) { setPaste((p) => ({ ...p, saving: false, note: `${e.message} — try again.` })); }
  };
  const top = useMemo(() => topGoodLeads(all, { contacted }), [all, contacted]);
  const counts = useMemo(() => all.reduce((c, x) => ({ ...c, [x.mark.kind]: (c[x.mark.kind] || 0) + 1 }), {}), [all]);
  // My open leads (Zac, 7 Dec 2026: "a button which picks the best 30, then under that a tab which says the rest"): the
  // same ranking split at 30, the rest numbered on from 31
  const offset = only === "rest" ? BASE_BEST : 0;
  const viewed = only === "top" ? top : only === "best" ? all.slice(0, BASE_BEST) : only === "rest" ? all.slice(BASE_BEST)
    : all.filter((x) => !only || (only === "unrated" ? !x.rating : only === "rated4" ? x.rating === 4 : only.startsWith("rated") ? x.rating >= Number(only.slice(5)) : x.mark.kind === only));
  const reachOf = (x) => contactGroupOf(x.contacts) || "unset";
  const list = reach ? viewed.filter((x) => reachOf(x) === reach) : viewed;
  const open = (e, n) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  const briefText = (x, b) => [`${x.r.company_name} (${x.r.company_number})${x.rating ? ` ${stars(x.rating)}` : ""}`,
    whyGood(x.r).text ? `Why it's a good lead: ${whyGood(x.r).text}` : null, whyGood(x.r).text ? b.about : b.text, "",
    ...b.facts.map((f) => `• ${f.label}: ${f.text}`), notes[x.r.company_number]?.text ? `• Note: ${notes[x.r.company_number].text}` : ""].filter((l) => l !== null).join("\n").trim();
  const copy = async (x, b) => {
    try { await navigator.clipboard.writeText(briefText(x, b)); setCopied(x.r.company_number); setTimeout(() => setCopied(""), 1500); } catch { /* no clipboard */ }
  };
  const exportList = () => downloadSheet(list.map((x, i) => {
    const b = leadBrief(x.r), own = ownership(x.r);
    return { ...(x.top ? { rank: i + 1 + offset, rank_points: x.top.score, why_ranked: topGoodLine(x.top) } : {}),
      rating: x.rating || "", contacts: contactPointsLabel(x.contacts), mark: x.mark.label, marked_on: String(x.mark.at).slice(0, 10), company_name: x.r.company_name, company_number: x.r.company_number,
      industry: industryOf(x.r), turnover_gbp: x.r.turnover_gbp || "", lead_score: score100(x.r.lead_score), website: siteOf(x.r) || "",
      owner: own.owner || "", owner_status: OWNERSHIP_LABEL[own.status], owner_country: own.country || "", why_good: whyGood(x.r).text, brief: b.text,
      key_findings: b.facts.map((f) => `${f.label}: ${f.text}`).join(" | "), note: notes[x.r.company_number]?.text || "",
      contacted: contacted[x.r.company_number] ? "Yes" : "", companies_house_url: chCompanyUrl(x.r.company_number) };
  }), columnsFor([...(only === "top" ? ["rank", "rank_points", "why_ranked"] : []), "rating", "contacts", "mark", "marked_on", "company_name", "company_number", "industry",
    "turnover_gbp", "lead_score", "website", "owner", "owner_status", "owner_country", "why_good", "brief", "key_findings", "note", "contacted", "companies_house_url"],
  { rank: "Rank", rank_points: "Rank points", why_ranked: "Why it ranks there", rating: "Rating (1–4)", contacts: "Points of contact", marked_on: "Marked on", turnover_gbp: "Turnover (£)",
    lead_score: "Score", owner_status: "Owned", owner_country: "Owner's country", why_good: "Why it's a good lead", key_findings: "Key findings" },
  ["rank", "rank_points", "rating", "turnover_gbp", "lead_score"]),
  `${only === "top" ? `top-${TOP_GOOD.n}-good-leads` : "good-leads"}-${new Date().toISOString().slice(0, 10)}.xlsx`, only === "top" ? `Top ${TOP_GOOD.n}` : "Good leads");
  const filters = scope === "base" ? [["best", `Best ${BASE_BEST}`, Math.min(all.length, BASE_BEST)], ["rest", "The rest", Math.max(0, all.length - BASE_BEST)], ["", "All", all.length]]
    : [["top", `Top ${TOP_GOOD.n}`, top.length], ["", "All", all.length], ...Object.entries(GOOD_MARKS).filter(([k]) => counts[k]).map(([k, label]) => [k, label, counts[k]]),
    ["rated4", "★★★★ only", all.filter((x) => x.rating === 4).length], ["rated3", "★★★ and up", all.filter((x) => x.rating >= 3).length], ["rated2", "★★ and up", all.filter((x) => x.rating >= 2).length],
    ["unrated", "Not rated yet", all.filter((x) => !x.rating).length]];
  return (
    <div className="list daily goodleads">
      <div className="daily-head">
        {scope === "base"
          ? <span className="muted">The open leads on the sheet from your base{baseAt ? ` (pasted ${filedWhen(String(baseAt).slice(0, 10))})` : ""}, ranked best first by the same points as
            the Top {TOP_GOOD.n}: your best {BASE_BEST} first, then the rest. This week's send-out, and any company in the same group, is left off; ones already gifted are on Sent out.</span>
          : scope === "later" ? <span className="muted">Good leads a colleague contacted in the last year (key 9 on Today). They stay off Today, your good
            leads, the Top {TOP_GOOD.n} and the send-out for 12 months from the mark, each with the date it comes back; then they return to your good leads as due again.</span>
          : scope === "extragood" ? <span className="muted">The good leads you rated four stars — extra good — ranked by the same points as the Top {TOP_GOOD.n}.
            Give a lead its fourth star on its card or on Today's list; take it off and it goes back to the rest.</span>
          : scope === "targeted" ? <span className="muted">The good leads you're targeting, ranked. Export for Copilot saves the sheet (company, name, subject, email) and
            copies the instructions: fill in the Email address column from Cognism, attach the sheet to Copilot and paste. Copilot leaves them as drafts for you to check and send.</span>
          : scope === "notbase" ? <span className="muted">Good leads that aren't on the sheet from your base{baseAt ? ` (pasted ${filedWhen(String(baseAt).slice(0, 10))})` : ""}: add
            them to your base, or take the Good lead mark off if they've gone.{!base.size ? " Paste your sheet on My open leads first." : ""}</span>
          : only === "top"
          ? <span className="muted">Your {top.length} best good leads to work now — contacted ones drop off and the next moves up.</span>
          : <span className="muted">{all.length} good leads you marked, best first. Rate them 1–4 with the stars (4 is extra good).</span>}
        {scope === "targeted" && <button className="btn-sm export" onClick={exportCopilot} disabled={!list.length}>Export for Copilot ({list.length})</button>}
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
        <ZintButton rows={list.map((x) => x.r)} name="good-leads" />
      </div>
      {targetNote && <p className="muted" role="status">{targetNote}</p>}
      {scope === "targeted" && list.length > 0 && <details className="sendout-settings"><summary>The Copilot instructions</summary><pre className="call-email">{COPILOT_PROMPT(list.length)}</pre></details>}
      {scope === "base" && <details className="sendout-settings" open={!base.size}>
        <summary>{base.size ? `Update from a new export (${base.size} on your sheet now)` : "Paste your open leads sheet to start"}</summary>
        <textarea className="input" rows={4} value={paste.text} aria-label="Your open leads"
          placeholder="Paste the export's rows, or the company names or numbers — one a line. Only the company numbers are kept."
          onChange={(e) => setPaste({ text: e.target.value, note: "", saving: false })} />
        {pasted && <p className="muted">{new Set(pasted.matched.map((m) => m.row.company_number)).size} found among our leads{pasted.unmatched.length ? ` · ${pasted.unmatched.length} not found` : ""}</p>}
        <button className="btn-sm" disabled={!pasted?.matched.length || paste.saving} onClick={saveBase}>
          {paste.saving ? "Saving…" : `Replace your sheet with these ${pasted ? new Set(pasted.matched.map((m) => m.row.company_number)).size : 0}`}</button>
      </details>}
      {paste.note && <p className="muted" role="status">{paste.note}</p>}
      {/* one row of two pickers, not two rows of buttons (9 Dec 2026, the tidy) */}
      <div className="good-filter">
        <label className="show-pick">Show
          <select className="input" value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Show">
            {filters.filter(([k, , n]) => n || !k || only === k).map(([k, label, n]) => <option key={k || "all"} value={k}>{label} ({n})</option>)}
          </select></label>
        <label className="show-pick">Contact
          <select className="input" value={reach} onChange={(e) => setReach(e.target.value)} aria-label="Contact coverage">
            {[["", "Any"], ...CONTACT_GROUPS_OF_LEADS, ["none", "None found yet"], ["unset", "Not set"]].map(([k, label]) => {
              const n = k ? viewed.filter((x) => reachOf(x) === k).length : viewed.length;
              return (n > 0 || !k || reach === k) && <option key={k || "any"} value={k}>{label} ({n})</option>;
            })}
          </select></label>
      </div>
      <ol className="daily-rows">
        {list.map((x, i) => {
          const r = x.r, n = r.company_number, b = leadBrief(r), why = whyGood(r), site = siteOf(r);
          return (
            <li className="daily-row good-row" key={n}>
              <span className="daily-n">{i + 1 + offset}</span>
              <div className="daily-main">
                <span className="good-top">
                  <a className="co" href={companyPath(n)} onClick={(e) => open(e, n)}>{r.company_name}</a>
                  <RatingStars value={x.rating} onChange={(k) => setRating(n, k)} name={r.company_name} />
                  <ContactPoints value={x.contacts} onChange={(k) => setContacts(n, k)} name={r.company_name} />
                  {scope === "notbase" && outNow(n) && <span className="chip">On this week's send-out</span>}
                  <button className={`btn-sm${targets[n] ? " on" : ""}`} aria-pressed={Boolean(targets[n])} onClick={() => toggleTarget(n)}
                    title={targets[n] ? "Targeted — click to take it off Targeted" : "Move it to Targeted"}>{targets[n] ? "✓ Targeted" : "Target"}</button>
                  <EmailListButton number={n} />
                  {onContact && <button className={`btn-sm${contacted[n]?.response === "opportunity" ? " on" : ""}`} aria-pressed={contacted[n]?.response === "opportunity"}
                    title={contacted[n]?.response === "opportunity" ? "Opportunity — click to take it back to a meeting" : "It became an opportunity: companies like it rank highest (your click only — no amounts)"}
                    onClick={() => onContact(n, contacted[n]?.response === "opportunity" ? { response: "booked" } : { ...(contacted[n] ? {} : { contacted: true }), response: "opportunity", company_name: r.company_name })}>
                    {contacted[n]?.response === "opportunity" ? "✓ Opportunity" : "Opportunity"}</button>}
                  {onContact && <button className={`btn-sm${contacted[n]?.response === "booked" ? " on" : ""}`} aria-pressed={contacted[n]?.response === "booked"}
                    title={contacted[n]?.response === "booked" ? "Meeting booked — click to take it off" : "You booked a meeting: the lookalikes of companies that become meetings rank higher"}
                    onClick={() => onContact(n, contacted[n]?.response === "booked" ? { response: "" } : { ...(contacted[n] ? {} : { contacted: true }), response: "booked", company_name: r.company_name })}>
                    {contacted[n]?.response === "booked" ? "✓ Meeting" : "Meeting"}</button>}
                </span>
                <span className="daily-sub">{[x.mark.label, x.mark.at ? `marked ${String(x.mark.at).slice(0, 10)}` : "", industryOf(r),
                  r.turnover_gbp ? money(r.turnover_gbp) : "no turnover filed", fxSizeLabel(r), `score ${score100(r.lead_score)}`, contacted[n] ? "contacted" : ""].filter(Boolean).join(" · ")}</span>
                <KeyLines r={r} note={notes[n]?.text || ""} />
                {why.text && <p className="good-why"><b>Why it's a good lead:</b> {why.text}</p>}
                {/* the write-up, its facts and the call kit on a click: the card is the company and why (9 Dec 2026, the tidy) */}
                <details className="good-more">
                  <summary>{x.top ? `Why it's #${i + 1 + offset}, the` : "The"} write-up, {b.facts.length} facts and the call kit</summary>
                {x.top && <p className="good-rank"><b>Why it's #{i + 1 + offset}:</b> {x.top.parts.map(([w, p], k) => (
                  <span key={w}>{k ? " · " : ""}{w}{"\u00a0"}<span className={p > 0 ? "rank-p" : "rank-p neg"}>{p > 0 ? "+" : "−"}{Math.abs(p)}</span></span>))}</p>}
                <p className={why.text ? "good-brief good-about" : "good-brief"}>{why.text ? b.about : b.text}</p>
                <ul className="good-facts">
                  {b.facts.map((f) => (
                    <li key={f.label}><span className="good-label">{f.label}</span> {f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.text} ↗</a> : f.text}</li>))}
                </ul>
                <CallKit r={r} note={notes[n]?.text || ""} />
                </details>
                <span className="daily-links">
                  <span className="daily-number" title="Companies House number">{n}</span>
                  {site && <a href={siteHref(site)} target="_blank" rel="noreferrer">Website ↗</a>}
                  <a href={googleCompany(r)} target="_blank" rel="noreferrer">Google it ↗</a>
                  <a href={googleFd(r)} target="_blank" rel="noreferrer">Check for FD ↗</a>
                  <a href={ownership(r).searches[0][1]} target="_blank" rel="noreferrer">Who owns it? ↗</a>
                  <LinkedInButton r={r} note={notes[n]?.text || ""} />
                  <button className="linkish" onClick={() => copy(x, b)}>{copied === n ? "Copied" : "Copy brief"}</button>
                </span>
                <LineNote note={notes[n]} onSave={(text) => saveNote(n, text)} r={r} />
              </div>
            </li>
          );
        })}
      </ol>
      {!list.length && <div className="empty">{all.length ? (only === "top" ? "Every good lead has been contacted — see Contacted, or All." : "None with that filter.")
        : scope === "extragood" ? "No extra good leads yet — give a good lead its fourth star." : "No good leads yet — mark one ✓ on Today's list and rate it 1–4."}</div>}
    </div>
  );
}

// The call script and the no-gift intro email for one company (Zac, 7 Dec 2026: his script and his gift email, "we
// haven't sent a gift to these people — quite broad"), filled from its records, each with Copy. Nothing is sent.
// The intro email for one company with its contact's name: from his note on the company, else the finance contact or
// the register's people (as the send-out reads it). {first, last, source, subject, text}
function introFor(r, note = "") {
  const c = contactFor(r, note);
  const first = c.first || firstName(r);
  const filled = fillTemplate("intro", r, {});
  const named = (t) => (first ? t.replaceAll("[First name]", first) : t);
  return { first, last: c.first ? c.last : "", source: c.source || (first ? "the finance contact on its record" : ""), subject: named(filled.subject), text: named(filled.text) };
}
// LinkedIn (Zac, 14 Dec 2026: "a LinkedIn message button … LinkedIn is fine, change that permanently"): a short note
// for this company (LinkedIn's connection notes stop at 300 characters) — its name, why now, its currency — copied for him
// to paste and send, and LinkedIn opened on the contact's profile when its record has one, else a people search for the
// person to ask for (askFor: the FD, or the finance controller at a UK arm). Made, never fetched; nothing is sent from here.
const LINKEDIN_MAX = 300;
function linkedinFor(r = {}, note = "") {
  const c = contactFor(r, note);
  // a new finance director named on the register, when Zac's note names no one: the note goes to them, congratulating first
  const fd = c.first ? null : newFdPerson(r, { days: 120 });
  const first = c.first || (fd ? fd.person.split(" ")[0] : "") || firstName(r);
  const short = String(r.company_name || "").replace(/\s+(?:LIMITED|LTD|PLC|LLP)\.?$/i, "").replace(/\b\w+/g, (w) => (w.length <= 3 && !/^(?:CO|AND|THE|OF|FOR)$/i.test(w) ? w.toUpperCase() : w[0] + w.slice(1).toLowerCase()));
  const cur = r.main_currency && !/niche default/.test(r.currency_source || "") ? r.main_currency : "";
  const arm = ukArmFit(r);
  const hook = recentFxLoss(r) > 0 ? "I noticed your latest accounts show an FX loss."
    : arm.fit && arm.owner?.country ? `I noticed ${short} buys from ${arm.owner.country}${cur ? ` in ${cur}` : ""}.`
    : cur ? `I noticed ${short} does a lot of business in ${cur}.` : `I noticed ${short} trades overseas.`;
  const text = fd ? `Hi ${first}, congratulations on the new role at ${short}. I look after FX for companies like ${short} at Investec. Once you've settled in, worth a quick chat about how you manage the currency side?`
    : `Hi${first ? ` ${first}` : ""}, I look after FX for companies like ${short} at Investec. ${hook} Worth a quick chat about how you manage the currency side?`;
  const who = askFor(r).replace(/^Ask for the /i, "");
  const profile = /linkedin\.com\/in\//i.test(r.finance_contact_linkedin || "") ? r.finance_contact_linkedin : "";
  const search = fd ? linkedinPeople(fd.person, r) : "https://www.linkedin.com/search/results/people/?" + new URLSearchParams({ keywords: `${short} ${who}` });
  // a saved profile is the old contact's: a new FD's search goes first
  return { text: text.length > LINKEDIN_MAX ? `${text.slice(0, LINKEDIN_MAX - 1)}…` : text, url: fd ? search : profile || search, profile: Boolean(profile) && !fd };
}
export { linkedinFor };
// Personalised message (30 Dec 2026, Zac, of a cold email he saved: "say I click the LinkedIn message, it will either send an
// email or LinkedIn message … like this", then: "this isn't a follow-up, this is like a brand-new message … call it
// personalised message … a new section … nothing to do with follow-ups"): the first message (message.js — their news, the
// bank they use named, what we'd talk about, a short ask, a way to say no) shown for him to read, then Email (his mail app
// opens with it; he adds the address) or LinkedIn (the short note copied, LinkedIn opened on the person or a people
// search). He sends it himself — nothing is sent from the page — and "I sent it" puts the company on Pipeline's
// Personalised messages list (its own record, checks.personal: no follow-up is made).
function LinkedInButton({ r, note = "" }) {
  const { checks = {}, setPersonal } = useContext(VerdictContext);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState("");
  const done = checks[r.company_number]?.personal;
  const li = linkedinFor(r, note);
  const c = contactFor(r, note);
  const fd = c.first ? null : newFdPerson(r, { days: 120 });
  const first = c.first || (fd ? fd.person.split(" ")[0] : "") || firstName(r);
  const m = personalMessage(r, { first });
  const viaLinkedIn = async () => {
    try { await navigator.clipboard.writeText(m.linkedin); setState("linkedin"); } catch { setState("nocopy"); }
    window.open(li.url, "_blank", "noopener");
  };
  const viaEmail = () => { window.location.href = mailtoFor(m); setState("email"); };
  const sent = state === "email" ? "email" : "linkedin";
  return (
    <span className="li-wrap">
      <button className="linkish" onClick={() => setOpen((o) => !o)} title={`A personalised first message for ${r.company_name}: send it by email or LinkedIn — you send it yourself`}>Personalised message ↗</button>
      {done && <span className="muted"> · sent by {done === "email" ? "email" : "LinkedIn"} {agoLabel(Math.max(0, Math.floor((Date.now() - Date.parse(checks[r.company_number].personal_at)) / 864e5)) || 0)}</span>}
      {open && (
        <div className="message-box">
          <p className="message-subject"><b>Subject:</b> {m.subject}</p>
          <pre className="call-email">{m.email}</pre>
          <p className="muted message-parts">Built from: {m.parts.map((x, i) => <Fragment key={x.what}>{i ? " · " : ""}{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.what}</a> : x.what}: {x.basis}</Fragment>)}</p>
          <button className="btn-sm" onClick={viaEmail} title="Opens your mail app with this email — add their address and send">Email it</button>{" "}
          <button className="btn-sm" onClick={viaLinkedIn} title={`Copies the short version (${m.linkedin.length} characters) and opens LinkedIn — paste and send`}>LinkedIn</button>
          {/\[[^\]]+\]/.test(m.email) && <span className="muted"> Fill in the [brackets] before sending.</span>}
          {state === "linkedin" && <p className="muted">LinkedIn note copied — paste it in LinkedIn: “{m.linkedin}”</p>}
          {state === "nocopy" && <p className="muted">Couldn't copy — the note: “{m.linkedin}”</p>}
          {state === "email" && <p className="muted">Opened in your mail app — add their address and send.</p>}
          {state && state !== "logged" && setPersonal && <button className="linkish" onClick={() => { setPersonal(r.company_number, sent); setState("logged"); }}>I sent it</button>}
          {state === "logged" && <span className="muted">On Pipeline → Personalised messages</span>}
        </div>
      )}
    </span>
  );
}

// The Copilot sheet (company, name, subject, email — the intro template, as on the cards) and its instructions copied; the
// note to show. Shared by Targeted and the Email list's end-of-day export. No email address is stored here.
async function copilotSheet(rows, notes = {}, file = "copilot-emails") {
  const out = rows.map((r) => { const e = introFor(r, notes[r.company_number]?.text || "");
    return { company_name: r.company_name, company_number: r.company_number, first_name: e.first, last_name: e.last, name_from: e.source,
      email_address: "", subject: e.subject, email: e.text }; });
  downloadSheet(out, columnsFor(["company_name", "company_number", "first_name", "last_name", "name_from", "email_address", "subject", "email"],
    { company_name: "Company", company_number: "Companies House number", first_name: "First name", last_name: "Last name", name_from: "Name from",
      email_address: "Email address", subject: "Subject", email: "Email" }, []), `${file}-${new Date().toISOString().slice(0, 10)}.xlsx`, "Emails");
  try { await navigator.clipboard.writeText(COPILOT_PROMPT(out.length)); return `Sheet saved with ${out.length} emails, and the Copilot instructions are copied — fill in the Email address column from Cognism, attach the sheet to Copilot and paste.`; }
  catch { return `Sheet saved with ${out.length} emails. The Copilot instructions are on the Targeted tab.`; }
}
// What he pastes into Copilot with the exported sheet: drafts only, every one his to check and send (Priority 15)
const COPILOT_PROMPT = (n) => `I've attached a spreadsheet of ${n} companies I want to email. For each row that has an email address:
1. Create a new Outlook email draft to the address in the "Email address" column.
2. Use the "Subject" column as the subject line.
3. Use the "Email" column as the body, exactly as written — keep each line on its own line and don't add blank lines or extra wording.
4. Add my usual email signature below it.
Don't send anything: leave every email in my Drafts folder so I can check each one and send it myself.
When you're done, list any rows you skipped because they had no email address.`;
function CallKit({ r, note = "" }) {
  const [copied, setCopied] = useState("");
  const email = introFor(r, note);
  const first = email.first;
  const script = phoneScript(r, { first });
  const copy = async (k, text) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(""), 1500); } catch { /* select by hand */ } };
  const own = ownership(r);
  return (
    <div className="call-kit">
      {own.status === "foreign" && <p className="sendout-flag call-kit-flag">⚑ Owned abroad{own.owner ? ` by ${own.owner}` : ""}{own.country ? ` (${own.country})` : ""} — find out where FX is decided: here in the UK, or by the group?</p>}
      <details className="sendout-message"><summary>Call script</summary>
        <ul className="call-sheet">{script.map((l) => <li key={l.label}><b>{l.label}:</b> {l.text}</li>)}</ul>
        <button className="btn-sm" onClick={() => copy("script", scriptText(script))}>{copied === "script" ? "Copied" : "Copy script"}</button>
      </details>
      <details className="sendout-message"><summary>Intro email (no gift)</summary>
        {email.subject && <p className="call-email"><b>Subject:</b> {email.subject}{" "}
          <button className="btn-xs" onClick={() => copy("subject", email.subject)}>{copied === "subject" ? "Copied" : "Copy"}</button></p>}
        <pre className="call-email">{email.text}</pre>
        <button className="btn-sm" onClick={() => copy("email", email.text)}>{copied === "email" ? "Copied" : "Copy email"}</button>
        {/\[[^\]]+\]/.test(email.text) && <span className="muted"> Fill in the [brackets] before sending.</span>}
      </details>
    </div>
  );
}

// Zac's review of a lead: Good lead, or Not a fit with a reason (stored as his own verdict — never a bank record).
const VerdictContext = createContext({ verdicts: {}, setVerdict: () => {} });
// Who owns it, up the chain, and where — with Google searches to check it (never fetched).
// The weekly gift send-out (src/accounts/sendout.js): from Wednesday 18:00 UK time the first time this tab opens it
// freezes 15 of his good leads (the Top 20 order; none already sent, contacted or out; one per group) as the week's
// batch, saved so every device shows the same 15. Each row: the registered office in the Cedar sheet's columns, with a
// flag when it's probably not where the team works, and First / Last name boxes for the names he finds in Cognism — kept
// only in this browser tab (sessionStorage), never sent to the site. Swap brings in the next best; the Cedar sheet
// exports the 12 columns with each greeting filled in. His own name, email, phone, the gift and the message are kept on
// this device (localStorage).
const SENDOUT_SETTINGS = "sendout-settings";
// browser storage can be missing or throw (a private window, blocked site data): the page works without it
const readStored = (kind, key, fallback) => { try { return JSON.parse(window[kind].getItem(key)) ?? fallback; } catch { return fallback; } };
const writeStored = (kind, key, value) => { try { window[kind].setItem(key, JSON.stringify(value)); } catch { /* not kept */ } };
const weekLabel = (week) => new Date(`${week}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const SENDOUT_MORE_MAX = 60;   // a week's send-out with "Add 30 more" (api SENDOUT_COMPANIES_MAX)
function SendOut({ rows, contacted, checks, verdicts, lists, notes = {}, password, batches, setBatches, addresses = {}, setAddresses = () => {}, loadError = "", sent = new Map(), sharedOf = {}, ready, onOpen }) {
  const [error, setError] = useState(loadError);
  const [shown, setShown] = useState("");
  const [settings, setSettingsState] = useState(() => readStored("localStorage", SENDOUT_SETTINGS, {}));
  const week = sendoutWeek();
  const live = sendoutLive(week);   // before the first week: a preview, nothing saved
  const [names, setNamesState] = useState(() => readStored("sessionStorage", `sendout-names-${week}`, {}));
  const auth = { authorization: `Bearer ${password}` };
  useEffect(() => { if (loadError) setError(loadError); }, [loadError]);
  const post = async (body) => {
    setError("");
    const res = await fetch(API, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) { setError(got?.error || "Couldn't save — try again."); return null; }
    const next = (got.batches || []).map(sendoutBatch);
    setBatches(next);
    if (got.addresses) setAddresses(got.addresses);
    return next;
  };
  const saveAddress = (n, address) => post({ sendout_address: { company: n, address } });
  const marks = useMemo(() => ({ checks, verdicts, lists }), [checks, verdicts, lists]);
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  const preview = useMemo(() => (!live && ready && batches ? sendoutPick(rows, marks, { contacted, batches, shared: sharedOf, addresses }) : []),
    [live, ready, batches, rows, marks, contacted, sharedOf, addresses]);
  // freeze this week's batch the first time the tab opens after Wednesday 18:00 (once every lead has loaded)
  const freezing = useRef(false);
  useEffect(() => {
    // a week holding only the leads he chose from Today isn't picked yet: the pick goes on top of them
    if (!live || !batches || !ready || freezing.current || batches.some((b) => b.week === week && (b.picked_at || b.sent_at || (b.companies.length && !b.chosen)))) return;
    const companies = sendoutPick(rows, marks, { contacted, batches, shared: sharedOf, addresses });
    if (!companies.length) return;
    freezing.current = true;
    post({ sendout: { week, companies } }).finally(() => { freezing.current = false; });
  }, [live, batches, ready, week, rows, marks, contacted]);   // eslint-disable-line react-hooks/exhaustive-deps
  const current = shown || week;
  // already sent before this list, whatever this list's own state: logged by hand (any week, this one too) or in another
  // week marked sent — never shown, exported or kept in this week's (2 Dec 2026: a week marked sent showed them all)
  const sentBeforeOf = (w) => sentOut((batches || []).map((b) => (b.week === w ? { ...b, sent_at: undefined } : b)));
  const sentBefore = useMemo(() => sentBeforeOf(current), [batches, current]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sentBeforeThisWeek = useMemo(() => sentBeforeOf(week), [batches, week]);   // eslint-disable-line react-hooks/exhaustive-deps
  const batch = (batches || []).find((b) => b.week === current);
  const setSetting = (k, v) => setSettingsState((s) => { const next = { ...s, [k]: v }; writeStored("localStorage", SENDOUT_SETTINGS, next); return next; });
  const setName = (n, k, v) => setNamesState((s) => { const next = { ...s, [n]: { ...(s[n] || {}), [k]: v } }; writeStored("sessionStorage", `sendout-names-${week}`, next); return next; });
  // the contact: what he typed here, else a name from his note on the company, else the finance contact on the record
  const auto = (n) => contactFor(byNumber.get(n) || {}, notes[n]?.text || "");
  const nameOf = (n, k) => (names[n]?.[k] !== undefined ? names[n][k] : auto(n)[k]);
  const opts = (n) => ({ owner: settings.owner || "", email: settings.email || "", phone: settings.phone || "", gift: settings.gift || "",
    template: settings.message || DEFAULT_MESSAGE, first: nameOf(n, "first"), last: nameOf(n, "last"), message: names[n]?.message || "", to: addresses[n] || null });
  const swapIn = (all, b, out) => {
    const keep = b.companies.filter((n) => n !== out);
    const withOut = all.map((x) => (x.week === b.week ? { ...x, skipped: [...(x.skipped || []), out] } : x));
    const next = sendoutPick(rows, marks, { contacted, batches: withOut, keep, n: b.companies.length, shared: sharedOf, addresses });
    return post({ sendout_swap: { week: b.week, out, in: next.find((n) => !b.companies.includes(n)) || null } });
  };
  const swap = (out) => swapIn(batches, batch, out);
  // this week's batch, re-checked once it's loaded (and after it's picked): any company whose address, accounts or FX seat
  // fails the check is swapped for the next best that passes — a batch picked before the check existed included
  const [rechecked, setRechecked] = useState("");
  const rechecking = useRef(false);
  useEffect(() => {
    const b = (batches || []).find((x) => x.week === week);
    if (!ready || !b?.companies.length || b.sent_at || rechecking.current) return;
    // the ones he chose himself stay (their flags show): only the pick's are swapped
    const failing = b.companies.filter((n) => sentBeforeThisWeek.has(n) || (!(b.chosen || []).includes(n) && byNumber.has(n) && sendoutCheck(byNumber.get(n), { shared: Number(sharedOf[n]) || 0, to: addresses[n] || null }).length));
    if (!failing.length) return;
    rechecking.current = true;
    (async () => {
      let all = batches, done = 0;
      for (const n of failing) {
        const cur = all.find((x) => x.week === week);
        if (!cur?.companies.includes(n)) continue;
        const next = await swapIn(all, cur, n);
        if (!next) break;
        all = next; done += 1;
      }
      setRechecked(done ? `${done} swapped out (already sent, or failing the address, accounts or FX check) and replaced with the next best.` : "");
    })().finally(() => { rechecking.current = false; });
  }, [ready, batches, week, byNumber, sharedOf, sentBeforeThisWeek, addresses]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a send-out done by hand (last week's went out before the tab picked any): pasted in, saved as that week's, sent —
  // never picked again, and swapped out of this week's batch if it's already there and not yet sent
  const [hand, setHand] = useState({ text: "", week: "", note: "" });
  // a pasted list of companies to send to (29 Dec 2026, Zac: "any lead which hasn't been contacted will be used for
  // send-outs"): matched to the lists, onto this week's send-out (next week's once it's marked sent) like Today's Add to
  // send-out — company numbers only are saved; ones already gifted or on a send-out are left off and said so
  const [paste, setPaste] = useState({ text: "", note: "", saving: false });
  const pasteFound = useMemo(() => {
    if (!paste.text.trim() || !rows.length || !batches) return null;
    const got = matchSent(paste.text, rows), already = onSendoutAlready(batches);
    const fresh = got.rows.filter((r) => !already.has(r.company_number));
    return { ...got, fresh, already: got.rows.length - fresh.length };
  }, [paste.text, rows, batches]);
  const pasteTo = batches ? chooseWeek(batches, week) : "";
  const savePaste = async () => {
    setPaste((p) => ({ ...p, saving: true }));
    const add = pasteFound.fresh.map((r) => r.company_number);
    const all = await post({ sendout_choose: { week: pasteTo, companies: add } });
    setPaste(all ? { text: "", saving: false, note: `${add.length} added to the send-out for the week of ${weekLabel(pasteTo)}`
      + `${pasteFound.already ? ` · ${pasteFound.already} already gifted or on a send-out, left off` : ""}`
      + `${pasteFound.unmatched.length ? ` · ${pasteFound.unmatched.length} not on our lists (no registered office to send to), left off` : ""}.` }
      : { ...paste, saving: false });
  };
  const handFound = useMemo(() => (hand.text.trim() && rows.length ? matchSent(hand.text, rows) : null), [hand.text, rows]);
  const handTo = hand.week || (batches ? handWeek(batches, week) : "");
  const saveHand = async () => {
    const add = handFound.rows.map((r) => r.company_number);
    let all = await post({ sendout_add: { week: handTo, companies: add } });
    if (!all) return;   // the error shows; the pasted text stays for another try
    let out = 0, stuck = 0;
    for (const n of add) {
      const b = all.find((x) => x.week === week && !x.sent_at && x.companies.includes(n));
      if (!b) continue;
      const next = await swapIn(all, b, n);
      if (next) { all = next; out += 1; } else stuck += 1;
    }
    setHand({ text: "", week: "", note: `${add.length} saved as sent by hand in the week of ${weekLabel(handTo)}`
      + `${out ? ` · ${out} taken out of this week's and replaced` : ""}${stuck ? ` · ${stuck} still in this week's — use Swap` : ""}.` });
  };
  // the batch as shown and exported: never a company already sent, whatever a swap did (this week's own, once marked sent, stay)
  const listed = batch ? batch.companies.filter((n) => !sentBefore.has(n)) : [];
  const hidden = batch ? batch.companies.length - listed.length : 0;
  const exportSheet = () => downloadSheet(listed.map((n) => cedarRow(byNumber.get(n) || { company_name: `Company ${n}` }, opts(n))),
    columnsFor(CEDAR_COLUMNS.map(([k]) => k), Object.fromEntries(CEDAR_COLUMNS)), `cedar-send-out-${batch.week}.xlsx`, "Send out");
  const named = listed.filter((n) => nameOf(n, "first")).length;
  return (
    <div className="list daily sendout">
      <div className="daily-head">
        <span className="muted">Every Wednesday from 6pm: {SENDOUT.n} of your good leads for the gift send-out, best first, with the address each gift goes to (the one you checked and saved, else the registered office) in the Cedar sheet's
          columns. Never a company already sent a gift (those are on Sent out); any whose address looks like an accountant's or a registered-office service, with no
          accounts for two years, or whose FX looks run from abroad is skipped for the next best. Names come from your notes on each company, else the finance contact on the
          record; change any here — what you type stays in this browser tab only.</span>
        {listed.length > 0 && <button className="btn-sm export" onClick={exportSheet}>Cedar sheet (Excel){named ? ` · ${named} named` : ""}</button>}
        {listed.length > 0 && <ZintButton rows={listed.map((n) => byNumber.get(n) || { company_number: n })} name={`send-out-${batch.week}`} />}
      </div>
      {(batches || []).length > 1 && (
        <label className="sendout-week">Week of <select className="input" value={current} onChange={(e) => setShown(e.target.value === week ? "" : e.target.value)}>
          {batches.map((b) => <option key={b.week} value={b.week}>{weekLabel(b.week)}{b.week === week ? " (this week)" : b.week === addWeeks(week, -1) ? " (last week)" : ""}{!b.companies.length && b.hand?.length ? " · sent by hand" : b.sent_at ? " · sent" : ""}</option>)}
        </select></label>)}
      <details className="sendout-settings">
        <summary>Your details on the sheet{settings.owner ? `: ${settings.owner}` : " — add them once"}</summary>
        <div className="sendout-grid">
          {[["owner", "Your name (Owner)"], ["email", "Your email"], ["phone", "Your phone"], ["gift", "Gift"]].map(([k, label]) => (
            <label key={k}>{label}<input className="input" value={settings[k] || ""} onChange={(e) => setSetting(k, e.target.value)} /></label>))}
          <label className="wide">Message — {"{first_name}"}, {"{team}"} and {"{owner_first}"} are filled in for each company
            <textarea className="input" rows={7} value={settings.message || DEFAULT_MESSAGE} onChange={(e) => setSetting("message", e.target.value)} /></label>
        </div>
        <p className="muted">Kept on this device only.</p>
      </details>
      <details className="sendout-settings sendout-paste">
        <summary>Add a list of companies to send to — paste names or numbers</summary>
        <textarea className="input" rows={5} value={paste.text} placeholder="Paste the companies — names or numbers, one a line, or rows copied from a sheet"
          aria-label="Companies to add to the send-out" onChange={(e) => setPaste({ text: e.target.value, note: "", saving: false })} />
        {pasteFound && <p className="muted">{pasteFound.fresh.length} to add
          {pasteFound.already ? ` · ${pasteFound.already} already gifted or on a send-out` : ""}
          {pasteFound.unmatched.length ? ` · ${pasteFound.unmatched.length} not on our lists: ${pasteFound.unmatched.slice(0, 12).join(", ")}${pasteFound.unmatched.length > 12 ? " …" : ""}` : ""}</p>}
        <button className="btn-sm" disabled={!pasteFound?.fresh.length || paste.saving || !pasteTo} onClick={savePaste}>
          Add {pasteFound?.fresh.length || 0} to the send-out for the week of {pasteTo ? weekLabel(pasteTo) : "…"}</button>
        {paste.note && <p className="muted" role="status">{paste.note}</p>}
        <p className="muted">They stay on the list (a doubtful address is flagged, never swapped) and are marked "Added by you". Only company numbers are saved.</p>
      </details>
      <details className="sendout-settings sendout-hand">
        <summary>Add a send-out you did by hand — so those companies are never picked again</summary>
        <label className="sendout-week">Week of <select className="input" value={handTo} onChange={(e) => setHand((h) => ({ ...h, week: e.target.value }))}>
          {[0, -1, -2, -3, -4].map((d) => addWeeks(week, d)).map((w) => <option key={w} value={w}>{weekLabel(w)}{w === week ? " (this week)" : w === addWeeks(week, -1) ? " (last week)" : ""}</option>)}
        </select></label>
        <textarea className="input" rows={4} value={hand.text} placeholder="Paste the companies — names or numbers, one a line, or the rows of the Cedar sheet"
          aria-label="Companies sent by hand" onChange={(e) => setHand((h) => ({ ...h, text: e.target.value, note: "" }))} />
        {handFound && <p className="muted">{handFound.rows.length} found on our lists: {handFound.rows.map((r) => r.company_name).join(", ") || "none"}
          {handFound.unmatched.length ? ` · ${handFound.unmatched.length} line${handFound.unmatched.length === 1 ? "" : "s"} not matched` : ""}</p>}
        <button className="btn-sm" disabled={!handFound?.rows.length || !batches || !handTo} onClick={saveHand}>
          Save {handFound?.rows.length || 0} to the week of {handTo ? weekLabel(handTo) : "…"} as sent</button>
        {hand.note && <p className="muted" role="status">{hand.note}</p>}
      </details>
      {error && <div className="save-error" role="alert">{error}</div>}
      {rechecked && <p className="muted" role="status">{rechecked}</p>}
      {!batches ? <p className="empty">{loadError ? "" : "Loading…"}</p>
        : !batch?.companies.length && !live ? <>
          <p className="sendout-status"><b>First pick: Wednesday {weekLabel(SENDOUT.firstWeek)}, from 6pm.</b>
            {ready ? ` A preview of the ${preview.length} it would pick now — nothing is saved until then.` : " Loading your good leads…"}</p>
          <ol className="daily-rows">
            {preview.map((n, i) => (
              <li className="daily-row sendout-row" key={n}>
                <span className="daily-n">{i + 1}</span>
                <div className="daily-main"><SendOutPlace r={byNumber.get(n)} n={n} shared={Number(sharedOf[n]) || 0} to={addresses[n]} onOpen={onOpen} /></div>
              </li>))}
          </ol>
        </>
        : !batch?.companies.length ? <p className="empty">{ready ? "No good leads left to send — mark more leads good on Today's list." : `Picking this week's ${SENDOUT.n}…`}</p> : <>
          <p className="sendout-status">
            <b>{listed.length} companies</b>{batch.picked_at ? <> · picked {weekLabel(String(batch.picked_at).slice(0, 10))}</> : <> · the pick comes Wednesday from 6pm</>}
            {batch.chosen?.length ? <> · {batch.chosen.filter((n) => listed.includes(n)).length} added by you from Today</> : null}
            {batch.sent_at ? <> · gifts sent {weekLabel(String(batch.sent_at).slice(0, 10))}</> : null}
            <button className="btn-sm" onClick={() => {
              if (!batch.sent_at && !window.confirm(`Mark these ${listed.length} as sent? They move to Sent out and the list can't change after.`)) return;
              post({ sendout_sent: { week: batch.week, sent: !batch.sent_at } });
            }}>{batch.sent_at ? "Not sent yet" : "Mark gifts sent"}</button>
            {!batch.sent_at && batch.companies.length + SENDOUT.n <= SENDOUT_MORE_MAX && <button className="btn-sm" onClick={() => {
              // the same group or name as one already on it or gifted (coveredBy) stays off, as everywhere else
              const covered = coveredBy([...batch.companies, ...sent.keys()], rows);
              const next = sendoutPick(rows, marks, { contacted, batches, keep: batch.companies, n: batch.companies.length + SENDOUT.n + 10, shared: sharedOf, addresses })
                .filter((n) => !covered(n)).slice(0, SENDOUT.n);
              if (!next.length) { setError("No more good leads to add — mark more leads good on Today's list."); return; }
              post({ sendout_more: { week: batch.week, companies: next } });
            }} title={`The next ${SENDOUT.n} best good leads, with the same checks as the first`}>Add {SENDOUT.n} more</button>}
          </p>
          {hidden > 0 && <p className="muted" role="status">{hidden} already sent before (on Sent out) {hidden === 1 ? "is" : "are"} left off this list and the Cedar sheet
            {batch.sent_at ? "." : " — being replaced with your next best."}</p>}
          {batch.sent_at && current === week && <p className="save-error" role="status">This week is marked as sent, so nothing in it can be swapped{hidden ? ` and the ${hidden} left off can't be replaced` : ""}. If you
            haven't posted these yet, press <b>Not sent yet</b> and it's re-checked and refilled straight away.</p>}
          <ol className="daily-rows">
            {listed.map((n, i) => {
              const r = byNumber.get(n) || { company_number: n, company_name: `Company ${n}` };
              const message = cedarRow(r, opts(n)).message;
              return (
                <li className="daily-row sendout-row" key={n}>
                  <span className="daily-n">{i + 1}</span>
                  <div className="daily-main">
                    <SendOutPlace r={r} n={n} shared={Number(sharedOf[n]) || 0} to={addresses[n]} onOpen={onOpen}
                      onSave={current === week && !batch.sent_at ? (a) => saveAddress(n, a) : null} />
                    {(batch.chosen || []).includes(n) && <span className="chip" title="You added it from Today: kept on even if its address is flagged — check it">Added by you</span>}
                    <div className="sendout-names">
                      <input className="input" placeholder="First name" aria-label={`Contact's first name at ${r.company_name}`} value={nameOf(n, "first")} onChange={(e) => setName(n, "first", e.target.value)} />
                      <input className="input" placeholder="Last name" aria-label={`Contact's last name at ${r.company_name}`} value={nameOf(n, "last")} onChange={(e) => setName(n, "last", e.target.value)} />
                      {names[n]?.first === undefined && auto(n).source && <span className="muted">from {auto(n).source}</span>}
                    </div>
                    <details className="sendout-message"><summary>Message{names[n]?.message ? " (edited)" : ""}</summary>
                      <textarea className="input" rows={7} value={message} aria-label={`Message for ${r.company_name}`} onChange={(e) => setName(n, "message", e.target.value)} />
                      {names[n]?.message && <button className="btn-sm" onClick={() => setName(n, "message", "")}>Back to the standard message</button>}
                    </details>
                  </div>
                  {current === week && !batch.sent_at && <button className="btn-sm" title="Take this company out and bring in the next best good lead" onClick={() => swap(n)}>Swap</button>}
                </li>
              );
            })}
          </ol>
        </>}
      {batch?.hand?.length > 0 && <div className="sendout-hand-list">
        <p className="sendout-status"><b>Sent by hand: {batch.hand.length}</b> · never picked again</p>
        <ul className="muted">{batch.hand.map((n) => <li key={n}>{byNumber.get(n)?.company_name || `Company ${n}`}</li>)}</ul>
      </div>}
    </div>
  );
}
// Sent out (Zac, 2 Dec 2026: "I don't want any of the leads I have already sent out to on this new list … remove them
// off good leads, give them their own page"): every company already sent a gift, by week, newest first — logged by hand
// on Send-out, or in a week marked sent. Off Good leads and never picked again; one logged by mistake goes back with
// "Not sent".
// Pipeline → Personalised messages (30 Dec 2026, Zac: "we'll have a new section … nothing to do with follow-ups"): every
// company he sent a personalised first message to, newest first, how and when; Undo takes one off.
function PersonalSent({ rows, checks, onOpen }) {
  const { setPersonal } = useContext(VerdictContext);
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  const sent = Object.entries(checks).filter(([, c]) => c?.personal).sort((a, b) => String(b[1].personal_at).localeCompare(String(a[1].personal_at)));
  const by = (ch) => sent.filter(([, c]) => c.personal === ch).length;
  return (
    <section className="list daily personal-sent">
      <h2>Personalised messages <span className="muted">{sent.length}</span></h2>
      <p className="muted">Every company you sent a personalised first message to, from the <b>Personalised message ↗</b> button on the cards{sent.length ? ` — ${by("email")} by email, ${by("linkedin")} on LinkedIn` : ""}. Its own list: nothing here makes a follow-up.</p>
      {!sent.length ? <p>None yet. Press <b>Personalised message ↗</b> on a card, send it, then <b>I sent it</b>.</p> : (
        <table className="personal-table"><thead><tr><th>Company</th><th>How</th><th>Sent</th><th></th></tr></thead>
          <tbody>{sent.map(([n, c]) => { const r = byNumber.get(n); return (
            <tr key={n}><td>{r ? <button className="linkish" onClick={() => onOpen(n)}>{r.company_name}</button> : n}</td>
              <td>{c.personal === "email" ? "Email" : "LinkedIn"}</td><td>{String(c.personal_at || "").slice(0, 10)}</td>
              <td><button className="btn-xs" onClick={() => setPersonal(n, null)} title="Take it off this list">Undo</button></td></tr>); })}</tbody>
        </table>)}
    </section>
  );
}
function SentOut({ rows, batches, setBatches, sent, password, loadError = "", onOpen }) {
  const [error, setError] = useState(loadError);
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  const weeks = useMemo(() => {
    const by = {};
    for (const [n, x] of sent) (by[x.week] = by[x.week] || []).push({ n, how: x.how });
    return Object.entries(by).sort((a, b) => b[0].localeCompare(a[0]));
  }, [sent]);
  // Remove from Sent out (Zac, 9 Dec 2026: "a button where I can remove leads off my sent out list"): a hand-sent one comes
  // off its hand list, one from a week marked sent comes out of that week — either way back on Good leads and the picks
  const putBack = async (week, company, how = "hand") => {
    setError("");
    const name = companyLabel(byNumber.get(company)?.company_name || company);
    if (!window.confirm(`Take ${name} off Sent out? It goes back on Good leads and can be picked for a send-out again.`)) return;
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify(how === "hand" ? { sendout_unhand: { week, company } } : { sendout_unsend: { week, company } }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) { setError(got?.error || "Couldn't save — try again."); return; }
    setBatches((got.batches || []).map(sendoutBatch));
  };
  const open = (e, n) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  // one paste of his whole sent list makes the hand-sent lists exactly that (Zac, 3 Dec 2026: putting wrong ones back one
  // by one "doesn't let me"): any logged by mistake go back, any missing go on
  const [full, setFull] = useState({ text: "", note: "" });
  const fullFound = useMemo(() => (full.text.trim() && rows.length ? matchSent(full.text, rows) : null), [full.text, rows]);
  const handNow = useMemo(() => new Set([...sent].filter(([, x]) => x.how === "hand").map(([n]) => n)), [sent]);
  const fullPlan = useMemo(() => {
    if (!fullFound) return null;
    const keep = new Set(fullFound.rows.map((r) => r.company_number));
    // one sent before that's no longer on our lists can't be matched from a paste: it stays logged as sent
    for (const n of handNow) if (!byNumber.has(n)) keep.add(n);
    return { keep, back: [...handNow].filter((n) => !keep.has(n)), add: [...keep].filter((n) => !sent.has(n)) };
  }, [fullFound, handNow, sent, byNumber]);
  const saveFull = async () => {
    setError("");
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ sendout_hand_exactly: { week: addWeeks(sendoutWeek(), -1), companies: [...fullPlan.keep] } }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) { setError(got?.error || "Couldn't save — try again."); return; }
    setBatches((got.batches || []).map(sendoutBatch));
    setFull({ text: "", note: `Done: Sent out is now your ${fullPlan.keep.size}${fullPlan.back.length ? ` · ${fullPlan.back.length} put back on Good leads` : ""}`
      + `${fullPlan.add.length ? ` · ${fullPlan.add.length} added` : ""}.` });
  };
  return (
    <div className="list daily sendout">
      <details className="sendout-settings sendout-hand" open={Boolean(full.text)}>
        <summary>Paste your whole sent list — Sent out becomes exactly that</summary>
        <textarea className="input" rows={5} value={full.text} placeholder="Every company you've sent a gift to — names or numbers, one a line, or rows of the Cedar sheet"
          aria-label="Your whole sent list" onChange={(e) => setFull({ text: e.target.value, note: "" })} />
        {fullFound && <p className="muted">{fullFound.rows.length} found on our lists{fullFound.unmatched.length ? ` · ${fullFound.unmatched.length} line${fullFound.unmatched.length === 1 ? "" : "s"} not on our lists (they can't be picked anyway)` : ""}
          {fullPlan ? ` · ${fullPlan.back.length} logged by mistake go back${fullPlan.back.length ? `: ${fullPlan.back.map((n) => companyLabel(byNumber.get(n)?.company_name || n)).join(", ")}` : ""} · ${fullPlan.add.length} to add` : ""}</p>}
        <button className="btn-sm" disabled={!fullFound?.rows.length || !batches} onClick={saveFull}>Make Sent out exactly these {fullFound?.rows.length || 0}</button>
        {fullPlan && fullPlan.keep.size > fullFound.rows.length && <p className="muted">{fullPlan.keep.size - fullFound.rows.length} sent before and no longer on our lists stay logged as sent.</p>}
        {full.note && <p className="muted" role="status">{full.note}</p>}
      </details>
      <div className="daily-head">
        <span className="muted">{sent.size} companies already sent a gift. They're off Good leads and never picked for a send-out again. Add more with
          "Add a send-out you did by hand" on Send-out; one logged by mistake comes off with Remove from Sent out.</span>
      </div>
      {error && <div className="save-error" role="alert">{error}</div>}
      {!batches ? <p className="empty">{error ? "" : "Loading…"}</p> : !weeks.length ? <p className="empty">Nothing sent yet.</p> : weeks.map(([week, items]) => (
        <section key={week}>
          <p className="sendout-status"><b>Week of {weekLabel(week)}</b> · {items.length}</p>
          <ol className="daily-rows">
            {items.map(({ n, how }) => {
              const r = byNumber.get(n);
              return (
                <li className="daily-row sendout-row" key={n}>
                  <div className="daily-main">
                    <a className="co" href={companyPath(n)} onClick={(e) => open(e, n)}>{companyLabel(r?.company_name || `Company ${n}`)}</a>
                    <span className="muted"> · {n} · {how === "hand" ? "sent by hand" : "from the Send-out tab"}</span>
                  </div>
                  <button className="btn-sm" title="Take it off Sent out: back on Good leads and the send-out picks"
                    onClick={() => putBack(week, n, how)}>Remove from Sent out</button>
                </li>
              );
            })}
          </ol>
        </section>))}
    </div>
  );
}
// A send-out row's company, its number and its registered office, with why the address may not reach the team.
// A company's place on the send-out: the address the gift goes to — the one he saved (checked against the company's own
// website: a floor, a unit, a trading name, a corrected postcode), else the registered office with its warnings — and,
// on this week's unsent list, a box to change it (3 Dec 2026, Zac: the dashboard should use the checked addresses).
const ADDRESS_INPUTS = [["company_name", "Name on the parcel"], ["address_1", "Address 1"], ["address_2", "Address 2"], ["city", "City"],
  ["postcode", "Postcode"], ["team", "Team name in the message"], ["note", "Where it's from (e.g. their website)"]];
function SendOutPlace({ r = {}, n, shared = 0, to = null, onOpen, onSave = null }) {
  const a = sendTo(r, to), flags = to ? [] : addressFlags(r, { shared });
  const reg = splitAddress(r);
  const [draft, setDraft] = useState(null);
  const open = (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(n); } };
  const start = () => setDraft({ company_name: to?.company_name || "", address_1: a.line1, address_2: a.line2, city: a.city, postcode: a.postcode,
    team: to?.team || "", note: to?.note || "" });
  const save = async () => { if (await onSave(draft)) setDraft(null); };
  return <>
    <span className="good-top"><a className="co" href={companyPath(n)} onClick={open}>{to?.company_name || companyLabel(r.company_name || `Company ${n}`)}</a>
      <span className="muted sendout-num">{n}</span></span>
    <span className="daily-sub">{[a.care_of, a.line1, a.line2, a.city, a.postcode].filter(Boolean).join(", ") || "No registered office on file"}</span>
    {a.saved
      ? <span className="muted sendout-checked">✓ Checked address{a.note ? ` — ${a.note}` : ""}. Registered office: {[reg.line1, reg.line2, reg.city, reg.postcode].filter(Boolean).join(", ") || "none on file"}</span>
      : <span className="muted sendout-checked">Registered office (Companies House)</span>}
    {flags.map((f) => <p className="sendout-flag" key={f.kind}>⚠ {f.text}</p>)}
    {onSave && !draft && <button type="button" className="btn-xs" onClick={start}>{a.saved ? "Edit address" : "Change address"}</button>}
    {onSave && draft && <div className="sendout-grid sendout-address">
      {ADDRESS_INPUTS.map(([k, label]) => (
        <label key={k} className={k === "note" ? "wide" : ""}>{label}<input className="input" value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} /></label>))}
      <div className="wide">
        <button type="button" className="btn-sm" disabled={!draft.address_1.trim() || !draft.postcode.trim()} onClick={save}>Save address</button>
        {a.saved && <button type="button" className="btn-sm" onClick={async () => { if (await onSave(null)) setDraft(null); }}>Back to the registered office</button>}
        <button type="button" className="btn-sm" onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </div>}
  </>;
}

// FX signals (fxsignals.js): the FX score with every point, each labelled Recorded (a filing or register says it) or
// Estimate (worked out), with the quote behind it and a link to the filing. Public records only (OGL).
const CONF_LABEL = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" };
// The words to Ctrl+F in the filing (Zac, 2 Dec 2026: "provide the sentence where it was from so I can just control-F
// search for it"), with a button that copies them.
function FindPhrase({ text }) {
  const [copied, setCopied] = useState(false);
  if (!text) return null;
  const copy = async (e) => {
    e.preventDefault();
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* select it by hand */ }
  };
  return (
    <span className="find-phrase" title="Open the filing, press Ctrl+F and paste">
      Ctrl+F <q>{text}</q> <button type="button" className="btn-xs" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </span>
  );
}
function FactorList({ items, good }) {
  return (
    <ul className="fx-factors">
      {items.map((f) => (
        <li key={f.text}>
          <span className={good ? "fx-yes" : "fx-no"}>{good ? "✓" : "✗"}</span> {f.text}
          <span className={`chip ${f.type}`}>{f.type === "recorded" ? "Recorded" : "Estimate"}</span>
          {(f.evidence || f.url) && (
            <details className="fx-more"><summary>Read more</summary>
              {f.evidence && <blockquote>“{f.evidence}”</blockquote>}
              {f.url && <a href={f.url} target="_blank" rel="noreferrer">{/companieshouse|company-information/.test(f.url) ? "The filing at Companies House" : "Source"} ↗</a>}
              <FindPhrase text={f.find} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
function FxSignalsPanel({ r }) {
  const fx = fxSignals(r);
  const insight = fxInsight(r);
  return (
    <section className="panel fx-signals">
      <h2 className="panel-h">FX insight · score {fx.score} of 100 <span className={`chip conf-${fx.confidence}`}>{CONF_LABEL[fx.confidence]}</span></h2>
      {insight.summary && <p className="fx-summary">{insight.summary}</p>}
      {(insight.positives.length > 0 || insight.negatives.length > 0) && (
        <div className="fx-factor-cols">
          {insight.positives.length > 0 && <div><h4>For calling</h4><FactorList items={insight.positives} good /></div>}
          {insight.negatives.length > 0 && <div><h4>Against</h4><FactorList items={insight.negatives} /></div>}
        </div>
      )}
      <h4 className="panel-h">The score, point by point</h4>
      <p className="panel-p">
        <b>Currencies:</b> {fx.currencies.codes.length ? fx.currencies.codes.join(", ") : "none named"}
        {fx.currencies.codes.length > 0 && <span className={`chip ${fx.currencies.type}`}>{fx.currencies.type === "recorded" ? "Recorded" : "Estimate"}</span>}
        {" · "}<b>Hedging:</b> {fx.hedging.value ? fx.hedging.text : "none found in the records"}
      </p>
      {fx.items.length ? (
        <ul className="fx-items">
          {fx.items.map((x) => (
            <li key={x.key}>
              <span className={`lead-p${x.points < 0 ? " neg" : ""}`}>{x.points > 0 ? `+${x.points}` : `−${-x.points}`}</span>
              <b>{x.label}</b>{x.value ? `: ${x.value}` : ""}
              <span className={`chip ${x.type}`}>{x.type === "recorded" ? "Recorded" : "Estimate"}</span>
              {(x.evidence || x.url) && (
                <details className="fx-more"><summary>Read more</summary>
                  {x.evidence && <blockquote>“{x.evidence}”</blockquote>}
                  {x.url && <a href={x.url} target="_blank" rel="noreferrer">{/companieshouse|company-information/.test(x.url) ? "The filing at Companies House" : "Source"} ↗</a>}
                  {x.date && <span className="muted"> · {x.date}</span>}
                  <FindPhrase text={x.find} />
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="muted panel-p">No FX signal in the public records yet.</p>}
      <p className="muted panel-p">Points: {Object.entries(FX_SIGNAL_WEIGHTS).map(([k, w]) => `${k} ${w > 0 ? "+" : "−"}${Math.abs(w)}`).join(" · ")}. A foreign parent only loses points where the records lean to group treasury abroad. {OGL_CREDIT}</p>
    </section>
  );
}

// The ownership chain drawn upwards: the company, its top UK parent on the register (linked), then the owner abroad the
// accounts, the LEI register or the register name (not on the UK register: no link).
function GroupTree({ r, o }) {
  const g = groupOf(r);
  const ch = (n) => `https://find-and-update.company-information.service.gov.uk/company/${n}`;
  const nodes = [{ name: r.company_name, url: r.companies_house_url || ch(r.company_number), note: "this company" }];
  if (g?.hops && g.top_name) nodes.push({ name: g.top_name, url: g.top ? ch(g.top) : "", note: `top UK parent, ${g.hops} level${g.hops === 1 ? "" : "s"} up the register` });
  const abroad = o.says.find((x) => x.status === "foreign" && x.owner);
  if (abroad && !nodes.some((n) => n.name === abroad.owner)) nodes.push({ name: abroad.owner, url: "", note: `${abroad.country} — from the ${abroad.from}, not on the UK register` });
  else if (o.owner && !nodes.some((n) => n.name === o.owner)) nodes.push({ name: o.owner, url: "", note: o.country ? `${o.country}` : "owner" });
  if (nodes.length < 2) return null;
  return (
    <ol className="group-tree">
      {[...nodes].reverse().map((n, i) => (
        <li key={n.name + i} className={i === nodes.length - 1 ? "self" : ""}>
          {n.url ? <a href={n.url} target="_blank" rel="noreferrer">{n.name} ↗</a> : <b>{n.name}</b>} <span className="muted">{n.note}</span>
        </li>
      ))}
    </ol>
  );
}

// The corporate structure as a tree (Zac, 2 Dec 2026: "Zint's … corporate structure — replicate that"), from the free
// ownership snapshot (tools/psc_deals.py --structure-out): owners registered abroad at the top, the UK parents down to this
// company, its subsidiaries under it (theirs indented), the subsidiaries its accounts name abroad, then its sister
// companies. Each UK company links to Companies House; one on our lists opens its page here.
const CH_COMPANY = "https://find-and-update.company-information.service.gov.uk/company/";
function StructureBox({ n, name, note, self, st, rowsByNumber, onOpen }) {
  const [nm, status, cat] = (n && st.nodes?.[n]) || [];
  const row = n ? rowsByNumber?.get(n) : null;
  return (
    <span className={`st-box${self ? " self" : ""}`}>
      {n ? <a href={`${CH_COMPANY}${n}`} target="_blank" rel="noreferrer">{name || nm || n}</a> : <b>{name}</b>}
      {status && status !== "active" && <span className="chip">{status}</span>}
      {cat && <span className="muted"> · {String(cat).toLowerCase()} accounts</span>}
      {note && <span className="muted"> · {note}</span>}
      {row && !self && <button className="chip chip-keep st-ours" onClick={() => onOpen(n)}>on our list{row.turnover_gbp ? ` · ${money(row.turnover_gbp)}` : ""}</button>}
    </span>
  );
}
function StructureTree({ r, o, st, rowsByNumber, onOpen }) {
  const box = { st, rowsByNumber, onOpen };
  const lines = [];
  // owners abroad: the register's, else the one the accounts / LEI register name
  const abroad = st.abroad?.length ? st.abroad.map(([name, country]) => ({ name, note: `${country || "abroad"} · registered outside the UK` }))
    : o.says.filter((x) => x.status === "foreign" && x.owner).slice(0, 1).map((x) => ({ name: x.owner, note: `${x.country} · from the ${x.from}` }));
  abroad.forEach((a, i) => lines.push({ key: `a${i}`, level: 0, el: <StructureBox name={a.name} note={a.note} {...box} /> }));
  const top = abroad.length ? 1 : 0;
  const ups = [...(st.up || [])].reverse();
  ups.forEach(([n, name, others], i) => lines.push({ key: `u${n}`, level: top + i,
    el: <StructureBox n={n} name={name} note={i === 0 ? `top UK parent${others ? ` (+${others} other UK owner${others === 1 ? "" : "s"})` : ""}` : (others ? `+${others} other UK owner${others === 1 ? "" : "s"}` : "")} {...box} /> }));
  const self = top + ups.length;
  lines.push({ key: "self", level: self, el: <StructureBox n={r.company_number} name={r.company_name} note="this company" self {...box} /> });
  const kids = {};
  for (const [n, depth, parent] of st.subs || []) (kids[parent] ||= []).push(n);
  const walk = (parent, level) => (kids[parent] || []).forEach((n) => {
    lines.push({ key: `s${n}`, level, el: <StructureBox n={n} {...box} /> });
    walk(n, level + 1);
  });
  walk(r.company_number, self + 1);
  if (r.subsidiaries_abroad) lines.push({ key: "abroad-subs", level: self + 1, el: <span className="st-box"><b>Abroad:</b> {r.subsidiaries_abroad} <span className="muted">· from its accounts</span></span> });
  const counts = [abroad.length && `${abroad.length} owner${abroad.length === 1 ? "" : "s"} abroad`, ups.length && `${ups.length} UK parent${ups.length === 1 ? "" : "s"}`,
    st.subs?.length && `${st.subs.length} UK subsidiar${st.subs.length === 1 ? "y" : "ies"}`, st.sisters?.length && `${st.sisters.length} sister compan${st.sisters.length === 1 ? "y" : "ies"}`].filter(Boolean);
  return (
    <div className="structure">
      <h3 className="panel-h">Corporate structure{counts.length ? `: ${counts.join(" · ")}` : ""}</h3>
      <ul className="st-tree">
        {lines.map((l) => <li key={l.key} style={{ paddingLeft: `${l.level * 20}px` }}>{l.level > 0 && <span className="st-branch">└</span>}{l.el}</li>)}
      </ul>
      {st.sisters?.length > 0 && <>
        <h4 className="panel-h">Sister companies (same parent)</h4>
        <ul className="st-tree">{st.sisters.map((n) => <li key={n}><StructureBox n={n} {...box} /></li>)}</ul>
      </>}
      <p className="muted panel-p">From Companies House's register of people with significant control (corporate owners), {st.subs?.length >= 25 ? "the first 25 subsidiaries, " : ""}and the company's accounts.</p>
    </div>
  );
}

function OwnershipPanel({ r, structure, rowsByNumber, onOpen }) {
  const o = ownership(r);
  return (
    <section className="panel">
      <h2 className="panel-h">Ownership: {OWNERSHIP_LABEL[o.status]}{o.status === "foreign" ? ` (${o.country})` : ""}</h2>
      <p className="panel-p"><b>{o.chain.join(" → ")}</b></p>
      {structure ? <StructureTree r={r} o={o} st={structure} rowsByNumber={rowsByNumber} onOpen={onOpen} /> : <GroupTree r={r} o={o} />}
      {o.says.length > 0 && <ul className="call-why">{o.says.map((x) => <li key={x.from}><b>{x.from}:</b> {x.status === "uk" ? "UK-owned" : x.status === "foreign" ? "Foreign-owned" : "Not known"}{x.owner ? ` — ${x.owner}` : ""}{x.status === "foreign" ? ` (${x.country})` : ""}{x.note ? ` (${x.note})` : ""}{x.quote ? <> — “{x.quote}”{x.url && <> <a href={x.url} target="_blank" rel="noreferrer">source ↗</a></>}</> : null}</li>)}</ul>}
      {(() => { const pc = parentCheck(r); return pc.signs.length > 0 && (
        <div className="panel-p"><b>Parent check{pc.label ? `: ${pc.label}` : ""}</b>
          <ul className="call-why">{pc.signs.map(([t, p]) => <li key={t}>{t}{p ? <span className={p > 0 ? "rank-p" : "rank-p neg"}> {p > 0 ? "+" : "−"}{Math.abs(p)}</span> : null}</li>)}</ul></div>); })()}
      {o.source && <p className="muted panel-p">Answer from {o.source}.{r.ultimate_parent_evidence ? ` Accounts: “${r.ultimate_parent_evidence}”` : ""}</p>}
      <p className="panel-p">{o.searches.map(([label, url]) => <a key={url} className="chip" href={url} target="_blank" rel="noreferrer">{label} ↗</a>)}</p>
    </section>
  );
}

// Where finance decisions sit (control.js): the lean, every sign for and against with its points, and what to ask.
function SeatPanel({ r }) {
  const seat = financeSeat(r);
  const forUk = seat.signs.filter((x) => x.points > 0);
  const against = seat.signs.filter((x) => x.points < 0);
  return (
    <section className="panel">
      <h2 className="panel-h">Where finance decisions sit: {seat.verdict}</h2>
      {(() => { const c = abroadCheck(r); return c.state && <p className={`panel-p${c.state === "abroad" ? " warn-text" : ""}`}>
        <b>The second check: </b>{c.state === "abroad" ? `marked down, run from abroad — ${c.why.join("; ")}.`
          : c.state === "uk" ? `kept — ${c.why.join("; ")}.` : `not decided yet — still to read ${c.missing.join(" and ")}.`}</p>; })()}
      <div className="score-groups open">
        {forUk.length > 0 && <div className="score-group"><h4>Decided in the UK</h4><ul>{forUk.map((x) => <li key={x.text}><span className="lead-p">+{x.points}</span>{x.text}</li>)}</ul></div>}
        {against.length > 0 && <div className="score-group"><h4>Run from abroad</h4><ul>{against.map((x) => <li key={x.text}><span className="lead-p neg">−{-x.points}</span>{x.text}</li>)}</ul></div>}
        {!seat.signs.length && <p className="muted panel-p">Nothing in the records points either way.</p>}
      </div>
      {seat.questions.length > 0 && <>
        <h4 className="panel-h">Ask on the call</h4>
        <ul className="call-why">{seat.questions.map((q) => <li key={q}>{q}</li>)}</ul>
      </>}
      <p className="muted panel-p">A lean from the register, the lender and the accounts' own words — check it with them, and against the CRM before calling.</p>
    </section>
  );
}

// What we can pitch them: Investec's products matched to the company's filed facts (pitch.js), each with its reason.
function PitchPanel({ r }) {
  const pitches = pitchFor(r);
  if (!pitches.length) return null;
  return (
    <section className="panel">
      <h2 className="panel-h">What we can pitch them</h2>
      <ul className="pitch-list">
        {pitches.map((p) => (
          <li key={p.key}><b>{p.name}</b> <span className="chip">{p.group}</span>
            <div>{p.why}</div>
            <div className="muted">{p.what}. <a href={p.source} target="_blank" rel="noreferrer">Investec page</a></div></li>
        ))}
      </ul>
      <p className="muted panel-p">Matched from the company's filed accounts and the public registers — check current rates and appetite with the desk before quoting.</p>
    </section>
  );
}

// The 18-step outreach sequence on a list card: start it (Day 0 = the cold email, or the gift landing), tick steps off,
// the next one due shown first; the whole plan folds open.
function SequencePanel({ r, which }) {
  const { setSequence } = useContext(VerdictContext);
  const [draft, setDraft] = useState(null);
  const today = new Date().toISOString().slice(0, 10);
  const seq = r.seq;
  if (!seq?.start) {
    return (
      <p className="panel-p seq-start">
        <button className="btn-sm" onClick={() => setSequence(r.company_number, { start: today, ...(which === "post" ? { gift: today } : {}), done: {} })}
                title="Day 0 is today: the cold email, or the day the gift is sent">Start sequence today</button>
        <span className="muted"> or Day 0 on </span>
        <input type="date" aria-label="Sequence Day 0" onChange={(e) => e.target.value && setSequence(r.company_number, { start: e.target.value, done: {} })} />
      </p>
    );
  }
  const steps = plan(seq);
  const next = nextStep(seq);
  const toggle = (step) => {
    const done = { ...(seq.done || {}) };
    if (done[step]) delete done[step]; else done[step] = today;
    setSequence(r.company_number, { ...seq, done });
  };
  const doneCount = Object.keys(seq.done || {}).length;
  return (
    <details className="seq">
      <summary>
        {next ? <><b className={`seq-when ${next.when}`}>{next.when === "overdue" ? "Overdue" : next.when === "today" ? "Today" : filedWhen(next.due)}</b>
          {" "}Step {next.step}: {next.label}</> : <b>Sequence finished</b>}
        <span className="muted"> · {doneCount}/{SEQUENCE.length} done · Day 0 {filedWhen(seq.start)}</span>
      </summary>
      {which === "post" && (
        <p className="panel-p">Gift sent on <input type="date" value={seq.gift || ""} onChange={(e) => setSequence(r.company_number, { ...seq, gift: e.target.value || undefined })} /></p>
      )}
      <ul className="seq-steps">
        {steps.map((s) => (
          <li key={s.step} className={s.done ? "done" : s.due < today ? "late" : ""}>
            <label><input type="checkbox" checked={Boolean(s.done)} onChange={() => toggle(s.step)} />
              <span className="seq-due">{filedWhen(s.due)}</span> <span className={`seq-kind ${s.kind}`}>{s.kind}</span> Step {s.step}: {s.label}</label>
            {s.kind === "email" && <button className="btn-link" onClick={() => setDraft(draft === s.step ? null : s.step)}>{draft === s.step ? "hide email" : "email"}</button>}
            {s.step === 1 && which !== "post" && <RolePicker r={r} seq={seq} />}
            {s.kind === "call" && !s.done && s.step === next?.step && <CallLine r={r} seq={seq} />}
            {draft === s.step && <StepEmail r={r} which={which} step={s.step} />}
          </li>
        ))}
      </ul>
      <button className="btn-link" onClick={() => { if (confirm("Clear this company's sequence?")) setSequence(r.company_number, null); }}>Clear sequence</button>
    </details>
  );
}

// Who got the first email: tick the Finance Director, Financial Controller and Finance Manager (Zac's rule of thumb —
// email the finance team, call the next day).
function RolePicker({ r, seq }) {
  const { setSequence } = useContext(VerdictContext);
  const roles = seq.roles || [];
  const flip = (k) => setSequence(r.company_number, { ...seq, roles: roles.includes(k) ? roles.filter((x) => x !== k) : [...roles, k].sort((a, b) => Object.keys(ROLES).indexOf(a) - Object.keys(ROLES).indexOf(b)) });
  return (
    <span className="role-pick"> emailed:
      {Object.entries(ROLES).map(([k, name]) => (
        <label key={k} className="check"><input type="checkbox" checked={roles.includes(k)} onChange={() => flip(k)} /> {name.split(" / ")[0]}</label>
      ))}
    </span>
  );
}

// The call after the email: who to ask for and the opening line.
function CallLine({ r, seq }) {
  const c = callScript(r, seq, firstName(r));
  return <div className="call-line"><b>{c.ask}</b>{c.emailed.length > 0 && <span className="muted"> · emailed: {c.emailed.join(", ")}</span>}<div>“{c.line}”</div></div>;
}

// The follow-ups due, at the top of Today: every list's sequence steps due today or overdue — calls first (each the day
// after its email, with who to ask for and the line), then emails (the draft one click away), then LinkedIn — overdue
// and best leads first, only the kinds with something due. Nothing is sent. (Starting a company's sequence is on its
// Pipeline list card, SequencePanel.)
function Today({ rows, lists, onOpen }) {
  const { setSequence } = useContext(VerdictContext);
  const q = useMemo(() => todayQueue(rows, lists, { perDay: 0 }), [rows, lists]);
  const today = new Date().toISOString().slice(0, 10);
  const link = (r) => <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>;
  const tick = (x) => setSequence(x.r.company_number, { ...x.seq, done: { ...(x.seq.done || {}), [x.step.step]: today } });
  const Item = ({ x, children }) => (
    <article className="card loss-card">
      <div className="card-top"><div className="card-name">{link(x.r)} <span className="chip">{LIST_NAMES[x.list] || "Not on a list"}</span>
        {x.r.lead_score !== undefined && <span className="chip lead-chip">Score {score100(x.r.lead_score)}</span>}</div>
        {x.step && <div className="loss-fig"><b className={`seq-when ${x.step.when}`}>{x.step.when === "overdue" ? `Overdue (${filedWhen(x.step.due)})` : "Today"}</b>
          <span className="muted">Step {x.step.step}: {x.step.label}</span></div>}</div>
      {children}
    </article>
  );
  const Section = ({ title, items, render }) => items.length > 0 && (
    <section className="today-sec"><h3 className="panel-h">{title} <span className="tab-n">{items.length}</span></h3>{items.map(render)}</section>
  );
  return (
    <div className="list">
      <Section title="Calls" items={q.calls} render={(x) => (
        <Item key={x.r.company_number} x={x}><CallLine r={x.r} seq={x.seq} />
          <div className="card-foot"><button className="btn-sm" onClick={() => tick(x)}>Done</button></div></Item>)} />
      <Section title="Emails" items={q.emails} render={(x) => (
        <Item key={x.r.company_number} x={x}>
          {x.step.step === 1 && x.list !== "post" && <p className="panel-p">Email the Finance Director, the Financial Controller and the Finance Manager.</p>}
          <details><summary className="btn-link">Draft</summary><StepEmail r={x.r} which={x.list} step={x.step.step} /></details>
          <div className="card-foot"><button className="btn-sm" onClick={() => tick(x)}>Sent</button></div></Item>)} />
      <Section title="LinkedIn" items={q.linkedin} render={(x) => (
        <Item key={x.r.company_number} x={x}><div className="card-foot"><button className="btn-sm" onClick={() => tick(x)}>Done</button></div></Item>)} />
    </div>
  );
}

// One email step's draft: the step's template (templates.js) filled from the company's records, editable, with Copy and
// where each filled part came from; any of the templates can be picked instead. Nothing is sent.
function StepEmail({ r, which, step }) {
  const { moves } = useContext(VerdictContext);
  const [key, setKey] = useState(stepTemplate(which, step));
  const filled = key ? fillTemplate(key, r, moves || {}) : null;
  const [text, setText] = useState(filled?.text || "");
  const [copied, setCopied] = useState(false);
  const pick = (k) => { setKey(k); setText(k ? fillTemplate(k, r, moves || {}).text : ""); };
  return (
    <div className="step-email">
      <select value={key} onChange={(e) => pick(e.target.value)} aria-label="Template">
        <option value="">{key ? "No template" : "No template for this step yet — pick one"}</option>
        {Object.entries(TEMPLATES).map(([k, t]) => <option key={k} value={k}>{t.name}</option>)}
      </select>
      {key && <>
        <textarea className="input email-edit" rows={12} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Step ${step} email`} />
        <button className="btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* select by hand */ } }}>
          {copied ? "Copied" : "Copy"}</button>
        {/\[[^\]]+\]/.test(text) && <span className="muted"> Fill in the [brackets] before sending.</span>}
        <p className="muted panel-p">{filled?.sources.join(" · ")}</p>
      </>}
    </div>
  );
}

// My lists: the companies Zac put on his call, chocolate / mailing and email lists, the next sequence step due first, each
// with an export (the mailing list's carries the addressee and registered office). The Call list leads with a recent FX
// loss, biggest first, then by lead score (Zac, 24 Nov 2026: "rank the call list by recent FX loss as the main one").
// The Mail list's finance decision makers (15 Dec 2026, Zac: "when a company gets sent there we will search for any
// related finance decision makers" — tools/finance_people.py, every two hours): each name with its role and where it came
// from, a LinkedIn search for each (made, never fetched), and the best one as the letter's addressee.
function FinancePeople({ r, found }) {
  if (!found) return <p className="muted panel-p">Finance decision makers: looking them up — the next run (every two hours) checks Companies House, its website and the news.</p>;
  const li = (name) => "https://www.linkedin.com/search/results/people/?" + new URLSearchParams({ keywords: `${name} ${String(r.company_name || "").replace(/\s+(?:LIMITED|LTD|PLC|LLP)\.?$/i, "")}` });
  return (
    <div className="panel-p">
      <b>Finance decision makers</b> <span className="muted">· checked {found.checked}</span>
      {found.people?.length ? <ul className="call-why">{found.people.map((p) => (
        <li key={p.name}><b>{p.name}</b>{p.role ? `, ${p.role}` : ""} <span className="muted">— {p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.source} ↗</a> : p.source}</span>
          {" · "}<a href={li(p.name)} target="_blank" rel="noreferrer">LinkedIn ↗</a></li>))}
      </ul> : <p className="muted">No one named in its public records — ask for the Finance Director.</p>}
      {found.clues?.length > 0 && <p className="muted">Had a finance director before: {found.clues.join("; ")} — ask who holds the role now.</p>}
    </div>
  );
}

function MyLists({ which, rows, lists, notes = {}, onOpen, onContact, onEmail, onSendout = () => false, financePeople = {} }) {
  const byNumber = useMemo(() => Object.fromEntries(rows.map((r) => [r.company_number, r])), [rows]);
  const { setList, verdicts = {} } = useContext(VerdictContext);
  const [missingOnly, setMissingOnly] = useState(false);
  const [copilotNote, setCopilotNote] = useState("");
  // also marked Good lead (30 Nov 2026): kept when his note says worth a call, flagged as a probable double otherwise
  const alsoGood = useMemo(() => alsoGoodLeads(lists, verdicts, notes, which), [lists, verdicts, notes, which]);
  const [goodOnly, setGoodOnly] = useState(false);
  const alsoN = Object.keys(alsoGood).length, keepN = Object.values(alsoGood).filter((x) => x.worthCall).length;
  const onThis = Object.entries(lists).filter(([, v]) => v.list === which);
  const sentOff = onThis.filter(([n]) => onSendout(n));   // gifted or on this week's send-out (or its group): off this list
  const mine = onThis.filter(([n]) => !onSendout(n) && (!goodOnly || alsoGood[n]));
  const missingCount = mine.filter(([, v]) => v.missing).length;
  const today = new Date();
  const lossFirst = which === "call" ? byRecentLoss(today) : () => 0;
  const list = mine.filter(([, v]) => Boolean(v.missing) === missingOnly)
    .sort((a, b) => lossFirst(byNumber[a[0]], byNumber[b[0]])
      || sequenceRank(a[1].seq, today).localeCompare(sequenceRank(b[1].seq, today)) || String(b[1].at).localeCompare(String(a[1].at)))
    .map(([n, v]) => ({ ...(byNumber[n] || { company_number: n, company_name: n }), added_at: v.at, missing: v.missing, seq: v.seq }));
  const due = mine.filter(([, v]) => !v.missing && ["overdue", "today"].includes(nextStep(v.seq, today)?.when)).length;
  const need = { call: "a number or the finance director's name", email: "an email address", post: "a name or address" }[which] || "the details";
  // Laid out like Zac's follow-up grid: account, number, name, title, CRM, then blank LinkedIn / email / mobile for him to
  // fill from Cognism on the bank's side (never stored here), Send out or Cold, the gift date and every step's date.
  // the Mail list: the same recipient as its card (format.js mailRecipient — the record's confirmed contact over an
  // unverified lookup, both-backed flagged in Check Recipient); the other lists: the record's contact, else the role
  const to = (r) => (which === "post" ? mailRecipient(r, financePeople[r.company_number])
    : { name: presentedContact(r) ? r.finance_contact : "", role: presentedContact(r) ? r.finance_contact_role || "" : "", review: "" });
  const exportList = () => downloadSheet(list.map((r) => ({
    account_name: r.company_name, company_number: r.company_number,
    name: to(r).name || "", job_title: (to(r).name ? to(r).role : "") || askFor(r), check_recipient: to(r).review,
    crm: "", linkedin: "", email_address: "", mobile_number: "",
    send_out_or_cold: which === "post" ? "Send out" : "Cold", gift_send_out_date: r.seq?.gift || "", address: r.registered_address || "",
    postcode: r.postcode || "", what_to_pitch: pitchLine(r), ...gridCells(r.seq),
  })), columnsFor(["account_name", "company_number", "name", "job_title", ...(which === "post" ? ["check_recipient"] : []), "crm", "linkedin", "email_address", "mobile_number", "send_out_or_cold",
    "gift_send_out_date", "address", "postcode", "what_to_pitch", ...GRID_COLUMNS.map(([k]) => k)],
    { account_name: "Account Name", company_number: "Companies House Number", name: "Name", job_title: "Job Title", check_recipient: "Check Recipient", crm: "CRM", linkedin: "LinkedIn",
      email_address: "Email Address", mobile_number: "Mobile Number", send_out_or_cold: "Send Out or Cold", gift_send_out_date: "Gift Send Out Date",
      ...Object.fromEntries(GRID_COLUMNS) }, []), `${which}-list-${new Date().toISOString().slice(0, 10)}.xlsx`, LIST_NAMES[which]);
  return (
    <div className="list">
      <div className="filters filings-bar">
        <button className={`btn-sm${!missingOnly ? " on" : ""}`} aria-pressed={!missingOnly} onClick={() => setMissingOnly(false)}>
          Ready ({mine.length - missingCount}){due ? ` · ${due} due` : ""}</button>
        <button className={`btn-sm${missingOnly ? " on" : ""}`} aria-pressed={missingOnly} onClick={() => setMissingOnly(true)}
                title={`Companies where you couldn't find ${need}`}>Can't find info ({missingCount})</button>
        {alsoN > 0 && <button className={`btn-sm${goodOnly ? " on" : ""}`} aria-pressed={goodOnly} onClick={() => setGoodOnly(!goodOnly)}
                title="On this list and also marked Good lead">Also good leads ({alsoN})</button>}
        <button className="btn-sm export" onClick={exportList} disabled={!list.length}>Export Excel ({list.length})</button>
        <ZintButton rows={list} name={`${which}-list`} />
        {which === "email" && (() => {
          const day = new Date().toLocaleDateString("en-CA");
          const added = list.filter((r) => r.added_at && new Date(r.added_at).toLocaleDateString("en-CA") === day);
          return <>
            <button className="btn-sm wrap-primary" disabled={!added.length} onClick={async () => setCopilotNote(await copilotSheet(added, notes, "todays-emails"))}
              title="Everything you put on the Email list today, as the Copilot sheet (company, name, subject, email) with the instructions copied">Today's emails for Copilot ({added.length})</button>
            <button className="btn-sm" disabled={!list.length} onClick={async () => setCopilotNote(await copilotSheet(list, notes, "email-list"))}>All for Copilot ({list.length})</button>
          </>;
        })()}
      </div>
      {copilotNote && <p className="muted" role="status">{copilotNote}</p>}
      {sentOff.length > 0 && <p className="panel-p muted">{sentOff.length} on this list {sentOff.length === 1 ? "is" : "are"} on a send-out list (gifted, on this week's send-out, or in the same group) and left off: {sentOff.map(([n]) => rows.find((r) => r.company_number === n)?.company_name || n).join(", ")}.</p>}
      {alsoN > 0 && <p className="panel-p muted">{alsoN} on this list {alsoN === 1 ? "is" : "are"} also marked Good lead: {keepN} your note says {keepN === 1 ? "is" : "are"} worth a call (meant to be on both){alsoN - keepN ? `, ${alsoN - keepN} without — probably a double: keep one or take it off this list` : ""}.</p>}
      {list.map((r, i) => (
        <article className="card loss-card" key={r.company_number}>
          <div className="card-top">
            <div className="card-name">
              <span className="call-n">{i + 1}</span>
              <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
              <span className="chip">{industryOf(r)}</span>
              {alsoGood[r.company_number] && <span className={`chip ${alsoGood[r.company_number].worthCall ? "chip-keep" : "chip-double"}`}
                title={alsoGood[r.company_number].note ? `Your note: ${alsoGood[r.company_number].note}` : "No note"}>
                {alsoGood[r.company_number].worthCall ? "Also a good lead — your note: worth a call" : "Also on Good leads — a double?"}</span>}
            </div>
            <div className="loss-fig">
              {which === "call" && recentFxLoss(r, today) > 0 && (
                <a href={r.fx_gain_loss_url || r.accounts_url || companyPath(r.company_number)} target="_blank" rel="noreferrer"
                   title="A recent FX loss: £50k+ in accounts filed in the last 6 months">
                  <b>{money(recentFxLoss(r, today))} FX loss</b> · filed {filedLabel(r)}</a>)}
              <span className="muted">added {filedWhen(String(r.added_at || "").slice(0, 10))}</span></div>
          </div>
          {which === "post" && mailRecipient(r, financePeople[r.company_number]).review
            && <p className="panel-p recipient-check" role="note">⚠ {mailRecipient(r, financePeople[r.company_number]).review}</p>}
          {which === "post" && <p className="panel-p"><b>{mailAddressee(r, financePeople[r.company_number])}</b>{r.registered_address ? ` · ${r.registered_address}${r.postcode ? `, ${r.postcode}` : ""}` : " · address: see Companies House"}</p>}
          {which === "post" && <FinancePeople r={r} found={financePeople[r.company_number]} />}
          {which === "call"
            ? (() => {   // the lines to call on shown, the rest on a click (9 Dec 2026, the tidy)
                const lines = callSheet(r, { note: notes[r.company_number]?.text || "" });
                const up = lines.filter((l) => CALL_LINES_SHOWN.includes(l.label)), rest = lines.filter((l) => !CALL_LINES_SHOWN.includes(l.label));
                return <>
                  <ul className="call-sheet" aria-label={`Call notes: ${r.company_name}`}>
                    {up.map((l) => <li key={l.label}><b>{l.label}:</b> {l.text}</li>)}
                  </ul>
                  {rest.length > 0 && <details className="good-more"><summary>{rest.map((l) => l.label).join(" · ")}</summary>
                    <ul className="call-sheet">{rest.map((l) => <li key={l.label}><b>{l.label}:</b> {l.text}</li>)}</ul></details>}
                </>;
              })()
            : pitchLine(r) && <p className="panel-p"><b>Pitch:</b> {pitchLine(r)}</p>}
          <LeadScore r={r} />
          {!r.missing && <SequencePanel r={r} which={which} />}
          <div className="card-foot">
            <button className="btn-sm" onClick={() => setList(r.company_number, which, !r.missing)}
                    title={r.missing ? "Found it — back to Ready" : `Couldn't find ${need} — park it under Can't find info`}>
              {r.missing ? "Found it — move to Ready" : "Can't find info"}</button>
            <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { e.preventDefault(); onOpen(r.company_number); }}>Open company page →</a>
            <EmailButton r={r} onEmail={onEmail} />
            <span className="loss-contacted"><ContactedButton number={r.company_number} name={r.company_name} mark={null} onContact={onContact} /></span>
            <VerdictButtons number={r.company_number} />
          </div>
        </article>
      ))}
      {!list.length && <div className="empty">{missingOnly ? "Nothing parked here." : `Nothing on your ${LIST_NAMES[which].toLowerCase()} yet — use the “+ ${LIST_NAMES[which]}” button on any card or company page.`}</div>}
    </div>
  );
}

// Zac's own lists: call list, chocolate / mailing list, email list — one each company; clicking the chosen one again
// takes it off. Shown beside the verdict buttons wherever they are.
// The page's six tabs, by job (Zac, 28 Nov 2026: "there's like a million different dashboards — we need to really
// streamline it"; he chose six tabs by job over the 33 in five sections). Each tab's views, the one it opens on first.
// Today is one page (the follow-ups due, then today's list to mark); Leads picks its view from one "Show" list (LEAD_VIEWS)
// instead of a row of tabs; "" is the Accounts list itself. Call today and Outreach went — Today and Pipeline cover them.
const TAB_SECTIONS = [
  ["today", "Today", ["daily", "today"]],
  ["good", "Good leads", ["goodleads", "extragood", "base", "notbase", "targeted", "research", "sendout", "sent"]],
  ["pipeline", "Pipeline", ["list-call", "list-email", "list-post", "contacted", "email", "personal"]],
  ["leads", "Leads", ["", "cohorts", "fit", "now", "hits", "losses", "new", "fresh", "hidden", "emerging", "filings", "shy", "foreign", "uk", "simple"]],
  // New FD & PE (29 Dec 2026, Zac: "lets build this as a separate tab as well"): a seventh, with New money moved in
  ["fdpe", "New FD & PE", ["fdpe", "money"]],
  ["sources", "Sources", ["alerts", "jobs", "search"]],
  ["day", "Your day", ["wrapped", "scoreboard", "niches"]],
];
// remembered from the layouts before (five sections, and the first four) — and the two views that went
const OLD_SECTIONS = { daily: "today", find: "leads", follow: "pipeline", learn: "day", more: "leads", fresh: "leads", lists: "pipeline", all: "leads" };
const GONE_VIEWS = { calls: "daily", outreach: "list-call" };
const sectionOf = (view) => TAB_SECTIONS.find(([, , views]) => views.includes(view || ""))?.[0] || "today";
// The Leads tab's "Show" list: every view of the leads, with what it shows
const LEAD_VIEWS = [
  ["", "All leads"], ["cohorts", "Prospect cohorts"], ["fit", "Best fit"], ["now", "Call now"], ["hits", "Hit list"], ["losses", "FX losses"],
  ["new", "New this week"], ["fresh", "Fresh finds"], ["hidden", "Hidden from filters"], ["emerging", "Emerging niches"],
  ["filings", "FX filings"], ["shy", "Hard to broker"], ["foreign", "Foreign-owned"], ["uk", "UK in name"], ["simple", "P&L sheet"],
];
// a tab's place in its section (flex order): the order TAB_SECTIONS lists them
const tabOrder = (section, view) => { const i = TAB_SECTIONS.find(([k]) => k === section)?.[2].indexOf(view); return i >= 0 ? i : 99; };
// the kinds of good lead, on one picker under the Good leads tab
const GOOD_KINDS = [["goodleads", "Every good lead"], ["extragood", "Extra good ★★★★"], ["targeted", "Targeted"], ["notbase", "Not on your sheet"], ["research", "Research harder"],
  ["later", "Contacted by a colleague"]];
const CALL_LINES_SHOWN = ["Why we're calling", "FX exposure", "Ask", "Your note"];   // the call card's lines shown; the rest on a click
const LIST_NAMES = { call: "Call list", email: "Email list", post: "Mail list" };   // post: the chocolate / letter mailing
function ListButtons({ number }) {
  const { lists, setList } = useContext(VerdictContext);
  const on = lists?.[number]?.list;
  return (
    <span className="list-btns" role="group" aria-label="Add to a list">
      {Object.entries(LIST_NAMES).map(([key, name]) => (
        <button key={key} className={`btn-sm${on === key ? " on" : ""}`} aria-pressed={on === key}
                title={on === key ? `On your ${name.toLowerCase()} — click to take it off` : `Add to your ${name.toLowerCase()}`}
                onClick={() => setList(number, on === key ? null : key)}>{on === key ? "✓ " : "+ "}{name}</button>
      ))}
    </span>
  );
}

function VerdictButtons({ number }) {
  return <><ListButtons number={number} /><VerdictOnly number={number} /></>;
}
function VerdictOnly({ number }) {
  const { verdicts, setVerdict, setRating, setContacts } = useContext(VerdictContext);
  const [asking, setAsking] = useState(false);
  const [askingGood, setAskingGood] = useState(false);   // Good lead asks its points of contact first, as on Today's list
  const v = verdicts[number];
  if (v?.verdict) {
    return (
      <span className={`verdict verdict-${v.verdict}`}>
        {v.verdict === "good" ? "Good lead" : `Not a fit${v.reason ? `: ${v.reason}` : ""}`}
        {v.verdict === "good" && <RatingStars value={ratingOf(verdicts, number)} onChange={(k) => setRating(number, k)} name="this lead" />}
        {v.verdict === "good" && <ContactPoints value={contactPointsOf(verdicts, number)} onChange={(k) => setContacts(number, k)} name="this lead" />}
        <button className="btn-link" onClick={() => setVerdict(number, null)} title="Clear your verdict">undo</button>
      </span>
    );
  }
  if (askingGood) {
    return (
      <span className="verdict">
        <ContactPoints value="" onChange={(k) => { if (!k) return; setAskingGood(false); setVerdict(number, "good", "", 0, k); }} name="this lead" placeholder="Points of contact first…" />
        <button className="btn-link" onClick={() => setAskingGood(false)}>cancel</button>
      </span>
    );
  }
  if (asking) {
    return (
      <span className="verdict">
        {VERDICT_REASONS.map((reason) => (
          <button key={reason} className="btn-sm" onClick={() => { setAsking(false); setVerdict(number, "not_fit", reason); }}>{reason}</button>
        ))}
        <button className="btn-link" onClick={() => setAsking(false)}>cancel</button>
      </span>
    );
  }
  return (
    <span className="verdict">
      <button className="btn-sm" onClick={() => setAskingGood(true)} title="A lead worth calling — pick its points of contact, then rate it">Good lead</button>
      <button className="btn-sm" onClick={() => setAsking(true)} title="Not a fit — drops it from the lists; pick why">Not a fit</button>
    </span>
  );
}

// The company's group (its top UK parent, from the ownership register) and the other group companies the list holds,
// when "One per group" folded them into this row.
function GroupChips({ r }) {
  const name = groupName(r), abroad = groupOf(r)?.abroad;
  const members = r.group_members || [];
  if (!name && !members.length && !abroad && !groupActivity(r)) return null;
  return (<>
    {name && <span className="chip" title={`Top UK parent: ${name} (${groupOf(r).top})${abroad ? ` — owned by ${abroad}` : ""}`}>Group: {name}</span>}
    {!name && abroad && <span className="chip" title="Its corporate owner is registered abroad">Owner abroad: {abroad}</span>}
    {groupActivity(r) && <span className="chip good" title={`A holding company: what its group trades, from ${activityLine(groupActivity(r))} (sector codes ${groupActivity(r).sic.join(", ")})${groupActivity(r).niche ? ` — niche ${groupActivity(r).niche}` : ""}`}>
      Group trades as: {industryOf(r).replace(/^Manufacturing: /, "")}</span>}
    {members.length > 0 && <span className="chip" title={members.map((m) => m.company_name).join("\n")}>+{members.length} group compan{members.length === 1 ? "y" : "ies"}</span>}
  </>);
}

// The Hard to broker tab (Zac, 13 Nov 2026): leads in sectors payment firms often decline or restrict — scrap, bullion,
// jewellery, art, mining, metals, waste, fuel, vehicles, phones, tobacco, vapes, shipping, bloodstock, commodities —
// where a bank's FX desk can win. Tagged daily (sourcer/niches.broker_shy: customs records first, else the sector);
// never weapons, gambling, crypto, cannabis or adult. Grouped by sector, highest lead score first.
function HardToBroker({ rows, shyOf, onOpen, onContact, onEmail }) {
  const [sector, setSector] = useState("");
  const all = rows.filter((r) => shyOf[r.company_number] && !isOut(r) && !r.dropped)
    .sort((a, b) => (b.lead_score || 0) - (a.lead_score || 0));
  const counts = {};
  for (const r of all) counts[shyOf[r.company_number].niche] = (counts[shyOf[r.company_number].niche] || 0) + 1;
  const list = sector ? all.filter((r) => shyOf[r.company_number].niche === sector) : all;
  const exportShy = () => downloadSheet(list.map((r, i) => ({
    rank: i + 1, company_name: r.company_name, company_number: r.company_number, website: siteOf(r), lead_score: score100(r.lead_score),
    sector: shyOf[r.company_number].niche, why_brokers_shy: shyOf[r.company_number].why, turnover_gbp: r.turnover_gbp || "",
    fx_loss_gbp: Number(r.fx_gain_loss_gbp) < 0 ? -Number(r.fx_gain_loss_gbp) : "", lead_reasons: r.lead_reasons || "",
    companies_house_url: chCompanyUrl(r.company_number),
  })), columnsFor(["rank", "company_name", "company_number", "website", "lead_score", "sector", "why_brokers_shy", "turnover_gbp",
    "fx_loss_gbp", "lead_reasons", "companies_house_url"], { why_brokers_shy: "Why brokers shy away", turnover_gbp: "Turnover (£)",
    fx_loss_gbp: "FX loss (£)" }, ["rank", "lead_score", "turnover_gbp", "fx_loss_gbp"]),
    `hard-to-broker-${new Date().toISOString().slice(0, 10)}.xlsx`, "Hard to broker");
  return (
    <div className="list">
      <div className="filters filings-bar">
        <span className="muted">{list.length} companies in sectors payment firms often decline or limit — where a bank's FX desk can win.
          Check Investec's own appetite for the sector before calling. Never weapons, gambling, crypto, cannabis or adult.</span>
        <select value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
          <option value="">All sectors ({all.length})</option>
          {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>
        <button className="btn-sm export" onClick={exportShy} disabled={!list.length}>Export Excel ({list.length})</button>
        <button className="btn-sm" onClick={() => downloadCognismCompanies(list, "hard-to-broker")} disabled={!cognismCompanyRows(list).length}>
          Cognism company list ({cognismCompanyRows(list).length})</button>
      </div>
      {list.slice(0, 200).map((r, i) => (
        <article className="card loss-card" key={r.company_number}>
          <div className="card-top">
            <div className="card-name">
              <span className="call-n">{i + 1}</span>
              <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
              <span className="chip">{shyOf[r.company_number].niche}</span>
              {siteOf(r) && <a className="site" href={siteUrl(siteOf(r))} target="_blank" rel="noreferrer">{siteLabel(siteOf(r))}</a>}
          <GroupChips r={r} />
            </div>
            <div className="loss-fig">
              {r.turnover_gbp && <b className="call-turnover">{money(Number(r.turnover_gbp))}</b>}
              {Number(r.fx_gain_loss_gbp) < 0 && <span className="muted">FX loss {money(-Number(r.fx_gain_loss_gbp))}</span>}
            </div>
          </div>
          <p className="panel-p muted">{shyOf[r.company_number].why}</p>
          <LeadScore r={r} />
          <div className="card-foot">
            <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { e.preventDefault(); onOpen(r.company_number); }}>Open company page →</a>
            <EmailButton r={r} onEmail={onEmail} />
            <span className="loss-contacted"><ContactedButton number={r.company_number} name={r.company_name} mark={null} onContact={onContact} /></span>
            <VerdictButtons number={r.company_number} />
          </div>
        </article>
      ))}
      {!list.length && <div className="empty">Nothing tagged yet — the morning ranking run tags every lead's sector (first run after this change).</div>}
    </div>
  );
}

// The New money tab: who was just bought by private equity, who is buying companies, who just raised funding, who has
// a new overseas owner or an employee ownership trust — from Companies House's ownership register (last 120 days,
// each with its FX sign) and the news. Newest first.
const MONEY_KINDS = { pe_buyout: "Bought by PE", news_pe: "PE deal (news)", pe_debt: "Buyout-style debt", acquired: "Buying companies", news_funding: "Just funded",
  overseas_buyer: "New overseas owner", eot: "Employee ownership trust" };
const MONEY_FILTERS = [["", "All"], ["pe", "Private equity"], ["acquired", "Buying companies"], ["news_funding", "Just funded"],
  ["overseas_buyer", "Overseas owner"], ["eot", "EOT"]];
function NewMoney({ password, listed, onOpen, rows: listRows = [] }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [industry, setIndustry] = useState("");
  const byNumber = useMemo(() => new Map(listRows.map((r) => [r.company_number, r])), [listRows]);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=deals`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then(async (res) => { const body = await res.json().catch(() => ({})); if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`); return body; })
      .then((body) => { if (live) setData(body); })
      .catch((e) => { if (live) { setError(e.message); setData({ items: [], news: [] }); } });
    return () => { live = false; };
  }, [password]);
  const rows = useMemo(() => {
    const items = [...(data?.items || []).map((d) => ({ ...d, at: d.date, signs: (d.fx_signs || []).join(" · "),
      url: `https://find-and-update.company-information.service.gov.uk/company/${d.company_number}/persons-with-significant-control` })),
      ...(data?.news || []).map((a) => ({ kind: a.kind, at: String(a.at).slice(0, 10), company_number: a.company_number, company_name: a.company_name,
        detail: a.detail, signs: a.tracked ? "on your lists" : "", tracked: a.tracked, url: a.url }))]
      // the deal's own sector codes (ownership register pass), else the list row's
      .map((d) => ({ ...d, industry: industryOf(d.sic?.length ? d : byNumber.get(d.company_number) || {}) }));
    return items.filter((d) => !ukNamed(d) && (!filter || (filter === "pe" ? /pe/.test(d.kind) : d.kind === filter)) && (!mine || d.tracked || listed.has(d.company_number)))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [data, filter, mine, listed, byNumber]);
  const industryCounts = rows.reduce((c, d) => ({ ...c, [d.industry]: (c[d.industry] || 0) + 1 }), {});
  const shown = industry ? rows.filter((d) => d.industry === industry) : rows;
  if (!data) return <div className="list"><div className="empty">Loading new money…</div></div>;
  const open = (d) => (e) => { if (listed.has(d.company_number) && e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(d.company_number); } };
  return (
    <div className="list">
      {error && <div className="save-error" role="alert">New money couldn't load ({error}).</div>}
      <div className="filters filings-bar">
        <div className="groups" role="group" aria-label="Kind">
          {MONEY_FILTERS.map(([k, label]) => <button key={k || "all"} aria-pressed={filter === k} className={`grp${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{label}</button>)}
        </div>
        <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> On my lists only</label>
        <select className="input" value={industry} onChange={(e) => setIndustry(e.target.value)} aria-label="Industry">
          <option value="">Any industry</option>
          {Object.entries(industryCounts).sort((a, b) => b[1] - a[1]).map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}
        </select>
        <span className="muted">{shown.length} · ownership register {data.made_at ? `read ${filedWhen(data.made_at.slice(0, 10))}` : "not read yet"} (last {data.window_days || 120} days, with an FX sign)</span>
      </div>
      <div className="sheet-wrap">
        <table className="sheet">
          <thead><tr><th>When</th><th>What</th><th>Company</th><th>Industry</th><th>Detail</th><th>FX sign</th></tr></thead>
          <tbody>
            {shown.slice(0, 500).map((d, i) => (
              <tr key={`${d.kind}:${d.company_number}:${i}`}>
                <td className="num">{d.at ? filedWhen(d.at) : ""}</td>
                <td><span className={`chip${/pe|acquired/.test(d.kind) ? " warn" : ""}`}>{MONEY_KINDS[d.kind] || d.kind}</span></td>
                <td><a href={listed.has(d.company_number) ? companyPath(d.company_number) : chCompanyUrl(d.company_number)} onClick={open(d)}
                       target={listed.has(d.company_number) ? undefined : "_blank"} rel="noreferrer">{d.company_name || d.company_number}</a>
                  {!listed.has(d.company_number) && <span className="muted"> · new lead</span>}</td>
                <td className="muted">{d.industry}</td>
                <td>{d.detail} <a href={d.url} target="_blank" rel="noreferrer" className="muted">{/^news/.test(d.kind) ? "Article ↗" : "Owners ↗"}</a></td>
                <td className="muted">{d.signs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <div className="empty">Nothing yet — the ownership register is read each morning, and the news of funding rounds and PE deals daily.</div>}
    </div>
  );
}

// The lead score as a chip with its reasons on one line (format.js leadScore: LEAD_POINTS).
// The lead score's reasons as bullets: why it fits, why now, and what counts against it (Zac, 15 Nov 2026: "clean up
// the section which justifies why it got that score — bullet points").
function ScoreBreakdown({ r, open = false }) {
  const parts = r.lead_parts || [];
  const groups = [["Fits because", parts.filter(([, p, c]) => p > 0 && c !== "timing")],
                  ["Why now", parts.filter(([, p, c]) => p > 0 && c === "timing")],
                  ["Counts against", parts.filter(([, p]) => p < 0)]].filter(([, g]) => g.length);
  if (!groups.length) return null;
  return (
    <div className={`score-groups${open ? " open" : ""}`}>
      {groups.map(([title, g]) => (
        <div className="score-group" key={title}>
          <h4>{title}</h4>
          <ul>{g.map(([why, p]) => <li key={why}><span className={`lead-p${p < 0 ? " neg" : ""}`}>{p > 0 ? "+" : "−"}{Math.abs(p)}</span>{why}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

function LeadScore({ r }) {
  if (r.lead_score === undefined) return null;
  const line = leadLine({ score: r.lead_score, fit: r.lead_fit, timing: r.lead_timing, parts: r.lead_parts || [] });
  return (
    <details className="lead-line" title={line}>
      <summary><span className="chip lead-chip">Score {score100(r.lead_score)}{r.lead_fit !== undefined ? ` · Fit ${r.lead_fit} · Now ${r.lead_timing}` : ""}</span>
        <span className="muted">Why this score</span></summary>
      <ScoreBreakdown r={r} />
    </details>
  );
}

// A clean spreadsheet for Cognism's upload (format.js cognismRow): company, domain, postcode, the named finance contact split
// into first / last name, or the role to find. Enrich it in Cognism; nothing comes back here.
// Zint's Company Matcher upload (format.js zintRows): Company Number, Company Name and Assigned Owner ("Unassigned"), to
// dupe-check leads against the bank's CRM through Zint's link to it. Nothing comes back here.
function downloadZint(rows, name) {
  const day = new Date().toISOString().slice(0, 10);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([zintCsv(rows)], { type: "text/csv" })), download: `${name}-zint-upload-${day}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function ZintButton({ rows, name }) {
  const n = zintRows(rows).length;
  return <button className="btn-sm" onClick={() => downloadZint(rows, name)} disabled={!n}
                 title="Companies House number, company name and Assigned Owner as “Unassigned” — upload in Zint's Company Matcher to dupe-check these against the CRM">Zint upload ({n})</button>;
}
function downloadCognism(rows, name) {
  downloadSheet(rows.map(cognismRow), COGNISM_COLUMNS, `${name}-cognism-${new Date().toISOString().slice(0, 10)}.xlsx`, "Cognism");
}

function downloadCognismCompanies(rows, name) {
  downloadSheet(cognismCompanyRows(rows), COGNISM_COMPANY_COLUMNS, `${name}-cognism-companies-${new Date().toISOString().slice(0, 10)}.xlsx`, "Companies");
}

// Figures written as numbers in the spreadsheets (sortable, summable); everything else as text.
const NUMBER_FIELDS = ["rank", "filed_fx_score", "turnover_gbp", "fx_wallet_low_gbp", "fx_wallet_high_gbp", "fx_gain_loss_gbp",
  "fx_gain_loss_prior_gbp", "fx_loss_gbp", "fx_prior_gbp"];

// The lead checklist and every reason not to progress (format.js leadChecklist / reasonsNotToProgress). "CRM checked"
// is Zac's own tick after checking the bank's CRM; nothing from the CRM is kept here. Compact on Call today cards.
const CHECK_MARK = { yes: "✓", no: "✗", check: "?", warn: "!" };
function LeadCheck({ r, checks = {}, onCrm, compact = false }) {
  const items = leadChecklist(r, checks);
  const reasons = reasonsNotToProgress(r);
  const crm = Boolean(checks[r.company_number]?.crm);
  return (
    <div className={`lead-check${compact ? " compact" : ""}`}>
      <ul className="lc-items">
        {items.map((i) => (
          <li key={i.key} className={`lc lc-${i.state}`} title={i.detail}>
            <span className="lc-mark">{CHECK_MARK[i.state]}</span>
            {i.manual && onCrm
              ? <label className="lc-crm"><input type="checkbox" checked={crm} onChange={(e) => onCrm(r.company_number, e.target.checked)} /> {i.label}</label>
              : <span className="lc-l">{i.label}</span>}
            {!compact && <span className="lc-d">{i.detail}</span>}
          </li>
        ))}
      </ul>
      <div className="lc-not">
        <span className="fxl">Reasons not to progress</span>
        {reasons.length
          ? <ul>{reasons.map((x) => <li key={x.text} className={x.serious ? "serious" : ""}>{x.text}</li>)}</ul>
          : <span className="muted"> none found in the records — still check the CRM and ask the questions</span>}
      </div>
    </div>
  );
}

function LossCard({ r, onOpen, onEmail, onContact }) {
  const priorLine = r.prior === null ? "" : `last year ${r.prior < 0 ? "a loss of " + money(-r.prior) : r.prior > 0 ? "a gain of " + money(r.prior) : "nil"}`;
  return (
    <article className="card loss-card">
      <div className="card-top">
        <div className="card-name">
          {r.onList
            ? <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
            : <a className="co" href={chCompanyUrl(r.company_number)} target="_blank" rel="noreferrer" title="Open on Companies House">{r.company_name}</a>}
          {r.onList ? <span className="chip own">On your Accounts list</span> : <span className="chip">From FX filings</span>}
          {lossGrew(r) && <span className="chip warn">Worse than last year</span>}
        </div>
        <div className="loss-fig">
          <Src href={r.fx_gain_loss_url || r.accounts_url} title={r.fx_gain_loss_evidence || "Open the accounts"}><b>−{money(r.loss)}</b> FX loss</Src>
          <span className="muted">{[r.share !== null ? `${(r.share * 100).toFixed(1)}% of ${money(r.turnover_gbp)} turnover` : r.size_estimate,
            priorLine].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      <div className="loss-facts">
        <span><span className="fxl">Filed</span> {r.accounts_filed_on ? filedWhen(r.accounts_filed_on.slice(0, 10)) : r.filed ? filedWhen(r.filed) : "—"}</span>
        <span><span className="fxl">Hedging</span> {r.fx_forwards || r.fx_today || <em>none named in the accounts</em>}</span>
        {(r.main_currency || r.currencies_in_accounts) && <span><span className="fxl">Currency</span> {r.currencies_in_accounts || r.main_currency}</span>}
        {r.turnover_regions && <span><span className="fxl">Sales</span> {r.turnover_regions}</span>}
        {r.incumbent_bank && <span><span className="fxl">Bank</span> {r.incumbent_bank.split(":")[0]}</span>}
      </div>
      <div className="loss-facts">
        {r.finance_contact
          ? <span><span className="fxl">Finance</span> {r.finance_contact}{r.finance_contact_role ? ` · ${r.finance_contact_role}` : ""}{r.finance_contact_confidence ? ` (${r.finance_contact_confidence})` : ""}</span>
          : <span><span className="fxl">Finance</span> <em>no one confirmed</em>{(r.fd_search_url || r.company_name) && <> · <a href={r.fd_search_url || googleFd(r)} target="_blank" rel="noreferrer">Google the FD ↗</a></>}</span>}
        {r.run_from_abroad && <span className="muted">{r.run_from_abroad}</span>}
      </div>
      <div className="card-foot">
        {r.onList && <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>Open company page →</a>}
        <EmailButton r={r} onEmail={onEmail} />
        {r.onList && <span className="loss-contacted"><ContactedButton number={r.company_number} name={r.company_name} mark={null} onContact={onContact} /></span>}
      </div>
    </article>
  );
}

// Each data feed's last run — ok, stale (older than it should be) or failed, linked to the run's log — and the
// contact searches left this month: a broken run shows here instead of passing unnoticed.
function StatusStrip({ status }) {
  const lines = statusLines(status);
  const alerts = lines.find(l => l.job === "alerts");
  const streams = status?.jobs?.alerts?.streams;
  if (alerts && streams) {
    const counts = Object.entries(streams).map(([name, s]) =>
      `${name === "psc" ? "PSC" : name} ${s.events}${s.issue ? ` (${s.issue}, ${s.streak} run${s.streak === 1 ? "" : "s"})` : ""}`);
    const state = status.jobs.alerts.state;
    const prefix = state === "partial" ? "Check alerts" : alerts.text;
    const key = Object.values(streams).some(s => /^HTTP 40[13]/.test(s.issue)) ? ["Check CH_STREAM_KEY (Streaming API)"] : [];
    const watch = status.jobs.alerts.watch;
    if (watch) {
      const labels = { new_owner_individual: "New individual owner", new_fd: "FD / CFO", fd_left: "FD / CFO departure",
        new_charge: "Borrowing", new_owner: "Ownership", new_owner_pe: "PE owner", fx_charge: "FX charge", pe_debt: "PE debt" };
      const found = Object.entries(watch.found || {}).map(([kind, count]) => `${labels[kind] || kind.replaceAll("_", " ")} ${count}`);
      counts.push(`Filing watch: ${watch.checked || 0} companies, ${watch.filings || 0} new filings, ${watch.waiting || 0} waiting, ${watch.errors || 0} incomplete, ${watch.refusals || 0} refusals`,
        found.length ? found.join(", ") : "No filing alerts");
      if (watch.issue) counts.push(`${watch.issue} (${watch.streak} consecutive)`);
    }
    alerts.text = [prefix, ...key, ...counts].join(" · ");
  }
  if (lines.every((l) => l.level === "unknown")) return null;
  const searches = searchAllowance(status);
  const off = lines.filter((l) => !["ok", "unknown"].includes(l.level));
  // one line, the detail on a click (9 Dec 2026, the tidy): green when every run is fine, else what needs a look
  return (
    <details className="status-strip">
      <summary className={`st st-${off.some((l) => l.level === "failed") ? "failed" : off.length ? "stale" : "ok"}`}>
        <span className="st-dot" />{off.length ? `Data: ${off.map((l) => l.label).join(", ")} need${off.length === 1 ? "s" : ""} a look` : "Data: every run up to date"}</summary>
      <div className="status-lines">
      {lines.map((l) => (
        <span key={l.job} className={`st st-${l.level}`} title={l.note || ""}>
          <span className="st-dot" />{l.label}: {l.run && l.level !== "ok" ? <a href={l.run} target="_blank" rel="noreferrer">{l.text}</a> : l.text}
        </span>
      ))}
      {searches && <span className="st st-info" title="Web searches used to confirm finance contacts">Searches left this month: {searches}</span>}
      </div>
    </details>
  );
}

// A button at the foot of a card: takes the company to the Email generator tab.
function EmailButton({ r, onEmail }) {
  return <button className="more-btn email-go" onClick={() => onEmail(r)} title="Draft the Investec email for this company in the Email drafts tab">Email drafts →</button>;
}

// The Email generator tab: each company taken there, newest first, with the Investec master cold email filled in from
// its filings (email.js) in an editable box — copy it, fill the gaps, send it yourself. Nothing is sent from here.
function EmailGenerator({ items, onChange, onRemove, onOpen }) {
  if (!items.length) {
    return <div className="list"><div className="empty">No companies here yet — press “Email drafts →” at the bottom of a company’s card.</div></div>;
  }
  return <div className="list">{items.map((it) => <EmailItem key={it.number} it={it} onChange={onChange} onRemove={onRemove} onOpen={onOpen} />)}</div>;
}

function EmailItem({ it, onChange, onRemove, onOpen }) {
  const draft = useMemo(() => emailDraft(it.row || {}), [it.row]);
  const saved = it.text ?? draft.text;
  const [text, setText] = useState(saved);
  useEffect(() => { setText(saved); }, [saved]);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  const keep = () => { if (text !== saved) onChange(it.number, text === draft.text ? null : text); };
  const r = it.row || {};
  return (
    <article className="card email-card">
      <div className="card-top">
        <div className="card-name">
          {r.company_number && r.rank
            ? <a className="co" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>{r.company_name}</a>
            : <a className="co" href={chCompanyUrl(r.company_number || it.number)} target="_blank" rel="noreferrer">{r.company_name}</a>}
          {r.finance_contact && <span className="muted">{r.finance_contact}{r.finance_contact_role ? ` · ${r.finance_contact_role}` : ""}</span>}
        </div>
        <div className="email-btns">
          <button className="btn-sm contacted" onClick={copy}>{copied ? "Copied" : "Copy email"}</button>
          {text !== draft.text && <button className="btn-sm" onClick={() => { setText(draft.text); onChange(it.number, null); }} title="Back to the generated draft">Reset</button>}
          <button className="btn-sm" onClick={() => onRemove(it.number)}>Remove</button>
        </div>
      </div>
      <textarea className="input email-edit" rows={16} value={text} aria-label={`Email to ${r.company_name}`}
                onChange={(e) => setText(e.target.value)} onBlur={keep} />
      {draft.gaps.length > 0 && <div className="email-gaps">Fill in: {draft.gaps.join(" · ")}</div>}
      {draft.basis.length > 0 && <div className="email-basis">From: {draft.basis.join(" · ")}</div>}
    </article>
  );
}

// When to call, the two strongest facts (each linked to its record), the currency line and the opener.
function CallPrep({ r }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(r.opener || r.call_angle || ""); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  return (
    <>
      {r.when_to_call && <div className="when">When to call: {r.when_to_call}{r.planning_window_now === "yes" ? " · planning window now" : ""}</div>}
      {[r.fact_1, r.fact_2].filter(Boolean).map((fact) => (
        <div key={fact} className="fact"><Src href={factUrl(r, fact)}>{fact}</Src></div>
      ))}
      {r.main_currency && (
        <div className="when">Currency: {[r.main_currency, r.currency_direction, r.currency_confidence && `${r.currency_confidence} confidence`].filter(Boolean).join(" · ")}</div>
      )}
      {(r.opener || r.call_angle) && (
        <div className="angle">
          <span>{r.opener || r.call_angle}</span>
          <button className="btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        </div>
      )}
    </>
  );
}

const Details = ({ rows }) => (
  <dl className="details">
    {rows.map(([k, v, href]) => <div key={k}><dt>{k}</dt><dd><Src href={href}>{v}</Src></dd></div>)}
  </dl>
);

function Account({ r, isNew: fresh, mark, onContact, note, onSaveNote, onOpen, onEmail }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="card">
      <div className="card-top">
        <div className="card-name">
          <span className="rank">#{r.rank}</span>
          {fresh && <span className="new">New</span>}
          <CompanyLink r={r} onOpen={onOpen} />
          {r.trading_as && <span className="site">t/a {r.trading_as}</span>}
          {siteOf(r) && <a className="site" href={siteUrl(siteOf(r))} target="_blank" rel="noreferrer">{siteLabel(siteOf(r))}</a>}
        </div>
        <div className="card-r">
          <div className="figures">
            {r.turnover_gbp
              ? <Src href={r.turnover_url || r.accounts_url} title={r.turnover_source || "Open the accounts"}><b>{money(r.turnover_gbp)}</b> {r.turnover_basis === "group" ? "group " : ""}turnover</Src>
              : r.turnover_check && <span className="muted" title={r.turnover_check}>{/not disclosed/.test(r.turnover_check) ? "Turnover not disclosed" : "Turnover: check accounts"}</span>}
            {wallet(r) && <span><b>{wallet(r)}</b> FX a year</span>}
            <FxFigure r={r} />
          </div>
          <ContactedButton number={r.company_number} name={r.company_name} mark={mark} onContact={onContact} />
          <VerdictButtons number={r.company_number} />
        </div>
      </div>
      <KeyPoints r={r} />
      <ContactLine r={r} />
      {mark && <FollowUpPanel r={r} mark={mark} onContact={onContact} />}
      {open && <EmailOpener r={r} />}
      {open && <CrmNote r={r} note={note} />}
      {(open || note?.text) && <Notes note={note} onSave={onSaveNote} />}
      {open && <>
        <FxStrip r={r} />
        <LeadScore r={r} />
        <Chips r={r} />
        <CallPrep r={r} />
      </>}
      <div className="card-foot">
        <button className="more-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Less" : "More detail"}</button>
        {r.company_number && <a className="more-btn" href={companyPath(r.company_number)} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onOpen(r.company_number); } }}>Open company page →</a>}
        <EmailButton r={r} onEmail={onEmail} />
      </div>
      {open && <Details rows={detailSections(r).flatMap(([, rows]) => rows)} />}
    </article>
  );
}

// One company: everything the finder knows, each fact linked to the filing or charge it came from, with notes and
// the Contacted button.
function CompanyPage({ r, number, madeAt, mark, onContact, note, onSaveNote, onBack, saveError, onEmail, checks, onCrm, structure, rowsByNumber, onOpen }) {
  useEffect(() => { document.title = r ? `${r.company_name} · Accounts` : "Accounts"; return () => { document.title = "Accounts"; }; }, [r]);
  if (!r) {
    return (
      <main className="page">
        <button className="btn-sm" onClick={onBack}>← All accounts</button>
        <div className="empty">Company {number} isn't in the current account list.</div>
      </main>
    );
  }
  const figures = [
    ["Turnover", r.turnover_gbp ? money(r.turnover_gbp) : r.turnover_check, r.turnover_url || r.accounts_url,
     [r.turnover_basis && `${r.turnover_basis} figure`, r.turnover_period_end && `accounts to ${r.turnover_period_end}`,
      r.turnover_source].filter(Boolean).join(" · ")],
    ["FX a year (estimate)", wallet(r), "", r.fx_wallet_basis],
    ["FX gain/loss", r.fx_gain_loss_gbp ? `${money(r.fx_gain_loss_gbp)} ${Number(r.fx_gain_loss_gbp) < 0 ? "loss" : "gain"}` : "", r.fx_gain_loss_url,
     [fxShare(r), r.fx_gain_loss_prior_gbp && `prior year ${money(r.fx_gain_loss_prior_gbp)}`].filter(Boolean).join(" · ")],
    ["Growth", r.turnover_growth, r.accounts_url, ""],
    ["Overseas sales", r.overseas_turnover_share, r.accounts_url, ""],
    ["Cash / borrowings", [money(r.cash_gbp), money(r.bank_borrowings_gbp)].filter(Boolean).join(" / "), r.accounts_url, ""],
  ].filter(([, v]) => v);
  return (
    <main className="page">
      <button className="btn-sm" onClick={onBack}>← All accounts</button>
      {saveError && <div className="save-error" role="alert">{saveError}</div>}
      <header className="pg-head">
        <div>
          <div className="card-name">
            <span className="rank">#{r.rank}</span>
            {isNew(r, madeAt) && <span className="new">New</span>}
            {r.section && <span className="chip">{r.section}</span>}
          </div>
          <h1 className="pg-title">{r.company_name}</h1>
          <div className="pg-sub">
            {r.trading_as && <span>t/a {r.trading_as}</span>}
            {r.company_number && <a href={r.companies_house_url} target="_blank" rel="noreferrer">Companies House {r.company_number}</a>}
            {siteOf(r) && <a href={siteUrl(siteOf(r))} target="_blank" rel="noreferrer">{siteLabel(siteOf(r))}</a>}
            <GroupChips r={r} />
            {r.fx_niche && <span>{r.fx_niche}</span>}
          </div>
        </div>
        <ContactedButton number={r.company_number} name={r.company_name} mark={mark} onContact={onContact} />
        <VerdictButtons number={r.company_number} />
      </header>
      {mark && (
        <section className="panel">
          <h2 className="panel-h">Follow-up</h2>
          <FollowUpPanel r={r} mark={mark} onContact={onContact} />
        </section>
      )}

      <section className="panel glance" aria-label="At a glance">
        <dl className="glance-grid">
          {glance(r).map((g) => (
            <div key={g.label} className={g.missing ? "missing" : ""}>
              <dt>{g.label}</dt>
              <dd><b>{g.url ? <a href={g.url} target="_blank" rel="noreferrer">{g.value}</a> : g.value}</b>{g.sub && <span className="glance-sub">{g.sub}</span>}<FindPhrase text={g.find} /></dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="pg-grid">
        <section className="panel">
          <h2 className="panel-h">Finance contact</h2>
          <ContactLine r={r} />
          {r.finance_contact_evidence && <p className="panel-p">{r.finance_contact_evidence}</p>}
          {r.lead_director && <p className="panel-p">Lead director: {[r.lead_director, r.lead_director_occupation].filter(Boolean).join(" — ")}</p>}
        </section>
        <section className="panel">
          <h2 className="panel-h">Notes</h2>
          <EmailOpener r={r} startOpen />
          <CrmNote r={r} note={note} startOpen />
          <Notes note={note} onSave={onSaveNote} />
        </section>
      </div>
      <div className="card-foot"><EmailButton r={r} onEmail={onEmail} /></div>

      {/* Everything else, one click away (Zac, 2 Dec 2026: "a load of information … takes ages to read") */}
      <details className="full-detail">
        <summary>Full detail — FX insight, ownership and structure, why it ranks, the filings and sources</summary>
        <FinanceCharts r={r} />

        <section className="panel">
          <h2 className="panel-h">Lead checklist</h2>
          <LeadCheck r={r} checks={checks} onCrm={onCrm} />
        </section>

        {figures.length > 0 && (
          <div className="pg-figs">
            {figures.map(([label, value, href, sub]) => (
              <div className="fig" key={label}>
                <div className="fig-l">{label}</div>
                <div className="fig-v"><Src href={href}>{value}</Src></div>
                {sub && <div className="fig-s">{sub}</div>}
              </div>
            ))}
          </div>
        )}

        <section className="panel"><h2 className="panel-h">Key points</h2><KeyPoints r={r} /></section>
        {r.lead_parts?.length > 0 && (
          <section className="panel">
            <h2 className="panel-h">Why it ranks: score {score100(r.lead_score)} of 100{r.lead_fit !== undefined ? ` · Fit ${r.lead_fit} · Now ${r.lead_timing}` : ""}</h2>
            <ScoreBreakdown r={r} open />
          </section>
        )}
        <OwnershipPanel r={r} structure={structure} rowsByNumber={rowsByNumber} onOpen={onOpen} />
        <SeatPanel r={r} />
        <PitchPanel r={r} />

        <FxSignalsPanel r={r} />
        {fxFacts(r).length > 0 && (
          <section className="panel">
            <h2 className="panel-h">FX in their accounts</h2>
            <FxStrip r={r} full />
          </section>
        )}


        <section className="panel">
          <h2 className="panel-h">Why call</h2>
          <Chips r={r} />
          <CallPrep r={r} />
        </section>


        {detailSections(r).map(([title, rows]) => (
          <section className="panel" key={title}>
            <h2 className="panel-h">{title}</h2>
            <Details rows={rows} />
          </section>
        ))}

        <section className="panel">
          <h2 className="panel-h">Source documents</h2>
          <ul className="docs">
            {sourceDocuments(r).map(([label, url]) => <li key={url}><a href={url} target="_blank" rel="noreferrer">{label} ↗</a></li>)}
          </ul>
        </section>
      </details>
    </main>
  );
}

const CSS = `
.sheet .actions-col { white-space:nowrap; }
.review-btns { display:inline-flex; gap:4px; }
.review-btns .btn-sm { opacity:.7; }
.review-btns .btn-sm.on { opacity:1; font-weight:600; }
.review-btns .review-open.on { background:#dcfce7; border-color:#22c55e; color:#dcfce7; }
.review-btns .review-mine.on { background:#dbeafe; border-color:#60a5fa; color:#174ea6; }
.review-btns .review-abroad.on { background:#fef3c7; border-color:#f59e0b; color:#fef3c7; }
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{background:#ffffff;color:var(--text);font-family:'Inter',sans-serif;-webkit-font-smoothing:antialiased;font-size:14px;line-height:1.5}
a{color:#188038;text-decoration:none}a:hover{text-decoration:underline}
.tb{position:sticky;top:0;z-index:10;background:rgba(255,255,255,.92);backdrop-filter:blur(20px);border-bottom:1px solid rgba(0,0,0,0.11);padding:0 40px;height:52px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.tb-l,.tb-r{display:flex;align-items:center;gap:10px}
.tb-logo{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--text);white-space:nowrap}
.tb-mark{width:28px;height:28px;border-radius:7px;background:linear-gradient(135deg,#10B981,#059669);display:grid;place-items:center;font-size:12px;font-weight:800;color:var(--text)}
.tb-sep{width:1px;height:14px;background:rgba(0,0,0,0.07)}
.tb-tag{font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.1em;color:#188038;text-transform:uppercase}
.tb-time{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(0,0,0,0.42);white-space:nowrap}
.btn-sm{padding:6px 12px;border-radius:7px;background:rgba(0,0,0,0.028);border:1px solid rgba(0,0,0,0.17);color:rgba(0,0,0,0.69);font:600 12px 'Inter',sans-serif;cursor:pointer;white-space:nowrap}
.btn-sm:hover{background:rgba(0,0,0,0.056);color:var(--text);text-decoration:none}
.btn-sm:disabled{opacity:.4;cursor:default}
.btn-primary{margin-top:16px;width:100%;padding:11px;border-radius:9px;border:none;background:linear-gradient(135deg,#10B981,#059669);color:var(--text);font:700 14px 'Inter',sans-serif;cursor:pointer}
.btn-primary:disabled{opacity:.5;cursor:default}
.input{padding:8px 12px;background:rgba(0,0,0,0.035);border:1px solid rgba(0,0,0,0.2);border-radius:8px;color:rgba(0,0,0,0.92);font:13px 'Inter',sans-serif;outline:none}
.input:focus{border-color:rgba(16,185,129,.5)}
select.input option{background:#ffffff}
.gate{min-height:calc(100vh - 52px);display:grid;place-items:center;padding:24px 16px}
.gate-card{width:100%;max-width:380px;padding:28px;border-radius:14px;background:rgba(0,0,0,0.021);border:1px solid rgba(0,0,0,0.14)}
.gate-title{font-size:20px;font-weight:800;color:var(--text)}
.gate-sub{font-size:13px;color:rgba(0,0,0,0.51);margin:6px 0 20px}
.gate-label{display:block;font-size:12px;font-weight:600;color:rgba(0,0,0,0.6);margin-bottom:6px}
.gate-card .input{width:100%;font-size:15px;padding:11px 14px}
.gate-error{margin-top:10px;font-size:13px;color:#c5221f}
.stats{display:flex;border-bottom:1px solid rgba(0,0,0,0.11);padding:0 40px;overflow-x:auto}
.stat{padding:14px 24px 14px 0;margin-right:24px;border-right:1px solid rgba(0,0,0,0.11);display:flex;align-items:center;gap:10px;white-space:nowrap}
.stat:last-child{border-right:none}
.stat-n{font-size:22px;font-weight:800;line-height:1}
.stat-l{font-size:11px;font-weight:600;color:rgba(0,0,0,0.51);text-transform:uppercase;letter-spacing:.04em;display:block}
.stat-s{font-family:'JetBrains Mono',monospace;font-size:9px;color:rgba(0,0,0,0.5);display:block}
.controls{padding:14px 40px;border-bottom:1px solid rgba(0,0,0,0.11);display:flex;flex-direction:column;gap:12px}
.tabs{display:flex;gap:3px;flex-wrap:wrap}
.tab{padding:6px 12px;border-radius:7px;border:1px solid rgba(0,0,0,0.13);background:none;color:rgba(0,0,0,0.56);font:600 12px 'Inter',sans-serif;cursor:pointer}
.tab.on{background:rgba(16,185,129,.12);border-color:rgba(16,185,129,.3);color:#188038}
.tab-n{font-family:'JetBrains Mono',monospace;font-size:10px;opacity:.7;margin-left:4px}
.filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.search{flex:1 1 240px;min-width:0}
.more-filters{font-size:13px}.more-filters>summary{cursor:pointer;color:var(--accent);white-space:nowrap}
.more-filters[open]{flex:1 0 100%;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.check{display:flex;align-items:center;gap:6px;font-size:12px;color:rgba(0,0,0,0.69);cursor:pointer;white-space:nowrap}
.check input{accent-color:#188038}
.export{margin-left:auto}
.list{max-width:1200px;margin:0 auto;padding:20px 40px 80px;display:flex;flex-direction:column;gap:12px}
.card{padding:16px 18px;border-radius:12px;background:rgba(0,0,0,0.017);border:1px solid rgba(0,0,0,0.13)}
.card-top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline}
.card-name{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0}
.rank{font-family:'JetBrains Mono',monospace;font-size:11px;color:rgba(0,0,0,0.42)}
.co{font-size:15px;font-weight:700;color:var(--text);overflow-wrap:anywhere}
.site{font-size:12px;color:rgba(0,0,0,0.51)}
.figures{display:flex;gap:14px;font-size:12px;color:rgba(0,0,0,0.56);flex-wrap:wrap}
.figures b{color:var(--text);font-weight:700}
.contact{margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.person{font-weight:700;color:var(--text)}
.role{font-size:13px;color:rgba(0,0,0,0.6)}
.badge{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:10px;border:1px solid}
.links{display:flex;gap:12px;font-size:12px;margin-left:auto}
.chips{margin-top:10px;display:flex;gap:6px;flex-wrap:wrap}
.card .quote{margin:8px 0 0;font-style:italic;color:var(--ink-2,inherit);line-height:1.45}
.adverts{margin:8px 0 0;padding-left:18px;line-height:1.6}
.adverts .muted{font-size:12px}
.sheet .sub-row td{font-size:12px;opacity:.9}
.bulk-mark{margin:12px 0;padding:10px 12px;border:1px solid var(--line,#dddcd7);border-radius:6px}
.bulk-mark summary{cursor:pointer;font-weight:600}
.bulk-mark textarea{width:100%;margin:8px 0;font:inherit}
.chip{font-size:11px;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,0.035);color:rgba(0,0,0,0.69)}
.chip.fx{background:rgba(99,102,241,.12);color:#4338ca;font-family:'JetBrains Mono',monospace}
.chip.trig{background:rgba(245,158,11,.1);color:#a87b00}
.chip.own{background:rgba(16,185,129,.12);color:#188038}
.chip.warn{background:rgba(244,114,182,.1);color:#b80672}
.warn-text{color:#b80672}
.alert-banner{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;width:100%;text-align:left;margin:0 0 12px;padding:10px 14px;border-radius:8px;border:1px solid rgba(245,158,11,.25);background:rgba(245,158,11,.06);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.alert-banner.fresh{border-color:rgba(245,158,11,.55);background:rgba(245,158,11,.12)}
.alert-banner b{color:#a87b00}
.alert-banner .ab-item{color:rgba(0,0,0,0.83)}
.alert-banner .ab-go{margin-left:auto;color:#a87b00}
.chip.out{background:rgba(248,113,113,.12);color:#c5221f}
.chip.loss{background:rgba(248,113,113,.14);color:#c5221f;font-weight:600}
.new{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:2px 7px;border-radius:10px;background:rgba(56,189,248,.15);color:#0b6aa2}
.card-r{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.btn-sm.contacted{border-color:rgba(16,185,129,.35);color:#188038}
.btn-sm.contacted:hover{background:rgba(16,185,129,.12)}
.groups{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.groups-l{font-size:11px;font-weight:600;color:rgba(0,0,0,0.46);text-transform:uppercase;letter-spacing:.06em;margin-right:4px}
.grp{padding:5px 11px;border-radius:14px;border:1px solid rgba(0,0,0,0.17);background:none;color:rgba(0,0,0,0.65);font:600 12px 'Inter',sans-serif;cursor:pointer}
.grp.on{background:rgba(56,189,248,.12);border-color:rgba(56,189,248,.35);color:#0b6aa2}
.contacted-tab{margin-left:8px}
.filings-tab{margin-left:4px}
.filings-bar{margin-bottom:10px}
.filings-months{margin-bottom:10px}
.estimate i{font-style:normal;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#a87b00;margin-left:4px}
.filing-note{margin-top:8px;font-size:12px;color:rgba(0,0,0,0.65)}
.filing-note.customs{color:#4338ca}
.filing-research{margin-top:8px;font-size:12.5px;color:rgba(0,0,0,0.78);display:grid;gap:3px}
.filing-research .fxl{display:inline-block;min-width:68px}
.fx-mentions{margin-top:8px;font-size:12px;color:rgba(0,0,0,0.69)}
.fx-mentions summary{cursor:pointer;color:rgba(0,0,0,0.6)}
.fx-mentions ul{margin:6px 0 0;padding-left:18px}
.fx-mentions li{margin:3px 0;line-height:1.45}
.filings-note{font-size:12px;color:rgba(0,0,0,0.56);margin:0 0 12px}
.new.group{background:rgba(165,180,252,.14);color:#4338ca}
.new.filed{background:rgba(56,189,248,.12);color:#0b6aa2}
.fxstrip{margin-top:10px;display:flex;gap:6px 14px;flex-wrap:wrap;align-items:baseline;padding:8px 10px;border-radius:9px;background:rgba(99,102,241,.06);border:1px solid rgba(99,102,241,.14);font-size:12.5px}
.fxstrip.full{flex-direction:column;gap:10px;padding:12px 14px}
.fxscore{font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;color:#4338ca;padding:2px 7px;border-radius:6px;background:rgba(99,102,241,.16);cursor:help}
.fxfact{color:var(--text);min-width:0;overflow-wrap:anywhere}
.fxl{font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#4338ca;margin-right:6px}
.fxq{margin-top:3px;font-size:12px;color:rgba(0,0,0,0.56);font-style:italic}
.group-h{margin-top:10px;font-size:13px;font-weight:800;color:var(--text);letter-spacing:.02em}
.group-h:first-of-type{margin-top:0}
.group-h span{font-size:11px;font-weight:500;color:rgba(0,0,0,0.46);margin-left:6px}
.notes{margin-top:10px;display:flex;flex-direction:column;gap:8px}
.notes.has{padding:10px 12px;border-radius:8px;background:rgba(165,180,252,.06);border:1px solid rgba(165,180,252,.15);gap:4px}
.notes-h{display:flex;justify-content:space-between;align-items:center;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#4338ca}
.notes-h .more-btn{margin-top:0;text-transform:none;letter-spacing:0}
.notes p{font-size:13px;color:rgba(0,0,0,0.87);white-space:pre-wrap;overflow-wrap:anywhere}
.notes-in{width:100%;resize:vertical;min-height:70px;line-height:1.45}
.crm-note{margin:8px 0;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface-2);display:flex;flex-direction:column;gap:6px;flex-basis:100%;max-width:90ch}
.crm-h{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;color:var(--text)}
.crm-btns{display:flex;gap:8px;align-items:center}
.crm-text{margin:0;font:inherit;font-size:13px;line-height:1.5;color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere;user-select:all}
.crm-open{margin-left:10px}
.daily-note-acts{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;width:100%}.daily-note-acts .crm-open{margin-left:0}
.notes-btns{display:flex;gap:8px}
.add-note{display:block}
.card-foot{display:flex;gap:16px;align-items:center}
a.more-btn{text-decoration:none;margin-top:10px}
a.co:hover{color:#188038}
.page{max-width:1100px;margin:0 auto;padding:20px 40px 80px;display:flex;flex-direction:column;gap:14px;align-items:stretch}
.page>.btn-sm:first-child{align-self:flex-start}
.pg-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.pg-title{font-size:24px;font-weight:800;color:var(--text);margin-top:6px;overflow-wrap:anywhere}
.pg-sub{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:rgba(0,0,0,0.56);margin-top:4px}
.pg-figs{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.fig{padding:12px 14px;border-radius:10px;background:rgba(0,0,0,0.021);border:1px solid rgba(0,0,0,0.13)}
.fig-l{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:rgba(0,0,0,0.46)}
.fig-v{font-size:18px;font-weight:800;color:var(--text);margin-top:2px}
.fig-s{font-size:11px;color:rgba(0,0,0,0.51);margin-top:2px}
.pg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px}
.panel{padding:16px 18px;border-radius:12px;background:rgba(0,0,0,0.017);border:1px solid rgba(0,0,0,0.13);min-width:0}
.panel-h{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:rgba(0,0,0,0.56)}
.panel .contact{margin-top:8px}
.panel-p{margin-top:8px;font-size:12.5px;color:rgba(0,0,0,0.69);overflow-wrap:anywhere}
.panel .details{margin-top:8px}
.docs{list-style:none;margin-top:8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px 20px;font-size:13px}
.no-fd{flex-basis:100%;font-size:12.5px;color:rgba(0,0,0,0.74);padding:6px 10px;border-radius:7px;background:rgba(245,158,11,.07);border:1px solid rgba(245,158,11,.18)}
.no-fd b{color:#a87b00;font-weight:700}
.person.ask{color:#4338ca}
.clues{flex-basis:100%;font-size:12.5px;color:rgba(0,0,0,0.65)}
.due-n{margin-left:6px;font-size:10px;font-weight:800;padding:1px 6px;border-radius:9px;background:rgba(248,113,113,.18);color:#c5221f}
.channels{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.channels-l{font-size:11px;font-weight:600;color:rgba(0,0,0,0.51);text-transform:uppercase;letter-spacing:.05em}
.state{font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:3px 8px;border-radius:10px;white-space:nowrap;background:rgba(165,180,252,.12);color:#4338ca}
.state.st-overdue{background:rgba(248,113,113,.16);color:#c5221f}
.state.st-due,.state.st-replied{background:rgba(245,158,11,.16);color:#a87b00}
.state.st-booked{background:rgba(16,185,129,.16);color:#188038}
.state.st-closed,.state.st-nurture{background:rgba(0,0,0,0.042);color:rgba(0,0,0,0.6)}
.follow{margin-top:10px;padding:10px 12px;border-radius:9px;background:rgba(165,180,252,.04);border:1px solid rgba(165,180,252,.14);display:flex;flex-direction:column;gap:8px}
.follow.st-overdue{border-color:rgba(248,113,113,.3)}
.follow.st-due,.follow.st-replied{border-color:rgba(245,158,11,.3)}
.panel .follow{margin-top:8px}
.follow-h{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;color:rgba(0,0,0,0.83)}
.follow-next b{color:var(--text)}
.personal-table{border-collapse:collapse;margin-top:8px}.personal-table th,.personal-table td{text-align:left;padding:4px 12px 4px 0;border-bottom:1px solid rgba(0,0,0,0.08)}
.message-box{margin:6px 0;padding:8px 10px;border:1px solid rgba(0,0,0,0.12);border-radius:8px;background:#fff;max-width:640px}
.message-box .call-email{white-space:pre-wrap}
.message-parts{font-size:12px}
.follow-touches{font-size:12px;color:rgba(0,0,0,0.56)}
.follow .angle{margin-top:0}
.follow-btns{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.btn-sm.on{background:rgba(16,185,129,.15);border-color:rgba(16,185,129,.4);color:#188038}
.follow-date{display:flex;align-items:center;gap:6px;font-size:12px;color:rgba(0,0,0,0.6);margin-left:6px}
.follow-date .input{padding:4px 8px;font-size:12px;color-scheme:dark}
.more-btn.undo{margin:0 0 0 auto}
.save-error{padding:10px 12px;border-radius:8px;background:rgba(248,113,113,.1);color:#c5221f;font-size:13px}
.when{margin-top:8px;font-size:12px;color:rgba(0,0,0,0.51)}
.fact{margin-top:8px;font-size:12.5px;color:rgba(0,0,0,0.83);padding-left:10px;border-left:2px solid rgba(251,191,36,.6)}
.email-go{color:#4338ca}
.parent-audit{margin:0 40px;padding:10px 0;border-bottom:1px solid var(--line, rgba(0,0,0,0.11));font-size:13px}
.parent-audit summary{cursor:pointer}.parent-audit details{margin:8px 0 0 12px}.parent-audit p{margin:6px 0}
.pa-table{margin:8px 0;max-width:760px}.pa-list{margin:6px 0;padding-left:20px}.pa-list li{margin:4px 0}
.pa-line a{color:var(--accent);text-decoration:none;font-size:12px}.pa-pick{margin-left:8px;padding:2px 6px;font-size:12px}
@media(max-width:700px){.parent-audit{margin:0 16px}}
.status-strip{padding:6px 40px;font-size:12px;color:rgba(0,0,0,0.69);border-bottom:1px solid rgba(0,0,0,0.12)}
.status-strip a{color:inherit;text-decoration:underline}
.status-strip summary{cursor:pointer;list-style:none;display:inline-flex}.status-strip summary::-webkit-details-marker{display:none}
.status-strip summary::after{content:" ▸";margin-left:4px}.status-strip[open] summary::after{content:" ▾"}
.status-lines{display:flex;flex-wrap:wrap;gap:6px 18px;padding-top:6px}
.st{display:inline-flex;align-items:center;gap:6px}
.st-dot{width:7px;height:7px;border-radius:50%;background:rgba(0,0,0,0.21)}
.st-ok .st-dot{background:#10B981}
.st-stale{color:#a87b00}.st-stale .st-dot{background:#fbbf24}
.st-failed{color:#c5221f;font-weight:600}.st-failed .st-dot{background:#f87171}
.st-info{color:rgba(0,0,0,0.56)}
.stat-go{cursor:pointer;text-align:left;font:inherit;color:inherit;background:none;border:0}
.stat-go:hover{background:rgba(0,0,0,0.021)}
.loss-contacted{margin-left:auto}
@media (max-width:640px){.status-strip{padding:8px 16px}}
.loss-fig{display:flex;flex-direction:column;align-items:flex-end;gap:2px;font-size:13px;text-align:right}
.loss-fig b{color:#c5221f;font-size:16px}
.loss-facts{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px;font-size:13px;color:rgba(0,0,0,0.83)}
.loss-facts em{color:rgba(0,0,0,0.56)}
.call-n{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;border-radius:12px;background:rgba(245,158,11,.15);color:#a87b00;font:700 12px 'Inter',sans-serif;margin-right:8px}
.call-turnover{color:var(--text) !important}
.lead-check{margin-top:10px;font-size:13px}
.lc-items{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.lead-check.compact .lc-items{display:flex;flex-wrap:wrap;gap:6px}
.lc{display:flex;gap:8px;align-items:baseline;color:rgba(0,0,0,0.87)}
.lead-check.compact .lc{padding:2px 8px;border-radius:10px;background:rgba(0,0,0,0.028);border:1px solid rgba(0,0,0,0.14);font-size:12px}
.lc-mark{font-weight:700;width:12px;text-align:center}
.lc-yes .lc-mark{color:#188038}.lc-no .lc-mark{color:#c5221f}.lc-check .lc-mark{color:#4338ca}.lc-warn .lc-mark{color:#a87b00}
.lc-l{white-space:nowrap}.lc-d{color:rgba(0,0,0,0.65)}
.lc-crm{display:inline-flex;gap:5px;align-items:center;cursor:pointer;white-space:nowrap}
.lc-not{margin-top:8px}.lc-not ul{margin:4px 0 0;padding-left:18px}.lc-not li{color:rgba(0,0,0,0.78)}
.lc-not li.serious{color:#c5221f}
.call-why{margin:8px 0 0;padding-left:18px;font-size:13px;color:rgba(0,0,0,0.92);line-height:1.5}
.email-btns{display:flex;gap:8px;flex-wrap:wrap}
.email-edit{width:100%;box-sizing:border-box;margin-top:10px;padding:12px;font:14px/1.55 inherit;font-family:inherit;resize:vertical;white-space:pre-wrap}
.email-gaps{margin-top:8px;font-size:12px;color:#a87b00}
.email-basis{margin-top:4px;font-size:11px;color:rgba(0,0,0,0.56)}
.angle{margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(16,185,129,.05);border:1px solid rgba(16,185,129,.12);font-size:13px;color:rgba(0,0,0,0.83);display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.more-btn{margin-top:10px;background:none;border:none;color:rgba(0,0,0,0.51);font:600 12px 'Inter',sans-serif;cursor:pointer;padding:0}
.more-btn:hover{color:var(--text)}
a.src{color:inherit;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}
a.src:hover{text-decoration-style:solid}
a.chip.src{text-decoration:none}
a.chip.src:hover{filter:brightness(1.25)}
.details{margin-top:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px 20px}
.details dt{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:rgba(0,0,0,0.42)}
.details dd{font-size:12.5px;color:rgba(0,0,0,0.78);overflow-wrap:anywhere}
.empty{padding:40px;text-align:center;color:rgba(0,0,0,0.46)}
.more{align-self:center}
@media(max-width:700px){.tb,.stats,.controls,.list,.page{padding-left:16px;padding-right:16px}.tb-logo{font-size:0;gap:0}.tb-mark{font-size:12px}.tb-r{gap:6px}.tb .btn-sm{padding:6px 9px}.tb-tag,.tb-time{display:none}.links{margin-left:0}.export{margin-left:0}}

/* ---- Theme (Nov 2026): clean, dark, spreadsheet-like — neutral greys, gridlines, flat panels, tabular figures ---- */
:root{--bg:#ffffff;--surface:#ffffff;--surface-2:#f3f3f1;--head:#f6f6f4;--line:#dddcd7;--line-soft:#ecebe7;
  --text:#0b0b0b;--text-2:#3d3c39;--muted:#6f6e69;--accent:#1a5fb4;--series:#2a78d6;--gain:#1a5fb4;--loss:#c5221f;
  --good:#188038;--warn:#a87b00}
body{background:var(--bg);color:var(--text);font-feature-settings:"tnum" 1}
.tb{background:rgba(255,255,255,.96);border-bottom:1px solid var(--line);backdrop-filter:none}
.stats{background:var(--surface);border-bottom:1px solid var(--line)}
.stat{border-right:1px solid var(--line-soft)}
.card,.panel{background:var(--surface);border:1px solid var(--line);border-radius:6px;box-shadow:none}
.card:hover{border-color:#dddcd7}
.tab{border-radius:4px;border-color:var(--line);color:var(--text-2)}
.tab.on{background:#e8f0fe;border-color:#dddcd7;color:#174ea6}
.chip{border-radius:4px;background:var(--surface-2);color:var(--text-2)}
.input,select.input{background:var(--surface);border-color:var(--line);border-radius:4px;color:var(--text)}
.btn-sm{border-radius:4px;background:var(--surface-2);border-color:var(--line);color:var(--text-2)}
.btn-sm:hover{background:#e9e9e6;color:var(--text)}
.verdict{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--text-2)}
.verdict-good{color:var(--good)}
.verdict-not_fit{color:var(--muted)}
.verdict-panel{padding:10px 12px;margin-bottom:10px}
.verdict-tables{display:flex;flex-wrap:wrap;gap:18px;margin-top:8px;font-size:12px}
.verdict-table{min-width:200px}
.btn-link{background:none;border:0;padding:0 2px;color:inherit;text-decoration:underline;cursor:pointer;font-size:12px}
.grp{border-radius:4px}
a{color:var(--accent)}
.muted{color:var(--muted)}
.list{max-width:1480px}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:4px;overflow:hidden}
.seg button{background:none;border:0;padding:6px 12px;color:var(--text-2);font:600 12px 'Inter',sans-serif;cursor:pointer}
.seg button+button{border-left:1px solid var(--line)}
.seg button.on{background:#e8f0fe;color:#174ea6}
/* the sheet */
.sheet-wrap{overflow:auto;max-height:calc(100vh - 220px);border:1px solid var(--line);border-radius:4px;background:var(--surface)}
.sheet{border-collapse:separate;border-spacing:0;width:100%;font-size:12.5px}
.sheet th,.sheet td{border-right:1px solid var(--line-soft);border-bottom:1px solid var(--line-soft);padding:6px 10px;text-align:left;
  white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;color:var(--text)}
.sheet thead th{position:sticky;top:0;z-index:2;background:var(--head);border-bottom:1px solid var(--line);font-weight:600;color:var(--text-2)}
.sheet thead th button{all:unset;cursor:pointer;display:block;width:100%}
.sheet thead th button:hover{color:var(--text)}
.sheet .num{text-align:right;font-variant-numeric:tabular-nums}
.sheet .rownum{position:sticky;left:0;z-index:1;width:38px;min-width:38px;text-align:center;color:var(--muted);background:var(--head);font-size:11px}
.sheet thead .rownum{z-index:3}
.sheet .sticky-col{position:sticky;left:38px;z-index:1;background:var(--surface);font-weight:600;max-width:300px}
.sheet thead .sticky-col{background:var(--head);z-index:3}
.sheet tbody tr:hover td{background:#f3f3f1}
.sheet tbody tr:hover .sticky-col{background:#f3f3f1}
.sheet tr.done td{opacity:.55}
.sheet tr.hot td{background:rgba(253,214,99,.06)}
.sheet th.actions-col,.sheet td.actions-col{max-width:none;overflow:visible;text-overflow:clip;padding:4px 8px}
.sheet td.neg{color:var(--loss)}
.sheet td.pos{color:var(--good)}
.sheet a{color:var(--text);text-decoration:none}
.sheet a:hover{color:var(--accent);text-decoration:underline}
/* finance charts */
.viz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px 28px}
.viz{margin:0}
.viz figcaption{font:600 13px 'Inter',sans-serif;color:var(--text);margin-bottom:6px}
.viz figcaption span{font-weight:400;color:var(--muted);margin-left:8px;font-size:12px}
.viz-svg{width:100%;height:auto;overflow:visible}
.viz-svg .track{fill:var(--surface-2)}
.viz-svg .band{fill:rgba(57,135,229,.28)}
.viz-svg .marker{fill:var(--series);stroke:var(--surface);stroke-width:2}
.viz-svg .bar,.viz-svg .pos{fill:var(--gain)}
.viz-svg .neg{fill:var(--loss)}
.viz-svg .axis{stroke:#5f6368;stroke-width:1}
.viz-svg text{fill:var(--text-2);font:12px 'Inter',sans-serif}
.viz-svg .val{fill:var(--text);font-variant-numeric:tabular-nums}
.viz-svg .lbl{fill:var(--text);font-weight:600}
.viz-svg .tick{fill:var(--muted);font-size:11px}
@media(max-width:700px){.sheet-wrap{max-height:none}.viz-grid{grid-template-columns:1fr}}
.linkish{background:none;border:0;padding:0;color:var(--accent);cursor:pointer;font:inherit;text-align:left}
.linkish:hover{text-decoration:underline}
.tab[hidden]{display:none}
.daily-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;margin:4px 0 12px}
.daily-key{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--text-2);padding-top:6px}
.today-pick{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px}
.key-lines{display:flex;flex-direction:column;gap:1px;margin:3px 0 2px;font-size:12.5px;color:var(--text-2);max-width:90ch}.key-line b{color:var(--text-1, inherit);font-weight:600}
.health-rising{color:#188038;font-weight:600}.health-slipping{color:#c5221f;font-weight:600}.health-dry{color:#a87b00}
.li-wrap{display:inline}
.kb-focus{box-shadow:inset 3px 0 0 var(--accent);background:rgba(37,99,235,.04)}
.recipient-check{padding:6px 10px;border-radius:8px;background:rgba(180,110,0,.10);color:#7a4a00;border:1px solid rgba(180,110,0,.3);font-size:13px}
.today-alarm{margin:6px 0 10px;padding:8px 12px;border-radius:8px;background:rgba(197,34,31,.08);color:#a3191a;font-size:13px;border:1px solid rgba(197,34,31,.25)}.today-alarm a{color:inherit}
kbd{font:600 11px ui-monospace,monospace;padding:0 4px;border:1px solid var(--line, rgba(0,0,0,.2));border-radius:4px;margin-right:4px}
.daily-key-box{font-size:12px;color:var(--text-2)}.daily-key-box summary{cursor:pointer}
.fact-more{order:9;font-size:12px}
.daily-key>span{display:inline-flex;align-items:center;gap:6px}
.daily-undo{margin:0 0 10px;padding:8px 12px;border:1px solid var(--line);border-radius:6px;background:var(--surface);font-size:13px}
.daily-rows{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:6px;background:var(--surface)}
.daily-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-bottom:1px solid var(--line-soft)}
.daily-row:last-child{border-bottom:0}
.daily-n{flex:0 0 auto;min-width:22px;color:var(--muted);font-size:12px;text-align:right;font-variant-numeric:tabular-nums}
.daily-main{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:3px}
.daily-main .co{font-weight:600;overflow-wrap:anywhere}
.daily-sub{font-size:12px;color:var(--muted)}
.daily-links{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px}
.daily-links a{color:var(--accent);text-decoration:none}
.daily-links a:hover{text-decoration:underline}
.daily-number{color:var(--text-2);font-variant-numeric:tabular-nums;user-select:all}
.daily-btns{flex:0 0 auto;display:flex;gap:8px}
.dot-btn{--c:#6f6e69;width:36px;height:36px;border-radius:50%;border:2px solid var(--c);background:transparent;color:var(--c);font:700 16px/1 'Inter',sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
.dot-btn:hover,.dot-btn:focus-visible{background:var(--c);color:var(--bg);outline:none}
.dot-good{--c:#188038}.dot-email{--c:#00796b}.dot-small{--c:#c5221f}.dot-open{--c:#b06000}.dot-call{--c:#1a5fb4}.dot-abroad{--c:#8430ce}.dot-skip{--c:#6f6e69}
.dot-research{--c:#a87b00}.dot-back{--c:#6f6e69}
.opener{margin:6px 0;padding:6px 10px;border-left:3px solid #188038;background:rgba(24,128,56,.06);border-radius:4px}
.opener-h{font-size:12px;font-weight:600;color:#188038;text-transform:uppercase;letter-spacing:.03em}
.opener-list{margin:4px 0 0;padding-left:20px}
.opener-list li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:3px 0}
.opener-line{flex:1 1 300px}
.opener-btns{display:inline-flex;gap:10px;align-items:baseline}
.opener-more{font-size:13px}.dot-later{--c:#0b7a75}
.daily-note{display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-size:13px;margin-top:2px}
.daily-note-text{color:var(--text-2);white-space:pre-wrap;overflow-wrap:anywhere;border-left:2px solid var(--line);padding-left:8px}
.daily-note textarea{width:100%;min-height:64px;resize:vertical;font:13px/1.4 'Inter',sans-serif}
.daily-note-btns{display:flex;gap:12px;align-items:center}
.daily-key .dot-key,.daily-key .dot-key:hover{width:22px;height:22px;font-size:12px;border-width:1.5px;cursor:default;background:transparent;color:var(--c)}
.daily-more{margin-top:12px}
.daily-why{font-size:13px;color:var(--text);font-weight:500;line-height:1.35}
.report-stars{color:#a87b00;letter-spacing:1px}
.rate-ask{align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end}
/* ✓'s picker (points of contact, how good 1–4) is wider than the round buttons: on its own line under the company, so the
   company's details keep their width (Zac, 17 Dec 2026: the tick "completely messes up the formatting") */
.daily-row.rating{flex-wrap:wrap}.daily-row.rating .rate-ask{flex:1 1 100%;padding-top:8px;border-top:1px dashed var(--line-soft)}
.rate-btn:disabled{opacity:.35;cursor:not-allowed}
.moments-export{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}
.contact-points{font-size:12.5px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--text)}
.contact-points.unset{color:var(--muted)}
.rate-q{font-size:13px;color:var(--text-2);margin-right:2px}
.rate-btn{--c:#188038;min-width:44px;height:36px;padding:0 8px;border-radius:18px;border:2px solid var(--c);background:transparent;color:var(--c);cursor:pointer;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;gap:1px}
.rate-btn b{font:700 14px/1 'Inter',sans-serif}.rate-btn span{font-size:9px;letter-spacing:-1px}
.rate-btn:hover,.rate-btn:focus-visible{background:var(--c);color:var(--bg);outline:none}
.stars{display:inline-flex;gap:0;margin-left:6px;vertical-align:middle}
.star{background:none;border:0;padding:2px 3px;font-size:17px;line-height:1;color:var(--muted);cursor:pointer;min-width:26px;min-height:28px}
.star.on{color:#a87b00}.star:hover,.star:focus-visible{color:#a87b00;outline:none}
.good-filter{display:flex;flex-wrap:wrap;gap:8px 18px;margin:0 0 10px}
.good-more{margin:2px 0 6px}.good-more>summary{cursor:pointer;font-size:13px;color:var(--accent);margin-bottom:6px}
.good-top{display:flex;align-items:center;flex-wrap:wrap;gap:2px 4px}
.good-brief{margin:6px 0 4px;font-size:14px;line-height:1.5;color:var(--text);max-width:78ch}
.good-why{margin:6px 0 4px;font-size:14px;line-height:1.5;color:var(--text);max-width:78ch}.good-why b{font-weight:650}
.good-rank{margin:6px 0 2px;font-size:13px;line-height:1.6;color:var(--text-2);max-width:110ch}
.good-rank b{color:var(--text);font-weight:650}.rank-p{font-weight:650;color:var(--gain);white-space:nowrap;font-variant-numeric:tabular-nums}.rank-p.neg{color:var(--loss)}
.good-brief.good-about{color:var(--text-2);font-size:13px}
.good-facts{margin:0 0 6px;padding:0;list-style:none;font-size:13px;line-height:1.45;color:var(--text-2);max-width:90ch}
.good-facts li{padding:1px 0}.good-facts a{color:var(--accent);text-decoration:none}.good-facts a:hover{text-decoration:underline}
.good-label{display:inline-block;min-width:150px;color:var(--muted);font-size:12px}
@media(max-width:700px){.good-label{display:block;min-width:0}.rate-ask{width:100%;justify-content:flex-end}}
@media(max-width:700px){.daily-row{flex-wrap:wrap;gap:8px 10px}.daily-btns{width:100%;justify-content:flex-end;gap:7px}.dot-btn{width:38px;height:38px}}
.sendout-week{display:inline-flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px;color:var(--text-2)}
.sendout-settings{margin:0 0 12px;font-size:13px}.sendout-settings summary{cursor:pointer;color:var(--text-2)}
.sendout-checked{display:block;font-size:12px;margin:2px 0 4px}.sendout-address{padding:8px 0}.sendout-address .wide{display:flex;gap:8px;flex-wrap:wrap}
.call-kit{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}.call-kit details{flex:1 1 280px}.call-kit-flag{flex:1 1 100%;margin:0}
.call-email{white-space:pre-wrap;font:13px/1.5 'Inter',sans-serif;margin:6px 0;color:var(--text)}
.sendout-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px 12px;margin:10px 0 4px}
.sendout-grid label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}.sendout-grid .wide{grid-column:1/-1}
.sendout-grid textarea,.sendout-message textarea{width:100%;resize:vertical;font:13px/1.45 'Inter',sans-serif}
.sendout-status{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0 0 6px;font-size:13px;color:var(--text-2)}
.sendout-status b{color:var(--text)}
.sendout-row{align-items:flex-start}.sendout-num{font-size:12px;margin-left:6px;font-variant-numeric:tabular-nums}
.sendout-flag{margin:4px 0 0;font-size:12px;line-height:1.4;color:#b06000;max-width:90ch}
.sendout-names{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}.sendout-names .input{flex:1 1 140px;max-width:220px;padding:6px 10px}
.sendout-message{margin:2px 0 0;font-size:12px}.sendout-message summary{cursor:pointer;color:var(--muted)}.sendout-message textarea{margin:6px 0 4px}
@media(max-width:700px){.sendout-names .input{max-width:none}}
.sections{display:flex;gap:0;margin-bottom:10px;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--surface)}
.section-btn{flex:1 1 0;min-width:0;padding:9px 6px;border:0;border-right:1px solid var(--line);background:none;color:var(--text-2);font:600 13px 'Inter',sans-serif;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.section-btn:last-child{border-right:0}
.section-btn:hover{background:var(--surface-2);color:var(--text)}
.section-btn.on{background:#e8f0fe;color:#174ea6}
/* six tabs by job: two rows of three on a phone, so every name reads in full */
@media(max-width:560px){.sections{display:grid;grid-template-columns:repeat(4,1fr)}.section-btn{border-bottom:1px solid var(--line)}
  .section-btn:nth-child(4n){border-right:0}.section-btn:nth-last-child(-n+3){border-bottom:0}}
.moves-line>span{display:block}.moves-line>span+span{margin-top:3px}
.fd-based .btn-xs{font-size:12px;padding:1px 8px;margin:0 2px;border:1px solid #bbb;border-radius:9px;background:#fff;cursor:pointer}
.fd-based .btn-xs.on{background:#1d6b38;border-color:#1d6b38;color:#fff}
.uk-run{display:inline-block;padding:1px 7px;border-radius:9px;margin-right:4px;font-weight:600}
.uk-run-yes{background:#e3f4e8;color:#1d6b38}.uk-run-ask{background:#fdf3dc;color:#8a5a00}.uk-run-no{background:#f9e3e3;color:#9b2c2c}
.uk-run-why{display:inline-block;margin-left:6px;font-weight:400}.uk-run-why summary{cursor:pointer;color:#555}.uk-run-why ul{margin:4px 0 2px 18px;padding:0}
.show-pick{display:inline-flex;align-items:center;gap:8px;font:600 13px 'Inter',sans-serif;color:var(--text-2);margin-right:6px}
.show-pick select{min-width:220px}
/* on a phone the Leads tab's Show list takes its own line and the section chips wrap under it */
@media(max-width:700px){.tabs.tabs-leads{flex-wrap:wrap;overflow-x:visible}.show-pick{flex:1 0 100%;margin:0 0 4px}.show-pick select{flex:1;min-width:0}}
.due-block{box-sizing:border-box;width:calc(100% - 80px);max-width:1400px;margin:0 auto 16px;border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:var(--surface)}
@media(max-width:700px){.due-block{width:calc(100% - 32px)}}   /* lined up with the list under it (.list's side padding) */
.due-block>summary{cursor:pointer;font-weight:700;color:var(--text);font-size:14px}
.due-block[open]>summary{margin-bottom:10px}
.due-block>.list{padding:0}
.fresh-kinds{flex-wrap:wrap}
.daily-view .tb{display:none}
@media(max-width:700px){.daily-view .sections{top:0}}
/* Today's list and Your day on white (Zac, 23 Nov 2026: "make the page white … the leads today page"): the theme's
   tokens stepped for a light surface; the mark buttons' hues darkened to 3:1+ on white (validated as a set, dataviz
   validate_palette.js --mode light; each button also has its own symbol and label, so no colour stands alone) */
body{color-scheme:light;--bg:#ffffff;--surface:#ffffff;--surface-2:#f3f3f1;--head:#f6f6f4;--line:#dddcd7;--line-soft:#ecebe7;
  --text:#0b0b0b;--text-2:#3d3c39;--muted:#6f6e69;--accent:#1a5fb4;--series:#2a78d6;--good:#188038;--warn:#a87b00;--gain:#1a5fb4;--loss:#c5221f}
body .controls{border-bottom:1px solid var(--line)}
body .tab.on,body .section-btn.on,body .seg button.on{background:#e8f0fe;border-color:#aecbfa;color:#174ea6}
body .btn-sm:hover,body .section-btn:hover{background:#e9e9e6;color:var(--text)}body .section-btn.on:hover{background:#e8f0fe;color:#174ea6}
body .empty{color:var(--muted)}
body .panel-h,body .panel-p.muted{color:var(--muted)}body .panel-p{color:var(--text-2)}
body .rate-btn{--c:#188038}body .star{color:#80868b}body .star.on,body .star:hover,body .star:focus-visible{color:#a87b00}
body .dot-good{--c:#188038}body .dot-research{--c:#a87b00}body .dot-small{--c:#c5221f}
body .dot-open{--c:#e8710a}body .dot-call{--c:#1a73e8}body .dot-email{--c:#00897b}body .dot-abroad{--c:#9334e6}
body .dot-skip,body .dot-back{--c:#5f6368}
body .daily-row:hover{background:#fafaf8}
.daily-name{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.daily-score{font:700 12px 'Inter',sans-serif;color:#174ea6;background:#e8f0fe;border-radius:10px;padding:1px 7px}
.lead-facts{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 2px}
.fact-chip{display:inline-flex;align-items:baseline;gap:5px;font:500 12px/1.5 'Inter',sans-serif;padding:1px 8px;border-radius:10px;
  border:1px solid #dddcd7;background:#f3f3f1;color:#3d3c39;white-space:nowrap}
.fact-chip b{font-weight:700;font-size:11px;color:#6f6e69}
.daily-mode{margin:6px 0 10px;align-self:flex-start}.block-results .seg{display:inline-flex}.block-results{margin:0 0 14px}.block-results>summary{cursor:pointer;font-weight:700;margin-bottom:8px}
.block-table{margin:8px 0}.block-table td,.block-table th{padding:6px 10px;text-align:right}.block-table td:first-child,.block-table th:first-child{text-align:left}
.daily-block{margin:16px 0 6px}.block-h{font:700 15px 'Inter',sans-serif;margin:0 0 6px;color:var(--text)}.block-note{margin:-2px 0 8px;font-size:12.5px}.lead-search{position:relative;margin:0 0 10px}.cmd{position:absolute;z-index:30;left:0;right:0;top:100%;margin:4px 0 0;padding:12px 14px;background:var(--surface);border:1px solid var(--line);border-left:3px solid #1a5fb4;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);display:flex;flex-direction:column;gap:8px;font-size:14px}.cmd-what{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.cmd-h{font-weight:700;color:#174ea6}.cmd-co{max-width:100%;font-size:14px;padding:4px 8px}.cmd-marked{font-size:12.5px}.cmd-acts{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}.cmd-acts .chip{background:#e8f0fe;color:#174ea6;font-size:13px}.cmd-btns{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}.cmd-go{background:#1a5fb4;color:#fff;border-color:#1a5fb4}.cmd-go:disabled{opacity:.5}.cmd-keys{font-size:12px}.cmd-done{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin:6px 0 0;padding:8px 12px;border-radius:6px;background:#e6f4ea;color:#137333;font-size:13.5px}.cmd-done.undone{background:#f1f1ef;color:var(--text-2)}.cmd-x{margin-left:auto;font-size:16px}.lead-search-input{width:100%;box-sizing:border-box;font-size:15px;padding:9px 12px}.lead-search-results{position:absolute;z-index:30;left:0;right:0;top:100%;margin:4px 0 0;padding:4px;list-style:none;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);max-height:60vh;overflow:auto}.lead-search-hit{display:grid;grid-template-columns:1fr auto;gap:2px 12px;width:100%;text-align:left;background:none;border:0;padding:8px 10px;border-radius:6px;cursor:pointer;color:var(--text)}.lead-search-hit:hover,.lead-search-hit:focus{background:#f3f3f1;outline:none}.lsh-name{font-weight:600}.lsh-meta{grid-column:1;color:var(--muted);font-size:12.5px}.lsh-mark{grid-column:2;grid-row:1 / span 2;align-self:center;font-size:12px;color:var(--muted);white-space:nowrap}.lsh-mark.marked{color:#137333;font-weight:600}.lsh-none{padding:10px;color:var(--muted);font-size:13px}@media(max-width:560px){.lead-search-hit{grid-template-columns:1fr}.lsh-mark{grid-column:1;grid-row:auto}}.call-sheet{margin:8px 0 6px;padding:10px 12px 10px 28px;background:#f6f6f4;border-radius:6px;font-size:13.5px;line-height:1.5}.call-sheet li{margin:2px 0}.call-sheet b{color:var(--text)}.chip-keep{background:#e6f4ea;color:#137333}.chip-double{background:#fef3c7;color:#a87b00;font-weight:600}.daily-trigger{display:block;margin:3px 0 2px;font-size:13px;color:var(--text-2);line-height:1.4}.daily-trigger b{color:var(--text)}.trigger-focus{background:#e8f0fe;border-left:3px solid #1a5fb4;padding:4px 8px;border-radius:4px}.trigger-focus b{color:#174ea6}.fx-items{list-style:none;margin:6px 0;padding:0}.fx-items li{margin:6px 0;line-height:1.5}.fx-items .chip{margin-left:6px}.chip.recorded{background:#e6f4ea;color:#137333}.chip.estimate{background:#fef3c7;color:#8a6500}.conf-high{background:#e6f4ea;color:#137333}.conf-medium{background:#e8f0fe;color:#174ea6}.conf-low{background:#f1f1ef;color:var(--muted)}.fx-more{margin:2px 0 4px 34px;font-size:13px}.fx-more summary{cursor:pointer;color:var(--muted)}.fx-more blockquote{margin:6px 0;padding:6px 10px;border-left:3px solid var(--line);background:#f6f6f4;border-radius:4px}.group-tree{list-style:none;margin:8px 0;padding:0}.group-tree li{position:relative;margin:0;padding:4px 0 4px 18px;border-left:2px solid var(--line)}.group-tree li::before{content:'';position:absolute;left:0;top:13px;width:12px;border-top:2px solid var(--line)}.group-tree li.self b,.group-tree li.self a{font-weight:700}.find-phrase{display:block;margin-top:3px;font-size:12.5px;color:var(--muted);font-weight:400}.find-phrase q{color:var(--text);font-style:italic}.btn-xs{font-size:11.5px;padding:1px 7px;margin-left:4px;border:1px solid var(--line);border-radius:5px;background:var(--surface,#fff);cursor:pointer}.glance{padding:14px 16px}.glance-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px 20px;margin:0}.glance-grid dt{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}.glance-grid dd{margin:2px 0 0;font-size:17px;line-height:1.35}.glance-grid dd b{color:var(--text)}.glance-grid dd a{color:inherit}.glance-grid .missing dd b{color:var(--muted);font-weight:500}.glance-sub{display:block;font-size:12.5px;color:var(--muted);font-weight:400}.full-detail{margin-top:14px}.full-detail>summary{cursor:pointer;font-weight:600;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:#f6f6f4}.full-detail[open]>summary{margin-bottom:10px}.fx-summary{font-size:15px;line-height:1.55;margin:6px 0 10px;color:var(--text)}.fx-factor-cols{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px}.fx-factor-cols h4{margin:4px 0}.fx-factors{list-style:none;margin:0;padding:0}.fx-factors li{margin:5px 0;line-height:1.45}.fx-factors .chip{margin-left:6px}.fx-yes{color:#137333;font-weight:700}.fx-no{color:#b3261e;font-weight:700}@media(max-width:640px){.fx-factor-cols{grid-template-columns:1fr}}.structure{margin-top:10px}.st-tree{list-style:none;margin:6px 0;padding:0}.st-tree li{margin:3px 0;line-height:1.5}.st-branch{color:var(--muted);margin-right:6px}.st-box.self a,.st-box.self b{font-weight:700}.st-ours{margin-left:6px;cursor:pointer;border:0}.ogl-credit{margin:24px 16px 16px;font-size:11.5px;color:var(--muted);text-align:center}
.fact-now{background:#e8f0fe;border-color:#aecbfa;color:#174ea6}.fact-now b{color:#174ea6}
.fact-minus{background:#fce8e6;border-color:#f6aea9;color:#a50e0e}.fact-minus b{color:#a50e0e}
body .co{color:var(--text)}body a.co:hover{color:var(--accent)}
/* Your day: a Wrapped-style page — one hero figure, stat tiles, then cards; the history columns and keep meters on the
   reference blue ramp (selected day #2a78d6, the rest #86b6ef; meter #2a78d6 on its #cde2fb track) */
.wrap{max-width:980px;margin:0 auto;padding:16px 40px 80px;display:flex;flex-direction:column;gap:14px}
.wrap-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}
.wrap-nav{display:flex;align-items:center;gap:10px;font-size:15px}
.wrap-nav .btn-sm{font-size:16px;line-height:1;padding:6px 11px}
.wrap-actions{display:flex;gap:8px}
.wrap-hero{border-radius:16px;padding:26px 28px 24px;background:#0d366b;color:#fff}
.wrap-kicker{font:600 12px 'Inter',sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#cde2fb}
.wrap-big{font:700 76px/1 'Inter',sans-serif;margin:10px 0 4px;letter-spacing:-.02em}
.wrap-hero-l{font:600 20px 'Inter',sans-serif}
.wrap-hero-s{margin-top:8px;font-size:14px;color:#cde2fb}
.wrap-hero-btn{background:none;border:0;padding:0;color:#fff;text-decoration:underline;font:inherit;cursor:pointer}
.wrap-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.wrap-tile{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.wrap-tile-l{font-size:12px;color:var(--muted)}
.wrap-tile-v{font:700 30px/1.2 'Inter',sans-serif;color:var(--text)}
.wrap-tile-s{font-size:12px;color:var(--text-2);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.wrap-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px 18px;min-width:0}
.wrap-card h3{margin:0 0 10px;font:600 13px 'Inter',sans-serif;color:var(--muted)}
.wrap-card-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}
.wrap-card-top h3{margin:0}
.wrap-head{font:700 20px/1.3 'Inter',sans-serif;color:var(--text);margin:6px 0 14px}
.wrap-bars{display:flex;flex-direction:column;gap:8px}
.wrap-bar{display:grid;grid-template-columns:minmax(140px,210px) 1fr;align-items:center;gap:10px;font-size:13px}
.wrap-bar-l{display:flex;align-items:center;gap:8px;color:var(--text-2)}
.wrap-bar-t{display:flex;align-items:center;gap:8px;min-width:0}
.wrap-bar-f{height:16px;min-width:3px;background:var(--series);border-radius:0 4px 4px 0}
.wrap-bar-n{font-weight:600;color:var(--text);font-variant-numeric:tabular-nums}
.wrap .dot-key{width:22px;height:22px;font-size:12px;border-width:1.5px;flex:0 0 auto}
.wrap .dot-key:hover{background:transparent;color:var(--c)}
.wrap-cols2{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.wrap-sub{font:600 12px 'Inter',sans-serif;color:var(--muted);margin-bottom:6px;text-transform:uppercase;letter-spacing:.04em}
.wrap-item{margin-bottom:10px}
.wrap-item-t{display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--text)}
.wrap-item-n{color:var(--text-2);white-space:nowrap}
.wrap-meter{height:8px;border-radius:4px;background:#cde2fb;margin-top:4px;overflow:hidden}
.wrap-meter span{display:block;height:100%;background:#2a78d6;border-radius:4px}
.wrap-foot{margin:6px 0 0;font-size:13px;color:var(--text-2)}
.wrap-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px}
.wrap-find{display:block;font:700 18px/1.3 'Inter',sans-serif;color:var(--text);text-decoration:none;margin-bottom:4px}
.wrap-find:hover{text-decoration:underline}
.wrap-line{margin:0 0 6px;font-size:14px;color:var(--text)}
.wrap-chart{position:relative;padding-top:26px}
.wrap-colset{display:flex;align-items:flex-end;gap:2px;height:140px;border-bottom:1px solid var(--line)}
.wrap-col{flex:1 1 0;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;background:none;border:0;padding:0;cursor:pointer}
.wrap-col-f{display:block;width:70%;max-width:24px;background:#86b6ef;border-radius:4px 4px 0 0}
.wrap-col.on .wrap-col-f{background:#2a78d6}
.wrap-col:hover .wrap-col-f,.wrap-col:focus-visible .wrap-col-f{background:#256abf}
.wrap-col:focus-visible{outline:2px solid #aecbfa;outline-offset:2px}
.wrap-col-v{font-size:11px;font-weight:600;color:var(--text-2);margin-bottom:3px}
.wrap-x{display:flex;gap:2px;margin-top:4px}
.wrap-x span{flex:1 1 0;text-align:center;font-size:10px;color:var(--muted)}
.wrap-tip{position:absolute;top:0;transform:translateX(-50%);background:#0b0b0b;color:#fff;border-radius:6px;padding:3px 8px;font-size:12px;white-space:nowrap;pointer-events:none;display:flex;gap:6px;z-index:2}
.wrap-table{margin-top:10px;font-size:12px;color:var(--text-2)}
.wrap-table summary,.wrap-all summary{cursor:pointer;color:var(--accent)}
.wrap-table table{margin-top:6px;border-collapse:collapse}
.wrap-table td{padding:2px 14px 2px 0;font-variant-numeric:tabular-nums}
.wrap-all ol{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.wrap-all li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:13px}
.wrap-all li a{color:var(--text);font-weight:600}
.wrap-bar-p{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.depth-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:22px 26px}
.depth{min-width:0}.depth-wide{grid-column:1/-1}
.depth h4{margin:0 0 6px;font:600 13px 'Inter',sans-serif;color:var(--text)}
.depth-note{margin:0 0 6px;font-size:12px;color:var(--muted)}
.depth-scroll{overflow-x:auto}
.depth-table{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}
.depth-table th{font-weight:600;color:var(--muted);text-align:left;padding:5px 8px;border-bottom:1px solid var(--line);white-space:nowrap}
.depth-table td{padding:5px 8px;border-bottom:1px solid var(--line-soft);color:var(--text)}
.depth-table .num{text-align:right;white-space:nowrap}
.depth-table tfoot th{color:var(--text);border-bottom:0}
.depth-rate{display:inline-flex;align-items:center;gap:6px;justify-content:flex-end}
.depth-meter{display:inline-block;width:38px;height:6px;border-radius:3px;background:#cde2fb;overflow:hidden}
.depth-meter span{display:block;height:100%;background:#2a78d6;border-radius:3px}
.wrap-doc .depth-grid{margin:6px 0 4px}
.depth-table td:first-child{min-width:7.5em}
@media(max-width:700px){.depth-table .minor,.depth-meter{display:none}.depth-table{font-size:12px}.depth-table th{font-size:11px}.depth-table th,.depth-table td{padding:5px 4px}
  .depth-table td:first-child{min-width:6.5em}}
body .wrap-primary{background:#1a73e8;border-color:#1a73e8;color:#fff}
body .wrap-primary:hover{background:#1765cc;border-color:#1765cc;color:#fff}
.wrap-report{border-color:#aecbfa;scroll-margin-top:12px}
.wrap-report-btns{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 14px}
.wrap-doc{border:1px solid var(--line-soft);border-radius:8px;padding:18px 22px;background:#fcfcfb;font-size:14px;line-height:1.55;color:var(--text);overflow-wrap:anywhere}
.wrap-doc h1{font:700 22px/1.3 'Inter',sans-serif;margin:0 0 10px}
.wrap-doc h2{font:700 16px/1.3 'Inter',sans-serif;margin:18px 0 6px}
.wrap-doc ul{margin:0 0 4px;padding-left:20px}
.wrap-doc li{margin:3px 0}
.wrap-doc a{color:var(--accent)}
@media(max-width:700px){.wrap{padding:12px 16px 60px}.wrap-big{font-size:60px}.wrap-hero{padding:22px 20px}
  .wrap-tiles{grid-template-columns:1fr 1fr}.wrap-cols2,.wrap-grid{grid-template-columns:1fr}.wrap-item-t{flex-direction:column;gap:0}.wrap-item-n{white-space:normal}.wrap-bar{grid-template-columns:150px 1fr}
  .wrap-actions{width:100%}.wrap-actions .btn-sm{flex:1 1 0}.wrap-doc{padding:14px}}
@media(max-width:700px){.sections{position:sticky;top:52px;z-index:5}.section-btn{font-size:12px;padding:10px 2px}
  .tabs,.fresh-kinds{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px}.tab,.fresh-kinds .grp{flex:0 0 auto}
  .tb-l{flex:0 0 auto}.tb-r{min-width:0;overflow-x:auto;flex-wrap:nowrap}.tb-r>*{flex:0 0 auto}}
.sheet tr.muted-row td{color:var(--muted)}
.lead-line{margin:6px 0;font-size:12px;line-height:1.5;min-width:0}
.lead-line>summary{display:flex;gap:8px;align-items:baseline;cursor:pointer;list-style:none}
.lead-line>summary::-webkit-details-marker{display:none}
.lead-line>summary .muted::after{content:" ▸"}
.lead-line[open]>summary .muted::after{content:" ▾"}
.score-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px;margin-top:6px}
.score-group h4{margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted, #6f6e69)}
.score-group ul{margin:0;padding:0;list-style:none}
.score-group li{display:flex;gap:6px;align-items:baseline;padding:1px 0}
.score-groups.open{font-size:13px}
.list-btns{display:inline-flex;flex-wrap:wrap;gap:4px;margin-right:6px}
.list-btns .btn-sm.on,.filters .btn-sm.on{background:rgba(138,180,248,.18);color:var(--accent)}
.pitch-list{margin:0;padding:0;list-style:none;display:grid;gap:10px}
.seq{margin:6px 0;font-size:13px}
.key-points{list-style:none;margin:8px 0;padding:0;display:grid;gap:3px;font-size:13px;line-height:1.45}
.key-points li{display:flex;gap:10px;min-width:0}
.kp-l{flex:none;width:64px;color:var(--muted, #6f6e69);font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding-top:2px}
.more-detail>summary{cursor:pointer;font-size:12px;color:var(--accent);margin:4px 0}
.seq>summary{cursor:pointer}
.seq-when.overdue{color:var(--loss, #c5221f)}
.seq-when.today{color:var(--accent)}
.seq-steps{list-style:none;margin:6px 0;padding:0;display:grid;gap:2px}
.seq-steps li.done{opacity:.55;text-decoration:line-through}
.seq-steps li.late:not(.done) .seq-due{color:var(--loss, #c5221f)}
.seq-due{display:inline-block;min-width:92px;font-variant-numeric:tabular-nums}
.seq-kind{display:inline-block;min-width:64px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;opacity:.75}
.seq-steps .btn-link{margin-left:8px}
.step-email{margin:6px 0 10px 24px;display:grid;gap:6px;max-width:720px}
.role-pick{margin-left:8px;display:inline-flex;gap:8px;flex-wrap:wrap;font-size:12px}
.call-line{margin:4px 0 6px 24px;font-size:13px}
.today-sec{margin:12px 0}
.step-email textarea{width:100%;font:inherit}
.pitch-list li{line-height:1.45}
.chip.lead-chip{background:rgba(138,180,248,.16);color:var(--accent);font-weight:600;flex:none;font-variant-numeric:tabular-nums}
.lead-parts{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:13px}
.lead-p{display:inline-block;min-width:38px;font-weight:600;color:var(--gain);font-variant-numeric:tabular-nums}
.lead-p.neg{color:var(--loss)}
.feed-panel{position:absolute;right:16px;top:56px;z-index:50;width:min(560px,calc(100vw - 32px));background:var(--bg2,#ffffff);border:1px solid var(--line,#dddcd7);border-radius:8px;padding:14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 8px 24px rgba(0,0,0,.4);text-align:left}.feed-panel p{margin:0;font-size:12px}.feed-actions{display:flex;gap:6px;flex-wrap:wrap}.tb-r{position:relative}
`;
