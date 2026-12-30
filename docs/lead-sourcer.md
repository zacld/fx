# The lead sourcer: what it finds and how it reads the records

The nightly finder (`lead-sourcer/main.py`, `sourcer/*.py`, workflow `fx-company-finder.yml`), the FX filings scan and the sources that feed them. Moved out of CLAUDE.md on 28 Nov 2026; the rules that bind it are in CLAUDE.md. Dated notes say when and why something changed — keep adding them that way.


**Steer (10 Nov 2026): discovery, not finances.** Zac: "forget currency pairs etc — we don't need to focus on getting
their finances any more at all; we have a good level and I will see the rest on my other tools" (Zint, Cognism). Keep
what's built working, but build nothing more for reading companies' accounts, currency pairs, wallet sizes or charts.
New work goes into **finding the right companies and the moment to call them**: new sources of FX-heavy companies
(uncontacted niches), triggers (new FD, refinancing, expansion abroad, hiring), and getting those to Zac fast.

**Three technical-kit niches from a review of his marks** (9 Dec 2026). Zac: "been doing some lead sourcing — let's review
the recent results so we can pull up some more niches".
- What the marks showed (616 marked since 25 Nov; good 84, already open 335, out 115, skipped 82):
  - Over half of what he judges is already open at the bank.
  - Consumer-goods importers are 80%+ already open: olive oil and deli, fasteners, cosmetics, wine, spirits.
  - Technical B2B kit converts best and is less worked: medical and dental devices (50% good), marine robotics and
    subsea (40%), premium fabrics (33%), precision engineering (33%), mobile and electronic component distributors
    (25%).
- So three goods niches, chosen from the weekly measurement's uncovered customs headings ("a mix", he said, of the four
  offered):
  - `goods-machine-tool-parts`: 8466, plus 8207 tooling. Heading 8466 measured 15% FX proof, score 11.7. EUR, CHF,
    JPY, USD.
  - `goods-industrial-valves`: 8481. 42 strong of 415 sized, score 8.9. EUR, USD.
  - `goods-cctv-broadcast-cameras`: 8525. Score 8.7. USD, EUR, JPY.
- Then, from his marks since the evening before, a fourth niche, `goods-sensors-measuring-instruments`.
  - His three good leads were all sensor and instrument makers, found by the subsea search: a marine navigation maker,
    an inertial sensor maker and an environmental-measurement maker.
  - Codes: 9026 (flow / level / pressure, score 7.5), 9030 and 9031 (test and measuring), and 90158020 (meteorological /
    geophysical, the code dropped from the subsea niche because it also caught wind farms; here it's wanted).
- The same codes were queued as Niche searches for the day.

**Rugby clubs, split from football by name** (8 Dec 2026). Zac: "I'm tempted to target a specific niche, rugby clubs";
after a warning that their FX is thinner than football's (signings in sterling, no euro transfer fees, several clubs in
administration 2022–23), "let's do it".
- `rugby-clubs` shares football's SIC 93120, so niches can now carry `name_words`. A niche with them fits only a company
  whose name holds one as a whole word (`niches.named`). Here they are rugby, RFC, RUFC and RLFC.
- When it fits, it beats the plain niche on the same code (`sector_niche` / `company_niche` take the name). The finder,
  the deals' FX signs and the lists' niches pass it.
- The weekly measurement (`measure_all`) gives a rugby-named club to rugby, not to football, so each niche gets its own
  hit rate.
- Clubs whose company names don't say rugby stay under Football clubs. Some top clubs are registered as "… Football
  Club" or under a nickname.
- Pairs: EUR, USD. Size £10m–£100m.

**A new niche: football clubs** (8 Dec 2026). Zac: "I want to add a new niche football clubs". `football-clubs` in
`config/fx_niches.json` (and the call-list-generator copy) is a sector niche: SIC 93120 (activities of sport clubs), which
no other niche used.
- The nightly finder takes every active company under 93120 filing full, medium or group accounts. That keeps out the
  small clubs, and the guarantee- and charity-run ones (most golf, cricket and amateur clubs).
- What is left is mostly professional football, with some rugby and other professional clubs among it.
- The FX: transfer fees with European clubs in euros, paid in instalments over two to four years; overseas (often
  American) owners funding in dollars; tours; European prize money.
- Pairs: EUR, USD. Size £20m–£300m (Championship to League One wage bills sit there).
- The weekly measurement scores it once it has 15 sized companies.
- Football clubs trade no goods, so there is no customs Niche search for it, and Today's niche stays on subsea.

**A new niche: marine robotics & subsea technology** (8 Dec 2026). Zac: "I want to add a new niche to search for today,
Marine Robotics and Subsea Technology". `goods-marine-robotics-subsea` in `config/fx_niches.json` (and the
call-list-generator copy) is a goods niche, both flows. Its customs codes:
- 901480/901490: marine navigation, sonar and echo-sounding kit, and its parts;
- 90158040: hydrographic and topographic survey instruments. It was 901580 until the first search the same day: that
  subheading's meteorological / geophysical (90158020) and "other" (90158080) codes brought in plant hire (GPS machine
  control) and wind-farm companies;
- 890520/890590: floating or submersible platforms and structures;
- 890690: other vessels, where underwater vehicles fall;
- 900630: underwater cameras.

Its SIC code is 30110 (ships and floating structures) only. The other subsea sector codes stay out:
- 09100 already belongs to oil & gas services;
- 26511 and 72190 are mostly not subsea, and a code would label every company carrying it.

