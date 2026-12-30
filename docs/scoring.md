# Lead score, ranking and learning from Zac's marks

How every lead is scored, grouped, owned and qualified (`apps/web/src/accounts/format.js`, `control.js`, `ranking.js`, `scripts/rank-leads.mjs`), and how his marks steer it. The weights are logged here to be recalibrated against what he takes.

- **The FX score is separate from the lead score** (2 Dec 2026). `fxsignals.js` (see dashboard.md) gives each company an
  FX score out of 100 with its points, for the company page, a filter and a sort; it doesn't feed `leadScore` or the
  ranking. A foreign parent only costs points where `financeSeat` leans to the money being run abroad (group treasury,
  a cash pool, a board abroad) — not for being owned abroad.
  In scope by his own call (2 Dec 2026, after the 10 Nov "discovery, not finances" steer): he asked for a Zint-style FX
  read and corporate structure from public records, and chose "fill gaps only" — no AI, nothing paid. Review fixes the
  same day: hedging is counted from the accounts' own words only when they name an instrument (a forward, option, swap,
  derivative — not "naturally hedged" or monitoring); currency names match whole words ("Canadian dollars" is CAD only,
  "European" none) and a currency worked out from trade makes the item an estimate; the size points need a known
  incorporation date 2+ years back, and turnover converted from another currency is an estimate; the score is worked
  out once per row for the list's filter and sort.
- **A pasted list doesn't lean the score** (2 Dec 2026). The open leads Zac pastes from a list (bulk marks) are left out
  of `reviewLearnings`: they aren't his judgement of a lead, and counted as "taken" they would push down the sources and
  niches the desk targets — the opposite of what he wants from them ("it can teach our scanner the types of companies
  which are targeted"). It also keeps this week's scoring freeze. Using them as a profile of what the desk targets (a
  gentle lift for untouched lookalikes) is the next step, after the freeze.
