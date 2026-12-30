# Signals: triggers, deals and new-lead sources

What tells us it's time to call, and where new companies come from (`tools/ch_alerts.py`, `sourcer/owners.py`, `sourcer/deals.py`, `sourcer/jobs.py`, `sourcer/hmrc.py`).

- **The stream log says why** (29 Dec 2026). Each feed's line in the Alerts log now carries its reason ("officers: 0
  events (HTTP 401)", "time up", "caught up"). For a month the log said only "0 events" while the key was refused.
- **Moments to call from filing history** (13 Dec 2026; merged 29 Dec 2026 at one call a second, with the New FD & PE
  tab — `dashboard.md`). The Alerts job now checks the free Companies House
  REST filing history even if the streaming key is missing or refused. Each run starts with good leads and Today's
  60, then takes a daily share of the top 3,000 by score and a weekly share of the rest. That means a lower-ranked
  company can take a week to surface. The 13-minute budget, rate limit and any refusals can extend those times.
  The first check looks back 14 days. Later checks read back to the last transaction, even after a missed run.
  The private checkpoint includes unpublished alerts so a failed write can be replayed. A refusal stops the watch,
  and a 429 also saves the wait until the next permitted check.
  - The filing date and document link follow the alert. A matching stream record counts once. Only clear finance
    director or CFO occupations qualify for appointment and departure calls. New charges use the existing lender,
    trade finance, private equity and bank switch checks. New shares count as funding. Filing accounts alone
    gives an alert and needs separate FX evidence for a call.
  - Corporate appointments and cessations count as ownership changes. A change of corporate controller details
    (PSC05) alone does not prove a takeover. New individual controllers have their own hit rate. UK-named and
    foreign-owned companies can now earn a moment place under the same selection rules.
  - The status strip shows companies checked, new filings, alerts by kind, waiting companies, incomplete checks
    and refusals beside the streams. Two consecutive failed or empty checks turn red. A successful check with
    no new filings is healthy. The daily 06:41 run also saves the stream positions.