The codes are 6-digit subheadings, not 4-digit headings, so aircraft instruments, land surveying and warships stay out.
Pairs: USD, EUR, NOK (Norway's subsea market). For today, the same codes went in as a Niche search on the page. The hourly
Niche search lists the traders. The nightly finder picks the niche up from tonight. The weekly measurement scores it once
it has 15 sized companies; until then it sits mid-order as unmeasured.

**More of the best niche: the LEI finds actually read, sister companies first** (30 Nov 2026, night). Zac chose more
leads like his best ones — owned abroad, run from the UK — after that niche ran dry in a day (7 of 139 full matches left
unmarked). Two findings and two fixes:
- *The finder read only 100 new companies a night.* Of the 5,656 it checked on 30 Nov, 4,900 came from the cache, and the
  run finished in 15 of its 180 minutes — the LEI finds sat behind companies already read. Now (`main.py new_first`,
  `register_cache.known`) up to `FINDER_NEW_FIRST` (400) LEI finds never read before go to the front of the priority
  queue each night (about 45 minutes of reading), in the finds' own order; the rest keep their place.
- *Sister companies.* `apps/web/scripts/seed-groups.mjs` (`format.js seedGroups`) lists the companies he marked good
  and the ones passing the strict run-from-UK test unless he marked them not for us (an open lead counts — the group is
  still the right kind), with their owners abroad; `tools/gleif_owners.py --seeds` puts the untracked UK companies of
  the same groups first in the LEI finds — matched by the parent's LEI, or by the owner's name (`gleif.group_key`: the
  name without "Holdings", "Group", "K.K." …; under 4 letters matches nothing) — at score 60, found via "LEI register:
  sister company of a lead you rate — UK arm of X (country)". The logs print counts only.

**UK arms of foreign groups from the LEI register** (29 Nov 2026, a new source: Zac — "the key is that they are owned
by a company abroad but the decisions are made in the UK"). A company needs an LEI to trade FX forwards or other
derivatives, so `tools/gleif_owners.py --finds` (in the ranking run, one read of GLEIF's free daily files) also lists
the Companies House companies not tracked yet with an active LEI whose ultimate, else direct, parent is registered
abroad — current LEIs first, up to `gleif.FINDS_MAX` (3,000) — as the finder's discoveries (store key `lei_finds`,
`LEI_FINDS_FILE`; a current LEI at the strong-find score 50, a lapsed one 45). Found via "LEI register: UK arm of X
(country)"; the page's source "LEI register (owned abroad)". Also new: `control.py` clues for a UK company running
its own money (`own_fx_policy`, `uk_bankers`, `uk_management`), a natural hedge stated with its limits read as
"Partly naturally hedged" (`incumbent.py`), and the new-owner trigger widened to 24 months (`triggers.py`);
`FACTS_VERSION` 2026-11-29b. Scoring: `docs/scoring.md`.

**Regional role and money run here** (29 Nov 2026, from the strategic review: "which UK entities really run the money";
`sourcer/hub.py`, `FACTS_VERSION` 2026-11-29a so cached filings are read again under the usual cap): the accounts'
own words that a UK company is a region's headquarters, a spare-parts / service / distribution hub for other countries,
a shared-services centre or responsible for sales across Europe / EMEA (`hub`), or that it runs treasury, cash pooling
or intercompany settlements for the group (`treasury`). Sentences about someone else's role are left out — the
parent's headquarters abroad, treasury run by the parent, accounting-policy wording. Columns `regional_role`,
`regional_role_kind`, `regional_role_evidence` (the quoted sentence and its source), `regional_role_url`; read by the
finder and the FX filings scan alike. Job adverts (`sourcer/jobs.py` `TREASURY_DUTIES`): a role given treasury duties —
executing FX, currency hedging, foreign-currency bank accounts, group cash management, intercompany settlements —
scores 10 a duty (up to 20) and becomes a `hiring_treasury` alert (`tools/ch_alerts.py`); overseas payroll isn't one
(payroll-abroad wording alone is mostly bureaux). Scoring: `docs/scoring.md`.

A separate, rule-based Python tool for the standing account list (not
event-driven). It is still bound by Priorities 1 and 12: no AI calls, no
LinkedIn/social scraping, no phone lookups, no outreach.

- **Company websites:** only the company's own site, only when the register
  and accounts name no finance director (a controller or manager there may
  report to one the team page names); the site must show the company's
  registration number or registered name; at most 4 pages (home + team /
  leadership / about / contact — when the homepage links no team page, the
  sitemap robots.txt names, or /sitemap.xml, is read to find one: XML only,
  at most two files); robots.txt respected; keeps names with
  finance titles and generic company emails only. Addresses tried first:
  those printed in the accounts, then a site in the company's earlier
  (cached) search results whose host name holds the company's name
  (`profiles.own_sites_in_cache`; never a directory, registry, social or
  stockist site, no search made); a cached "no website" is looked up again
  when such an address is new.
- **Companies House no longer publishes occupations (Nov 2026):** the
  officers and appointments API calls stopped returning `occupation` (they
  now carry identity-verification fields instead), so every director reads
  "Director" — checked on the Accounts list's 3,507 directors and with
  `tools/turnover_sample.py` (SAMPLE_OFFICERS). The register-occupation
  source and the former-FD trigger below find nothing until it returns; the
  code is kept and works again if it does. Finance contacts come from the
  other sources.
- **Former finance directors:** from the same Companies House officers call
  (no extra calls), directors who resigned with a finance occupation
  (`former_finance_director`); one who left within `FORMER_FD_TRIGGER_DAYS`
  (365) is a trigger, and any stops `no_fd_likely`.
- **Finance contact order:** CH occupation (as filed: "Chief Finance
  Officer", "Director Of Finance", "Director (Finance)", "Finance &
  Operations Director", "Group Financial Controller" — `sourcer/roles.py`) → finance title in the accounts
  → company website → gov.uk registry filing with a finance title (gender
  pay gap "responsible person", modern slavery statement approver; ≤3
  years) → finance appointment in the news (Google News RSS, headline must
  name the company, ≤4 years) → qualified accountant (ACA/FCA/ACCA/…, or a
  director filed only as "Accountant": Likely) on
  the board. A company secretary or the director who signed the accounts is
  never a finance contact on that alone (even both together): they're research
  clues (`finance_contact_clues`), and the page says "Ask for the Finance
  Director" (the MD when `no_fd_likely`).
  `finance_contact_source` records which, `finance_contact_evidence` lists
  every source naming that person, and `finance_contact_confidence` grades
  it Verified (finance title + 2 independent sources, one current) /
  Confirmed / Likely. A registry giving the pick a non-finance title, a
  professional secretary (10+ unrelated appointments) or a search showing
  them in a former / non-finance role makes it a Guess, and a Guess is moved
  to the clues with why (`people.weak_contact_to_clue`): no one is presented
  as the finance contact on weak evidence.
  **Switched off 14 Nov 2026** (Zac: "we don't need to build lead enrichment, we have Cognism"): the nightly finder
  runs `--no-contacts` — no website team pages, news, registry or officer-appointment lookups and no confirmation
  searches; only what the register and accounts already name. The code below is kept, not run.
  Then the confirmation step (`tools/confirm_contacts.py`, formerly run in the
  finder workflow): a web search per checked company through search APIs
  used within their free/paid allowances in turn — Search1API, Tavily, Exa,
  Serper (secrets `*_API_KEY`, monthly caps `*_MONTHLY`, ≤
  `SEARCH_MAX_PER_RUN` searches a run — companies whose filed turnover passes
  the size test (≥ £20m, `SEARCH_MIN_TURNOVER`) first: size established, then
  the contact confirmed — and within that neediest first (nobody →
  Likely → a Confirmed controller or manager); a finance director already
  Confirmed by a finance title isn't searched — 150 on weekday mornings while Serper's
  2,500 sign-up searches last — results cached 60 days (`SEARCH_CACHE_DAYS`), so steady-state re-checks fit Tavily's free 1,000 a month; accounts qualified Out
  are not searched) — reads result titles and snippets only — LinkedIn profile
  titles, company board pages, news, org charts — to confirm or replace the
  pick (when no finance director turns up, one more search under the
  company's trading name, from "trading as" in its accounts or the results) (2+ separate sites naming them = Verified; a pick shown as MD etc. is
  replaced; once every company has had its own searches, the budget left
  buys one more wording — financial controller / finance manager / chief
  accountant / head of accounts — for each company where nobody in finance
  turned up; a current FD named by the search also replaces a controller /
  manager pick, whatever its grade; for a subsidiary with no FD found, one
  more search under its parent's name for the group FD). The picker takes the
  most senior finance title any source gives (a board "Finance Manager" no
  longer stops it finding the website's FD). `no_fd_likely`: no FD-level
  person anywhere after the search, under £50m, no parent — the MD is shown
  as decision-maker. linkedin.com is never fetched; no emails or phones are kept; no
  browser automation or bot-detection workarounds. Generated Google/LinkedIn
  search links remain for checking by hand.
- **Target:** UK companies with proven foreign-currency flows, sized for a
  bank FX desk. Core band £20m–£300m turnover (the desk's
  sweet spot, Nov 2026); Above (£300m+) and Below are separate sections. Overseas-owned
  companies are in scope — pitch the UK team (see Owned from abroad). **Sized by FX, not turnover** (Zac, 25 Nov 2026:
  "it doesn't have to be 25 mill turnover, it's 5 mil FX … we can go after companies who have less than 25m turnover"):
  the finder keeps a company under its £20m floor when its estimated FX a year (`currency.wallet`'s high end — customs
  imports / exports × cost of sales, a filed split of sales abroad) reaches `FX_SIZE_MIN` (£5m), from `FX_SIZE_FLOOR`
  (£10m) of filed turnover up (`main.fx_sized`, in the cache pre-check and the main check; "Below" section; the run
  prints how many). The page (`fxSizeOf` / `fxBigEnough` / `fxLikelyBig` / `deskSized` in `format.js`): such a company
  isn't held off for its turnover (a note to check its FX is £5m+ instead), gets the band's 10 points when the middle of
  its range is £5m+ ("Likely £5m+ FX a year"), counts for Call today and the checklist's "Turnover £20m–£300m or £5m+
  FX"; Today's list, Research harder and Good leads lines show "FX ~£3.6m–£7.2m a year" (the wallet, else filed sales
  abroad), and the For CRM summary leads its FX line with it. The FX filings scan stays at £20m (lowering it would mean
  re-reading the year).
- **Per company:** likely currencies (customs goods × HMRC trade statistics
  by country; dollar-priced goods — oil, metals, coffee, cocoa, soya, chips,
  aircraft: `currency.DOLLAR_PRICED` — count as USD whatever the country), an FX wallet range (cost of sales/turnover × customs-banded
  shares), main bank and type (accounts "Bankers" line + charges register),
  own-bank flag (Investec by default in the workflow; `--own-bank` /
  `OWN_BANK`), triggers (new owner / private-equity backing, new or paid-off
  charges, facility renewal due, new directors), accounts extras (FX loss vs
  prior year, growth, overseas share, cash, borrowings, auditor), group
  roll-up, FD and lead director.
- **Call hooks + currency exposure** (`sourcer/hooks.py`, thresholds in
  `HOOK_RULES`): the two strongest facts, `fact_1`/`fact_2` (new FD ≤90 days → FX gain/loss
  ≥£50k → new charge ≤12 months → growth ≥20% → overseas parent/subsidiary →
  accounts filed ≤30 days), main currency + direction + evidence +
  confidence (forward contracts in a foreign currency → geography note → currency named in
  accounts → overseas group → HMRC customs mix → niche default; `currency_source` says
  which), and a one-sentence opener built only from the detail
  columns. Every detail names its fetched source; blank beats a guess; no
  extra API calls and no AI. On the Accounts page each fact links to that source on the public
  Companies House site: the accounts document (`accounts_url`; the FX line's page, `fx_gain_loss_url`,
  for PDF/OCR figures) and the charge (`incumbent_bank_url`).
- **Incumbent + qualify** (`sourcer/incumbent.py`, `sourcer/qualify.py`): incumbent
  bank (all-assets debenture holder) and every charge's type from the charges
  register already fetched; facility end dates and "how they do FX today"
  (forwards / options / no hedging / natural hedge / named FX provider, or
  the bank named for their forwards: "a Barclays Forward Exchange Contract") quoted
  from the accounts; bank facts lead the facts and opener (`HOOK_RULES
  ["order"]`), FX gain/loss as the cross-sell; `fx_estimate` labelled as an
  estimate; `qualified` Yes/Check/Out (`QUALIFY_RULES`; a filter, not a score)
  and `warm_route` (own-bank relationship, PE sponsor, `WARM_AUDITORS`).
- **When to call** (year-end planning window, customs season) is shown but
  never scored. Triggers lift ranking a little (10 each, max 20); an FX loss
  of £50k+ in accounts filed in the last 183 days (`recent_fx_loss`,
  `RECENT_FX_LOSS` in `main.py`) lifts it 15.
- **Currency notes** (`sourcer/fx_notes.py`, read from the accounts already
  downloaded — tagged, text, and the pages of scanned filings OCR'd anyway):
  forward contracts with their size (`fx_forwards`: "to purchase US$5.2m
  (2023: US$3.1m)", fair value, a table row in the notes — "Derivative
  forward contracts 43,393" — or the hedging reserve when they hedge currency
  only, no interest rate swaps; dates and rates in a sentence aren't amounts),
  currencies the accounts tie to the business (`currencies_in_accounts`:
  "principal exposures are to the US dollar"), foreign-currency balances
  (`fx_balances`, sentences and currency-profile tables), sensitivity
  (`fx_sensitivity`: "a 10% weakening of sterling ... £450,000"), and turnover
  by region from the note's table (`turnover_regions`, also for tagged filings
  without tagged regions; overseas share when the rows add up to turnover).
  Each keeps its sentence and page (`fx_notes_url`, `turnover_regions_url`);
  amounts stay in the accounts' own currency, never converted. Not: gains or
  losses on the contracts, accounting-policy definitions, freight/commodity
  forwards, the translation policy. **Discovery signals** (Nov 2026, `fx_notes.read`, every format): accounts kept
  in another currency — tagged figures mostly in USD/EUR (`accounts.reporting_currency`) or "functional / presentation
  currency is the US dollar" (`reporting_currency`: UK wages, rent and tax paid in pounds out of foreign income; its
  filed turnover kept as filed, `turnover_foreign`, and sized at a rough rate, `APPROX_GBP_PER` →
  `turnover_foreign_gbp`, a ±10% band in the filings scan, `filings.foreign_band`, and counted by `inCoreBand`);
  subsidiaries incorporated abroad from the subsidiaries note's rows and sentences, never the parent's country
  (`subsidiaries_abroad`); borrowings in another currency (`fx_borrowings`). Points in `FILED_FX_POINTS`: own
  currency 35, subsidiaries abroad 20, FX borrowings 20. `FACTS_VERSION` 2026-11-10a: cached accounts are read again
  gradually (`FINDER_REREAD_MAX`).
  **Filed FX proof** (`filed_fx_score`,
  `filed_fx`; weights in `FILED_FX_POINTS`): what the company's own filings
  prove — forwards with a size 40, FX provider 30, sensitivity 25, FX
  gain/loss £50k+ 25 (smaller 10), how they handle FX 20, regions 20,
  currencies 15, balances 15 — added to the finder's ranking. The run summary
  counts each FX fact and where the main currency came from
  (`main.fx_summary`). Real-accounts check: `tools/fx_notes_sample.py`
  (workflow "FX notes sample"). Scanned filings get their own OCR pass for
  the currency notes (`pdf.notes_pages_order`: 62–97% through, then the
  strategic report 12–40%; ≤ `OCR_NOTES_MAX_PAGES` (8) a filing, stopping
  at a forward contract's size or a sensitivity; `OCR_NOTES_BUDGET_SECONDS`
  (1500) a run; not for filed turnover under `OCR_NOTES_MIN_TURNOVER`, £20m);
  pages OCR'd for turnover or the FX line are reused, never read twice.
- **Owned from abroad** (`hooks.run_from_abroad`, `ABROAD_RULES`): a company whose
  current corporate owner is registered outside the UK (Jersey / Guernsey / Isle of
  Man count as UK owners' holding companies) and whose own records show no FX or
  banking run locally (its own forward contracts, a named FX provider or policy —
  `fx_today` "Uses …", a bank holding its own all-assets debenture) gets
  `run_from_abroad` ("Owned from Sweden (ACME AB) — pitch the UK team; ask whether FX
  is run in the UK or by the parent") and ranks 10 points lower (the desk's steer, Nov 2026:
  "they don't need to be UK-owned, but we should be pitching the UK team — lots of overseas-owned
  companies have FX in the UK, some deal with it overseas"): in the
  finder's order, in "Hottest" (within its FX-proof group; `ABROAD_POINTS` in
  `format.js`), in the filings list's `rank_score` (`filings.mark_abroad`, every
  scan, from the mini research's owner line) and so in the finder's priority
  queue. Shown on the card ("Owned abroad: pitch the UK team"), never hidden. `qualify` makes such a
  company a Check (not Out) unless its accounts show FX handled locally — then Yes.
  The filings tab can sort "Strongest FX proof first" by `rank_score`. Both the filings and FX losses tabs have a £20m–£300m button (`inCoreBand`: filed or group turnover in the core band).
- **Group accounts** (`sourcer/group.py`): for a company whose PSC register
  names a current UK corporate owner (a Companies House number), the parent's
  latest accounts are read like the company's own — one level further up when
  the parent files no turnover (`MAX_HOPS` 2) — cached per parent (lookup
  "group", `FACTS_DAYS`), at most `GROUP_READS_MAX` (200) new parents a run.
  An audit-exempt subsidiary with no turnover or customs record of its own is
  kept when its group's turnover is in the band, its size shown as the
  group's (`turnover_basis` group, the source naming the parent). Every
  subsidiary row shows `group_parent_accounts` and `group_fx` (the group's
  forwards, currencies, how it handles FX, FX gain/loss, regions;
  `group_fx_url`), and half the group's filed-FX proof counts towards its own
  `filed_fx_score`.
- **Recent FX filings** (`sourcer/filings.py`, `tools/fx_filings.py`, workflow
  "FX filings"; the Accounts page's tab of that name, GET `/api/accounts?view=filings`,
  store key `filings`): Companies House's free bulk accounts files (every set
  of accounts filed online: a zip each morning, monthly archives of the past)
  scanned for companies of `FILINGS_MIN_TURNOVER` (£20m)+ whose filing shows FX (the year was read
  again at £20m from 7 Nov 2026 — `rescan` in `tools/fx_filings_backfill.txt`: day files after the newest archive,
  then each archive newest first, chained; a company read again keeps its research, `fx_filings.LOOKED_UP`; each
  round tracks its files under its own field, `fx_filings.RESCAN_FIELD` — round 2, 8 Nov: group checks and 24 months
  of HMRC records; round 3, 10 Nov: the discovery signals below).
  A cheap screen on each filing's raw text (tagged turnover over the floor, or
  — none tagged — full-accounts-sized and mentioning foreign exchange), then
  the survivors read like the finder's accounts (`accounts.extract_facts`) and
  kept when their filed FX proof scores. Daily Tue–Sat (the day files not yet
  done); a monthly archive by hand (`next` = newest not done: the year's
  backfill). The newest filing per company, filed within 400 days. A filing from a monthly archive knows only its
  month: shown as "Sept 2026" (`filedLabel` / `filedOnIn` in `format.js`, 25 Nov 2026 — it read "1 Sept 2026"), counted
  as the 1st for recency. Paper
  filings aren't in the files (the main list's OCR covers them). No API calls.
  Filleted accounts (no profit and loss account: legal for "small" companies,
  two of turnover ≤ £15m / balance sheet ≤ £7.5m / ≤ 50 staff, so some £25m
  companies file no turnover) get a size estimate from trade debtors (×4–8)
  and staff (£100k–£300k a head; `filings.SIZE_RULES`), shown as "Size likely
  £16m–£26m — estimate" with its basis, never as turnover; kept when the low
  end is £10m+ and the high end reaches the floor. One too small on its own figures (or with nothing to size it)
  whose filing shows FX waits for a group check (`group_check` "pending", `filings.group_check`, run with the mini
  research: its nearest UK parent's latest accounts, `group.parent_accounts`): the group in the band → listed, sized
  as the group (`turnover_basis` group, `group_parent`, "Files no turnover — sized by its group"); no UK parent or a
  group under the floor → dropped; parent reads used up → tried next run. A big filing with no FX in it
  is kept only when HMRC's importer/exporter lists (24 months from 8 Nov 2026, `filings.CUSTOMS_MONTHS` — the main
  finder keeps 12, its wallet bands count months out of 12; matched on the
  registered name) show trade abroad (`hmrc_trade`, +20 to the score). Cards
  without filed turnover carry a "Search turnover" Google link to check by hand.
  Group companies filing the same figures are one row ("Also filed by"), and
  group filings carry a Group badge. A filing with no turnover that says it's
  prepared under the small companies regime (`filings.accounts_regime`: small
  / medium) is left out — small means turnover under £15m; medium (up to £54m)
  stays, labelled. The company name opens its Companies House page by number
  (a name search can land on a dissolved namesake). Backfill months are started
  by pushing a change to `tools/fx_filings_backfill.txt` (the coding agent can't run the
  workflow by hand): the push run starts it as a by-hand run and stops; "next 11" chains:
  each month saved starts the next (`workflow_dispatch`, `chain` input) until none is
  left. Any other push of the scanner is a test (20 companies, printed, never saved) in
  its own concurrency group, so it never cancels a daily or backfill scan; scans queue. A year runs to
  ~15,000 companies, past a store item's 25MB, so the rows are kept one month
  per item (`filings/2026-09`, by month filed) under the `filings` index
  (`apps/web/scripts/filings-store.mjs`); the tab picks a month
  (`?view=filings&month=2026-09`).
  Sanity rules (Nov 2026, from the first year's cross-check — `tools/filings_crosscheck.py`, workflow "FX
  filings cross-check", read-only: figures to doubt, group repeats, each company against the main list's own
  reading, a few doubtful figures re-read from Companies House): an FX gain/loss under £1,000 at a £10m+ company
  (`accounts.FX_MIN_PLAUSIBLE`: a £'000 figure read or tagged as pounds — 276 of the year's rows) and a turnover
  over £5bn read from text or without 1,000 staff (`MAX_PLAUSIBLE_TURNOVER`) go to a check, never a fact; an FX
  line read from the text of accounts whose tagged figures are in £'000 takes that scale when no heading is near
  it; a forward-contract row with more columns than this year and last, a gains/losses row, or a gain/loss on the
  contracts isn't a size. `filings.tidy` applies these to the rows already listed on every scan, and
  `tools/to_accounts_json.py` (`sanity`) applies them to the main Accounts list as the last step before upload
  (whatever reader or cached reading produced a row; a growth fact over 500%, a sensitivity over half of turnover
  and regions adding to more than turnover (+5%: two tables mixed) go too). Headcounts are read as
  shown, never scaled (filers tag them with scale -2 or 3); one over £20m of turnover a head is a holding
  company's own. `tools/reader_audit.py` (in the cross-check workflow) re-reads ~400 real filings with the
  current readers and holds them to hard rules — the bar for a reader change is a clean run.
  Each row also keeps: "Moved up from small accounts" (`filings.moved_up`, from
  the company's Companies House filing history — one call per listed company,
  once, `--history-max` a run), bank borrowing (`bank_debt`: the tagged figure,
  else the facilities named), and up to `FX_MENTIONS_MAX` (4) sentences
  mentioning foreign / dollar / euro / currency / hedging / overseas / export /
  import (`fx_mentions`, the business's own words before policy boilerplate,
  with the total count) — shown on the card. Mini research (`filings.research`,
  three Companies House calls per listed company, once, `--research-max` a
  run): directors, the incumbent bank (all-assets debenture holder, linked to
  the charge) and other lenders, the owner (UK / overseas parent, PE-backed —
  `owner_line`) and the main list's triggers (`triggers.find`), plus a "Google
  the FD" link; the finance-contact hunt stays in the main finder. The two
  engines join there: the finder workflow fetches this list and its strongest
  finds (filed FX proof 50+, or moved up from small accounts —
  `main.priority_from_filings`, `--priority-file`) are candidates whatever their
  SIC code — and any with an FX loss of `FX_LOSS_PRIORITY` (£100k)+, 20 points higher — and are checked first, up to `FILINGS_PRIORITY_SHARE` (70%) of the
  run's slots, strongest first (niche "FX in their filed accounts" when no niche
  or customs record brings them in) — full research and contact hunt, then the
  main Accounts list.
- **Evidence comes from raw records, in this order:**
  1. HMRC monthly importer/exporter lists, matched to Companies House.
  2. Filed accounts: tagged iXBRL figures (turnover, cost of sales, FX
     gain/loss, currency or region breakdowns, hedging, bankers, and the
     currency notes above), else the
     PDF's text (pdftotext, or Tesseract OCR of the first pages for scanned
     filings, more pages for turnover and the FX line — system tools
     installed in the workflow, not Python packages).
     The FX gain/loss: a tag counts only when its row is an exchange/currency
     line in pounds (Wanis tagged "Stocks recognised as expenses"); otherwise
     the "Exchange differences / losses/(gains)" line in the notes text
     (`sourcer/fx_text.py`; scanned filings: OCR of the pages 60–90% through,
     `OCR_FX_BUDGET_SECONDS` a run). Over 20% of turnover, no gain/loss
     direction, or not in pounds → `fx_gain_loss_check`, never a fact.
     Real cases: `tests/test_fx_cases.py` (`tools/fx_case_study.py`).
     Turnover and cost of sales (`sourcer/turnover_text.py`): a tagged total
     (a consolidated — `GroupCompanyDataDimension` — figure is the group's,
     before the parent's own), else the profit and loss account's row (the
     table row in a tagged filing; scanned filings: OCR of the pages 15–55%
     through, `OCR_PL_BUDGET_SECONDS` a run), saying group or company, this
     year v last (column years), £ / £'000 / £m (the table heading), the page
     (`turnover_source`, `turnover_basis`, `turnover_url`). Turnover must equal
     cost of sales + gross profit: a misread or missing turnover cell is worked
     out from them, and says so. A strategic report sentence ("turnover for the
     year was £95.3m") only when no statement can be read. Never an estimate:
     $/€ accounts, a statement starting at gross profit (abridged) or no profit
     and loss account → `turnover_check` ("turnover not disclosed: …").
     Real cases: `tests/test_turnover_cases.py` (`tools/turnover_sample.py`,
     workflow "Turnover sample"). Cached accounts without turnover are read
     again, `FINDER_REREAD_MAX` (300) a run.
  3. Companies House owners, charges and directors.
  4. The FX niches (`lead-sourcer/config/fx_niches.json`) — **sector niches** (SIC codes, self-chosen) and, from 10 Nov
     2026, **goods niches** (`hmrc_codes`: customs headings a company's HMRC importer/exporter records show it trading —
     cut flowers, bloodstock, seafood, nuts, timber, stone, fasteners, bikes, rugs, hair… `flow` import / both; a goods
     niche wins over a sector niche, `sourcer/niches.py` `goods_niche`: 3+ code-months and 10%+ of its declared codes).
     Every niche is **measured weekly** (`tools/niche_hits.py`, workflow "Niche hits", store key `niches/stats`): of its
     full / medium / group-accounts companies, the share with strong FX proof in their filings (hit rate) and, of those,
     the share naming no forwards or FX provider (open); score = hit rate × (0.5 + 0.5 × open share). The finder
     (`NICHE_STATS_FILE`) checks niches in score tiers (3 best … 0; unmeasured 1) and skips niches measured as poor
     (verdict "drop": 40+ companies, under 1% hit rate). The run also lists every customs heading by score, flagging
     ones no goods niche covers yet — where new niches come from. **Catch-all codes name no niche** (11 Nov 2026: a
     toothbrush wholesaler was labelled a musical instrument distributor through 46499): a SIC code 4+ specific niches
     share (`niches.catch_all_codes`: 46390, 46900, 46690, 46460, 46750, 74900, 46499) is left out of sector-niche
     matching and measuring; a company with only such codes is still a candidate, as "Broad wholesale / trade sector"
     (`main.BROAD_SECTOR_NICHE`), after its customs record's trader niche. Which sectors to add is measured, not guessed:
     `tools/sector_hits.py` (workflow "Sector hits", read-only) counts the FX filings scan's strong finds per SIC
     code against each sector's full / medium / group-accounts companies and lists the best-hitting sectors the
     niches don't cover.
     **Emerging niches** (Zac's origination ideas, 21 Nov 2026, his priority: "continuously investigate emerging
     industries … discover pockets of demand before they become saturated"): the weekly measuring run also counts every
     sized active company's sector codes across the whole register (`bulk.scan(sectors=…)`) and turns uncovered customs
     headings and uncovered, non-catch-all sector codes whose companies prove FX as often as a good niche (score
     `EMERGING_MIN_SCORE` 4.0, 5+ strong finds, `EMERGING_MAX` 15 of each) into **trial niches**
     (`niches.emerging_niches`; headings named from uktradeinfo's Commodity table, `hmrc.heading_names`), saved in
     `niches/stats` as `emerging` with their numbers under `niches` (kind "emerging goods" / "emerging sector"). The
     finder adds them to its niches (`niches.load_emerging`, NICHE_STATS_FILE) and searches them like any other, in their
     measured tier; re-derived weekly, so one that stops hitting drops out (a lasting one belongs in fx_niches.json). The
     Niches tab marks them and has an "Emerging only" filter; the run prints them. **Emerging leads tab** (Zac, 21 Nov 2026: "sort all of
     these new leads into a column — I'll check them all today"): every full / medium / group-accounts company in an
     emerging niche (`niche_hits --emerging-out` → `emerging_companies`: goods niches by the measured customs rule, sector
     niches by a bulk-file pass for their codes; store key `emerging/companies`, GET `?view=emerging`), strong FX proof
     first, with the Simplified dash's Open lead / Added to mine / Owned abroad buttons (To check and a list per button),
     a niche filter, Strong FX proof only, search and Excel export.
- **Scores:** every score and estimate lists its evidence or basis. Weights
  and wallet bands get recalibrated against real outcomes, so log them.
- **Not public, not scraped:** credit-reference data (Creditsafe etc.) only
  via a licensed API if the bank has one.
- **Contact routes and email drafts:** in scope until Cognism arrives
  (mid-November 2026). Generic company emails only (Priority 12), and
  rule-based drafts (Priority 1: no per-lead AI calls).
- **Modern slavery statement registry as a source** (14 Nov 2026, discovery review): every organisation with £36m+
  turnover publishes a statement; the registry's yearly CSV (`registries.MSS_URL`, ~12,000 statements; columns
  checked with `tools/mss_probe.py`, workflow "Modern slavery registry probe", no names printed) gives company number,
  turnover band, sectors, parent and the countries of named supply-chain risks (Risk1-3Location). `sourcer/mss.py`
  keeps private companies in the £36m–£60m / £60m–£100m / £100m–£500m bands whose supply chain runs abroad (60) or
  whose sector is goods trade (50) — not finance / property, charities, public bodies or education only — and the
  finder (`MSS_DISCOVERY=1` in its workflow) checks them with the FX filings scan's finds (`priority_from_filings`),
  niche "Supply chain abroad (modern slavery statement)" when nothing else names one. Size-qualified by law, and it
  reaches companies whose accounts aren't in the online files.
- **Teams abroad** (Zac's origination ideas, 21 Nov 2026, idea 2: "UK software companies paying developers in Poland,
  call centres in South Africa, outsourcing to the Philippines or Eastern Europe"; `overseasOps` / `OFFSHORE_HUBS` in
  `format.js`): subsidiaries the accounts place in an offshore delivery hub (Eastern Europe, India, the Philippines,
  South Africa, Latin America … — from `subsidiaries_abroad`, on both lists), or a job advert naming a team or payroll
  there (`found_via`); +8 Fit (`overseasOps`), a "Teams abroad" chip and filter on the Accounts list. The job-advert
  scan searches for it too (`FX_JOB_QUERIES` international / overseas / global payroll, offshore team; `FX_WORDING`
  offshore / nearshore / payroll abroad / "developers in India"). **Foreign-owned, decided here** (idea 3): the
  Foreign-owned tab's "Wherever finance is decided" filter by `financeSeat`'s lean (Decides in the UK / Unclear / Likely
  run from abroad, with counts) and a chip on each card — foreign-owned companies whose own records show finance run in
  the UK are back in play without leaving their tab.
- **Finding niche companies** (Zac, 21 Nov 2026: "we want to focus on finding niche companies — I have paid services to
  find contacts and exact financials"; `sourcer/discover.py`, no paid calls, no AI). **Niche search** (Accounts page tab;
  POST `{niche_search: "marble, saffron"}` / `{niche_search_again: id}` / `{niche_search_remove: id}` to store key
  `searches`, page-only; GET `?view=search`): the words become customs codes — uktradeinfo's Commodity table, the 8-digit
  descriptions first (what they exclude, "(excl. unmanned …)", not counted), then the 6- / 4-digit headings'; everyday
  words customs puts another way tried as `CUSTOMS_WORDS` (drone → unmanned aircraft); digits are codes — and
  `tools/niche_search.py` (workflow "Niche search", hourly: a quick look at the store, the caches restored only when a
  search waits) lists every company whose HMRC records carry them in 2+ months (`search`: sized first, months, share of
  its declared trade, the codes, on the lists, FX proof), store key `search_results` (written only there). **Lookalikes**
  (daily "Niche hits", `discover.lookalikes`, store key `lookalikes`): Zac's new prospects (`good_leads`: Good lead,
  Research harder, Added to mine — not a list alone, Open lead, Skip, Owned abroad or Not a fit) give their goods at the 6-digit heading, weighted by
  rarity among sized traders (a heading `LOOKALIKE_COMMON_DF`+ carry isn't searched); sized companies covering
  `LOOKALIKE_MIN_SCORE` (0.4) of that with 2+ goods in common (+0.1 same sector) are listed, 15 a lead. Both feed the
  finder (`NICHE_SEARCH_FILE`, `LOOKALIKES_FILE`: sized, not on the lists, 55, niche "Niche search: …" / "Like …" when no
  measured niche names them; `found_via` → the New leads tab's sources "Your niche search" / "Like your good leads").
  **Narrower niches**: `niche_hits.measure_all` also measures every 8-digit customs code (both flows, 5%+ of a company's
  declared code-months, `CODE_MIN_SHARE`; top `CODES_MAX` 200 in `niches/stats.codes`, the Niches tab's "Narrower" line);
  an uncovered code scoring `EMERGING_MIN_SCORE`+ and `CODE_BEATS` (1.25) × its heading becomes an emerging niche
  (`emerging-code-…`, named from the Commodity table, `hmrc.code_names`). **Less time on exact figures**: the finder's
  FX-line OCR 1,800s → 900s a run and re-reads 300 → 100 (`OCR_FX_BUDGET_SECONDS`, `FINDER_REREAD_MAX` in its workflow);
  turnover (the size test) and the currency notes (the FX proof) keep theirs, so the time budget checks more new companies.
- **Holding companies labelled by their group** (Zac's five good finds, 20 Nov 2026: three were holdcos filed as head
  office / holding company / financial services, so a freight group read "Finance & insurance" with no niche): the daily
  ownership pass (`psc_deals.py --groups-out`) reads down the register from every tracked company (`owners.children_index`,
  `descendants`: 4 levels, 80 companies) and, for one whose own codes are all non-trading (`owners.non_trading`: 64… /
  66… / 701… / head office / other business support / dormant / property letting), its active trading subsidiaries' codes
  (a full / medium / group filer counts 3×) give `group_of[number].activity` = {sic, subs, names, numbers, niche}
  (`owners.group_activity`). The page (`groupActivity`, `industryOf`) labels the industry from it, a "Group trades as …"
  chip, the Hidden-from-filters reason says so, and `rankLeads` gives a generic niche (FX in their filed accounts, Broad
  wholesale) the group's niche (`GENERIC_NICHES`). `rank-leads.mjs` now sets the known groups before scoring, so PE up the
  chain counts in the daily ranking as on the page.
- **Every lead's website** (Zac, 12 Nov 2026: 7,000 companies uploaded to Cognism, ~100 enriched — the FX filings
  list's companies carried no website and most rows no named person, so Cognism had nothing to match on):
  `tools/find_domains.py` in the daily "Niche hits" run, after the ranking (`rank-leads.mjs … lead_order.json`: best lead
  first), ~40 minutes a day (`--budget`) until every tracked company is tried. Addresses guessed from the registered name
  (`website.domain_guesses`: with / without "and", "UK", "Products", "Europe"; .co.uk / .com / .uk; a "group" / "uk"
  ending; the first word when distinctive) and kept only when the site shows the company's number (high) or full
  registered name (medium) — the homepage or at most two of its privacy / terms / contact / about pages, robots.txt
  respected (`website.find_site`). Store key `domains` (`{sites: {number: {website, confidence, found}}, none: {number:
  date}}`; a "none" tried again after 30 days); `?view=signals` gives the page `websites`, used wherever a row has no
  website of its own (`siteOf`, `setKnownSites` in `format.js`): cards, the company page and the Cognism exports.
  **Cognism company list** (Accounts, Call today, FX losses; `cognismCompanyRows` / `COGNISM_COMPANY_COLUMNS`): only
  companies with a website, one row each — Company Name, Website, Country, Job Titles to Find, Company Number, Lead
  Score, Why FX — to upload as a company list and search people by job title, rather than contact enrichment (which
  needs a person's name, email or LinkedIn URL on each row).

## Foreign parents no longer zero the untapped score (12 Dec 2026)

`signals.untapped` gave −15 to any company owned by a foreign group ("FX may be run by group treasury"). That put most UK arms of foreign groups at 0 and late in the finder's order. The best lead yet was one of those arms: it turned into a meeting, keen to proceed. Zac's marks agree: a "UK" name is on 49% of the good leads owned abroad, against 29% of the already-open ones. The reason now reads "ask where FX is decided" and carries no points. The dashboard weighs where FX is decided (src/accounts/control.js, see docs/scoring.md "UK arms nobody calls").

The clue reader (`sourcer/control.py`) gained two patterns, both from hand-checking candidates' accounts:
- **Run from abroad:** the parent taking the currency itself ("invoiced in sterling", "an annual euro-sterling exchange rate is set" by the group).
- **Decided here:** the company naming itself in its own currency policy ("<Name> UK mitigates currency risk through … forward contracts").

## UK arms' accounts, read in full (12 Dec 2026)

Zac: "why can't the scanner do this". The hand check of the UK-arms block (docs/scoring.md) found that five of its top 13 had the group running their money. They were in a group cash pool, invoiced in sterling at a rate the group sets, or had their hedges held by the parent. The sentences that said so sat on pages the nightly finder never reads in scanned accounts: it OCRs only the first pages, the profit and loss account and the FX notes.

**`tools/arm_clues.py`** (Niche hits, after "Owners from the accounts"):
- Reads the whole of each UK-arm candidate's latest accounts: the text layer, else OCR page by page (pdftoppm + tesseract, ≤45 pages).
- Runs the same clue reader (`sourcer/control.py`) over it.
- Stores `arm_clues` {number: {clues, how, read}}, read again after 180 days.
- Handles 80 companies or 30 minutes a night, best matches first. The candidates are written by `scripts/rank-leads.mjs` (6th argument): the dashboard's own `ukArmFit` scoring 40+.
- The page reads the clues with the finder's own (`setKnownArmClues`). An arm whose accounts show group treasury, FX run by the group, or a cash pool leaves the block, and the company page quotes the sentence.
- The log prints counts only.

**New clue** (`control.py`): hedges whose counterparty is the parent ("forward currency contracts in which the Company's ultimate parent is the counterparty") count as FX run by the group.

**The finder's own scanned-accounts path** (`accounts.facts_from_latest_accounts`) now also reads those clues on every page it OCRs (merged, `control.merge_clues`). Before, it read them only on the first pages.

Checked on the 20 hand-read accounts: the reader flags the four whose group runs the money (two cash pools, a group-set rate, the parent as counterparty) and still reads the best lead as UK-run.

### Parent chain (13 December 2026)

GLEIF now follows active consolidation links to the last reported parent, preferring ultimate links.
A loop gives no top. Ambiguous name and country lookups are skipped to avoid attributing another
company's group. The ranking passes top_lei and top_name to Sources for evidence and grouping.
Group counts describe the register's consolidation links, which may omit subsidiaries without LEIs.

## Finance decision makers for the Mail list (15 Dec 2026)

Zac: "change the mail list to when a company gets sent there we will search for any related finance decision makers". The letter should go to a person, not "The Finance Director".

**`tools/finance_people.py`** (workflow `finance-people.yml`, every two hours; a push to a working branch runs it read-only on 3) looks up each Mail-list company not looked at in the last 30 days.

**Sources** (public only, each person kept with where they came from):
- **Companies House officers:** a director's filed occupation with a finance title, the company secretary (often the FD in a mid-market private company), the lead director as the fallback, and finance directors who left (the role exists).
- **The company's own team and leadership pages:** `sourcer/website.look_up`, a few pages, robots.txt respected, the known website first.
- **Finance-appointment headlines:** `sourcer/news.appointments`.

The best pick is `people.choose_finance_contact`.

**Not used:** no search engine, no AI, nothing fetched from LinkedIn, no emails or phone numbers.

**Where it goes:** store key `finance_people` (only companies still on the Mail list), served in `?view=signals`. The log prints counts only.

**On the page:**
- The Mail list card shows "Finance decision makers": each name with its role, its source linked and a LinkedIn search (made, never fetched).
- The best one becomes the letter's addressee and fills the export's name and job title.
- Until the first run it says it's looking them up.

## New FD & PE moves checked first, every night (30 Dec 2026)

Zac, of the New FD & PE tab: "there was two leads on there yesterday … I want to improve that massively". The nightly ranking now counts the tab's funnel (`apps/web/scripts/rank-leads.mjs`, counts only). Its first count:
- 306 companies had a new FD, a PE buyer or a new owner in the last 60 days: 118 FDs named in the news, 108 FD adverts, 30 overseas buyers, 25 private-credit charges, 9 PE buyouts, 16 others.
- **232 of them (76%) were never on the lists**, including 102 of the 118 news FDs and 73 of the 108 FD adverts. Their discoveries waited at a score of 50 behind thousands of FX filings finds, and the finder never reached them.
- 22 were already marked by him, 21 had a Fit under 30, 14 were ruled out or had a serious reason, and 15 reached the tab.

What changed (`main.py` `recent_moves`, `MOVE_LIFT`):
- Every company with one of the tab's moves in the last 60 days goes to the front of the finder's queue every night, ahead of the LEI finds and everything else. That's from the alerts (now fetched by the finder, `ALERTS_FILE`) and the ownership deals.
- They are a few hundred, and most are read from the cache after the first night.
- Their "found via" is the move itself. The finder's log counts them: "New FD & PE moves (last 60 days): N companies, N active on the register, checked first".
- Next: watch the funnel's "not on the lists" line fall. The rest are Fit and marks, which is the tab's own filtering.