- **Lead score** (Zac's steer, 10 Nov 2026: "recent, FX loss, nice industry, new FD, has subsidiaries — extra points";
  `leadScore` / `LEAD_POINTS` / `leadLine` / `withLeadScores` in `format.js`): points, each with its reason — strong
  filed FX proof 20 (some 8), FX loss £50k+ 20 (£250k+ 30) and +10 when those accounts were filed in the last 6 months,
  accounts filed in the last 90 days 10, new on the list 5, the company's niche by its measured tier (15 / 8 / 3,
  `nicheTiers` from `niches/stats`), a new finance director 20 (an Alerts `new_fd` / `news_fd` in the last 120 days or
  a trigger naming one), another change 10 (owner, charges), expanding abroad in the news 8, hiring for treasury / FX 5,
  subsidiaries abroad 10, £20m–£300m 10 (or likely £5m+ FX a year under £20m — see Target), no hedging named 5, owned abroad −10, a name ending in UK / (UK) / U.K. /
  (GB) −10 (Zac, 13 Nov 2026: "obviously got an overseas owner" — `ukArmName`; not on top of owned abroad, and not when
  the register shows only people as owners). GET `/api/accounts?view=signals` gives
  the page the niche tiers and each company's recent alerts. The Accounts list sorts by it by default ("Lead score"),
  the Sheet has a Score column, cards and Call today show the breakdown, the company page a "Why it ranks" panel, and
  the exports carry `lead_score` / `lead_reasons`. Call today orders its picks by it. **Fit and Timing** (Zac, 15 Nov 2026: "do the fit and timing split"):
  each reason counts in **Fit** (the right company — FX proof, the FX loss's size, niche, £20m–£300m, subsidiaries abroad,
  no hedging named, PE-backed, owned abroad / UK-arm name −; 0–100, `lead_fit`) or **Timing** (why now — the loss filed
  lately, just filed, new on the list, new FD, deals, funding, owner, moments, currency moved, triggers, news, hiring, the
  hit-list combo; 0–100, `lead_timing`); an insolvency hold-off stays a stop, and so does **naturally hedged −99** (Zac, 29 Nov 2026: "if you see that a company says naturally hedged in the accounts, just minus it like 99 points, because obviously they're naturally hedged"; `naturallyHedged`: the finder's `fx_today` is "Natural hedge" and no forwards are named — it no longer earns the "No hedging named" points either, and its brief says naturally hedged). `lead_score` = 20 + 0.3 × Fit + 0.3 × Timing
  (0.5 × Timing until 22 Nov 2026 — the second recalibration below) when Fit ≥ `FIT.min` (30), else Fit ÷ 2 — so good fits rank on timing and news never lifts a poor fit above them.
  **The score shown is out of 100** (Zac, 24 Nov 2026: "so it's impossible for a lead to be 100?" — the sum above tops out
  at 89, the best real lead was 68 and only 49 of 8,789 scored 60+; he chose this scale): `score100` in `format.js`, where a
  lead stands among every lead ranked — the share of the others it scores at or above, so the best reads 100 and 95 is the
  top 5% — set from every lead's `lead_score` (`setScoreScale`: the page once it has them all, `rank-leads.mjs` for the
  feed's `score` column and the verdict bands); marks don't change the scale, so a lead's number stays put as he works the
  list. The ranking underneath (`lead_score`, its sorting, thresholds, the database and the feed's `lead_score`) is
  unchanged. Shown everywhere a score is (Sheet, P&L sheet, cards, key points, the company page's "Why it ranks: score N of
  100", Good leads, Outreach, the exports, Your day's score bands 95–100 / 90–94 / 75–89 / 50–74 / under 50, the Niches tab's
  average); with no scale (a test) the raw score shows.
  Tabs **Best fit** (Fit 30+, by Fit) and **Call now** (Fit 30+ with Timing > 0, by Timing), each with its half's
  reasons, an industry filter and Excel export; Sheet columns Fit / Now; exports `lead_fit` / `lead_timing`. The Niches
  tab's "Fit 60+" counts leads by Fit. The weights are logged here to be
  recalibrated against what Sales takes. **First recalibration — Zac's review of ranks 35–77 (16 Nov 2026)**: his best
  lead so far ranked 77th (growing fast, a USD loss, no hedging named, a new equipment-finance lender),
  so Fit adds growth 20%+ 10 / 40%+ 15 (`growth`, `fastGrowth`) and an FX loss with no hedging named 10 (`lossNoHedge`),
  and a new charge (new borrowing / a new lender) counts 15 in Timing (`newLender`, a plain change stays 10); a **"Like
  your best lead"** filter (`lookalike`: UK-owned, £20m–£100m, FX loss £50k+, no hedging named, still growing). The same
  review: many were already being worked by the bank (not detectable from public records; recorded only as his own
  Open lead mark, see What the marks mean), several were owned abroad though marked UK-owned (what the owner search fixes), and holding companies (Topco, Holdings)
  were labelled "Finance & insurance" from their holding-company sector code. **Second recalibration — Zac's review of
  22 Nov 2026** (the leads he took into his book, against the top 300 by lead score; aggregates only — his Open lead
  marks are the one per-company record of it, see What the marks mean), his picks against the top 300 by lead score: same Fit (median 91 both) but a lower Now (median 20 v 30 — a freshly filed FX loss draws every bank), sector
  codes that hide them 38% v 23% (other business support 19% v 6%), emerging / customs-trader niches 20% v 7%, from the
  FX filings scan 0% v 11%. So: `FIT.timingWeight` 0.5 → 0.3 (simulated on the day's ranking: his picks' median rank
  383 → 275), `LEAD_POINTS.hidden` 8 → 10, and `quietNiche` +6 Fit for an emerging or customs-trader niche ("A niche
  few bankers search"). Both groups sat at Fit 91–100, where the cap made them equal, so the **quiet signs** (hidden from
  the usual filters, a quiet niche, like one of his good leads, his checks' lean — `addQuiet` in `leadScore`) count over
  the cap in the ranking: `rankFit` = the rest of Fit capped at 100 + the quiet signs (up to `FIT.quietMax` 30);
  `lead_fit` as shown stays 0–100, and "Fit first" breaks ties on the lead score. The finder follows
  (`main.FRESH_LIFT` 100): finds from a job advert, his Niche search, a lookalike of a good lead or new to customs are
  checked before the FX filings scan's strong finds, and within a niche tier emerging niches go first.
  The CRM status itself can't be scored from public records, so the lever is his marks:
  **Mark leads in bulk** on the Scoreboard tab (`matchCompanies` in `format.js`: paste names — a unique prefix or
  a name cut short with "…" will do — or company numbers; heading lines set the mark for the names under them,
  `markSections`: "Added to mine:" (the default), "Open lead:", "Owned abroad:", "Good lead:", "Not a fit (No real FX):"
  — the reason mapped to `VERDICT_REASONS`, else Other; `markMany` sets each mark, never toggles one off, in **one bulk
  save**, POST `{marks: [{company_number, review} | {company_number, verdict, reason?}]}` (≤ `MARKS_MAX` 500: one read and
  one write of `checks` / `verdicts` — the first paste, saved one company at a time, kept 11 of 54 marks); only the mark
  and its date kept) feeds the profile lookalikes and the feedback loop.
- **Every lead ranked** (Zac, 11 Nov 2026: "scan all the leads, rank them in our scoring system, add them to the
  Accounts page, learn which niches are better — you'll come across some absurd ones"): the "Niche hits" workflow
  (daily 04:23 UTC) also tags every company on the Accounts and FX filings lists (`alerts-store.mjs tracked`) with its
  niche (`niches.company_niche`: customs goods first, else its sector), its SIC codes (`bulk.scan(registry=…)`) and an
  **absurd check** (`sourcer/absurd.py`: dissolved / in liquidation, an FX provider itself, banks, building societies,
  funds and trusts, insurers, pension schemes, brokers, fund managers, public bodies, trade bodies, not-for-profits —
  by sector only when all its codes are such, else by type or registered name), then `scripts/rank-leads.mjs` scores
  every lead with the page's own lead score (`src/accounts/ranking.js` `rankLeads`) and saves `leads/ranked` (GET
  `?view=ranked`: the filings companies not on the list, slim — `RANKED_FIELDS` — with their niche; `ruled_out` for
  both lists; `niches`, the per-niche learnings: leads, average score, 60+, in the band, FX loss, ruled out). The page
  adds those companies to the Accounts list (section "From FX filings", their own company page) and qualifies the
  absurd ones Out with the reason (seen under "Show qualified out"). The run prints the top 30, the niches by average
  lead score and the absurd ones by reason. **Niches tab**: each niche's measured hit rate, open share, score and
  verdict beside its leads' numbers, sortable; clicking a niche searches the list for it; uncovered customs headings
  listed under it.
- **Industry** (Zac, 15 Nov 2026: "a type of company section, ie what industry"): `industryOf` in `format.js` from the
  company's most telling sector code (`sic_codes` on list rows, `sic` on filings rows; `bestSicCodes`: head office, holding
  company, dormant / non-trading, the "other …" catch-alls, agents for a variety of goods, non-specialised wholesale,
  management consultancy and property letting go last when it has another code — 24 Nov 2026, Zac: the industry groups
  were wrong on the For CRM note when the first code filed was one of these) — the register's divisions in ~25 plain
  groups, wholesale split by what it sells (food & drink, machinery, fuel & metals …) — an "Any industry" filter with
  counts on the Accounts list and the New money tab (deals carry their own sector codes from the ownership pass; news
  items take the list row's), an Industry column in the Sheet and New money, a chip on cards, and an `industry` export
  column.
- **Groups: one lead per group** (Zac, 14 Nov 2026: Cognism files people under the group or brand, not the subsidiary
  we list, and one group showed up as several leads): the daily "Niche hits" run's ownership-snapshot pass
  (`tools/psc_deals.py --groups-out groups.json`, same single read of the file: `owners.tee_parents`) walks every
  tracked company up its current UK corporate owners with a Companies House number to its top UK parent
  (`owners.group_of`: `{top, top_name, hops, abroad}` — a joint venture's lowest-numbered UK owner, loops stopped,
  the owner registered abroad above the top noted), names from the register file; `rank-leads.mjs` saves it in
  `leads/ranked` as `group_of` and prints the groups with 2+ leads; `find_domains.py --groups` looks up each lead's
  top parent's website straight after the lead's own. The page (`setKnownGroups`, `groupKey`, `collapseGroups` in
  `format.js`): the Accounts list shows **one row per group** by default ("One per group" toggle) — the group's best
  lead by lead score, the others folded in (`group_members`, "+N group companies"), a "Group: …" chip on cards and
  the company page; the **Cognism company list** is one row per group, named as the group (top parent) with the
  group's website when known, else the company's own, plus "Registered Company (lead)" and "Group Companies on the
  List" columns.
- **UK in name** (Zac, 15 Nov 2026: "move every company that has UK in the name to its own section, remove it from the
  others"): `ukNamed` / `UK_NAME` in `format.js` — "UK", "U.K." or "(UK)" as a word anywhere in the registered name (not
  UKAY, PUK). Those companies are only in the **UK in name** tab (highest lead score first, industry filter, Excel
  export); the Accounts list, Best fit / Call now, Hit list, Hard to broker, FX filings, FX losses and New money leave
  them out, and `reasonsNotToProgress` gives them a serious reason, so Outreach (browser and database), Call today and
  the database's `held` column drop them too. Contacted ones stay in Contacted; lists and company pages still find them.
- **Where finance decisions sit** (Zac, 16 Nov 2026: "come up with indicators that can qualify or disqualify … whether
  the decisions in terms of finances happen in the UK"): `src/accounts/control.js` `financeSeat` weighs, each with its
  points and reason — owned from abroad (the owners list / run-from-abroad line / the filings research's owner, −15),
  the lender (a UK clearing or mid-market bank holding its own facility +20; a US / European / Asian bank −15 — "Goldman
  Sachs: probably US-run"), its own forward contracts (+25) or FX handled itself (+20), borrowing in its own name in
  another currency (+10), the board (`board_line`, current directors' country of residence from the officers already
  read: mostly UK +15 when owned abroad, mostly abroad −15), and the accounts' own words (`lead-sourcer/sourcer/
  control.py` `text_clues` → `control_clues`, `FACTS_VERSION` 2026-11-16a and the FX filings scan): treasury run
  centrally by the group −30, FX managed by the group / parent −35, a group cash pool −20, the parent's letter of
  support −20, funded through the group's facilities −20, amounts owed to the parent −10, its own revolving credit
  facility +20, a UK-based treasury team +30 (policy boilerplate skipped). Lean: UK-owned (no foreign owner, nothing
  saying the group runs it), "Owned abroad, but decides in the UK" (owned abroad, net +5), "Likely run from abroad"
  (net −20 or less), else "Unclear — ask where FX is decided". Lead score (Fit): run from abroad −20, owned abroad but
  decides in the UK +5, owned abroad unclear −10 (`LEAD_POINTS` runAbroad / decidesHere / ownedAbroad). Company page panel
  (signs for / against, the questions to ask — "Is FX decided here, or by group treasury in Germany?", own facilities,
  who signs off a hedge, who sets the policy), a chip on cards, Sheet column "Decided", export `finance_decided`. A
  lean, never a fact: checked on the call and against the CRM.
- **Who owns it** (Zac, 16 Nov 2026: "who owns XYZ company … figure out if they are based in the UK — our primary
  targets"): `ownershipOf` in `src/accounts/control.js` (page: `ownership(r)` with `groupOf`) — best first: the accounts'
  own "ultimate parent … incorporated in X" sentence (`lead-sourcer/sourcer/control.py` `ultimate_parent` →
  `ultimate_parent` / `_country` / `_evidence`, `FACTS_VERSION` 2026-11-16b and the FX filings scan; an immediate parent
  only when no ultimate one is named), else the daily ownership pass's walk up the register (`group_of`: top UK parent,
  and the owner registered abroad above it), else the owners list. Status UK-owned / Foreign-owned (with country) /
  Owner not known (Jersey, Guernsey, Isle of Man count as UK), the chain ("ACME LIMITED → ACME UK HOLDINGS (UK) → Acme
  GmbH (Germany)"), its source, and Google links to check it by hand ("Who owns X?", "Where is <parent> based?", "X
  parent company" — links only, never fetched). Accounts list "Any owner" filter with counts, Sheet column Owner, the
  card's Owner key point with "Who owns it? ↗", a company page Ownership panel, exports `ownership` / `ultimate_owner` /
  `owner_country`; `foreignOwner` (and so `financeSeat`) reads the accounts' ultimate parent too. **The Global LEI register**
  (Zac: "automated, ideally without API usage"): `lead-sourcer/sourcer/gleif.py` + `tools/gleif_owners.py` read GLEIF's
  free daily golden-copy files (lei2 / rr / repex, zipped CSV, no key, standard library only) in the daily "Niche hits"
  run — every tracked company holding an LEI (matched by Companies House number, registration authority RA000585) with
  its direct and ultimate accounting parent and their countries, or why none ("owned by individuals" …); a company that
  trades FX forwards must hold an LEI. `rank-leads.mjs` saves it in `leads/ranked` as `gleif_of`; `ownershipOf(r, group,
  lei)` weighs the accounts, the LEI register and Companies House (a foreign owner any of them names wins — the register
  can stop at a UK holding company), lists what each says and whether they agree. **Web search for the real owner** (Zac, 16 Nov 2026, after checking the
  sample by hand: "CH is not reliable enough, we NEED a search" — the register stopped at a buyout vehicle, a holding company and an
  adviser; the owners were a PE house, a founder and a fund): `lead-sourcer/sourcer/
  owner_search.py` + `tools/owner_search.py`, in the daily "Niche hits" run after Websites — one search a company
  (`QUERY` "who owns <name>" — what a person types; Google's answer box and knowledge panel read too — and, Zac's
  method, "who owns <that company>" again for each owner that is a company, up to `MAX_HOPS` 4, stopping at a person, a
  PE firm or a loop: `chain`) through the finder's search APIs within their allowances (`profiles.fetch_any`; secrets
  `SEARCH1API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`, `BRAVE_API_KEY` — Brave's free plan, added 16 Nov 2026 when Zac chose
  free allowances over paid credit ("$50 is a waste for a simple Google search"), `BRAVE_MONTHLY` 1,000 — `SERPER_API_KEY`, the month's usage carried in the store item so the
  caps hold), best leads first, `--max` 100 companies a day (Zac, 16 Nov 2026: "we want 100 per day"; first route Gemini + Google Search, `gemini_read` — more than
  the free search allowances cover, so a provider with paid credit takes the rest; a run that runs out stops cleanly) —
  **Zac's good leads only since 25 Nov 2026** ("only run on good leads": `--first good_leads.json --only-first` in "Niche
  hits"; the other leads' owners come from their accounts, the LEI register and Companies House). **Gemini 3** (25 Nov
  2026: 2.5 Flash closed to new keys, and on 3.x the old generateContent call answered from memory, searching in ~1 of 10
  tests): `gemini-3.8-flash` through the **Interactions API** (POST `/v1beta/interactions`, tool `google_search` — it
  searched every time), told to use at most `GEMINI_MAX_SEARCHES` (3) searches (it used 5–8 a company in the live checks);
  it returns no source links, so its answer names the page and the words, and that page is opened (`_page_check`:
  `website.fetch`, robots.txt respected, never a social site, up to 3 pages) — but what it cites is mostly Google's own
  redirect link (vertexaisearch.cloud.google.com, robots.txt says no: never opened), so the owner is then confirmed by
  one search through the search APIs for the company and that owner (`_search_check`: titles and snippets only, never a
  page). Either way the owner's every telling word — its whole name when it shares the company's ("Acme AB") — a word
  of the company's and an ownership word must be there; an owner nothing backs is asked the older way (the search APIs +
  Groq), and the run's log counts why (`GEMINI_DROPS`). Gemini 3 bills each Google search (5,000 free a month, then about
  $14 per 1,000), so the month's count is carried in the store item (`usage.<month>.gemini_searches`) and Gemini stops at
  `GEMINI_SEARCHES_MONTHLY` (4,500); 3 failed calls in a row stop it for the run (`GEMINI_FAILS_MAX`). A good lead Gemini
  hasn't answered for yet (`gemini_at` on its entry — his good leads of 25 Nov had all been searched the older way
  while Gemini's model was closed to the key) is asked once, whatever the older way found; then the usual 180 / 60 days.
  About a minute a company, so the step has `--budget` 3600 seconds and leaves the rest for the next night. Live check
  (25 Nov 2026): two UK subsidiaries traced up to their Swedish and Swiss parents, each
  confirmed by the search. Key `GEMINI_API_KEY2`, else `GEMINI_API_KEY`; `tools/gemini_key_check.py` (workflow "Gemini key check")
  lists a key's models and runs this check on two public companies. The Ownership sample's web search runs by hand only
  (a push doesn't spend searches on its 30 leads) and saves nothing off main;
  an owner found before is kept when a later search finds nothing;
  the results read by one checked AI call (Groq — the Priority 1 exception; `ai_read`, the owner and quote must be in
  the result it names) or, with no key or a failed call, by rules ("owned by X", "subsidiary of X", "acquired by X", "part of the X
  group", "portfolio company of X", "X acquires …", Serper's knowledge panel "Parent organization: X" counting double),
  one owner under several spellings merged, a person / PE house / company, the country only when stated. Store key
  `owners` (found kept 180 days, nothing found retried after 60); `?view=signals` gives `owners_search`; `ownershipOf`
  takes it as a fourth source and shows its owner (the name a person would give) with the quote and link — but a
  register (accounts, LEI, Companies House) naming a foreign parent outranks a search naming another country (the
  search gave a US group's UK arm an Israeli sister company). **Owners from the accounts first** (Zac, 17 Nov 2026: "who owns it" is 80% of his checking time and paid Google
  search isn't available): `tools/parents_from_accounts.py`, in the daily "Niche hits" run before the owner search —
  the top leads' latest accounts read best first (Companies House's free API, `accounts.facts_from_latest_accounts`,
  `--max` 400 a day; companies the ownership register shows with a corporate owner first — `--groups`, 28 Nov 2026:
  400 read in the lead order had found 3, most being owned by people); the run installs pdftotext so accounts filed as PDFs are read, a filing that can't be read is kept
  as unread for 120 days instead of taking a read every day, and the reader `control.ultimate_parent` also takes a parent
  named without its country ("The ultimate parent undertaking is Acme Holdings Limited.") or "the company is a subsidiary
  of X" — only a name ending as a company's does (Limited, GmbH, Inc …), never a person for the "ultimate parent … incorporated in X" sentence (`control.ultimate_parent`); store key
  `parents` (found kept a year, none re-read after 120 days); `?view=signals` gives `parents_of`, `ownership(r)` uses it
  when the row has no parent of its own, and the owner search skips every company these answer (`--parents`). **Foreign-owned tab** (Zac, 16 Nov 2026: "if it's owned by an
  American company or something like that put it in a different section"): `foreignOwned` / `elsewhere` in
  `format.js` — every company any source says is owned from abroad lives only in that tab (like UK in name: out of the
  Accounts list, Best fit / Call now, FX filings, FX losses, Today; a serious reason not to progress, so Outreach and
  Call today drop it too), highest lead score first, industry filter, Excel export.
- **Recalibrated from Zac's day of 30 Nov 2026** (285 leads: 31 new prospects, 192 already open). Zac agreed the four
  changes ("yes make the 4 changes"); one day's numbers, so to re-check after a few more:
  - Today's list's first block, owned abroad but run from the UK, holds 60 (was 40): 20 of his 31 good leads were that.
    The Good leads top 20's "owned abroad, but decides in the UK" counts +15, as much as UK-owned (was +5).
  - Under £20m turnover is held off unless its own accounts show £5m+ abroad (the filed split by region); the wallet
    estimate alone no longer keeps it on — none of the 20 he judged under £20m was new.
  - Strong FX proof in the filings 12 (was 20): new 10% with it v 14% without — the obvious FX is found first by others.
    Food makers, food wholesalers and retail −10 (`crowded`: 0 of 16, 0 of 11, 1 of 20, mostly open); a UK recruitment
    agency (SIC 78) with nothing abroad −15 (`ukRecruiter`: marked Not enough FX — its turnover is UK wages). Clothing
    importers (1 of 16) are already lowered by the feedback loop's −8.
  - Growing 20%+ 15, 40%+ 20 (were 10 / 15): the day's strongest sign, new 19% with it v 10% without.
- **Owned abroad, decided in the UK — and a natural hedge only counts when it's real** (29 Nov 2026, from reading a
  good lead's accounts: owned from Japan since March 2025, 94% of sales abroad, a £901k FX loss after a £1.09m gain, its
  strategic report describing *its own* currency handling, its own UK bankers named, a UK senior management board — yet
  the scanner would have scored it badly). Zac: "if that lead said naturally hedged and it obviously isn't, we don't want
  to discount a good lead because of our rule". So:
  - `naturallyHedged` (−99) only when the accounts state it without limits, no forwards are named and the FX gain / loss
    is under `NATURAL_HEDGE_MAX_FX` (£100k). Otherwise `partlyHedged`: "Only partly naturally hedged — exposure
    remains" +5 and "FX loss despite a natural hedge" +10 (the finder now writes "Partly naturally hedged" when the
    sentence says "a large proportion", "some exposure remains", "however" …).
  - Where finance sits (`control.js CLUE_TEXT`): its own currency policy in its own words +15, its own UK bankers named
    +10, a UK management board +5 (lead-sourcer `control.py` clues `own_fx_policy`, `uk_bankers`, `uk_management`). The
    finder's "run from abroad" label (−10 in the FX ranking) no longer applies when its own currency policy, a UK
    treasury team or its own facility is in the accounts (UK bankers alone don't clear it).
  - A new owner abroad (the finder's trigger, now 24 months, was 18): "New owner abroad: X (date) (country) — banking
    and treasury under review" +10 Timing.
  - Holds an LEI (the Global LEI register — needed to trade FX forwards) +5 Fit (`LEAD_POINTS.lei`).
- **Regional role, money run here, and lookalikes by business model** (29 Nov 2026, the strategic review). A UK hub for
  other countries (its accounts: European headquarters, spare parts / service hub, shared services, sales across EMEA)
  +10 Fit (`regionalHub`); money run here (treasury, cash pooling, intercompany settlements for the group) +12 Fit
  (`runsTreasury`); a job advert giving a UK role treasury duties +12 Timing (`treasuryHire`, instead of the plain
  hiring 5). Where finance sits (`control.js financeSeat`) counts them too: money run here +20, a regional role +10 —
  enough to tip an owned-abroad company to "decides in the UK". **Lookalikes by business model** (`modelProfile` /
  `modelMatch` / `MODEL_WEIGHTS`): "two companies can have almost identical treasury requirements without trading the
  same goods". For a lead the industry profile doesn't match, each good lead's operating model — size band (3), kind of
  business (maker, distributor, logistics, software, services: 2), 30%+ of sales abroad (3), customs most months (2),
  subsidiaries abroad (2), a UK hub or treasury role (3), where finance is decided (2), how it handles FX (2), growth (1),
  PE (1) — and a lead sharing 75%+ of it, with at least two of the international traits (sales abroad, customs,
  subsidiaries, hub role), whatever its industry, gets +6 (`likeModel`, a quiet sign like Like your good lead's +8):
  "Same business model as your good lead X (traits)". Weights are first guesses, to be recalibrated from Zac's marks.
- **Lookalikes by profile, the Scoreboard, Fit first** (Zac, 22 Nov 2026): `leadProfile` / `profileMatch` /
  `likeGoodLeads` in `format.js` — each good lead's profile (industry with the group's for a holdco, niche, size band,
  FX proof, holding company, PE-backed, FX loss, growth 20%+, subsidiaries abroad, source; `PROFILE_WEIGHTS`) against every
  unmarked lead; one sharing `LIKE.min` (70%) of it, industry or niche among it, gets `LEAD_POINTS.likeGood` +8 Fit ("Like
  your good lead X (…)"). Page and daily ranking both (`leads/ranked.likes`; the database sync uses it and `reviews` too).
  **The run logs are public** (25 Nov 2026): they count Zac's good leads and their lookalikes but never name one — a reason
  naming a good lead prints as "Like one of your good leads (…)" (`unnamed` in `rank-leads.mjs`), `niche_hits`' customs
  lookalikes print without the good lead, and the website and parents lookups (which start with his good leads) print no
  company names in the nightly run.
  **Scoreboard tab** (`scoreboard`): by source / niche / industry — leads, Fit 60+, checked, good, good %, Fit 60+ still
  waiting — and each good lead with its profile and its lookalikes. "Emerging niche" is now a lead source. **Fit first,
  then Now** (`SORTS.fitFirst`): the default order on New leads and Hidden from filters (a choice on those, Foreign-owned
  and UK in name), and an Accounts list sort. The daily website / parents / owner lookups work through Zac's new prospects
  first (best rated, newest first — 23 Nov 2026), then Fit 90+ leads (`lead_order.json`), so his good leads get a website
  for Cognism and their owner checked soonest; the owner search takes `good_leads.json` (`--first`) and searches every
  good lead, even one whose accounts already name a parent (his own check of the ultimate owner) — and, since 25 Nov
  2026 (`--only-first`), no other lead.
- **Hidden from the usual filters** (Zac, 21 Nov 2026: "everyone uses Market IQ or Zint — we want companies that aren't
  on there"): those tools are built on the same register, so nobody is missing from them, but a standard search (turnover
  £20m+, a manufacturing / wholesale sector code, an importer flag) can't see some companies. `hiddenFromFilters` /
  `HIDDEN_KINDS` in `format.js` say which filter drops each lead: no turnover in the filing (filleted / no profit and loss
  account — not ours still to read), sized by its group, accounts in another currency, a scanned filing, only hiding
  sector codes (`HIDING_SIC`: head office, holding company, other business support, dormant, property), too new (moved up
  from small accounts, incorporated within 3 years), or found by its goods / a job advert / a good lead's goods. +8 Fit
  (`LEAD_POINTS.hidden`: fewer people calling them); the **Hidden from filters** tab (FitTiming mode "hidden": a reason
  filter with counts, each card's reasons, Excel with `hidden_because`) and the Accounts export's `hidden_from_filters`.
  A Zint export as a suppression list would be the direct test — only once Zint's licence and the bank's policy allow it.
- **Your verdicts** (14 Nov 2026, from the discovery review: the lead score's weights had never been tested against
  real outcomes): "Good lead" / "Not a fit" (+ reason: Too small, Too big, No real FX, Wrong sector, FX run abroad,
  Other — `VERDICT_REASONS`; never "client" or anything from the bank's records) on every card, the company page,
  the Hit list and Hard to broker (`VerdictButtons`); store key `verdicts` (POST `{company_number, verdict, reason}`,
  `null` clears). Not a fit qualifies the lead Out everywhere. The daily ranking (`ranking.js` `verdictLearnings`,
  `leads/ranked.verdicts`) splits them by source (finder / FX filings scan), lead-score band, niche and hard-to-broker
  sector, printed in the run and shown at the top of the Niches tab — the evidence for re-weighting `LEAD_POINTS` and
  the niches. **The feedback loop** (Zac's origination ideas, 21 Nov 2026: "use previously identified successful
  prospects to teach the scanner which company profiles produce genuinely new opportunities"; `reviewLearnings` in
  `format.js`): his own marks by what they mean (`markClass`: new prospects against already open and not for us; skips —
  no FD found — left out) give each source (`leadSource`), niche and industry a new-prospect rate; with `reviewMin` (5)+
  judged, a niche (else the lead's source) at `reviewLift` (1.5) × his usual rate or better lifts its leads `reviewGood`
  +8 and one at `reviewSink` (0.5) × or under lowers them −8 (Fit; the reason "Your checks: 80% of Cut flowers leads were
  new prospects (5 judged; your usual 45%)") — relative to his usual rate since 23 Nov 2026 (the fixed 60% / 25% were set
  when Open counted as good), so the score steers to where new prospects come from and away from where companies are
  already open. The page and the daily ranking (`rank-leads.mjs` reads `checks` + `verdicts` + `lists`;
  `leads/ranked.reviews`, printed) both apply it, learning from the same rows — each company once, with the niche the page shows (`ranking.js` `leadRows` →
  `learningRows`, the lookalikes by profile too; until 24 Nov 2026 the daily ranking counted a company on both lists twice: "694 judged,
  15% new" with 54 new prospects); the
  Simplified dash shows "What your checks are teaching the score". Only his clicks — nothing from the CRM.
- **Hard to broker** (Zac, 13 Nov 2026: "a separate section where we go after sectors brokers can't — mining,
  recyclables etc — no firearms, no gambling"): niches carrying `broker_shy` (the reason payment firms — non-bank FX
  brokers — often decline or restrict them) in `fx_niches.json`: scrap metal, bullion, jewellery, watches, art &
  antiques, vapes, shipping, bloodstock, ferro-alloys, and new ones (`shy-*`) — mining / quarrying / ores, metal & ore
  wholesalers, waste & recycling exporters, fuel & oil traders, used-car exporters (customs exports only, `goods_only`), phone &
  electronics wholesalers (MTIC), tobacco, diamonds & gemstones, grain / sugar / oilseed traders. The finder searches
  them like any niche; every tracked lead is tagged in the daily "Niche hits" run (`niches.broker_shy`: customs goods
  first, else the sector; `enrich.json` `shy` → `rankLeads` `shy_of` → `leads/ranked`; `needs_sic` on phones,
  vehicles, waste and fuel: their goods are too common — an agency importing laptops or a haulier importing lorries —
  so the company's own sector code must match too). Never: weapons and firearms,
  military vehicles, gambling, security dealing (SIC `SHY_NEVER_SIC`), or a name saying firearms / betting / casino /
  crypto / cannabis / adult… (`SHY_NEVER_NAME`). **Hard to broker tab**: those leads by sector, highest lead score
  first, with why brokers shy away, Excel export and a Cognism company list; it reminds Zac to check the bank's own
  sector appetite before calling. No lead-score change.
- **Lead checklist + reasons not to progress** (the team's onboarding steer, Nov 2026: quality before volume, protect
  the reputation with Sales, "look at every reason this would not be an opportunity"; `leadChecklist` /
  `reasonsNotToProgress` / `checklistLine` in `format.js`, shown on Call today cards and the company page, columns
  `lead_checklist` and `reasons_not_to_progress` in the exports): ownership, turnover £20m–£300m, international
  activity, business change / trigger, likely FX need, reason to contact — ✓ / ✗ / ? / ! from the records — and "CRM
  checked", Zac's own tick (store key `checks`, POST `{company_number, crm_checked}`; a date only — nothing from the
  bank's CRM is kept here). Reasons not to progress: qualified Out, outside the band, no FX in the filings (serious:
  held off Call today); no turnover filed / sized by its group, owned abroad, already banks with Investec, a named FX
  provider, a figure sent to check, accounts filed 400+ days ago, other group companies on the list (shown).

## UK arms nobody calls (12 Dec 2026)

**Why.** The best lead yet was a foreign trading group's UK sales arm. It turned into a meeting, and they're keen to proceed. Zac: "a good amount of FX, sent off to their parent company, and they don't have a finance director in the UK — a finance controller — meant nobody else would approach this lead … they all thought the decisions would be too complicated". Our own ranking had it at about 2,300th of 10,300.

**What was burying it:**
- −10 for a "UK" name;
- −10 for being owned abroad;
- the nightly finder's −15 "foreign parent: FX may be run by group treasury", which put its untapped score at 0.

**What Zac's marks say** about the companies owned abroad (49 good, 53 "owned abroad", 212 already open):
- A "UK" name is on 49% of the good ones and 29% of the already-open ones. It points to an arm nobody calls.
- An FX loss in its own accounts: 67% of good, 44% of open.
- Its own hedging (16% v 30%) and a UK bank (51% v 62%) show where the decision is made, but they also mean a bank is often already there.
- Our old "run from abroad" verdict didn't separate the good ones from the "owned abroad" marks (16% v 17%).

**`ukArmFit` (src/accounts/control.js)** scores how closely a lead fits, with points and a reason for each. The weights are in the code comment:
- buys from the parent's country, in the parent's currency;
- sells or distributes the group's goods;
- an FX loss or FX line in its own accounts;
- hedges for itself;
- turnover £15m–£80m;
- a "UK" name;
- a mixed board of a parent's director and a UK one;
- no FD named;
- its own UK bank.

It rules a company out for:
- group treasury, FX run by the group, or a cash pool;
- a foreign group bank holding its charges;
- turnover over £150m;
- PE ownership.

Scoring 50+ is "fit". Of the companies scoring 50+ that Zac had already marked, 21% were good, against 11% across all his marks.

**How a fit counts:**
- **Lead score:** +15 (`LEAD_POINTS.ukArm`), and no "UK"-name or owned-abroad penalty.
- **Card:** says "Ask for the Financial Controller", and its search link looks for one.
- **Today:** the first block, "UK arms nobody calls" (40 places), ordered by fit, not by lead score.
- **Weights changed in `financeSeat`:** parent support −20 → −10 and owed to the parent −10 → −5. The best lead's own accounts say its liquidity comes through an agreement with the parent, yet it hedges for itself.

**Meetings teach the lookalikes.** A contacted company marked "Meeting booked" (the existing outcome, now also a button on Good leads cards) teaches the lookalikes first. A lead like one of these scores `likeMeeting` +14, against +8 for a lead like a good lead.

**Spot check of the 19 best matches' filed accounts (OCR where scanned):**
- Most say in their own words that *the company* uses forward contracts.
- Three were misleading: two take part in the group's cash pool, and one is invoiced in sterling at a rate the group sets.
- The finder hadn't read those scanned accounts. The clue reader (sourcer/control.py) now also catches "invoiced in sterling" and an exchange rate set by the group, plus a company naming itself ("<Name> UK mitigates currency risk …").
- Next: re-read the accounts of every UK-arm candidate with OCR, so these exclusions apply to all of them.

Same day: the UK-arms block also takes an arm whose accounts showed no FX on our reading, when the customs records show it buying from its parent in the parent's currency. Its scanned accounts may not have been read, but the FX is in the trade itself. The hold-off for under £20m turnover stays: none of the 20 such companies Zac judged on 30 Nov was a new prospect.

## The parent check (13 Dec 2026)

Zac: "we need a parent checker developed a lot more". Knowing who owns a UK arm wasn't enough. What matters is what kind of group it belongs to: a family's mid-size manufacturer lets its UK arm run its own money far more often than a listed multinational does. `parentCheck` (src/accounts/control.js) reads two sources, with a reason and source for each sign:

**The Global LEI register** (sourcer/gleif.py, nightly; open data):
- **How many companies the top parent consolidates, and in how many countries.** 200+ is a big group, −10; up to 30 is a small one, +5.
- **Who owns the top.** A parent with no parent of its own must say why:
  - "natural persons" means a family's or a person's group, +10;
  - "no known person" means no one controls it, often a widely held, listed group, −10.
- **LEIs:** a parent holding no LEI scores +5 (the group trades no derivatives in the parent's name), and the arm holding its own LEI +5.
- **Finding the parent:** most UK arms hold no LEI (of 281 candidates, 103 have one and 38 name a parent there). So the owner abroad from the ownership register (psc_deals `groups.json`) is also found by its name and country.

**The accounts** (the finder, and tools/arm_clues.py on the whole of a UK arm's accounts):
- A new `listed_parent` clue for the parent's shares "listed on the … stock exchange": −10 in the parent check, −5 in the finance-seat lean.

**How it's used:**
- The points go into `ukArmFit`.
- The company page's ownership panel shows "Parent check: Family / person-owned group, 12 companies in 5 countries" with every sign.
- A UK-arms card names the kind of group.
- Nothing is claimed when nothing is known.

The register's new fields (`group_size`, `group_countries`, `top_owner`, `by_name`) reach the page through `scripts/rank-leads.mjs`. To check after the first nightly run: whether the family/widely-held split separates Zac's good leads from his "owned abroad" marks.

### Parent checks on Sources (13 December 2026)

To measure whether group type separates outcomes before changing weights, Sources uses the loaded Accounts
and filings rows once per company number. UK names and foreign ownership qualify even after rejection.
Coverage requires a parent name and a scanner category, including generic groups. The good share divides
good marks by good plus owned-abroad marks. Meetings overlap these outcomes. Bulk marks are excluded.
This measures sales fit. Only manual checks of both name and type measure accuracy.

The monthly review orders named candidates by a hash of month and company number, taking one per top LEI
(or uppercase name if missing), up to 50. It can change as data loads. Session decisions stay in the view.
The UK footprint counts loaded companies sharing an LEI after the next ranking refresh.

### Parent check fixes (13 Dec 2026, after rating the parent-check commit)

1. **Name matches in one group aren't ambiguous** (sourcer/gleif.py). A family's operating company and its holding company ("Acme S.p.A." and "Acme Holding S.p.A.") both match the owner's name once "Holding" is dropped. Until now that counted as ambiguous, and the parent went unfound: the very groups the UK-arms block looks for. Now several matches count as ambiguous only when they lead to different top parents. When they share one, the top parent is the answer.
2. **Zac's hand checks are saved** (store key `parent_checks`, POST `{parent_check: {company, month, answer, parent, label}}`, `?view=parent_checks`). Each month's sample of 50 keeps his answers (both correct, wrong parent, wrong type). The panel shows the month's figure and the figure across every month, so accuracy builds up. Each answer is his own click on the scanner's public-register answer.
3. **The panel matches the page:** styled table and lists, folded, below the alerts and counts on Sources. The summary now says what it counts: every company owned abroad or "UK"-named, not only the UK-arm candidates.

## The owned-abroad second check: marked down automatically (30 Dec 2026)

Zac: "for the companies which are owned abroad … if we do a second check into the accounts and if they don't have a director in the UK or decision-maker finance in the UK or UK bank we can just mark it down instead of me manually doing it."

`control.js` `abroadCheck(r)`, for a company with a parent abroad (`foreignOwner`), uses his three checks:
- **A director in the UK.** Any current director whose country of residence is the UK (`board_line`, from the register).
- **Finance decided in the UK.** `financeSeat` leans UK, or shows any one UK sign besides the board: its own facility, its own hedging, money run here, UK management or treasury in its accounts. Where in doubt, it keeps the company.
- **A UK bank.** A UK bank in its own name, or UK bankers named in its accounts (`runFromUk`).

Results:
- **abroad (marked down):** none of the three, after each has been read. That means the directors' residence on the register *and* the whole of its latest accounts (`tools/arm_clues.py`). The finder reads only some pages, so a bankers line it missed would otherwise mark down a UK-run company. Also marked down at once if its accounts say the group runs its treasury, FX or a cash pool.
- **uk:** at least one of the three. Kept.
- **unknown:** not read enough yet. The nightly ranking (`rank-leads.mjs`) queues its accounts for the whole read, behind the UK-arm candidates. That read now takes 150 a night (from 80) for 40 minutes, and each is kept 180 days.

A marked-down company gets a serious reason of its own kind (`runabroad`, "Marked down, run from abroad: …"), which the owned-abroad blocks don't set aside. So it leaves Today, New FD & PE and the lists. It stays on the Foreign-owned tab under "Marked down: checked, run from abroad", with a chip on its card, and its company page says which checks failed. The page learns which companies have had the whole read from the signals view's new `arm_read`. The nightly ranking log counts them: "Owned-abroad second check (unmarked leads): N owned abroad — N with a UK sign, N marked down, N not read enough yet".

**Checked against his marks (30 Dec 2026, totals only, the nightly ranking log):**
- Of the 69 owned-abroad leads he marked good, the rule marks down **none** (1 not read enough). Of 234 already open, 1. Of the 71 he marked "Owned abroad", also none.
- On the unmarked leads it marks down 120 of 610. 372 have a UK sign and 118 wait for the whole read.
- The signs barely separate his calls:

  | Sign | His good leads | His "Owned abroad" marks |
  |---|---|---|
  | A UK director | 61/68 | 62/71 |
  | Half the board in the UK | 52/68 | 56/71 |
  | A UK bank | 33/69 | 27/71 |
  | A UK finance sign | 33/69 | 31/71 |
  | Group runs its money | 0 | 0 |

So the rule is safe: it removes the clear cases and none of his good leads. It is not a copy of his "Owned abroad" judgement, which rests on something the register and the accounts don't carry. Next: ask him what he sees when he marks one "Owned abroad", and measure that.

**Sharpened the same day.** Zac, asked what he sees when he marks one "Owned abroad": "if they have barely any people working in the UK, no UK bank and no obvious FD that lives in the UK".
- The finder now puts on each row the staff its accounts report (`employees`, already read, never shown before) and where its named finance person lives (`finance_contact_based`, the register's country of residence when they are an officer).
- `abroadCheck` uses his three: barely any staff (`STAFF_FEW`, 10 to start), no UK bank, no finance person living in the UK (and nothing saying finance is decided here). With the staff known, a UK director no longer keeps a company: 87% of his "Owned abroad" marks had one. More than 10 staff is a UK operation and keeps it.
- With the staff unknown, a UK director still keeps it, as before.
- The rows carry the staff from the next finder run (31 Dec 2026). The nightly log then measures the threshold on his marks: "10 staff or fewer", "25 or fewer", "its finance person living in the UK", "marked down now" for his good leads and for his "Owned abroad" marks. Set `STAFF_FEW` from that.

**The staff threshold measured on his marks (30 Dec 2026, the first night with staff numbers on the rows).**

The finder put `employees` on 222 of the 481 unmarked owned-abroad leads. Among the leads he has marked:

| | His good leads | His "Owned abroad" marks |
|---|---|---|
| Staff known | 32 | 23 |
| 10 staff or fewer | 4 | 0 |
| 25 staff or fewer | 9 | 0 |

So staff numbers don't separate his calls the way "barely any people working in the UK" suggests: none of his "Owned abroad" marks are that small. Raising `STAFF_FEW` to 25 would catch none of them and put 9 of his good leads at risk. It stays at 10.

The rule still marks down none of his 72 good owned-abroad leads. On the unmarked leads it marks down 138 of 481, keeps 333, and has 10 left to read (116 the night before).

`finance_contact_based` is filled on only 1 lead: the named finance person is rarely a Companies House officer, so the register's residence is seldom there. His third test, "no obvious FD that lives in the UK", rests on the finance signs in the accounts until a better source of where the FD lives exists.