- **FX line: loss-first labels and lines split by where they're booked** (2 Dec 2026). Checking the FX-signals spec
  against a scanned filing (a US-owned distributor's 2025 accounts), the FX line reader (`sourcer/fx_text.py`) missed
  "Loss/(gain) on foreign exchange (included in cost of sales) 128 (51)" and the admin-expenses line under it. It now
  knows the loss-first label ("Loss/(gain) on …"), allows a note of where it's booked between the label and the figures,
  and adds up the lines right after it that are split the same way (there: a £42k net loss, £79k the year before). A
  case in `tests/test_fx_cases.py`. The same check found that hedging wording without a contract size ("uses forward
  foreign currency contracts to reduce exposure …") is caught by `control.text_clues` (own_fx_policy), not `fx_notes`
  (which keeps forwards with a size); the dashboard's FX score now counts it as hedging.
- **Deals: the Hit list and New money** (Zac, 12 Nov 2026: "forget the contact etc — go hard on companies who filed
  recently with an FX loss and a new FD, or are purchasing subsidiaries; and companies just funded which will have FX,
  or just bought by a PE"). Three sources: (1) the filing's own text (`sourcer/deals.py`, in every FX filings row —
  rescan round 4, `files_rescanned_r4`): companies bought in the year (`acquisitions`, `acquired_abroad`, the sentence
  in `acquisitions_evidence`; policy text skipped; every word of a bought company's name capitalised — "the acquisition of
  the Company by X Limited" is the filer being bought, not buying; `deals.tidy_row` in `filings.tidy` clears older reads) and a finance director / CFO the directors' list says was appointed
  (`new_fd_in_accounts`); (2) Companies House's free daily ownership snapshot (`sourcer/owners.py`,
  `tools/psc_deals.py`, in the daily "Niche hits" workflow; ~2.6GB, corporate owners only): every company with a new
  corporate owner in the last 120 days — `pe_buyout` (a Bidco / Topco / Midco … vehicle, a named UK PE house, a fund),
  `eot`, `overseas_buyer`, and `acquired` (a UK trading company bought it: the buyer is the lead); a group reshuffle
  (owner sharing the target's name, one vehicle replacing another, a buyer taking 4+ companies in a day), a company the
  buyer just set up, and a dormant / estate-management / nominee company bought skipped; kept when active, filing full / medium /
  group accounts (or on the lists) and with an FX sign (on the lists, HMRC trader `traders.json` from niche_hits, an FX
  niche, a buyer abroad); store key `deals`, also the finder's discoveries (`DEALS_FILE`, 60 for PE / buying, 50
  others); (3) the news (`tools/ch_alerts.py --signals`: `news_pe` — buyouts, "backed by" / "acquired by" a PE house
  — and `news_funding` — "raises £25m Series B"). Lead score (`LEAD_POINTS`): buying companies 15, a PE deal 15, just
  funded 10, a new overseas owner / EOT 10, a new FD named in accounts filed within 365 days 20, and the **hit-list
  combo** 15 when an FX loss of £50k+ in accounts filed in the last 6 months comes with a new FD, a purchase or a PE
  deal (`lead_flags.hit`). **Hit list tab**: those companies, highest score first ("Also without an FX loss" widens
  it), Excel export. **New money tab** (GET `?view=deals`): the ownership register's deals and the news of PE deals and
  funding, newest first, filters, each with its FX sign. Contact-finding is no longer being extended.
- **Private equity and new finance directors** (Zac, 15 Nov 2026: "improve the FD, PE-backed and private equity
  companies"). **PE-backed** (`sourcer/pe.py`; one house list, `pe.HOUSES`, shared with `owners.py`): a PE house, fund
  (LP) or buyout vehicle (Topco / Bidco / Midco — not Holdco alone) as an owner **anywhere up the chain** (the daily
  ownership pass: `owners.pe_owner`, saved as `group_of[number].pe` by `psc_deals.py --groups-out`), a PE house or fund
  the accounts name as **ultimate controlling party** / "funds managed by" (`pe.text_evidence` → `pe_sponsor`, every
  accounts reading, `FACTS_VERSION` 2026-11-15a, and the FX filings scan), or an outstanding charge to a **private-credit
  lender or loan agency** (Ares, Pemberton, GLAS, Lucid … — `pe.lender_kind`; a bank "as security agent" alone isn't
  counted). Main list and filings research: `pe_backed` + `pe_backed_evidence` (`pe.backed`; the evidence stays on the
  list — `LIST_EVIDENCE` — for the chip's hover). Page: `peBackedOf` (all of these), +10 lead points (`peBacked`; a fresh
  PE deal's 15 instead), a "PE-backed: …" chip and a PE-backed filter. Alerts: a new charge to such a lender is
  `pe_debt` (hot, any company: a discovery at 55 when not on the lists; counted as a PE deal; in New money as
  "Buyout-style debt"); the Alerts tab has a Private equity filter. **New FD**: finance director / CFO / head of finance
  job adverts (Adzuna, `FD_JOB_QUERIES`, two pages each; interim / assistant / deputy left out) are `hiring_fd` — hot, a
  new FD for the lead score (20) with its own reason and timely line (`fdWhy`), and a discovery by exact registered name
  for a company not on the lists; `news_fd` headlines now discover too (`DISCOVER_FROM_NEWS`). The accounts' directors
  list read on the main list as well (`deals.fd_columns` in every accounts reading: `new_fd_in_accounts`), and a director
  shown as appointed with no title counts when the accounts name them with a finance title elsewhere (the signature
  block, "Jane Smith, Chief Financial Officer"). A "New FD" filter and chip on the Accounts list.
- **Moments: the time to call** (Zac, 14 Nov 2026: "a company which just got funded, a new FD, large FX losses — let's
  think of more … add all of these"). Each a signal (kind, at, title, detail) the lead score reads, **fading with age**
  (`fade`: full points for 30 days, half by 90, half until 120, then none; `LEAD_POINTS` fullDays / halfDays /
  momentDays), one per group (a funding round beats its parts; a new trader beats trade growing):
  (1) **Companies House streams** (`tools/ch_alerts.py`, the filings and insolvency-cases feeds added to officers /
  charges / owners): new shares issued (SH01, `shares_allotted` 8), new articles / share classes (MA, SH08, SH10, SH02,
  resolutions adopting articles — `articles_changed` 5), both within 60 days = `funding_round` (15, hot), a new
  auditor (`auditor_changed` 8), the year-end moved (AA01, `year_end_changed` 8), a new director resident abroad
  (`director_abroad` 5; the register still gives the country of residence), and a **bank switch** — a new or paid-off
  charge reads that company's charges register once (`SWITCH_CHECKS_MAX` 60 a run) and an all-assets charge to one bank
  paid off with a new one to another within 180 days is `bank_switch` (15, hot; its charge isn't counted again as a
  "Change"). (2) **HMRC customs** (`hmrc.moment`, in the daily "Niche hits" run, 24 months of trader files read and
  cached as `hmrc-24m-*`; niches still measured on the latest 12, `codes_since`): first customs records in 24 months
  within the latest 3 months of the files = `new_trader` (20), imports or exports started when it traded the other way
  before = `new_import` / `new_export` (15), 4+ more months active than the year before or twice the kinds of goods =
  `trade_up` (10); dated two months after the month (the files' lag). When uktradeinfo is down (502s, 14 Nov 2026) `hmrc.download` carries on with the files already downloaded (`cached_files`) instead of stopping the run; when only its archive page fails (15 Nov 2026 — the run read ~3 months as 24, 17,000 companies became "new traders" and the lead scores and database churned), the months it didn't list come from the cached files too, and `niche_hits.write_moments` writes nothing when the files cover under `MOMENT_MIN_MONTHS` (15) months, so the store keeps the last good moments. Months the files still leave out are filled from **uktradeinfo's own data API** (18 Nov 2026, found by recording the site's traffic — the reverse-api-engineer method; `api.uktradeinfo.com`, OData, free, no key: Trader / Import / Export with 8-digit codes): `hmrc.gaps` → `fill_from_api`, newest first, `HMRC_API_MONTHS` (6) a run, each saved as an ordinary monthly file (`imports-M2607.zip`, the bulk layout) so it's cached and read unchanged; checked against September's real exporters file (99.96% of traders, 99% identical codes). No gaps, no calls. Store key `moments`; the lists' companies are
  signals and show in the Alerts tab ("Customs"); companies not on them filing full / medium / group accounts with a
  new flow are the finder's discoveries (`MOMENTS_FILE`, 55 new trader / 50 a flow started). (3) **The accounts
  already read** (`accountsMoments` in `format.js`): overseas share up 5+ points on last year (10; last year's share
  from tagged filings only — `accounts.overseas_share_prior`, `overseas_turnover_share_prior`, `FACTS_VERSION`
  2026-11-14a), an FX gain last year turned into a £25k+ loss (`fxSwing` 10), forward contracts the accounts say mature
  within a year (5: renewal coming). A rise in the sensitivity figure isn't read (last year's isn't kept). (4) **Its
  currency moved**: the company's own main currency (not a niche default, `ownCurrency`) moved 3%+ against the pound in
  a week or 5%+ in a month on the market moves page's ECB rates (`currencyMoved` 10; the page reads `/api/market`,
  `rank-leads.mjs` the `fx-market/latest` store item). (5) **Hold off**: an insolvency filing or case, or a winding-up
  petition in the Gazette (`gazette_petitions`, notice code 2450, daily with the news; matched by company number, else
  name) — −60 and a serious reason not to progress, so it's never on Call today. Call today takes the strongest moment
  as its trigger. The Alerts tab filters Money in / Banks & charges / Owners & deals / Customs / Hold off. **Growth
  lists** (the Sunday Times International Track 200, King's Award winners): `tools/growth_lists_probe.py` (workflow
  "Growth lists probe", read-only) checks the publisher's terms, robots.txt and format first — no importer until they
  allow it.
- **A job advert counts only when it shows dealing abroad** (30 Nov 2026). Zac: "hiring for a builder or something
  random — fix that; it needs to be looked at as an indicator of dealings overseas, obviously finance director is
  different". A company on the lists got a `hiring` alert (+5, and the Job adverts block) for any advert of its, a
  builder or a driver included. Now (`jobs.overseas_signs`, `ch_alerts.job_signals`) a plain advert alerts only when it
  names currency work, currencies, countries beside trade words, trade terms or treasury duties, or the role itself is
  international (import / export, customs, overseas, freight forwarding, a language) — "Hiring for work abroad (an
  export role): Export Coordinator"; a buyer or logistics title alone doesn't count. A finance director advert
  (`hiring_fd`) and treasury duties (`hiring_treasury`) are unchanged. On the page, older stored alerts count only when
  their wording shows it (`format.js overseasHire`).
- **New owner abroad: 24 months, and the LEI register as a source** (29 Nov 2026): the finder's new-owner trigger
  (`triggers.OWNER_WINDOW_DAYS`) looks back 24 months, was 18 — a foreign buyer's review of banking and treasury runs
  past a year (a good lead was bought from Japan 20 months before it was read). On the page: "New owner abroad: X
  (date) (country) — banking and treasury under review" +10 Timing. New companies from the Global LEI register — UK
  arms of foreign groups not tracked yet — come in as the finder's discoveries; details in `docs/lead-sourcer.md`.
- **Treasury duties in job adverts** (29 Nov 2026): an advert giving the role treasury duties (executing FX, hedging,
  foreign-currency bank accounts, group cash management, intercompany settlements) is a `hiring_treasury` alert —
  "Hiring with treasury duties (…): <title>" — and +12 Timing; details in `docs/lead-sourcer.md`.
- **Job finder v2** (Zac, 22 Nov 2026: "make our job finder new"; `sourcer/jobs.py`, run by `tools/ch_alerts.py
  --signals` each morning): Adzuna + Reed (free keys) searched for five kinds of role (`jobs.QUERIES`, ~65 Adzuna calls a
  run paced under 25 a minute, `ADZUNA_CALLS_MAX` 80): currency work (accounts / payments roles naming it), treasury / FX,
  import / export / shipping / customs / sourcing (Reed: direct employers only), finance director, teams / payroll abroad.
  Agencies' adverts are left out (the name, or "our client …" in the text: the employer would be the agency). Reed's
  snippet is read in full for the promising ones (`REED_DETAILS_MAX` 150). Each advert read (`read_advert`): the sentences
  naming currency work, currencies named, countries named beside trade words (suppliers, customers, offices, payments),
  trade terms (letters of credit, Incoterms, customs declarations …), an advert score (`ADVERT_POINTS`: wording 30, each
  currency 8, country 4, term 6, FD role 20, treasury 15, trade role 8). One record per employer (`employers`; more adverts
  naming FX +5 each). Matching: a company on the lists by name, else a Companies House name search — the registered name
  exactly, else the only active company with the same core name (Group / Holdings / UK aside: `pick_company`, flagged
  "Name matched loosely") — cached between runs in the `jobs` item (`lookups`; not found tried again after 30 days), best
  employers first, `JOB_LOOKUPS_MAX` 250 new searches a run, those scoring `LOOKUP_MIN` (30)+ or naming FX or an FD.
  Left out (`jobs.excluded`, status "excluded" with the reason; the first live run's "new leads" were mostly recruiters,
  plus a job board, an FX payments firm and an actuarial consultancy): recruitment agencies, job boards, accountancy
  practices and consultancies by their sector codes (78… / 6312 / 692… / 7022…, from the matched company's profile —
  `JOB_PROFILES_MAX` 300 a run, cached with the lookup), payments / FX firms (64… / 66… and a payments word in the name),
  agency names, whatever `absurd.reason` rules out, and an employer advertising `AGENCY_SPREAD` (4 kinds / 8 roles) at once.
  The second live run showed brand names matching namesakes (an advert by "Citi" → CITIGROUP LIMITED, a builder; "Wells
  Fargo" → a food company): the matched company's last accounts (profile, cached) — dormant / micro → left out as a
  namesake (`NAMESAKE_ACCOUNTS`), small / total exemption / unaudited abridged → "Matched" with a note to check, not sent
  to the finder (`SMALL_ACCOUNTS`); also left out: dormant / non-trading codes, any 78… code, schools, LLPs, payments / FX
  names (`FX_FIRM_NAME`), banks and financial groups (`BIG_FINANCE`), property (68…), lenders and financial services
  (6491 / 6492 / 6499 / 66… — a holding company's 6420x stays), public bodies, housing associations and colleges by name.
  Third live run: 2,437 adverts → 808 employers → 12 new leads,
  13 to check by hand, 92 left out (agencies 49, payments / FX firms 6, banks 6, consultancies 5 …).
  New lead (a discovery, filed FX score 50–60): an FD advert, `LEAD_MIN` (40)+, or currency wording beside a currency /
  treasury / trade role (payroll-abroad wording alone is mostly payroll bureaux). Store key `jobs`
  (GET `?view=jobs`, the cache left out): every employer of the last `KEEP_DAYS` (60) with its status (New lead / On our
  lists / Matched / Not matched / Not looked up yet / Left out), score, currencies, countries, terms, quotes and adverts, plus each
  search's yield (`queries`: adverts, kept, naming FX, leads). **Job adverts tab**: status buttons, kind / currency filters,
  "Names currency work", the advert's words, Zac's review buttons, Excel export, "Which searches pay".
- **Alerts** (`tools/ch_alerts.py`, workflow "Alerts" every 3 hours + a morning digest; the Accounts page's Alerts tab,
  GET `/api/accounts?view=alerts`, store keys `alerts`, `discoveries`, `ch/stream`; `apps/web/scripts/alerts-store.mjs`):
  Companies House's streaming feeds (officers, charges, owners, filings, insolvency cases — secret `CH_STREAM_KEY`, a "Streaming API" key from the
  developer hub, not the REST key) read from the last timepoint for the Accounts + FX filings lists' companies: new
  director (confirmed as the new finance director when Google News names them with a finance title in the last 150
  days — `confirm_fd`; Companies House no longer shows occupations), director left, new charge (refinancing), charge
  paid off, new corporate owner (private-equity backed: hot), and a charge in favour of an FX provider or for trade
  finance / foreign exchange (`FX_PROVIDERS`, `FX_PURPOSE`; hot) — for any company: one not on the lists becomes a
  discovery (`discoveries`, filed FX score 60) that the finder checks first (`DISCOVERIES_FILE`, merged into
  `priority_from_filings`). Hot alerts live **on the dashboard** (Zac, 14 Nov 2026: "forget the email, just have the alert on the dash"): the
  Accounts page's banner (hot alerts in the last 7 days, new since the Alerts tab was last opened — `alerts_summary` in
  `?view=signals`) and the Alerts tab. Telegram (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`) only if ever set; nothing to
  prospects. Counts only in the log.
  **News and job adverts** (same tool, `--signals`, daily before the digest): Google News RSS headlines (last
  `NEWS_DAYS` 10) classified by what they say (`headline_kind`) — a finance director / CFO appointed (`news_fd`), or
  buying / opening / selling abroad, a King's Award for International Trade, UK Export Finance backing (`news_abroad`)
  — and job adverts for treasury / FX / export roles from Adzuna and Reed's free APIs (`hiring`; secrets
  `ADZUNA_APP_ID` + `ADZUNA_APP_KEY`, `REED_API_KEY`, skipped when unset; recruiters left out). A company on the
  lists is matched by name. Since 14 Nov 2026 (discovery review: the noisiest source) headlines and adverts are
  triggers on listed companies only; just a private-equity deal or funding round about a company not on them
  (`DISCOVER_FROM_NEWS`) is looked up on Companies House by its exact registered name (active, `LOOKUPS_MAX` 40 a
  run) and becomes a discovery (filed FX score 50–55) — a new FD, expansion abroad or job advert elsewhere isn't. King's Award and UKEF lists come in
  through the headlines (their gov.uk lists' formats weren't verifiable from here).
  **Job adverts that name currency work** (Zac's brief, 19 Nov 2026: "the bottleneck is companies not already
  prospected" — a mid-sized company advertising a role "paying suppliers in EUR and USD" shows real FX flows decided in
  the UK and is rarely on anyone's list): `FX_JOB_QUERIES` (multi-currency / foreign-currency / overseas-supplier
  payments, hedging, forward contracts, letters of credit … two pages each on Adzuna, Reed's keyword search) and
  `fx_wording` (the advert's title and text, `FX_WORDING`; recruiter pitches and gardening "hedge" skipped) — an
  employer not on the lists, found by exact registered name (`JOB_LOOKUPS_MAX` 150 a run — 60 until 21 Nov 2026, when the first run used them all and Reed was added, currency-worded and FD adverts
  first), becomes a discovery with the quote (`discovered_by`, `source` job_advert, `source_url`, filed FX score 55; since 22 Nov 2026 the Job finder v2 rules below);
  the finder checks it (niche "FX work in a job advert", `main.JOBS_NICHE`) and every discovery's row carries
  `found_via` / `found_via_url` (`main.FOUND_VIA`). The New leads tab shows each lead's source (`leadSource` /
  `LEAD_SOURCES` in `format.js`: Job advert, News, Charge / owner alert, FX filings, Modern slavery register, Customs
  records, Niche search), a source filter and a `found_via` export column; the company page lists "Found via" with
  the advert's link.

## The moment to call (13 December 2026)

Repeated empty streams made it hard to tell whether anyone had changed jobs or the feed had stopped.
Alerts now uses only CH_STREAM_KEY for streaming. This must be a Streaming API key. The REST
key remains separate. Each run reads the feeds in sequence, skips blank heartbeats and replayed
timepoints, and resumes after the last complete event. It retries a dropped connection with a short
delay, waits at least ten seconds on temporary HTTP failures and at least a minute on 429, honouring
a longer Retry-After across feeds. A refused key stops further attempts. An expired cursor (416)
starts again at the live edge and flags the gap. Records lost before that point need a separate check.
The workflow saves alerts and discoveries before the cursor, ahead of the slower daily news and job work.

Expand the status strip on Leads or Sources for each feed's event count before matching to companies.
A failed or empty feed turns Alerts amber once and red on the second consecutive run. Each feed
recovers independently. A workflow failure is red immediately. Only a live stream run updates this
history. A branch push is read-only and does not send notifications.

**Moment to call** gets first claim after wins among eligible companies. It uses today's UTC date and
the previous 13 days. The dashboard reads the latest signals on load, without waiting for the nightly
ranking. Open the record on the card to check the appointment, ownership, borrowing, acquisition,
funding, treasury or FX vacancy, or newly filed material FX loss. A routine accounts filing appears
in Alerts. It needs separate evidence of FX loss or a dated finance appointment to earn a call.
An advert for an FD alone is not an appointment. A new charge needs lender or FX evidence and
does not prove a bank switch. The existing fit and exclusion rules still apply.

**How the 60 were chosen** uses the existing source results and recent form. The separate Sources
panel counts distinct companies per active trigger type. Multiple reports of the same kind count
once, favouring the register over headlines and a confirmed switch over a charge. This can combine
two different transactions of the same kind inside the window. The middle count is a snapshot of
current picks across all sources. It changes as the list refills. The good rate uses non-bulk
judgements dated on or after the trigger, excluding skips. The source table keeps its usual
company-level mark history. No new mark or impression history is stored.

## Going abroad: the FX need before it shows (16 Dec 2026)

Zac's predictive brief asked to "identify the commercial event that creates the FX requirement, rather than waiting for the FX requirement to appear in the accounts". This is step 2 of the build order agreed in its review. Step 1 is fixing the Companies House stream key.

**The reader.** It reads the sentences in a company's own accounts that say the company has just set up abroad, or plans to (`sourcer/fx_notes.py`, `expansion_items`). The kinds it reads:

| What the accounts say | What it records |
|---|---|
| "During the year the company incorporated a new subsidiary in Germany" | new subsidiary |
| "Opened its first office in the US" | new office or site |
| "Expanded its operations into the Netherlands" | entered the market |
| "After the year end acquired a business in Ireland" | bought a business there |
| "The directors plan to open a warehouse in Spain" | plans to set up there |

Each one keeps its country, its currency and the quoted sentence with its page.

**What it never counts:**
- the subsidiaries note's list ("a company incorporated in the USA");
- a setup dated before 2023, or with no sign it's recent ("during the year", "since the year end", "new", "first", a recent year);
- closed, sold or wound-up operations;
- "no plans";
- the company being bought ("to be acquired by … LLC"), its translation policy, or "the entities it controls";
- the UK and other pound places;
- "us" in lower case;
- a UK site that serves customers abroad ("a warehouse in Leeds serving France").

**The fields.** They are `expanding_abroad` ("Germany (EUR): new subsidiary · Canada (CAD): plans to set up there") and `expanding_abroad_evidence`. They're filled by both the nightly finder and the daily FX filings scan, as each reads a company's accounts. The filings run logs every hit with the company's name and the countries (no quotes outside test runs), so the rule can be checked against real filings.

**Where it shows:**
- **Moment to call:** accounts filed in the last 14 days that say this give a "Going abroad" moment, linked to the accounts.
- **Today:** its own "Going abroad" section, first in the list, holding every unmarked going-abroad lead from accounts
  filed in the last year (Zac, 16 Dec 2026: "give it its own section on the dash called going abroad, will review all
  leads tomorrow"). Its card says where.
  - It claims first, ahead of "Like your wins" and "Moment to call", so every such lead sits in it; owned-abroad leads
    and ones with no FX read from their accounts yet are kept too — the move abroad is the FX need before it shows.
  - It earns its places in Today's plan the way every source does, from Zac's good-lead rate on it (`todaysPlan`).
- **The company page:** the FX facts gain a "Going abroad" line with the quote, and the signals panel lists it as a positive.

**The scan (16 Dec 2026).** The nightly finder re-reads only ~100 known companies a night, so on its own the section
would take weeks to fill. `tools/going_abroad.py` (workflow "Going abroad", hourly — ~270 companies an hour, so the ~10,400 leads take about a day and a half) reads every lead's latest
accounts by the same rule: Zac's lists first, then every lead whose accounts were filed in the last ~13 months, biggest
turnover first (`alerts-store.mjs abroad_candidates`). The text layer, else OCR of the first 14 pages (the strategic and
directors' reports come first). Kept in the store key `going_abroad` per company — {expanding_abroad, evidence, url,
filed, how, read} — and read again when newer accounts are filed or after 120 days. The page's signals view sends the
finds (`going_abroad`), and `abroadOf` in `format.js` uses the row's own reading first, else the scan's. Companies
House's free API only; no search, no AI. The log prints counts and the companies found with their countries.

**The first live run (16 Dec 2026)** read 268 leads in 50 minutes (146 with a text layer, 122 scanned and OCR'd)
and found 3. Checked by hand against their accounts: two were right (a new office in India, a new Indian subsidiary).
The third was a TV company whose show format "launched in France" and whose brand "launched nationally in Japan" —
licences and products sold there, not the company moving there. Since then "launched" counts only when the company is
what launched ("the Group launched in Spain"). A rule version (`READER` in `going_abroad.py`) makes the scan read its
earlier finds again by the new rule. At ~270 leads an hour the ~10,400 leads take about a day and a half, biggest first.

**Overnight (16 Dec 2026).** Only one run saved. The second ran past GitHub's 70-minute limit and was cancelled with
nothing saved: the time check came only between companies, and one company took far too long (most likely Companies
House's rate-limit waits while the ranking run used the same key). GitHub's own hourly schedule started no runs at all.
Fixed: a company gets at most 4 minutes (`COMPANY_SECONDS`), after which it's left for the next run; the run reads for
45 minutes, saves every 25 reads and on being stopped, and the save is its own step that runs whatever happens. The
dashboard's clock (`apps/web/clock/worker.mjs`) now starts it at :17 every hour, as it does the other hourly jobs.

**The first day's tally (16 Dec 2026, 08:20–14:00).** The clock started every hourly run and every run saved: six runs
read 2,120 leads (210–500 a run, faster as the queue moved to companies whose accounts have a text layer), none failed,
none was too slow, and 14 more were found — 16 of the 1,441 leads read so far. All 14 were checked by hand against their
filed accounts: 13 were right (new subsidiaries in Brazil, Taiwan, the US, India and Ireland, a Canadian acquisition, a
branch in Turkey, a new office in India, plans for Hungary, a market entry in the UAE). One was wrong: the expansion of a
farm sustainability programme in India — a scheme the company runs grew there, the company didn't move. Since then a
programme, initiative, scheme, project, partnership or product range expanding somewhere isn't a move abroad
(`_X_NOT_A_MOVE`), and the rule version moved on so the finds are read again. Also fixed: a few companies were read again
every hour, because the Accounts list's filing date ran ahead of the filing the scan reads — the scan now keeps the later
of the two. And a branch's test run no longer shares the live runs' queue (one had bumped the 14:20 run). About 1 lead in 140 is going abroad; the rest of the ~9,000 still to read take about two more days.

**Still to come:** the website going international (new language or country versions, prices in €/$) needs a weekly re-check of the sites we know, so it's the next step rather than this one.

## A new finance director anywhere in the UK (30 Dec 2026)

Zac, of the New FD & PE tab: "isn't very good". Two days of run logs showed why.
- **It only watched the companies already on the lists** (about 11,300). The Companies House officers stream carries tens of thousands of appointments every few hours across the UK, and every one outside the lists was thrown away.
- **The register rarely names an FD on the lists' companies.** About 70 new directors in two days, none filed as finance director or CFO. Most file "Director". So the tab leaned on weak signs (private-credit charges, plain owner changes, FD job adverts).

What changed (`tools/ch_alerts.py`):
- A director appointed at **any** UK company, filed as finance director / CFO (`FINANCE_DIRECTOR`, not a deputy, `jobs.NOT_FD`), is kept as a `new_fd` alert and a discovery (`source: new_fd`). Nothing else from companies off the lists is kept (owners and ordinary charges stay the lists' only).
- At most `FD_FINDS_MAX` (200) of them, the newest, both in the discoveries and in the alerts (`keep_fd_finds`), so they never crowd out the lists' own alerts.
- The finder checks them first (`main.py` `NEW_FIRST_SOURCES`, with the LEI finds, up to 400 never-read finds a night). Only those sized for the desk with FX join the Accounts list, and then the alert puts them on the New FD & PE tab, with "found via: New finance director appointed …".
- PE buyouts across the UK were already found this way (`tools/psc_deals.py` from the ownership snapshot, checked first by the finder), so nothing new there.
- The log counts them: "new finance directors not on the lists: N new, N on file". No names.
