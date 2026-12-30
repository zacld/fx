# The dashboard: the Accounts page and its tabs

`apps/web/src/accounts/AccountsApp.jsx` and its helpers, behind the Accounts password; the API is `apps/web/api/accounts.mjs`. Plus the /moves page.

- **Source links: the filing, plus the words to Ctrl+F** (2 Dec 2026). The same day's `/api/doc` jump (open the
  filing's web version at the line) didn't work for Zac: "what would be good is if you provide the sentence where it was
  from so I can just control-F search for it". The links open the filing as before (a scanned PDF at its `#page`), and
  each fact shows the words to search for, exactly as the filing prints them, with a Copy button (`format.js
  findPhrase`: a table line's label such as "Exchange differences", a sentence's first words, "Turnover" for the
  turnover row) — in the glance block, the FX insight's points and factors, and "FX in their accounts". `/api/doc`
  removed.
- **The company page at a glance** (2 Dec 2026). Zac: "it's a load of information but it takes ages to read. We need
  who they bank with, what currencies, what turnover, what FX effect last year — at the top, bold, way more concise".
  The page now opens with one bold block (`glance.js`): banks with, turnover (its year), the FX hit last year and the
  year before, currencies (from its accounts or an estimate from what it trades), hedging, FX a year (estimate), owner
  and where FX is decided, and why call now — each one line, linked to its source, "not found" where the records don't
  say. Then the finance contact, notes and email; everything else (FX insight, ownership and structure, why it ranks,
  the checklist, figures, filings and sources) sits in one "Full detail" section, closed until clicked.
- **Corporate structure tree and the FX insight** (2 Dec 2026). Zac: "what I was trying to do is look at what Zint has
  as well, which is the magic FX and corporate structure, and replicate that". Built from public records only, no AI:
  - **Corporate structure** (Ownership panel): owners registered abroad at the top, every UK parent down to the
    company (each linked to Companies House, "+N other UK owners" for a joint venture), the company, its UK
    subsidiaries under it (theirs indented, the first 25), the subsidiaries its accounts name abroad, and its sister
    companies; a company on our lists says so ("on our list · £45m") and opens its page. From the free ownership
    snapshot the nightly job already reads (`owners.structure_of`, `tools/psc_deals.py --structure-out`), names, status
    and accounts size from the bulk file; stored in 16 shards (`structure/0..15`, `scripts/structure-store.mjs`) and
    loaded when a company page opens (`?view=structure`).
  - **FX insight** (top of the FX panel, `fxsignals.js fxInsight`): two to four plain sentences — what it trades, its FX
    gain/loss and the year before, how it hedges or the currencies it deals in, who owns it and where FX is decided —
    and the factors for and against calling, each with its quote, link and a Recorded / Estimate label. Every sentence
    comes from a fact on the page; nothing is said that a record doesn't.
- **FX signals panel, group tree, FX score filter** (2 Dec 2026). Zac sent a "Zint-style FX intelligence" spec; most of
  it was already here (the daily accounts scan, the readers for FX lines, forwards, currencies and parents, HMRC's trader
  lists, the ownership chain), and its AI panel, new packages and a flat −20 for any foreign parent clash with the cost
  rule, the stdlib rule and his best leads (owned abroad, run from the UK). He chose "fill gaps only" and to keep the
  current foreign-parent logic. Added: `fxsignals.js` — an FX score out of 100 from the checks the finder already runs,
  weights in one place (`FX_SIGNAL_WEIGHTS`: HMRC trader +25, FX gain/loss +20 and +5 if bigger than last year, hedging
  +20, two or more currencies +10, size band (or £5m+ FX) and 2+ years trading +15, −20 only where `financeSeat` leans to
  the money being run abroad); each item labelled Recorded or Estimate with its quote ("Read more") and the filing's link,
  and a confidence badge. On the company page above "FX in their accounts"; a group tree (the company, its top UK parent
  linked, the owner abroad unlinked) in the Ownership panel; "FX score 40+/60+/80+" filter and an "FX score (signals)"
  sort on the lead list; the Open Government Licence credit at the foot of every page. Display only — the lead score and
  the ranking are unchanged (scoring frozen this week). The nightly ranking log prints the top 20 leads (not his good
  ones) with their FX scores for review.
- **Marking no longer lags** (2 Dec 2026). Zac: "I think my dash is slightly lagging my computer". Every mark re-runs
  the lookalikes of his good leads in the browser (`format.js likeGoodLeads`): ~100 good leads against ~15,000 leads,
  3 million comparisons, ~3 s a click. Each good lead's traits are now laid out once and a lead that can't match (no
  shared industry or niche; under two shared international traits) is dropped before any arithmetic: ~0.35 s, with
  identical results (checked against the old code on 15,000 made-up leads, its tie-breaking kept).
- **Where his open leads sit among ours** (2 Dec 2026). After comparing his list in the paste box, Zac asked for the
  next steps. The box's line now also says how many of the matches are Fit 60+ and in our top 500 by lead score (are
  colleagues taking our best leads or our weaker ones), and the nightly ranking log (`rank-leads.mjs`) counts the pasted
  open leads (bulk Open lead marks) by source and niche, Fit 60+ and top 500, and how many well-fitting unmarked leads are
  this week's owned-abroad niche. Counts, sources and niches only — never a company's name, and the list's own figures
  stay out of the repo.
- **Undo a paste; no heading means Open lead** (2 Dec 2026). Zac pasted his open-leads list without the `Open lead:`
  heading, so the lines took the box's old default, *Added to mine* — a good lead — and filled his Good leads: "remove
  them and we will try this again". A paste saves all its marks at one time and a click never shares it, so
  `format.js recentPastes` finds the pastes of the last 3 hours and *Undo pastes* (`POST {undo_pastes: [times]}`) puts
  each company back: a pasted list now keeps the mark it replaced (`bulk_was`) and the undo restores it, or removes the
  mark when there was none. Lines with no heading now take a mark picked in the box, **Open lead** unless he changes it.
- **The paste box says how the two lists compare** (2 Dec 2026). Zac, after pasting his open leads: "it didn't say how
  many accounts we have that didn't match them". A bold line above the matches (`format.js pasteComparison`,
  `comparisonLine`): his lines on our lists and not, and our live leads not on his list — all, Fit 60+, and not yet
  marked by him. Shown again in the saved message after marking. Counts only, worked out in his browser.
- **Paste a whole list of open leads at once** (2 Dec 2026). Zac got a list of the open leads created in the last four
  months and asked for a system ready for the morning. The Scoreboard's *Mark leads in bulk* box now takes rows copied
  straight from Excel (tab-separated: the company number cell first, then the first name cell; other cells only by
  their exact name, so a town in another column can't match a company that starts with it), saves big pastes in
  batches of 500, and has a tick-box, on by itself for a paste of 25 lines or more, "A list from elsewhere": those marks
  are tagged `bulk` and kept off Your day, the marked-today count and the block results (they aren't a day's marking);
  his own click on the company later drops the tag. As before, the matching happens in his browser and only his marks
  for companies on our lists are saved — nothing else from the list, and the list isn't sent to Claude (agreed 22 Nov).
- **Find a lead from any tab** (1 Dec 2026). Zac: "add a search function on the dash where I can search for specific
  leads". A box above the six tabs (`LeadSearch`; `format.js searchLeads`) searches every lead — the Accounts list, FX
  filings, owned abroad, "UK" in the name — by company number (with or without the leading zero), name (starting with
  it first, then containing it, then every word in any order), then the finance contact, niche, bank, owner, postcode or
  his own note; up to 12, best match then lead score. Each result shows its number, type of company, turnover, score
  and how he has marked it (`markLabel`: "Good lead ★★☆ · Call list", "Open lead", "Not marked" …); a click or Enter
  opens the company page, Escape clears.
- **A call sheet on every Call list card** (1 Dec 2026). Zac: "on the call list I want some bullet points I can read
  while / before I call — what type of company, FX exposure, key why we are calling, etc.". `callsheet.js callSheet`,
  in place of the one-line Pitch: **The company** (what it does, turnover and growth, who owns it, its niche), **Why
  we're calling** (the card's trigger, else the timely reason), **FX exposure** (the FX loss or gain and when filed,
  the year before, main currency, sales abroad, an FX size only when it adds to that — "(estimate)" when it is one —
  and hedging), **Who decides FX** (owned abroad: the lean and its strongest signs; UK-owned: decided here),
  **Banks with**, **Ask for**, **Ask** (one or two questions that fit the records: the FX loss, a second quote on
  forwards, fixing rates ahead, where FX is decided), **Offer** (pitch.js, each matched to a filed fact), **Watch**
  (the record's own warnings) and **Your note**. A line with nothing behind it is left out. Banks keep their own
  spelling everywhere now ("HSBC", "NatWest", not "Hsbc").
- **This week's niche topped up when it runs dry** (30 Nov 2026, night). After one day of marking, 7 of the 139 full
  matches were left unmarked (the block refills as he marks). Zac: "sounds good". `todaysBlocks`: when the first block
  has fewer full matches than its 60 places, the rest go to the best partly-matched leads (owned abroad, not run by the
  group, one of the two signs); the block's note says how many of each, and each card's trigger says which it is and
  what's missing. The "partly" block below takes the ones after.
- **Call list: the ones also on Good leads** (30 Nov 2026, evening). Zac: "double check that the ones on the call list
  aren't on good leads, excluding the ones … where I said worth a call". `alsoGoodLeads` in `format.js`: a company on
  the Call list also marked Good lead gets a chip — green "Also a good lead — your note: worth a call" when his note
  says worth a call / a ring / a shot / a touch (`worthCallNote`; "worth a send out" doesn't count), amber "Also on Good
  leads — a double?" otherwise — a line above the list counts both, and **Also good leads (N)** shows only them.
- **The trigger on every card of Today's list** (30 Nov 2026). Zac: "I want my daily list to say on each card the
  trigger — say if it's one of these companies". `cardTrigger` in `format.js`, shown under the name (`CardTrigger`): the
  kind of lead (the block it sits in) and the record behind it. This week's niche, highlighted: "This week's niche:
  owned abroad, run from the UK — owned by X (country) · banks with Y · 3 of 3 directors live in the UK"; the looser
  owned-abroad leads also say what's missing ("no UK bank in its own name found"); the rest the lead score's own reason
  ("New finance director — New FD: …", "Recent FX loss — £420k FX loss (filed …)", the niche …). Fixed on the way: a new
  FD named in accounts lost its closing bracket in the chips ("… (accounts").
- **This week's niche first: owned abroad, run from the UK** (29 Nov 2026, evening). Zac: "the niche we want to focus on
  this week is companies like [a good lead] who are owned abroad but treasury's active in the UK — by what bank account
  they use, if they use Barclays, HSBC etc., and if directors live in the UK" — "make them high level, make no mistake".
  Today's list's first block, **This week: owned abroad, run from the UK** (40 leads at the usual 20 a block), is
  `control.js runFromUk().strict`: a parent registered abroad, a UK bank in its own name (its main bank — the accounts'
  bankers line, else its newest bank charge — or UK bankers named in its accounts; no foreign group bank holding a
  charge; Investec itself doesn't count, it already banks with us), half or more of its directors living in the UK
  (Companies House country of residence), and no group treasury / FX / cash pool in its accounts. The old "Owned
  abroad, decides in the UK" block is now **Owned abroad, partly run from the UK** (`partly`: owned abroad, not run by
  the group, with one of the two signs or the wider lean). Each block says its rule under its heading. **A fix found
  on the way:** Today's list leaves out companies owned abroad or with "UK" in the name (they have their own tabs), so
  the owned-abroad block had always been empty — twice over: the page hands its lists only the leads not shown on
  those tabs (`elsewhere`), and Today's list's own check dropped them again. These two blocks now get every lead
  (`todaysBlocks(…, { abroadRows: allRows })`) and read `todaysList(…, { abroad: true })`, which sets only that reason
  aside (too small, no FX, hold-offs still apply); "How each block is doing" counts over every lead too. The ranking run prints the niche's counts ("This
  week's niche — owned abroad, run from the UK: …").
- **Today's list in blocks of 20, to test which kind of lead works** (29 Nov 2026). Zac: "do blocks where the first 20
  will be the highest ranking of the niche, there's a new FD or the job board one — we'll do 20 of each category and then
  we can test which categories perform the best". A Ranked / Blocks of 20 switch on Today's list. Blocks every morning (later the same day — Zac: "get the list ready
  tomorrow with 20 from each … recurring", the blocks of each kind): a switch to Ranked holds for that day only. Blocks (`TEST_BLOCKS` in `format.js`): Top of their niche, New finance director, Job adverts, UK hub / runs
  money here, Owned abroad, decides in the UK (added the same day: where finance sits leans UK), Recent FX loss, Deals & private equity, Like your good leads — each the 20 best-ranked unmarked leads with
  that sign; a lead sits in the first block that claims it, narrowest sign first (the niche block last: nearly every
  lead has a niche). "How each block is doing" (`blockResults`): for today, the last 7 days or all time, his marks on
  each block's kind of lead — new prospects, already open, not for us, skipped, and the good %. Nothing new is stored:
  the sign is read from the lead again, so a lead with two signs counts in both.
- **Every tab white, and every factor on Today's list** (29 Nov 2026). Zac: "the colour back to white as we had it" —
  he chose every tab white, not only the Today pages: the page's colour tokens take the white values, and the dark
  theme's hard-coded colours (about 180 declarations, the stat figures and contact badges) were moved to their
  counterparts on white, darkened for contrast (the green, amber, red and blue of the white Today page). The top bar and
  figures stay hidden on the Today pages only (`.daily-view`). On Today's list (Zac: "we obviously want it to be ranked,
  the companies, and each of the factors, like say if they got a new FD, all of that, have that ping up when we see
  the company name, just like the facts"): each row shows its score out of 100 beside the name and a chip for every
  factor in it (`leadFacts` in `format.js`, `LeadFacts`) with its points — blue for a reason to call now (new FD, a
  deal, a fresh filing), grey for the right company (FX loss, FX proof, size, niche, growth), red for one against it
  (owned abroad, naturally hedged, hold off); the full reason on hover. Natural hedging now takes 99 off the score
  (`docs/scoring.md`).
- **Six tabs by job — one dashboard** (Zac, 28 Nov 2026: "there's like a million different dashboards that we have. We
  need to really streamline it." He picked six tabs by job over the 33 tabs in five sections, and retiring the other
  copies of the dashboard; `TAB_SECTIONS` / `LEAD_VIEWS` in `AccountsApp.jsx`):
  - **Today** — one page: the follow-ups due today (calls, then emails, then LinkedIn; only the kinds with something
    due — the old Follow-ups due tab, `Today`), then Today's list to mark.
  - **Good leads** — Good leads, Send-out, Research harder.
  - **Pipeline** — Call list, Email list, Mail list, Contacted, Email drafts (a company's sequence starts on its list card).
  - **Leads** — every view of the leads in one **Show** list, with counts, instead of a row of tabs: All leads (with its
    section chips), Best fit, Call now, Hit list, FX losses, New this week, Fresh finds, Hidden from filters, Emerging
    niches, FX filings, Hard to broker, Foreign-owned, UK in name, P&L sheet.
  - **Sources** — New money, Alerts, Job adverts, Niche search.
  - **Your day** — Your day, Scoreboard, Niches.

  Gone: **Call today** and **Outreach** — Today and Pipeline cover them; an old link to either opens Today's list or the
  Call list (`GONE_VIEWS`). The API views behind them (`?view=calls` with the filings run's `filings/calls` item, and
  `?view=outreach`) stay for now, unused by the page. The tab in use is remembered in the browser, an older layout's
  name mapping to its new home (`OLD_SECTIONS`); with none the page opens on Today. On a phone the six are two rows of
  three, and Leads' Show list takes its own line. Headings and hints on the white pages now read dark on white (they
  were white on white on the follow-ups).

  **One dashboard:** "/" opens the Accounts page, as does any address the site doesn't know (`index.html` is a redirect;
  Pages serves it for unknown paths). The old Event leads page there was retired with its code (`src/App.jsx`,
  `src/dashboard/`). /moves stays, without its Event leads link. The event engine's runs still keep their leads in the
  store, and `/api/leads` still serves them behind the password; no page reads them. Also retired: the Fly.io copy
  (`deploy-fly.yml`, `Dockerfile`, `deploy/nginx.conf`, `fly.toml`), the Vercel config pointing at the old Netlify site
  (`vercel.json`), and the GitHub Pages niche finder deploy (`niche-finder-pages.yml`; its folders stay). The hosts
  themselves are switched off by hand.
- **Accounts page order:** "Hottest" by default — the strongest filed FX
  proof first (headed Strong FX proof (50+) / Some FX proof / No FX in the
  filings yet), each in the finder's rank: the FD is a quick Google, the FX
  facts aren't. Each card leads with an FX strip — currencies, how they do FX
  (forwards with their size), FX gain/loss, sales by region, sensitivity,
  balances — each linked to its page, the quote on hover (in full on the
  company page). "Confirmed contact first" sort: finance contact Confirmed
  (Verified/Confirmed) first, then Likely, then "Ask for the FD" (no one
  confirmed; research clues shown); buttons filter by those groups. "Job role" sort
  and filter: CFO/FD → Head of Finance/Treasurer → Financial Controller →
  Finance Manager → Accountant → Other director → other / no one
  (`ROLES` in `apps/web/src/accounts/format.js`). Companies added
  by the latest upload are labelled New (`first_seen`, carried over by
  `upload-accounts.mjs`). The Contacted button moves a company to the
  Contacted tab (marks kept in the private store under `contacted`, via POST
  `/api/accounts`; the finder never touches them). Follow-ups
  (`apps/web/src/accounts/followups.js`, shared by the page and the API):
  "Contacted" asks the channel (phone / email / LinkedIn / in person) and
  logs a touch; the next follow-up is due 2, 4, then 7 days after each touch,
  then nurture (90 days); a reply / meeting / not interested stops it; Zac
  can move the date. The Contacted tab groups Overdue / Due today / Replied
  / Upcoming / Nurture / Meeting booked / Not interested, with the suggested
  next action and a copy-ready line (event reminder → new angle → soft bump
  → break-up, from the company's own facts; no AI, nothing sent). Each card has a Notes box
  (store key `notes`, same POST with `{company_number, notes}`; "" deletes;
  searched by the search box and included in the CSV export). Clicking a
  company's name opens its own page, `/accounts/<company number>`
  (`functions/accounts/[[path]].js` serves accounts.html; same password): key figures, finance
  contact, notes, Contacted, why call, every detail grouped Banking / FX
  exposure / People / Company with each fact linked to its filing or charge,
  and a Source documents list (`detailSections`, `sourceDocuments` in
  `format.js`).
- **Outreach tab** (retired 28 Nov 2026 with the six tabs — Pipeline covers it; what follows is how it worked) (Zac, 14 Nov 2026: "the best leads ranked top 40, which we send our outreach letter to … then rank
  the rest by either email sequence or cold call"; the Accounts page's first tab, `outreachPlan` / `outreachWhy` in
  `format.js`): every lead not contacted, not qualified out (verdicts included) and with no serious reason not to
  progress, one per group (a group with any company contacted is left out), by lead score. The top `OUTREACH.letters`
  (40) get the Investec letter — addressee (the presented finance contact, else "The Finance Director" / "The Managing
  Director") and the registered office (list rows' own; the FX filings rows' from the bulk file via `niche_hits`
  enrich → `rankLeads`). The rest: **cold call** when there's something timely to say (`timelyReason`: the strongest
  moment, a recently filed FX loss, a new FD, buying companies, a PE deal, funding, a trigger), else the **email
  sequence**. Each card and export row carries its justification (`outreach_why`: why this list, the place in the
  ranking, what scores it, what counts against it, the group it stands for). Contacted → Letter (a channel in
  `followups.js`) moves it out and the next one up; the follow-up after a letter is a call. Excel export per list
  (the letter's with addresses), and a Cognism company list for the call and email lists.
- **My lists, score bullets, What we can pitch them** (Zac, 15 Nov 2026): every card and company page has **+ Call list
  / + Chocolate / mailing list / + Email list** (`ListButtons`, beside the verdicts; one list a company, store key `lists`,
  POST `{company_number, list: "call" | "post" | "email" | null}`, mirrored to the database as mark `list`); the **My lists**
  tab became three tabs, **Call list / Email list / Mail list** (`list-call` / `list-email` / `list-post`), each with **Ready** and **Can't find info** sections (`missing: true` on the mark, POST `{…, missing: true}`; the card's "Can't find info" / "Found it" button moves it) — the **Call list** leads with a recent FX loss (Zac, 24 Nov 2026: "rank the call list by recent FX loss as the main
  one", biggest first: £50k+ in accounts filed in the last 6 months, shown on the card with its filing date, linked; then by lead
  score, then the sequence order; `recentFxLoss` / `byRecentLoss` in `format.js`) and an Excel export laid out like Zac's follow-up grid (Account Name, Companies House Number, Name, Job Title, CRM,
  blank LinkedIn / Email Address / Mobile Number for him to fill bank-side — never stored here — Send Out or Cold, Gift
  Send Out Date, address, then Step 1 … Step 18 with each date done ✓ or due). **Outreach sequence** (`src/accounts/
  sequence.js`, Zac's grid, 15 Nov 2026): 18 steps over 20 working days from Day 0 (the cold email, or the gift — Mail
  list): calls 1–6 + final call, emails 1–8 (follow-up, intro, treasury, case study, market insight, money, Investec,
  break-up), two LinkedIn touches (`SEQUENCE`; days counted Mon–Fri, `addWorkingDays`); started per card ("Start
  sequence today" or a Day 0 date), each step ticked off, the next due shown first (overdue / today), list cards sorted
  by it (the Call list after its recent FX losses), "N due" on the Ready button. Saved on the list mark as `seq: {start, gift?, done: {step: date}}` (POST
  `{company_number, sequence}`, `validSequence`; kept when the company changes list). Each email step has an
  "email" link opening its draft (`StepEmail`; `src/accounts/templates.js`): the desk's emails that worked (Zac, 15 Nov
  2026) — Chocolates 1 (they've landed), Chocolates 2 (why I reached out), Generic first email (what we do: treasury /
  lending / corporate finance), Proactive FX risk management (dedicated dealer, FTSE 100 balance sheet), Personalised
  FX (from their accounts: turnover growth, their own currency's move on the ECB rates, working capital and money market
  accounts). Mail list steps 1/3/5/8/12 start with choc1 / choc2 / generic / fxdesk / personal, the cold route's 1/3/8
  with generic / personal / fxdesk (`STEP_TEMPLATES`); case study, money, Investec and break-up have none yet (any
  template can be picked). Filled from the records only (first name of a presented contact, the company's name, growth,
  own currency's 3-month move), with where each part came from; gaps stay [placeholders]; the originals' prospect and
  colleague names aren't kept; signed Zac. Editable, Copy; nothing is sent. **Email the finance team, call the next
  day** (Zac's rule of thumb, 15 Nov 2026): Step 1 on the cold route ticks who got the email — Finance Director /
  Financial Controller / Finance Manager (`ROLES`, saved as `seq.roles`) — and Call 1 ("did you see my email?") shows
  who to ask for (the most senior emailed) and the opening line (`callScript`: "…I sent you and the finance team an
  email yesterday introducing our FX risk desk; did you get a chance to see it?"; a Monday call after a Friday email
  still says yesterday). **Today tab** (`todayQueue`): every list's steps due today or overdue — calls first (with the
  line), then emails (draft one click away), then LinkedIn — overdue and best leads first, each with Done / Sent; then
  "Start today", up to `START_PER_DAY` (5): companies on a list not started, then the best-scoring leads on no list (Fit
  30+, not out, no "UK" name) — "Email today, call tomorrow" puts it on the Email list and starts Day 0. The lead score's
  reasons are bullets grouped Fits because / Why now / Counts against (`ScoreBreakdown`; folded under "Why this score" on
  cards, open on the company page). **What we can pitch them** (`src/accounts/pitch.js`, `PRODUCTS` / `pitchFor` /
  `pitchLine`): Investec UK's public corporate products (investec.com/en_gb, read 15 Nov 2026 — corporate deposits:
  notice 32/65/95-day, fixed-term, instant access in GBP/USD/EUR for £5m+; FX spot/forwards/options; interest-rate and
  commodity hedging; invoice finance, ABL, RCF, term loans, growth, acquisition/leveraged and asset finance) matched by
  rule to the company's filed facts (cash £5m+ → deposits, £2m+ asks; foreign balances → currency deposits; a currency
  with no hedging → forwards, already hedging → a competing quote; an FX loss £100k+ or a sensitivity → options; bank
  debt £5m+ → rate hedging; commodity niches; buying companies / PE-backed → acquisition finance; facility ending or
  lending changing → refinance; growth 20%+ → working capital (+ growth finance abroad); plant-heavy industries → asset
  finance), each with the fact that triggers it and the product page. No rates quoted, nothing from the bank's records,
  no AI. Company page panel, a Pitch line on My lists cards, export column `what_to_pitch`. FX filings rows now keep
  `cash_gbp` / `bank_borrowings_gbp` (new and re-read filings).
- **For CRM** (Zac, 24 Nov 2026: "in the notes section of each company have a separate one which says for CRM and our
  notes but no hyperlinks etc, who they bank with, all useful info"; `src/accounts/crm.js`, `CrmNote` in
  `AccountsApp.jsx`): beside his own notes (now headed "Our notes") a plain-text block to paste into the bank's CRM.
  **A summary first** (Zac, 25 Nov 2026: "way more summarised, because that's what I'm gonna be reading"; `crmNote`,
  ~7 short lines): the name and CH number; what it does (its first telling sector code in the register's words), size
  (turnover and growth, else the size estimate), staff, owner (UK-owned / part of …, owned from <country> with where FX
  is likely decided, PE-backed); Bank (the debenture holder and since when, the bankers its accounts name when different,
  up to two other lenders — its own other names on the register, NatWest's National Westminster / RBS / Lombard etc., not
  repeated, `sameBank` — facility end, borrowing, cash); FX (the loss or gain with the filing month and the year before,
  the currency and which way, sales abroad, hedging or none named, accounts kept in another currency, subsidiaries'
  countries, borrowing abroad; customs records when nothing else shows FX; led by its FX a year when the finder estimated
  it, "About £3.6m–£7.2m a year (estimate)" — the Full detail has it with its basis); Why now (two at most: a moment, a new FD,
  buying companies, a PE deal, funding, else the first trigger — the FX loss is already above); Contact (a presented
  finance contact only); Pitch (the first three products); then his note. **Full detail** (`crmDetail`, the button
  beside Copy) is the long version: the company
  and its Companies House number, its industry in the register's own words (`registeredActivity`: its telling
  sector codes, at most two, named from `src/accounts/sic.js` — UK SIC 2007, 731 codes — "Butter and cheese production
  (SIC 10512)"; a holding company's from its trading subsidiaries), turnover and growth, staff, latest accounts filed, **who it banks with**
  (the all-assets debenture holder with its type and date, else the bankers its accounts name), other lenders, facility end,
  bank borrowing and cash, the FX (loss or gain with the year before, main currency and direction, currencies, sales abroad,
  hedging or none named, sensitivity, balances, accounts kept in another currency, borrowing abroad, subsidiaries abroad,
  customs), the owner and chain, private equity, where FX is decided when owned abroad, the finance contact, a new FD,
  auditor, buying companies, why now, what to pitch, the source and date, then his own note — "Label: value" lines, no links
  or web addresses anywhere (stripped from his note too), a fact the records don't give left out; built from the page's own
  facts, nothing from the CRM comes back. Open on the company page (Notes panel), under More detail on cards, and a "For CRM"
  button beside "✎ Add note" on Today's list, Research harder and Good leads; Copy puts it on the clipboard. The
  Ownership sample workflow searches its 30 too; logs print "a person" for a person. **Ownership sample** workflow
  (`scripts/ownership-sample.mjs`, read-only, on a push of its files or by hand): the best 30 leads with each source's
  answer side by side, for checking by hand.
- **New leads tab** (Zac, 18 Nov 2026: "make a section which is new leads"; `newLead` / `addedOn` / `NEW_LEAD_DAYS` in
  `format.js`): every company that joined the lists in the last 3 / 7 / 14 / 30 days (7 by default) — the finder's upload
  stamps `first_seen`; an FX filings row counts from its filing date — not contacted, not out, UK-in-name and foreign-owned
  left in their own tabs; highest lead score first, industry filter, Excel export with `added_on`.
- **Sections and Fresh finds** (the sections were replaced by the six tabs on 28 Nov 2026, above) (Zac, 22 Nov 2026, from the architecture review: ~30 tabs were too many on a phone;
  `TAB_SECTIONS` in `AccountsApp.jsx`; **reorganised 24 Nov 2026** — "we need to clear up the top of the dash's names,
  reorganise the leads" — into the five sections he picked, nothing removed): a bar over the tabs — **Daily** (Today's
  list, Good leads, Send-out, Research harder, Call list, Your day), **Find more** (Fresh finds, New leads, Emerging leads, Job
  adverts, Niche search, New money, Alerts, Hidden from filters), **Follow up** (Follow-ups due — the sequence steps, the
  old "Today" tab — Contacted, Email list, Mail list, Email drafts, Outreach), **Learn** (Scoreboard, Niches) and **More**
  (the Accounts list and its sections, P&L sheet, Best fit, Call now, Call today, Hit list, FX filings, FX losses, Hard to
  broker, Foreign-owned, UK in name). Renamed for clarity: Today → Follow-ups due, Simplified dash → P&L sheet, Recent FX
  filings → FX filings, Email generator → Email drafts, the Accounts list's "All" → Accounts list. Tabs show in the
  order `TAB_SECTIONS` lists them (CSS `order`, `tabOrder`); the section is remembered in the browser (the old ones map
  across, `OLD_SECTIONS`), and with none remembered the page opens on Daily; a tab opened from elsewhere brings its
  section. On a phone the bar sticks under the top bar and the tabs scroll sideways. **Fresh
  finds** (`freshFind` / `FRESH_KINDS` / `QUIET_SOURCES` in `format.js`; FitTiming mode "fresh"): the leads few bankers
  have seen, not contacted and not marked yet — new on the lists in the last `FRESH_DAYS` (14; a fresh FX filing doesn't
  count: every bank reads those), found by a job advert / his Niche search / a lookalike / an emerging niche, in a quiet
  niche, or hidden from the usual filters — with a why-fresh filter, a source filter, Fit first, Excel export with
  `fresh_because`, and links to Job adverts, Emerging leads and Niche search.
- **Today's list** (Zac, 22 Nov 2026: "a button … today's list … just the best ranked companies — company name, next to
  it the Companies House, Google it, check for FD, then small buttons: a tick to add to good leads, an X for not enough
  revenue, an orange in the middle which is open and a blue which is call list"; `todaysList` / `TODAYS_MARKS` /
  `markedToday` / `googleCompany` in `format.js`, `TodaysList` in `AccountsApp.jsx`): the first tab of the Daily section
  (so a phone opens on it) — the best leads by lead score he hasn't marked, `TODAYS_LIST` (25) at a time with "Show 25
  more": not contacted, no review / verdict / list on it or on any company in its group, not out, no serious reason not
  to progress, Fit 30+, one per group. Each line: name (company page), industry · turnover · score, the Companies House
  number (plain text, one tap selects it — Zac, 22 Nov 2026: not a link), "Google it" (the registered name) and "Check for FD" (`googleFd`),
  **why it's here** instead of the score (Zac, 24 Nov 2026: "why is it giving me the ones rated 54" — the raw score wasn't out
  of 100: a perfect fit with no news scored about 50, a fresh reason to call took it past 60; now shown out of 100, see Lead score; `whyHere` in `format.js`:
  the two strongest reasons that say something about this company, not the ones nearly every lead shares — "£859k FX loss
  (filed 29 Sept), no hedging · Like your good lead Meridian Research"; the score on hover and on the company page; Research
  harder lines too), then four round buttons —
  ✓ green Good lead (verdict good), ✕ red **Not enough FX (under £5m a year)** (Not a fit: reason "Not enough FX" from 25 Nov
  2026, the desk's measure; "Not enough revenue" — reason "Too small" — before, those marks kept and counted as such in
  Your day), ● orange Open lead (review open),
  ☎ blue Call list (list call), and (Zac, 23 Nov 2026: "add the buttons current client and owned abroad") ✈ purple Owned
  abroad (review abroad: to the Foreign-owned tab) and » grey **Skip** (review `skip`; "Skipped" in the Power Automate
  feed and the Simplified dash, `Skip:` / `Skipped:` heading in the bulk paste). A mark takes the company off and the next
  moves up; Undo for the last one; "N marked today". **What the marks mean** (Zac, 23 Nov 2026: "if the bank had an open
  lead or they were using, I just put them as open" —
  "the skips were either could not find the finance director at all";
  `markClass` in `format.js`, mirrored by `discover.good_leads`): a **new prospect** — Good lead, Research harder (a good lead
  with no contact yet) or Added to mine, and nothing else ("the only good ones are the ones I put in good"); **Open lead** — the bank already has something ongoing with them
  (his own check), not a new prospect; **on a list** with no other mark (call / email / mail) — counted with the already
  open, not new; **not for us** — Not a fit (Not enough revenue …), Owned abroad; **Skip** — no finance director found, no
  judgement of the company. Until that day Open lead counted as good and Call list not at all, so the feedback loop and
  both lookalike searches learned from his first big day's open leads; then for a few hours the call list counted
  as new (his day read several times its real count); now they learn from his Good leads, Research harder and Added to mine only. **Open
  marks are kept** (Zac, 23 Nov 2026, asked whether a per-company record of what the bank already works on belongs here:
  "keep as is"): his own click after his CRM check, nothing copied from the CRM; the site only ever says "Open lead" (never
  why), the day report counts them and never names them, and the learning uses them only in totals by niche, source and
  industry. On this tab the freshness strip,
  alert banner and figures row are left off (Zac, 23 Nov 2026: "when on this page remove the banner at top"), and so is the
  top bar — logo, Market moves, Power Automate feed, Lock (Event leads went with that page, 28 Nov 2026) ("remove the bar at the top which says fx disco and
  market events"; a `daily-view` class on the page body, so the sections bar sits at the very top on a phone). The page
  is **white** (Zac, 23 Nov 2026: "make the page white … the leads today page"): the theme's tokens re-stepped for a light
  surface under `body.daily-view` (Today's list, Good leads, Research harder and Your day; every other tab stays dark), the mark buttons' hues
  darkened to 3:1+ on white (dataviz `validate_palette.js --mode light`; each button keeps its own symbol and label).
  **Your day** (Zac, 23 Nov 2026: "a tracker of what I do each day — the total of leads I've looked through, the good
  leads, the open ones … like a Spotify Wrapped of the day; the sectors that worked, didn't work"; `src/accounts/wrapped.js`
  `dayWrap` / `wrapText`, `YourDay` in `AccountsApp.jsx`; the Daily section's last tab, and "Your day so far →" on
  Today's list): worked out in the browser from his marks' own times — `checks.review_at`, `verdicts.at`, `lists.at`, a
  contact's touches, a sequence step's date, a note's `at` — so nothing new is stored and nothing from the bank's records
  is used; a company counts once, on the day of its latest mark (one marked again later moves to that day; an undone mark
  isn't counted). Shows: leads looked through (the hero figure) with new prospects (good / research harder /
  added to mine) · already open or on a list (open leads, call / email / mail list) · not for us (not enough revenue / owned abroad / other not-a-fit) ·
  skipped (no FD found: left out of the rates); the new-prospect rate (new ÷ new + open + not for us); how he marked them;
  what worked and what didn't land by sector, niche or source (worked: most new; didn't land: 3+ judged and half the day's
  usual rate or less, with the commonest reason); the best find (highest lead score among the new); his new prospects'
  and the rest's average score and median size (is the score pointing the right
  way); pace (first and last mark, leads an hour, busiest hour); calls / emails / LinkedIn ticked in the sequence,
  companies contacted, notes written; the last 14 days as columns (click one to see that day; a table under it), the
  working day before, his average day (days marked in the 4 weeks before), best day and streak (days in a row; an empty
  weekend doesn't break it). Any earlier day by the arrows; "Copy summary" puts the day in a few lines on the clipboard
  (company names only, no notes or people); "Every company you marked" lists them with their mark and time. **Finish day**
  (Zac, 23 Nov 2026: "a button … finish day, then it will compile the report and a document with the good lead names I
  can put on Notion"; a blue button on Today's list — it opens Your day on the report — and on Your day, "Day report" for
  an earlier day; `dayReport` / `reportMarkdown` / `reportHtml` in `wrapped.js`): one document — the day's summary
  (looked through, keepers, keeper rate, best and worst sector, best find, hours worked and pace, what else got done,
  against other days), then every new prospect under its mark (Good leads, Research harder, Added to mine), best rated
  then best lead score first, each with its Companies House link, website, industry, size, score and his
  note; then "Not new prospects": not for us by reason and the skips (no FD found — worth another go) with names, and the
  open leads and the lists counted, never named ("Already open or on a list: 30 (20 open leads, 10 on your call list)"). **Copy for Notion** puts it on the clipboard as formatted HTML with the Markdown as plain text
  (Notion, email and Teams paste it with headings, bullets and links); **Download (.md)** saves `fx-day-<date>.md` (Notion
  imports it); **Good leads in Excel** the keepers with mark, company, number, industry, turnover, score, website, note, time
  marked and Companies House link. Built from the marks like the rest of the page — nothing saved, so any day's report can
  be made again. **The day in numbers** (Zac, 23 Nov 2026: "really in depth — what type of companies, how many I did,
  percentages"; `dayWrap(…).depth` → `depthTables` in `wrapped.js`, `DepthTable` in `AccountsApp.jsx`): the same day cut
  every way, each row with looked at, % of the day, new, open, not for us, skipped and new % (new ÷ new + open + not for
  us; skips left out) — how he marked them (with % of the day), type of company (`industryOf`), size (`SIZE_BANDS`: under £20m,
  £20m–£50m, £50m–£100m, £100m–£300m, £300m+, none filed), lead score (`SCORE_BANDS`: does the ranking agree with him),
  signs of a new prospect (`SIGNALS`: strong FX proof, FX loss £50k+, no hedging named, growing 20%+, £20m–£300m,
  subsidiaries abroad, PE-backed, hidden from the usual filters, sized by its group — new % with and without, and the
  difference in points), niches (top 15), where they came from (`leadSource`), hour by hour, and running totals (this
  week from Monday, this month, all time: days worked, looked at, new, open, new %). The summary leads with the shares
  ("27 new prospects (8%), 264 already open or on a list (75%) …"), the type of company most looked at, the strongest sign of a new
  prospect (3+ judged each side) and the best size band. Shown on
  Your day ("The day in numbers") and in the report as tables (Markdown tables / HTML tables, which Notion pastes as
  tables); on a phone each table drops its minor columns (`minor`) and the meters so kept % stays in view.
  **Notes and Research harder** (Zac, 23 Nov 2026: "a button to add notes. And another button which is good lead but no
  contact info and add it to a research harder section"): every line has "✎ Add note" / "Edit note" (`LineNote`: the
  company's note, store key `notes`, the same one cards and the company page show; shown under the links once saved), and
  a yellow **?** button — review `research` (a good lead in the feedback loop, the lookalikes and `discover.good_leads`;
  "Research harder" in the feed and the Simplified dash; `Research harder:` paste heading). The **Research harder** tab (My
  Daily section; `researchList` in `format.js`, `ResearchHarder` in `AccountsApp.jsx`): those companies newest mark first,
  not on a list, not contacted, not out — the same line plus a Google search for finance people on LinkedIn (a search
  link, never fetched), the note, and ☎ Call list (found a contact), ✕ Not enough revenue, » Skip, ↺ back to Today's list;
  Excel export with the notes.
  **Rated good leads and the Good leads tab** (Zac, 23 Nov 2026, after his first big day — 5 good leads a day to 30, "straight
  off the scanner as opposed to a G Sheet": "when you click the green add to lead button, it will offer me a 1-3 button so I
  can rank how good it is … on the good lead section we will take the lead and write a description, use key findings that we
  found in the company, ie the facts say new finance director … a Gemini search dedicated to each lead finding if it's the
  ultimate parent"). ✓ on Today's list asks "How good?" — 1 ★ worth a call, 2 ★★ good, 3 ★★★ one of the best (`RATINGS`) —
  and saves Good lead with its `rating` (POST `{company_number, verdict: "good", rating}`; the bulk paste takes `rating` too);
  a lead put on a list, Research harder or Added to mine is rated on its own (POST `{company_number, rating: 1–3 | null}`:
  kept on its `verdicts` entry with no verdict, so it isn't a new mark), and re-rating keeps the time it was judged (Your day
  doesn't move it). Stars beside "Good lead" on cards and the company page. The **Good leads** tab (Daily section, after Today's list, white
  like Today's list; `goodLeadsList` / `goodMarkOf` / `GOOD_MARKS` in `format.js`, `GoodLeads` in `AccountsApp.jsx`): every
  new prospect (`markClass` good), best rated then newest, filters by mark and rating, each **written up** (`leadBrief`:
  rule-based, no AI — a few sentences, "Skylark Charter Services is a transport, logistics & freight business with £48.0m
  turnover (up 54% on the year before), UK-owned. New finance director: … Its accounts show a £96k FX loss …, USD as its main
  currency and 62% of sales abroad — and no hedging named.", then the key findings each linked to its filing: size, new
  finance director, finance contact, FX loss / gain, main currency, hedging, sales abroad, subsidiaries abroad, borrowing in
  another currency, customs, buying companies, private equity, why now, bank, owner and the chain up to it, where FX is
  decided, few bankers see it, niche — what the records don't say is left out); **why it's a good lead** on top (Zac, 24
  Nov 2026: "add a description like why they're a good — ie FX loss things which makes them a good lead"; `whyGood` in
  `format.js`, rule-based): the FX first — the loss, the year before, hedged or not ("It lost £96k on currency in the accounts
  it filed on 28 Sept 2026, with no hedging named — the clearest need for forwards."), sales abroad and the currency, the
  risk figure the accounts give, accounts kept in another currency (else what the filings show) — then why now (new FD,
  buying companies, private equity, a moment), size and growth, subsidiaries / borrowing abroad, UK-owned or deciding here,
  hidden from the usual filters and the good lead it's like; nothing the records don't show, so a lead with none shows the
  brief as before. The card shows it with the brief's first sentence (`about`: who it is) and the key findings; Copy brief, the
  Excel (`why_good`) and the Finish day report (on screen, Notion copy, .md, its Excel) carry it too; the stars, website,
  Google / FD / "Who owns it?" links, Copy brief, the note, Excel export (rating, why it's good, brief, key findings, owner). The owner is `ownership(r)`, so the
  daily owner search's answer shows once it has run — it searches the good leads and only them (`--first good_leads.json
  --only-first`, Gemini with Google Search, the owner confirmed on the page it cites or by a search of our own). The Finish day report and its Excel carry each new prospect's rating and brief, best rated first.
  **Top 20** (Zac, 25 Nov 2026: "we also want it to rank top 20 best leads"; `topGoodLeads` / `topGoodScore` / `TOP_GOOD` /
  `topGoodLine` in `format.js`): the Good leads tab opens on **Top 20** — his good leads not contacted and not out, ranked
  by points, each with its reason ("Why it's #1: Your rating ★★★ +30 · Score 100 of 100 +40 · UK-owned: … +15 · …"): his
  stars (★★★ 30 / ★★ 20 / ★ 10; not rated 10, Research harder 5), the lead score out of 100 × 0.4, who owns it and where FX
  is decided (`ownership` — the accounts, the registers and the morning's owner check — with `financeSeat`'s lean:
  UK-owned +15, or −10 when its accounts say the group runs treasury; owned abroad but decides in the UK +5; owned abroad,
  unclear −10; likely run from abroad −25), size for the desk (+10 £20m–£300m or £5m+ FX a year; −10 under £20m with FX
  under £5m), why now (a recently filed FX loss +10, a new FD +10, else another timely reason +5; at most 20) and a named
  finance contact +5. A contacted one drops off and the next moves up; Excel with rank, points and why. Rule-based; the
  weights are logged here to be recalibrated against what he calls. The white Daily pages' gain / loss colours are darker
  steps of the same blue / red (6.3:1 / 5.8:1 on white).
- **A fourth star (Extra good) and points of contact on every good lead** (8 Dec 2026). Zac: "when its a good leed we want
  to add another section which is 4 starts extra good and evrey time we click good leed we fill in how many points of
  contact it has like a drop down, ie email + 2-3 phone numbers or just email and 1 phone number".
  - Ratings now run 1–4; four stars is **Extra good** (`RATINGS`, `MAX_RATING` in `format.js`, `RATING` in the API).
    Stars show four places (★★☆☆). Old ratings keep their number.
  - **Good leads → Extra good ★★★★**: a tab of the four-star leads, ranked by the Top 20's points. The All view has a
    "★★★★ only" filter, and "★★★ and up" now includes them.
  - **Points of contact** is a dropdown: Email + 2–3 phone numbers, Email + 1 phone number, Email only, 2–3 phone numbers
    with no email, 1 phone number with no email, None found yet.
    - Pressing ✓ on Today's list, the niche block included, now asks for it first; the 1–4 buttons stay greyed out
      until it's picked.
    - The company page's Good lead button asks for it first too: the mark is saved once it's picked.
    - It also sits next to the stars on every Good leads card and on the company page, to change later.
    - It is saved on the verdict as `contacts`: a key from `CONTACT_POINTS`, never an email or a number (those stay in
      Cognism). It is set with the verdict (`contacts`) or on its own (`{company_number, contacts}`).
    - It is in the Good leads Excel as "Points of contact".
  - Top 20 / ranking points: four stars +40 (3: +30, 2: +20, 1: +10, unchanged).
    - Points of contact: email + 2–3 phones +10; email + 1 phone or 2–3 phones +6; email only or 1 phone +3; none −5.
    - More ways in, an easier call. To be recalibrated against what he calls.
- **Remove from Sent out, and Add 30 more** (9 Dec 2026). Zac: "I want a button where I can remove leads off my sent out
  list. Also add 30 more good leads to the send-out".
  - Every row on **Sent out** has **Remove from Sent out**, with a confirm. A hand-sent gift comes off its hand list
    (`sendout_unhand`, which was the "Not sent" button, hand-sent rows only). One from a week marked sent comes out of
    that week (`sendout_unsend`, new). Either way it's back on Good leads and the send-out picks.
  - **Send-out** has **Add 30 more** on an unsent week. It's the next best 30 by the same `sendoutPick`, with the same
    checks: not gifted, not in a gifted group, address and FX seat. They're saved with `sendout_more`.
  - A week holds at most 60 (`SENDOUT_WEEK_MAX`). The weekly pick itself stays 30 (`SENDOUT_COMPANIES_MAX`).
  - This week's (2 Dec) went to 60 the same day.
- **On a send-out list means off every other list** (8 Dec 2026). Zac: "any on send-out lists, remove off the others; we
  have clarified this before".
  - `onSendout` (AccountsApp, `coveredBy`) covers companies gifted already (Sent out) or on this week's send-out, plus
    every company in the same group or with the same name before "Holdings / Group / Ltd".
  - Those companies are left off every Good leads view (All, Top 20, Extra good, My open leads, Not on your sheet,
    Targeted) and his Call, Email and Mail lists. Each list says which it left off.
  - Before this, Good leads dropped only the exact gifted company, and the lists dropped none.
  - Follow-ups (Contacted) keeps them: chasing a gift is what that list is for.
  - At the time, it hid 63 good leads: 60 gifted or on the send-out, plus 3 group companies of ones on the send-out.
  - Jacobs & Turner (gifted 26 Nov) was taken off the Call list by hand.
- **Just an email, exported at the end of the day** (8 Dec 2026). Zac, after the Power Automate attempt and two agents
  talking to each other proved too much: "it's just too much hassle — if I found companies that would be good for just
  an email, then just export that list at the end of the day".
  - Today's list has a fifth mark, **✉ Email list (just an email)** (`TODAYS_MARKS`). It puts the company on the Email
    list (Pipeline) and takes it off Today's list; Undo takes it back off.
  - Every Good leads card has **✉ Email list**, a toggle.
  - **Pipeline → Email list** has **Today's emails for Copilot**: everything put on it today, as the same Copilot sheet as
    Targeted. That sheet has company, name, an empty Email address column for Cognism, subject and the intro email, and
    the instructions are copied too. **All for Copilot** does the whole list.
  - `copilotSheet` is shared by both. Copilot drafts; he checks and sends (Priority 15).
- **Contact coverage: his four labels** (8 Dec 2026). Zac put a "Contact Coverage Summary" on Notion (his CRM list grouped by
  the contact details each lead has) and said "change the dash to reflect this".
  - Points of contact now offers his labels (`CONTACT_POINTS`):
    - 🟢 Direct: email + mobile, and email + mobile + office;
    - 🟡 Switchboard: email + office / landline;
    - 🟠 Email outreach only;
    - 🔴 Phone outreach only;
    - None found yet.
  - The first set's keys (email + 2–3 / 1 phone numbers, phones only) still read, rank and show; they just aren't
    offered any more.
  - Good leads has a contact filter row: Direct / Switchboard / Email only / Phone only / None / Not set, with counts, on
    top of whichever view is open.
  - Ranking points: Direct +10, or +12 with an office line too; Switchboard +6; Phone only +4; Email only +3; none −5.
  - The 46 of his 56 businesses that are on the dashboard were set from his page: the label only, never a name, email or
    number (as with his open-leads sheet: company numbers only).
- **Rugby clubs as a second Today's niche** (8 Dec 2026). Zac: "put it on today as a today's niche".
  - `TODAYS_NICHES` in `format.js` is now a list, and Today shows one block for each, newest first: rugby clubs, then
    subsea.
  - Rugby has no customs search (clubs trade no goods). Its block takes the leads whose company name says rugby / RFC /
    RUFC / RLFC (`nameWords`), as well as those the finder files under "Rugby clubs" from tonight.
  - Three clubs already on the lists show at once.
  - `useTodaysNiches` reads the Niche searches once for every niche that has one.
- **Today's niche on the Today page** (8 Dec 2026). After the marine robotics & subsea niche went in (docs/lead-sourcer.md),
  Zac said: "Add a section on today". Then, of the first version (a plain list in a box): "Its not layed out the same as
  the other leeds". So it is now a block at the top of Today's list, above the Ranked / Blocks switch, in both modes.
  - **Today's niche: Marine robotics & subsea technology** uses the same rows as every other lead: score, trigger, facts,
    Google it / Check for FD, a note and the mark buttons. A mark takes a company off, as everywhere on Today's list.
  - **Leads on the lists come first**, by lead score: those the finder filed under the niche, and those the niche's Niche
    search shows trading the kit.
  - **Then the sized traders not on the lists yet**, marked **New**, in the same row. Their trigger line is their customs
    record: imports / exports, the kit's share of what they declare, and months trading. The rest of the row is their
    industry, turnover, accounts and any FX proof. The name opens Companies House, since they have no page yet.
  - 15 of each are shown. The note links to all of them on Sources → Niche search; with no search yet, one button asks
    for it.
  - The niche is one constant, `TODAYS_NICHE` in `format.js`: its name, its codes as a search, and the note. Change it
    to point the block at another niche. `nicheBlock` picks the rows.
- **Target, and Export for Copilot** (7 Dec 2026). Zac: "a button on each of the cards saying target which will move it to a
  targeted section, and also a button at the top which will export the company names, contact info, i.e. the email, and
  instructions to send these for Copilot".
  - Every Good leads card has **Target**. A targeted company moves to **Good leads → Targeted** and off My open leads and
    Not on your sheet; pressing it again takes it back. Stored as the `targets` key `{number: at}`, set with
    `{target: {company, on}}` and read with `?view=targets`.
  - **Export for Copilot** on Targeted saves a sheet: company, number, first and last name (and where the name is from),
    an empty Email address column, subject and email. The email is the intro template, as on the card.
  - It also copies instructions to paste into Copilot with the sheet: draft each email in Outlook, keep the lines as
    written, add his signature, and **send nothing**, leaving them all in Drafts for him to check and send (Priority 15).
  - No email address is stored on the page (Priority 12, and Cognism's data stays in Cognism). He fills that column from
    Cognism.
- **A call script and a no-gift intro email on every good lead** (7 Dec 2026). Zac sent the email he sends after a gift
  and his own call script: "we haven't sent a gift to these people … quite broad".
  - Each Good leads card, My open leads included, has **Call script** and **Intro email (no gift)**, each with Copy.
  - The script (`callsheet.js` `phoneScript`) is his, tidied: open, permission, why I'm calling, ask, close. "Why I'm
    calling" is filled from the company's records: its growth (10%+), its FX loss (£10k+), its bank, and a parent abroad
    with the "is FX done here or by the parent?" question. A hook with nothing behind it is left out. "Spoken to my
    colleague before" stays a [bracket], because the CRM isn't read.
  - The email is a new template, `intro`, now the first email on the cold route (`STEP_TEMPLATES.cold[1]`).
    Zac: "on the rest, customised", then "remove the FX loss line, just keep it broad … if you see owned abroad, put it
    as a notification, like find out where FX is decided, and put it in the email". It carries one line from the
    company's own accounts, its growth (10%+), and never the FX loss. Later the same day Zac sent an email he'd written
    ("we want the emails like this, the format was off for the other ones"), and the intro became his wording exactly:
    one line a sentence with no blank lines, the subject "Quick question, [first name]", "Best, Zac", and no growth line. For a company owned abroad, it also asks "are your
    FX decisions made here in the UK, or by the group?", and the card shows a flag: "Owned abroad — find out where FX is
    decided". 34 of the 100 on his sheet are owned abroad.
  - Both take the contact's first name the way the send-out does: his note, else the finance contact or the register's
    people. That gives a name for 97 of the 100 on his sheet. Nothing is sent.
- **Good leads → My open leads and Not on your sheet** (7 Dec 2026, later). Zac: "I want this list as well so it's
  clearer, also make a tab which is in good leads but not on the sheet I sent you". The store's `base` key holds his
  sheet's company numbers, `{numbers, at}`. `{base_set: [numbers]}` replaces it whole, `?view=base` reads it, and nothing
  else from the export is kept.
  - **My open leads**: his good leads on that sheet, ranked by the Top 20's points. This week's send-out, and any company
    in the same group, is left off; gifted ones are on Sent out as everywhere. "Same group" is the register's group
    (`groupKey`; a send-out company the finder's list doesn't hold counts as its own group), or the same name once the
    legal and group words are dropped ("Whitfield Group Holdings" and "Whitfield Group Ltd", which the register may not
    link).
  - **Not on your sheet**: good leads the sheet doesn't have, so he can add them to his base or take the mark off. Ones on
    this week's send-out are labelled.
  - My open leads opens on **Best 30**, the top 30 of that ranking, with **The rest** beside it, numbered on from 31
    (Zac: "a button which picks the best 30, then under that a tab which says the rest").
  - My open leads has a paste box for the next export. It saves the matched company numbers. Any company on the sheet
    that isn't yet a good lead becomes one, with an Open or Skip mark over it cleared: he says every lead on it is a good
    lead.
- **Good leads = his base, ranked in full; no separate Open leads list** (7 Dec 2026). Zac sent his open leads to rank
  and list. A Pipeline → Open leads list went up that morning, then came out: "every single lead that's on the list I sent
  you is obviously gonna be on good leads, because the good lead section is the ones that I've added in my base". He
  chose one place, Good leads. The 11 companies from his export that weren't counting as good leads (3 had an Open or
  Skip mark over them) are now marked Good lead. "All" on Good leads is ranked best first by the Top 20's own points
  (`rankGoodLeads`: his stars, the score, who owns it, size, why now), with "Why it's #N" on every card and the rank in
  the export. Only company numbers came from his export; no names, statuses or record ids were stored, logged or
  committed. Of the 100 export companies on the page, 24 were already on Sent out. 17 of his good leads weren't in the
  export, so he may not have added them to his base yet.
- **Send-out: a checked address per company, used everywhere** (3 Dec 2026, night). Zac asked that the dashboard use the
  addresses checked against each company's own website, not only the Companies House registered office (which lacked a
  floor or unit for several, had one postcode wrong, and named a holding company instead of the trading one). The store's
  `sendout` key now keeps `addresses` ({number: {company_name, team, address_1, address_2, postcode, city, note, at}})
  beside the batches; `{sendout_address: {company, address | null}}` sets or clears one, and every batch change keeps
  them. The Send-out tab shows the saved address (with the registered office beneath it and where the address came from),
  an "Edit address" box on this week's unsent list, and the Cedar sheet and message use it (`sendTo`, `cedarRow`'s `to`).
  A saved address counts as checked, so its registered office's warnings no longer swap the company out.
- **Send-out names: read his notes the way he writes them, then the register** (3 Dec 2026, late). Zac: "names on
  everything". His notes put the name first ("Firstname Surname great lead …"), mid-sentence with no role, next to a
  role in lower case ("fd is Firstname surname"), or as an email name ("fc is first.last"). `contactFromNote` now trusts
  a name written with two capitals, or one starting with a known first name (a short list of non-English first names
  added), and skips "-ed"/"-ing" words and auditors' and banks' names; surnames that are also words ("Banks") count
  only when capitalised. Where no note or FD names anyone, `officerOnRecord` takes the register's people already on the
  row (`finance_contact_clues`, `lead_director`): the company secretary who's also a director (most often the finance
  lead), then the secretary, the director who signed the accounts, the lead director. The box says which ("from the
  register: company secretary and director"), so it's never passed off as an FD. This week's 30: 29 named.
- **A name from his notes must start with a known first name** (3 Dec 2026, evening). The first export with names had two
  read wrongly from his notes ("Barclay if …", "contacted before …" next to a role). `contactFromNote` now takes a name
  from a note only when its first word is a common first name (`FIRST_NAMES` in sendout.js); an unusual first name stays
  blank for him to fill, since blank beats a wrong name on a gift. Names on the record (the register, the accounts) are
  read as before.
- **Send-out names: the FD on each good lead's record too** (3 Dec 2026). Zac: "all of my good leads have FDs named
  apart from one — why have leads on send-out not got names?". `contactFor` took only his note or a presented finance
  contact; it now also takes a new FD from the register (`lead_flags.fdWhy`, a name at the start of it) or the accounts
  (the sentence `new_fd_in_accounts_evidence`: a name by the role, or "<name> was appointed"; a full first name only, not
  an initial), labelled "the FD on its record". The exports he'd sent were made before names were
  added at all (2 Dec, night).
- **One paste makes Sent out exactly his sent list** (3 Dec 2026). Putting wrongly logged companies back one at a time
  "doesn't let me". A box on Sent out takes his whole sent list (names, numbers or Cedar rows): it shows how many go back
  and how many are added, then POST `{sendout_hand_exactly: {week, companies}}` keeps only those on every hand list
  (the rest back on Good leads and pickable again), adds any missing to last week's, and leaves weeks the tab picked
  and he marked sent as they are.
- **Send-out never shows a company sent before, even in a week marked sent** (3 Dec 2026). Zac: "I can literally see
  companies off our sent list". A week marked sent listed all its companies, sent-before ones included (and could no
  longer swap them), and that night's week had been marked sent before "Mark gifts sent" asked first. The list and the
  Cedar sheet now always leave out a company logged by hand (any week, this one too) or sent in another week
  (`sentOut` with the shown week's own mark ignored), say how many were left off, and the re-check swaps them on an
  unsent week; on a sent one the red note says to press "Not sent yet" to refill.
- **Sent out page; good leads already gifted leave Good leads; names from his notes** (2 Dec 2026, night). Zac: "I want
  30 leads of my good leads sheet … I DON'T want any of the leads I have already sent out to on this new list … remove
  them off good leads, give them their own page" and "why hasn't it got names — all my good leads in the notes have
  names". `sentOut(batches)` (sendout.js): every company sent a gift (a week's hand list, or a week marked sent).
  **Sent out** (Good leads section, `SentOut`): those companies by week, with **Not sent** to put one logged by mistake
  back (POST `{sendout_unhand: {week, company}}`, which also clears it from any week's swapped-out list so it can be
  picked again). Good leads, its count and the Top 20 leave them out. The send-out batches are now loaded once for the
  page (`Accounts`) and shared by the three views. Send-out never lists or exports a company already sent, and its
  re-check swaps any out. "Mark gifts sent" now asks first, and a week marked sent says so in red with "Not sent yet",
  since a marked week can't be swapped (a second export that night came back unchanged). The contact's name on the
  sheet: what he types on the tab, else a name next to a role in his own note on the company (`contactFromNote`:
  "Sam Whitfield FD", "head of finance Jo Bloggs", any case), else the finance contact on the record
  (`presentedContact`, never a guess), with "from your notes" / "from public record" beside it. Nothing new is saved.
- **Send-out: a foreign group's UK arm needs a UK bank of its own** (2 Dec 2026, late). Zac: "fix this issue
  immediately, make no mistakes". A US-listed group's UK arm got into the batch: its accounts are a scan (nothing read)
  and it has no bank charges, so the finance-seat lean stayed "unclear", not "abroad". `sendoutCheck` now also turns
  away a company owned abroad unless a UK bank deals with it in its own name (`ukBankOwn` in `control.js`: its main
  bank, the accounts' bankers line or a bank holding a charge; Investec doesn't count) or the lean says the UK; and
  always when its accounts say the group runs its treasury, FX or cash pool (`runFromUk(...).groupRun`). Checked
  against that week's batch on Companies House: every foreign-owned company kept had its own UK bank charge; the one
  turned away had none. The tab's re-check swaps it out on the next open.
- **Send-out: the pick checks each address and gets new ones** (2 Dec 2026, evening). Zac: "the whole point of this
  exercise is to build a system that can pick 30 of them, confirm they've got the right addresses; if they haven't, it
  will get new ones". The first batch of 30 had six companies registered at an accountant's, a solicitor's or a
  registered-office service (postcodes shared by 120 to 74,000 companies — the tab flagged them but still picked them),
  two with no accounts online since 2021 and a US-listed group whose FX runs from the US. `sendoutCheck` now turns a
  good lead away for: an address flag (`addressFlags`: none, care of, a PO box, a postcode shared by `SENDOUT.sharedMin`
  (40)+ companies), no accounts filed for two years (`SENDOUT.staleDays`, from `accounts_filed_on`), or FX that leans to
  group treasury abroad (`financeSeat(...).lean === "abroad"`). `sendoutPick` skips those for the next best, and the tab
  re-checks this week's unsent batch once it loads, swapping any that fail (a batch picked before the check, like the
  first one, is fixed the first time the tab opens). Business parks shared by 40+ companies are turned away too — the
  price of not sending gifts to accountants.
- **Send-out: 30 a week, and weeks sent by hand** (2 Dec 2026). Zac: "pick our best 30 leads … I've just uploaded the
  last week send out so you wanna make sure the list isn't including any of these companies and also move those leads …
  to the last week send out tab". The weekly batch is now 30 (`SENDOUT.n`, the store's limit already 30). A new
  **Add a send-out you did by hand** box on the tab: paste the companies (names or numbers a line, rows of the Cedar
  sheet, or the sheet copied as one run of text — `matchSent` searches every listed company's full name, longest first,
  in what the usual matcher misses), pick the week (`handWeek`: this week's until its batch is picked, else last week's),
  and it's saved in that week's **hand** list (POST `{sendout_add: {week, companies}}`), apart from the week's picked
  `companies`, and shown under the batch as "Sent by hand". Those companies are never picked again (`inBatches`); any
  already in this week's unsent batch are swapped out for the next best; a week with only hand-sent gifts still gets its
  batch picked. The week list says "(last week)" and "sent by hand". Why: the week of 25 Nov's gifts went out by hand
  before the tab picked anything, so it didn't know them. Review fixes the same evening (Qodo, #179): the hand list
  instead of merging into the picked batch (which left sent companies "to send", or blocked the week's pick), a failed
  save keeps the pasted text and says nothing saved, "&" and "and" read alike, and a batch saved the first way
  (`by_hand`) reads as hand-sent (`sendoutBatch`, in the page and the API).
- **Weekly gift send-out — the Send-out tab** (Zac, 27 Nov 2026: "pick on Wednesday evening 15 of my good leads and get their registered address; once I enrich, add
  the contact name"; he chose a dashboard tab over a Notion page; `src/accounts/sendout.js`, `SendOut` in
  `AccountsApp.jsx`, Daily section, white): from Wednesday 18:00 UK time (`sendoutWeek`, summer time included) the first
  time the tab opens it freezes the week's batch — 15 of his good leads (`SENDOUT.n`) in the Top 20 order
  (`topGoodLeads`), none contacted, out, already in a batch (picked or swapped out — `inBatches`), already gifted from
  the Mail list, and one per group (`sendoutPick`) — saved in the store (key `sendout`, `{batches: [{week, picked_at,
  companies, skipped?, sent_at?}]}`, company numbers only; GET `?view=sendout`; POST `{sendout: {week, companies}}` —
  the first save of a week wins, so two devices can't pick two batches — `{sendout_swap: {week, out, in}}` and
  `{sendout_sent: {week, sent}}`, `applySendout` in `api/accounts.mjs`; a year of weeks kept). The first batch is the
  week of 2 Dec 2026 (`SENDOUT.firstWeek`, `sendoutLive`: the tab went live after the 25 Nov gifts had gone out by hand);
  before it the tab shows what it would pick and saves nothing, so no good lead is used up. Each row: the registered
  office (`registered_address` + `postcode`) split into the Cedar sheet's Address 1 / Address 2 / City / Postcode
  (`splitAddress`: county and country dropped, a short "Unit 3" joined to its street, CH's repeated premises once) with a
  flag when it's probably not where the team works (`addressFlags`: care of someone, a PO box, no address, or a postcode
  where `SENDOUT.sharedMin` (40)+ companies are registered — an accountant's or a registered-office service; 26 Nov 2026
  two of fifteen hand-picked addresses were wrong). The count comes from the nightly pass over the register
  (`bulk.scan(registry=…)` counts companies per postcode → `enrich_tracked`'s `postcode_companies` → `rank-leads.mjs`
  saves those at 40+ as `leads/ranked.shared_of`). First / Last name boxes for the names he finds in Cognism — kept in
  that browser tab only (sessionStorage), never sent to the site: what Cognism returns stays there. Swap takes a company
  out (never picked again) and brings in the next best; Mark gifts sent dates the batch; the Cedar sheet exports the 12
  columns (`CEDAR_COLUMNS`, `cedarRow`) with each card's message filled ({first_name}, {team} — `teamName`, the company
  as people say it, Topco / Bidco dropped — {owner_first}; editable per row). His own name, email, phone, the gift and
  the message template are kept on his device (localStorage), never in the repo or the store.
- **Simplified dash tab** (Zac, 20 Nov 2026: "company name, CH number, type of company, P&L sheet style … change nothing
  in how it works, just how it looks"; `SIMPLE_COLUMNS` in `format.js`, `SimpleDash` in `AccountsApp.jsx`, the Sheet's
  own `SheetView` with other columns): the Accounts list's leads (not contacted, not out — nothing re-scored), best lead
  score first, as a P&L-style grid — Company, CH number, Type of company (`industryOf`), Turnover, Prior year, Growth,
  Cost of sales, Gross profit (turnover − cost of sales, only when both filed), Gross margin, FX gain/loss, Cash, Bank
  borrowing, Net assets, Staff, Score; blanks where the accounts don't say; search, type-of-company filter, sortable
  headers, Excel export of what's shown. **Status buttons** on each row (Zac, 20 Nov 2026: "add a button, open lead, added
  to mine and owned abroad"; `REVIEW_BUTTONS`, POST `{company_number, review: "open" | "mine" | "abroad" | null}`, kept
  in the `checks` store item beside the CRM tick as `review` + `review_at` — his own click, no reason kept): one at a time, beside the CH number (Zac, 20 Nov 2026: "put the buttons next to the ch number and when i click
  the button take it off the main sheet and put it on its own list"; `SheetView`'s `actions.after`). The dash opens on **To
  check** (nothing marked); a button moves the company to its own list — **Open lead / Added to mine / Owned abroad** tabs
  with counts, each exported on its own; clicking the lit button sends it back to To check. **Owned abroad** also puts the
  company in the Foreign-owned tab and out of the Accounts list.
- **Moments (Excel) on Today** (8 Dec 2026). The Power Automate import wouldn't go through at the bank (likely blocked), so
  Zac: "the easier way is if I just export an Excel sheet then run it through the two agents".
  - Today's list's header has **Moments (Excel)**, with Today / Last 3 days / Last 7 days (Mondays start on 3).
  - It saves the moments as a sheet: date, moment, company, number, what happened, source, status, lead score, niche,
    industry, turnover, website, and the dashboard and Companies House links.
  - It reads `?view=moments` behind the Accounts password: the same rows as the feed's moments view. `moments` and
    `statusOf` now live in `api/moments.mjs`, shared by both.
  - He runs the sheet through his own Copilot agents; nothing is sent from here.
- **Moments for a morning workflow** (8 Dec 2026). Zac, building a Copilot Studio workflow: "I want to create a workflow
  when my dash will send over leads like a new FD or recently bought out or anything we deem".
  - The feed has a second view: `GET /api/feed?key=…&view=moments[&days=1..31][&all=1][&format=csv]` (`moments` in
    `api/feed.mjs`). The Power Automate feed panel has **Copy moments URL**.
  - Each row is one moment for one company: `MOMENT_KINDS` — a new FD (the register or the news), a finance director
    advertised for, bought by private equity (register or news), bought from abroad, bought another company, a funding
    round, a bank switch, PE debt, an FX-provider charge, expanding abroad (news).
  - It reads the `alerts` and `deals` items from the last `days` (default 1). Each row carries its date, what it is, the
    headline, the source link, and the lead's status, score, niche, industry, turnover and website from `feed/all`. It
    links to the company page and Companies House.
  - Order: best moment first, then the lead score. Companies he has already handled (contacted, open, added to his,
    owned abroad, skipped, not a fit) are left out unless `all=1`. Any with a winding-up petition are always left out.
  - Pull, not push. His workflow reads this on a schedule, rather than the dashboard calling the workflow's "When a
    HTTP request is received" trigger.
    - That trigger, set to "any user in my tenant", needs a sign-in token from the bank's Microsoft tenant, which the
      dashboard can't get without the bank's IT registering an app.
    - Set to "anyone", it would open a public way into the bank's tenant, and the dashboard would have to keep the
      bank's endpoint.
    - Pulling keeps data going one way, out, with the feed's own read-only key, and nothing of the bank's stored here.
  - The flow decides what to do with the rows: a Teams post or an email to himself, a task, a draft. Nothing goes to a
    company (Priority 15).
- **Power Automate feed** (Zac, 21 Nov 2026: "take all of the accounts in our site and we'll check them all" — his CRM
  check runs in a Power Automate flow at the bank): GET `/api/feed?key=…` (`api/feed.mjs`, `functions/api/feed.js`) — every lead on
  the site, flat, best lead score first: the daily ranking's `feed/all` (`ranking.js` `feedRows`, saved by
  `rank-leads.mjs`: Accounts list + FX filings companies, lead score / fit / now, niche, industry, SIC, turnover, postcode,
  website) then the Emerging leads companies not in it, each with its status from the page's own marks (`statusOf`:
  Contacted / Open lead / Added to mine / Owned abroad / Good lead / Not a fit / To check); ruled-out leads left out unless
  `include_out=1`; `status=To check` (or `to-check`) keeps one status, so a flow loops over `body('HTTP')?['rows']` with no Parse JSON / Filter array; `offset` / `limit` (≤ 20,000, `next_offset`), `format=csv`. **Its own read-only key**, never the
  Accounts password: `feedKey` = HMAC of the password and the store's `feed/salt`; the page's **Power Automate feed**
  button (`FeedButton`, GET `?view=feedkey`) shows the URL to paste into the flow's HTTP step, and **New key** (POST
  `{feed_key}`) retires the old one. Data only goes out: nothing from the CRM comes back through it.
- **Key points** (Zac, 16 Nov 2026: "the key points on the cards need to be summarised — looks like a lot of info"):
  `keyPoints` in `format.js` / `KeyPoints` — at most four one-line points on every Accounts and FX filings card and at
  the top of the company page: Why now (`timelyReason`, else "a good fit to work in the sequence"), FX (loss, own
  currency, forwards / no hedging named, share of sales abroad — else the customs record), Decides (`financeSeat`;
  "UK-owned", PE sponsor), Pitch (the first two of `pitchLine`), plus Score / Fit / Now. The FX strip, score breakdown,
  chips, call prep and notes editor sit behind "More detail" (a saved note stays shown).
- **Call today tab** (retired 28 Nov 2026 with the six tabs — Today covers it; what follows is how it worked) (Accounts page, first tab; `callToday` / `CALL_RULES` in `format.js`): the day's 25 across the
  Accounts list and the Recent FX filings list (its candidates precomputed at save as `filings/calls`, `filingsCalls`
  in `api/accounts.mjs`, GET `/api/accounts?view=calls`): turnover £20m–£300m (filed or group) or £5m+ FX a year under
  £20m (`deskSized`), filed FX proof 50+, not
  qualified Out, and an FX loss of £50k+ in accounts filed in the last 6 months or a trigger; confirmed finance
  contacts first, then likely, then "ask for the FD", each by FX proof (owned abroad lower) + 30 for the loss + 15 for
  a trigger. Every pick lists why; Contacted drops it and the next moves up; CSV export. Every CSV export (Accounts,
  FX losses, Call today) starts with `company_and_fd` (`companyAndFd`): "ACME LIMITED – Jane Smith, Finance
  Director", or "ACME LIMITED – ask for the Finance Director" — one cell to copy. "Export for Cognism" (Accounts, Call today, FX
  losses; `cognismRow` / `COGNISM_FIELDS` in `format.js`): company, domain, company number, postcode, the presented
  finance contact split into first / last name with job title and a linkedin.com/in URL found by the searches, else
  the role to find — the columns Cognism's upload matches on, with plain headers ("First Name", "Website") and blank
  Email / Direct Phone / Mobile / Notes columns to fill in. Every export is an Excel file (`apps/web/src/accounts/xlsx.js`,
  no library: one sheet, bold frozen header with a filter, text as text — nothing runs as a formula, company numbers
  keep their leading zero — figures as numbers), Nov 2026: a CSV opened in one column and garbled £ / – / ✓. Zac enriches it in Cognism on the bank's licence; what
  Cognism returns stays there and is never loaded back into this system.
- **FX losses tab** (Accounts page; the "Recent FX loss" figure at the top opens it; Contacted button and CSV export
  with each company's email draft; `lossRows` / `filterLosses` / `sortLosses` in `format.js`): every company whose
  latest accounts show an FX loss — the main list's (finance contact, company page) and the Recent FX filings list's
  not on it yet (`filings/losses`, written by `filings-store.mjs put` with `filingsLosses`, GET
  `/api/accounts?view=losses`) — biggest first; filters for size (£50k+ by default), a £20m–£300m button (filed or group turnover in the core band; a size estimate alone doesn't count — `inCoreBand`), filed in the last 6 months, no
  hedging named in the accounts, worse than last year; sorts by loss, share of turnover, newest, growth. Each loss links
  to its accounts; figures the sense checks cleared never appear; contacted companies stay in the Contacted tab.
- **Email generator** (`apps/web/src/accounts/email.js`; the Accounts page's "Email generator"
  tab: the cards stay as they are, and "Email generator →" at the foot of each card — accounts,
  filings and the company page — takes the company there, newest first, its draft in an editable
  box with Copy / Reset / Remove, kept in that browser; also the `email_draft` CSV column): Investec's master
  cold email, filled from the company's filings. Only the first two paragraphs change —
  first name (a presented finance contact, never a Guess or an initial), the company's
  name shortened naturally, regions abroad from the turnover note (else places from the
  currencies in the accounts), the currency pair (main currency unless only the niche's
  default, forwards, currencies in the accounts, regions), and the opening of the second
  paragraph (paying overseas suppliers / sales from overseas / trading activity). The
  Investec paragraph, the Tuesday-or-Thursday ask and the sign-off never change. Golden
  rule: researched, not invasive — forwards, lenders, borrowings and FX gains guide the
  hook but are never quoted back; what the filings can't support stays a [placeholder]
  ("Fill in: …"), and the draft says where each filled part came from. Nothing is sent. The tab's companies and
  edits are kept on the site (store key `emails`, POST `{company_number, email: {row} | {text} | null}`, at most
  `EMAILS_MAX`), so they follow Zac across devices; drafts from before (this browser's storage) moved over once.
- **Look** (Nov 2026: "clean dark theme, Google-Sheet professional vibe, finances Zint-style"): neutral dark greys,
  gridlines, flat panels, tabular figures (the theme block at the end of `CSS` in `AccountsApp.jsx`). The Accounts list
  defaults to a **Sheet** — a dense sortable grid (`SHEET_COLUMNS` in `format.js`: company, turnover, growth, FX proof,
  FX gain/loss, currencies, how they do FX, finance contact, grade, bank, trigger; sticky header and company column,
  row numbers) — with a Cards toggle (remembered in the browser). The company page leads with **finance charts**
  (`FinanceCharts`: size on a £1m–£1bn log scale with the £20m–£300m band shaded, turnover this year v last, sales by
  region, FX gain/loss this year v last on the diverging blue/red pair, balance sheet) — plain SVG, every bar labelled
  and titled; colours validated for the dark surface (dataviz skill).

## The /moves page


Official ECB reference rates → the pound's moves against each currency
(1d/1w/1m/3m), material moves flagged (`MOVE_RULES`), "per 1m" impact
(arithmetic on official rates). The `/moves` page adds the event engine's
recent events for the pair ("why it moved", read-only from `events.json`)
and, behind the Accounts password, the accounts each move hits with a call
line. Workflow `fx-market-moves.yml`; data in the private KV store behind
`/api/market`. No AI; doesn't touch the company finder or the event engine.

## Prospect cohorts (Sellbird-inspired, 3 Dec 2026)

Under **Leads → Show → Prospect cohorts**. Zac's plan (3 Dec 2026, after comparing his engine with the open-source
Sellbird): "create prospect groups based on combinations of signals … save these as sourcing strategies and compare
their success rates". Written independently from the idea. Sellbird is AGPL-3.0, so none of its code is copied.

- **Signals** (`cohorts.js` `COHORT_SIGNALS`) are read from what each lead's record already holds. Each says why it
  fired: the filing line, the owner on the register, the job advert with its link.
  - FX: strong FX proof (filed FX score 50+), an FX loss, the FX line swinging £100k+ and doubling year on year, already
    hedging.
  - Ownership: owned from abroad (`foreignOwner`); owned abroad but decides in the UK (`runFromUk` strict, or
    `financeSeat` leaning UK, and never when the accounts say the group runs treasury); PE-backed.
  - Operations: subsidiaries abroad; a UK regional HQ or treasury role.
  - Change: a new FD in post (an advert for one is "hiring", not a new FD); turnover up 20%+.
  - Hiring: from the Job adverts store, matched by company number. Treasury, FX or currency work; a finance lead;
    teams abroad or trade roles.
  - A field the record doesn't have is "not shown", never a no.
- **Ideas to start from**: eight presets from the plan, plus any he saves. Saved ideas are a name, signal ids and a
  minimum turnover, in the store's `cohorts` key, written only by the page (`{cohort_save}`, `{cohort_remove}`;
  `?view=cohorts`). They hold no company names.
- **The record**: each idea's companies he has judged, counted the way the feedback loop counts them (`markClass`;
  skips and pasted bulk lists don't count). New against already open against not a fit, and the share that were new
  against his usual rate. "Better" or "worse" means a quarter above or below his usual, on 5+ judged. The score's own
  lean asks 1.5×. On the first run (3 Dec): his usual is 16% new; "growing 20%+ with FX proof" was 23%. "Foreign-owned,
  run from the UK" was 15%: 106 of its 142 judged were already open.
- **The list to work** shows only companies he hasn't judged, contacted or sent a gift (a box shows them all), best
  lead score first, each with its evidence.
- It changes no score, mark, list or nightly job, sends nothing, and holds nothing from the bank. A UK-control signal
  is not proof of who signs off FX.

The first version (PR #190) read fields the leads rarely have. "UK financial control" matched 89% of leads, because
any UK-owned company counted. Foreign-owned, new FD and PE found a fraction of what the rest of the page finds, and job
adverts weren't read at all. It also had no record or saving. This version fixes those.

## The tidy, pass 1 (9 Dec 2026)

Zac: "the dashboard is so so so messy". Nothing was taken away. What every card and page shows by default got shorter, and the rest is one click away:

- **Header:** the run status, the hot-alerts banner and the seven counts show on Leads and Sources only. The run status is one line ("Data: every run up to date", or which run needs a look), with the detail on a click.
- **Today:** the eight-button key sits behind "What the buttons mean". A card shows its three strongest reasons, with the rest on "+N more". A Today's-niche block with nothing left to mark isn't shown. "How each block is doing" starts closed.
- **Good leads:** the view and contact filters are two dropdowns on one line, not two rows of buttons. A card shows the company, stars, contacts, the sub-line and "Why it's a good lead". "Why it's #N", the write-up, the facts and the call kit are behind one toggle. The Extra good, Targeted and Research harder tabs hide while they're empty.
- **Pipeline (call list):** a card shows Why we're calling, FX exposure, Ask and your note. The company, who decides FX, ask for, offer and watch lines are on a click. "Can't find info" moved into the card's foot row.

Next, if Zac wants it: one status per company in place of the overlapping lists. That would cut the Good leads and Pipeline tabs down to a few.

## The tidy, pass 2: fewer sub-sections (9 Dec 2026)

Zac, after pass 1: "it's the sub categories like good leads, today, leads etc". Each tab now has one row of choices:

- **Today:** one row of picks: each of today's niches, each block (owned abroad, top of their niche, new FD, job adverts, UK hub, recent FX loss, deals & PE, like your good leads) and "All, ranked". One block shows at a time, not nine stacked down the page. The pick is remembered for the day. A block with nothing left isn't offered. "How each block is doing" moved to the foot, closed.
- **Good leads:** the tabs are Good leads, My open leads, Send-out and Sent out. Extra good, Targeted, Not on your sheet and Research harder are on one picker beside Good leads.
- **Leads:** the size sections (Core / Above / Below / From FX filings) are a "Size" picker beside "Show". The finance-contact row is a picker in the filter row. The nine tick-boxes are behind "More filters", which says how many are changed.
- **Pipeline:** a list with nothing on it (Mail list today) hides its tab.

## Today's 60: one list from every source (13 Dec 2026)

Zac: "our scanner has so many dimensions which are good but not practical the way I use it, i.e. Today's list — how can we make all these moving parts work synchronously and autonomously". His marks showed:
- about 65 marks a day;
- more than half turn out already open at the bank;
- every block got 20 places whatever it delivered: the UK arms gave a good lead 22% of the time, FX losses 20%, niche leaders 16% (most of his time), the "owned abroad, run from the UK" block 13%.

**Phase 1** (`todaysPlan`, src/accounts/format.js) makes Today one list, **"Your 60"**, opened by default:
- **Every block is a source**, all through the same gate (`todaysList`): unmarked, no sister company worked, not out, nothing serious.
- **Places follow each source's good rate on his own marks.** The rate is good leads out of those he judged (`blockResults`, all time), smoothed towards his overall rate by 10 pseudo-marks. Places go by the rate squared. Every source with leads keeps 2 places, so it's still tested.
- **The list is mixed, not stacked:** each source's best leads come first, the best sources lead, and the rest are interleaved.
- **"How the 60 were chosen"** shows each source's judged count, good rate, places and waiting leads. The blocks stay on the row as filters, showing each source in full.
- **It re-weighs as he marks.** Nothing is stored: it's worked out from the same data on every device.

**Next:**
- phase 2, an "already open" predictor learned from his "already open" marks;
- phase 3, one card layout;
- phase 4, weekly re-weighing and a health check on every source.

### Phases 3 and 4: one card layout and the self-check (13 Dec 2026)

**One card layout.** Every lead card on Today and Good leads shows the same three short lines, taken from the call sheet's own lines (`callsheet.js`, `KeyLines`):
- **FX:** loss or gain, currency, sales abroad, size, hedging.
- **Decides:** where finance sits, now with the parent check's kind of group.
- **Ask for:** the FD, the finance controller for a UK arm, or the named contact.

**The self-check** (`sourceHealth`, `openHint` in format.js; shown in "How the 60 were chosen"):
- **Each source's state lately:** steady, ↑ rising, ↓ slipping (its last 14 days' good rate against its own record), dry (nothing left) or untested.
- **Recent form counts for half** of a source's rate once it has 10 judged in the last 14 days. On the day this was written, FX losses were rising (29% against 20%) and took 16 places; deals and job adverts were slipping.
- **The "probably open" hint, Zac's idea:** "it will say probably open, then it will be confirmed by my marking".
  - It's trained on his older three quarters of marks and tested on the newest quarter.
  - It turns itself on only when the companies it flags were already open 15 points more often than his recent marks overall, with 30+ flagged.
  - On the day this was written it was right 56% of the time against a 54% base, so it stays off. The panel says so in plain words.
  - It never moves or hides a lead; when on, it's a "Probably open" chip his mark confirms or corrects.

Why not a predictor that reorders: tested on his marks, public records barely tell an already-open company from a new one (56–60% against 54%). His already-open share had fallen from 72% to 54% anyway as the ranking moved to companies other banks haven't found.

### Rising niches promote themselves (13 Dec 2026)

Phase 4's last part, niche auto-promotion (Zac: "yea build it"). Until now Today's niche blocks were picked by hand. `risingNiches` (format.js) now finds the niches his own marks keep calling good:

**Promotion:** a niche joins Today's 60 as its own source when all of these hold:
- he has judged 5+ of its leads, 3+ of them good;
- its good rate, smoothed towards his usual rate by 10 pseudo-marks, is 1.5× his usual;
- 3+ of its leads are still unmarked.

The best 3 at once, capped at 8 places each, because their rates rest on a handful of marks.

**Retirement:** it leaves when its last 14 days hold 6+ judged at under his usual rate. "Proven trader: …" and accounts-filed niches don't count: a niche here is a kind of company he can work through.

**On the day it was built** (his usual rate 15%), three niches were promoted:
- Mobile phone & electronics wholesalers: 7 of 17 good;
- Sensors, measuring & test instruments: 4 of 8;
- Italian & Portuguese premium fabric importers: 3 of 9.

Together they took 22 of the 60 places.

**On the page:**
- Their companies leave the other sources, so nothing shows twice.
- Each of their cards says why: "you've marked 7 of its 17 good (41%, your usual 15%)".
- "How the 60 were chosen" lists them as Promoted and names any retired lately.
- His usual rate is now one figure everywhere: good out of judged, each company once, bulk pastes left out.

### The review of 13 Dec 2026, and the outcomes loop

**The review.** Zac had three real opportunities from the scanner in its first month (large ones), and asked for an in-depth check and the next level. From his own marks, week by week:
- good rate 9% → 14% → 23%;
- already-open rate 79% → 65% → 53%.

Three faults found:
1. **The Companies House streams (officers, charges, PSC, filings) have answered 401 on every Alerts run since mid-November**, with 0 events. The new-FD, new-owner and charge triggers never ran. Fix (Zac): a Streaming API key from the Companies House developer hub as the `CH_STREAM_KEY` secret; a REST key isn't accepted by the streams.
2. **The status strip still read "contact searches blocked, 1,663 waiting"** from November's last contact-search run. That step was switched off weeks ago.
3. **The Search1API key is rejected** and the other search allowances are used up. Only the backup owner search uses them.

**What changed:**
- **Stale warnings are dropped.** A finder status whose search month is before this one is no longer shown as a live problem (`searchBlocked`, `searchAllowance`).
- **Outcomes teach the scanner.** A new contact outcome, **Opportunity** (`RESPONSES.opportunity`), is a button on Good leads cards beside Meeting and among the contacted company's outcomes. It's his click only: no amounts, nothing from the bank's systems.
  - Meetings and opportunities are his "wins".
  - A lead like a win scores `likeWin` +20 (opportunity) or `likeMeeting` +14 (meeting), and an opportunity's lookalikes win near ties.
- **"Like your wins" leads Today's 60.** It's a new first source (`won` block) of the wins' lookalikes and their sister companies. A sister company is the same top UK parent, or the same foreign owner by name ("Same group as a win: … in its group became an opportunity").
  - Until it has 10 of his own marks, it counts as at least as good as his best source.
  - Simulated with one win: three lookalikes joined the 60 at the top weighting.

### Keys on Today and an alarm that can't be missed (13 Dec 2026)

Zac: "I want this scanner to be a 10, with day-to-day impacts at number 1". He makes about 65 marks a day.

**Keys on Today** (`TodaysList`, never while typing in a box):
- **Moving:** ↓/↑ (or j/k); the first press only shows the highlight.
- **Marking:** 1–9 in the buttons' order. After ✓ (1), its points of contact by number (1–6, the dropdown's order), then how good, 1–4. Esc cancels. The highlight moves to the next lead after each mark.
  The ✓ picker (points of contact, then how good) opens on its own line under the company (17 Dec 2026). Zac: the tick
  "completely messes up the formatting". The picker is wider than the round buttons and couldn't shrink, so on a
  laptop-width window it squeezed the company's details into a column a word wide.
- **Other keys:** Enter opens the company, g Googles it, f searches for its finance director, u undoes the last mark.
- "What the buttons mean" now numbers the buttons and lists the keys.

**The alarm** (`todayAlarms`, format.js) is a red line at the top of Today, only when something is broken: a run that failed, a key rejected, or a job with no good run for twice its usual gap. It names the fault and links the run.

**Status wording fix:** a partial Alerts run whose note says the stream key was rejected now reads "Companies House stream key rejected — no new-FD, new-owner or charge alerts until it's replaced (CH_STREAM_KEY)". For a month it had read "ran out of time — carries on next run", which hid the fault.

### An unsent send-out batch stays on the send-out (14 Dec 2026)

The week's health check found that the 2 Dec send-out batch (51 companies) was never marked sent. When the send-out week moved on (Wednesday 18:00), "on the send-out" only meant sent or this week's batch, so all 51 came back onto Good leads and 2 onto the Call list. Zac: "they're all in the send-out one".

**The fix:** `pendingSendout` (sendout.js) holds every batch not yet marked sent, this week's or an earlier one still waiting. Every page that leaves out send-out companies now uses it: Good leads, My open leads, the lists and Today, through `onSendout`. Once marked sent, Sent out keeps them.

**On the day's data:**
- Good leads went from 115 to 61. The 51, plus the sister companies of three doubled groups.
- The Call list went from 125 to 123.
- Today's 60 was unchanged and clean.

### LinkedIn button (14 Dec 2026)

Zac: "a LinkedIn message button … LinkedIn is fine, change that permanently". CLAUDE.md now allows LinkedIn outreach: the page drafts and copies a message and opens LinkedIn, and Zac sends it himself. An official integration he connects may send one message per click. Browser automation, his login cookie, unofficial APIs and bulk sending stay out: they break LinkedIn's terms and risk his account.

**Each lead on Today and Good leads has a "LinkedIn ↗" button** (`linkedinFor`, `LinkedInButton`), also the `l` key on Today. It does two things:
- **Copies a short note** (300 characters at most, LinkedIn's limit): the contact's first name where his notes or the record give one, the company, why now (an FX loss in its latest accounts, buying from its parent's country, or its currency), and the ask.
- **Opens LinkedIn** on the contact's profile when the record has one, else a people search for the person to ask for: the FD, or the finance controller at a UK arm.

On Good leads, "I sent it" then logs a LinkedIn touch on the company (contacted, channel LinkedIn).

### Predicted FX on the company page (15 Dec 2026)

Zac, looking at a company page beside Zint: "we want a predicted FX on here". The page's at-a-glance box (glance.js) now always has a **Predicted FX** line, worked out by `fxPredicted` (format.js), best basis first:
1. **The customs or sales-abroad estimate** (`fxSizeOf`, as before).
2. **Otherwise, worked back from the FX gain or loss in its own accounts.** It takes the bigger of this year's and last year's figure and divides it by a typical year's move in sterling against the main currencies (3% to 10%). For example, a £243k loss reads "£2.4m–£8.1m a year — estimate: its £243k FX loss ÷ a typical 3–10% move in sterling over a year".
3. **With nothing to go on,** it says "not found" rather than guessing.

The same prediction shows in the cards' FX line when there's no customs or sales-abroad estimate. The desk-size rules (`fxBigEnough`, `deskSized`) still use `fxSizeOf` only, so the ranking doesn't change.

### Zint upload, to dupe-check leads (15 Dec 2026)

Zac: "prepare leads to be uploaded to Zint to dupe check". Zint is linked to the bank's CRM, so once a company is matched in Zint's Company Matcher, Zint shows whether the CRM already has it and who owns it. The help article followed is Zint's *Upload a company list to Zint (Classic Method)*.

**The button.** A **Zint upload (n)** button downloads a CSV. It sits on:
- the Leads tab, for whatever is filtered;
- Today, for the block that is open;
- Good leads;
- the Call and Mail lists;
- the Send-out batch.

**The columns.** Three only:
- **Company Number:** eight characters, with any lost leading zeros put back, so the match is exact.
- **Company Name.**
- **Assigned Owner:** "Unassigned" in every row, never a name.

**How it got to three.** The first version had six columns, following the article: address, website, phone and Upload Date too. Then, the same day:
1. An owner column was asked for ("we need assigned owner column"). The page asked for Zac's name.
2. The name was taken out: "take out my name, leave it blank". The real owner is the CRM's, which Zint shows.
3. The columns went down to three: "just put Companies House number, name and then assigned owner — it keeps skipping that". Zint's mapping step was skipping the owner column.
4. It still looked skipped, most likely because the column was empty. Every row now says "Unassigned" (Zac: "do that").

Each company appears once.

**Don't click Create Records For Top Results until it's checked.** It sets In CRM = Yes on every match, and with Zint linked to the CRM it may write to it.

**Nothing comes back.** Zint's answer stays in Zint, the same rule as Cognism. Code: `zintRows` / `zintCsv` in `format.js`, `ZintButton` in `AccountsApp.jsx`. Tests: `zint.test.js`.

### Mail list: one recipient for the card and the export (15 Dec 2026)

A review of the Mail list code found that the card and the Excel export could name different people for the same gift. The card took the finance lookup's pick first (`tools/finance_people.py`). The export took the contact already on the company's record first. So a record with a confirmed Financial Controller, plus a newly found Finance Director, showed the FD on the card while the sheet kept the Controller. No mailing went out this way: the Mail list was empty until the lookup arrived the same day.

Both now use one rule, `mailRecipient` in `format.js`:
- **Only one name, or both the same person** (e.g. "Mr S. Whitfield" and "Sam Whitfield"): that person.
- **The record's contact is Confirmed or Verified, and the lookup's isn't:** the record's. A confirmed contact beats an unverified lookup.
- **The lookup's is backed and the record's isn't:** the lookup's.
  - "Backed" means Confirmed.
  - Older lookups carry no confidence, so for those it means a finance title on the register or on the company's own website.
- **Both are backed:** the record's, flagged for review.
  - The card shows "⚠ Two names: … — check who it goes to".
  - The export fills a **Check Recipient** column.
- **Neither is backed:** the record's.

The lookup now saves its pick's confidence (Confirmed / Likely) with the name, so the rule can weigh it. Tests: `recipient.test.js`, `test_finance_people.py`.

### Going abroad (16 Dec 2026)

A new Today source and moment: companies whose latest accounts say they've just set up abroad (a new subsidiary, office or market) or plan to. It's the FX need before it shows in the figures. The card names the country and currency, and the company page quotes the sentence. Details and rules: `docs/signals.md` ("Going abroad"). Code: `goingAbroad`, `callMoments`, TEST_BLOCKS "abroad" in `format.js`. Tests: `abroad.test.js`, `test_expansion.py`.

Later the same day it became its own section, at the top of Today (Zac: "give it its own section on the dash called going abroad, will review all leads tomorrow"). It claims every unmarked going-abroad lead before any other section, with no cap of 20, and keeps owned-abroad leads and ones with no FX read yet. A new scan (workflow "Going abroad", hourly, `tools/going_abroad.py`) reads all the leads' latest accounts so the section fills now rather than over weeks of nightly re-reads; its finds come with the page's signals (`setKnownAbroad`, `abroadOf`).

### Good lead, but a colleague contacted them in the last year (16 Dec 2026)

A ninth mark on Today, key 9 (↻). Zac: "add a button which is good lead but been contacted in the last year", then "I meant they have been contacted by a colleague". It's for a company that's right for the desk but a colleague at the bank contacted in the last year, so not his to work now.

- **It counts as a good lead** for the learning (sources, niches, lookalikes), because the company is right.
- **It's held for 12 months from the mark.** In that time it stays off Today, the Good leads tab, the Top 20 and the send-out.
- **Where to find them:** the Good leads picker → "Contacted by a colleague". Each one shows the date it comes back.
- **After 12 months** it returns to the good leads, labelled "due again".
- **Pasting:** a heading "Contacted by a colleague:" marks a pasted list the same way.
- **What it records:** only his click and its date, never which colleague contacted the company or when.

Code: `laterUntil`, `heldLater`, `LATER_DAYS` and `goodLeadsList({held})` in `format.js`; REVIEWS "later" in `api/accounts.mjs`. Tests: `later.test.js`.

### Commands in the Find a lead box (18 Dec 2026)

Zac: "an AI agent on the website … I just put, change this to this, change that to that, like this is meeting booked".
He chose fixed command words over an AI reader. That keeps it instant and free, and nothing typed leaves the page (an AI
would mean an outside call per command, against the cost rule, and his notes could name clients). The box at the top of
every tab reads the line (`src/accounts/commands.js`). It does nothing until he clicks **Do it** (or presses Enter) on a
preview that names the company and each change.

- **Words it knows:** meeting (booked) · opportunity · replied · not interested · emailed / called / spoke to / LinkedIn /
  sent a letter (a logged touch) · call back / follow up / chase + a day (today, tomorrow, Tuesday, next week, in 2
  weeks, 22 Dec, 22/12) · good lead (+ 1–4 stars, extra good, direct / switchboard / email only / phone only) · not
  enough FX · research harder · open lead · added to mine · owned abroad · colleague · skip · call list · email list ·
  note … : text. Anything after a colon is added to the company's note with the date; a meeting's day ("meeting booked
  Tuesday") goes in the note too.
- **The company:** the words left over, searched like the box's own search. If nothing matches, the last words are
  dropped one at a time ("Acme spoke to Sam" finds Acme). When the words fit several companies, a dropdown picks one.
  The preview also shows how it's marked now.
- **Same saves as the buttons:** a meeting on a company not yet contacted marks it contacted, as the Meeting button
  does. A good lead still needs its points of contact; the preview asks for them when the words didn't say.
- **Undo:** the green line after a command has Undo (or type "undo"). It puts back the reply, the next date, the verdict,
  the review, the list and the note. A touch logged on a company that was already contacted stays in its history, and
  the undo says so.

### New FD & PE: a run-from-the-UK score on every lead (29 Dec 2026)

Zac: "every single company which has a new finance director … cross checked the same way that we do for the other companies, i.e. if it banks with Barclays or a UK bank, and if it has a financial controller or director named in the UK … give me a score that predicts if it's run from the UK, and then a link to their LinkedIn or their name".
- **The score** (`control.js` `ukRunScore`) runs from 0 to 100, starting at 50, kept between 5 and 95. Every point carries its reason under **Why** on the card. It uses the same records as the other ownership checks:

  | Evidence | Points |
  |---|---|
  | UK-owned / owned from abroad | +20 / −15 |
  | The accounts say the group runs treasury, FX or a cash pool | −25 |
  | A UK bank in its own name (main bank, bankers line or a charge) / a foreign group bank | +15 / −15 |
  | UK bankers named in its accounts (when no bank is on file) | +10 |
  | Handles its own currency risk | +10 |
  | Treasury run in the UK | +10 |
  | Its own revolving credit facility | +5 |
  | UK board / board mostly abroad | +10 / −10 |
  | Where the new finance director lives, per the register: the UK / abroad | +15 / −15 |
  | When the register gives no residence: a finance person named on its records (Companies House occupation, own website, news) | +10 |
  | Else a finance contact role on the record | +5 |

- **Bands.** 70 and above: "Likely run from the UK". 40 and below: "Likely run from abroad". In between: "Unclear: ask where FX is decided".
- The weights were set by hand; recalibrate them from his marks on this tab. It is an estimate from public records, and the call confirms it.
- **Where the FD lives.** The stream and the filing-history watch now keep the director's country of residence on the alert (`based`; a country only).
- **His own check of where the FD is based** (29 Dec 2026). Zac: "we can find out where they live from a simple Google search because it will appear on LinkedIn. It'll be either UK or America".
  - Each new-FD card has **Based: UK | US** and **Check on Google ↗**: a search for the name, the company and "linkedin", made and never fetched.
  - His click is saved with his marks (`checks[n].fd_based`, the API's `fd_based`) and beats the register's residence in the score: "(United States, you checked LinkedIn)". A second click on the same button clears it.
  - The dashboard never fetches Google or LinkedIn (CLAUDE.md, Banned).
- **Order.** "Newest first" (the default) or "Most likely UK-run first". Until 29 Dec 2026 the order button only took effect once something else changed (a missing memo dependency); fixed.
- **LinkedIn.** The card links the new FD's own profile when the record holds one for the same person. Otherwise it links a people search with their name, which is shown either way.

### Add to send-out from Today (29 Dec 2026)

Zac: "on the today's leads add a add to send out button and add all the leads we have added today to that".
- **Each card** on Today (and New FD & PE) has an **Add to send-out** link next to LinkedIn. It turns into "On send-out ✓" once the lead is on a send-out list or has been sent a gift.
- **At the top of Today**, **Add today's N good leads to send-out** adds every lead he marked ✓ good today. A list pasted in bulk doesn't count, and leads already on a send-out are skipped.
- **Where they go.** This week's send-out list; next week's if this week's gifts are marked sent. A week holding only his own picks isn't picked yet: Wednesday 6pm's pick of the best 30 goes on top of them (`applySendout` `sendout_choose`, `sendout.js` `chooseWeek`).
- **They stay on.** The Send-out tab's re-check flags a doubtful address on them but never swaps them out, as it does with its own picks. They carry an "Added by you" chip. Up to 250 a week (150 until the pasted list below).
- **A pasted list** (29 Dec 2026). Zac: "any lead which hasn't been contacted will be used for send-outs", from his own list of leads in Notion (sorted there into the not-contacted ones).
  - The Send-out tab's **Add a list of companies to send to** box takes names or numbers, matched to the lists (`matchSent`).
  - It adds the matches to this week's send-out, or next week's once it's marked sent (`chooseWeek`, `sendout_choose`).
  - It says how many were left off: already gifted or on a send-out, or not on our lists (no registered office to send to).
  - Only company numbers are saved. Nothing else from the pasted text is kept.

### The new FD by name, with a LinkedIn link (29 Dec 2026)

Zac: "have it naming the new FD etc with a LinkedIn link".
- **Where the name comes from.** The Companies House officers register: both the live stream and the filing-history watch now keep the appointee's name (`person`) on the alert, and the page passes it through (`signalsByCompany`). A headline, an advert or the accounts' directors list usually names no one: those leads go to the finance-people lookup (`tools/finance_people.py --alerts`, every 2 hours, after the Mail list; the register, the company's own website, the news), and the card uses the finance person it found, saying where from: "(named from Chief Financial Officer, company website)". The fallback lead director and the company secretary are never used as the new FD.
- **On the card.** "New FD 4 days ago — Sam Whitfield (Chief Financial Officer) · Record ↗ · Sam Whitfield on LinkedIn ↗". The link is a LinkedIn people search for the name and the company, made and never fetched. With no name: "Find the FD on LinkedIn ↗" (the company and "finance director").
- **The LinkedIn button** on these cards addresses the note to the new FD when Zac's note names no one, congratulating first: "Hi Sam, congratulations on the new role at Acme Steels. I look after FX for companies like Acme Steels at Investec. Once you've settled in, worth a quick chat about how you manage the currency side?" It opens their search. He sends it himself.
- Names live in the private store and on the page only; the workflow logs still print counts.

### New FD & PE: a seventh tab, and their own block on Today (29 Dec 2026)

Zac: "I think we need to go hard on the companies which have a new FD or been bought by a PE", then "lets build this as a separate tab as well on the dash". A new finance director or a new owner opens a window of roughly 100 days when the company looks again at its bank and how it handles currency.

**What a check found first.** The Companies House streams had answered nothing since mid-November (0 events on all five feeds on every run): the same-day alerts for new directors, new owners and buyout debt weren't running. The backup written on 13 Dec 2026 (the filing-history watch, `tools/filing_watch.py`, below in `signals.md`) had never been merged. It is now, at one call a second (300 in 5 minutes) so the finder, Going abroad and the rest keep half the key's 600. The stream key itself needs a **Streaming API** key in `CH_STREAM_KEY` (Zac).

**The tab** (`TodaysList` with `moves`; `format.js movesOf` / `movesList`). A seventh section, **New FD & PE**, with two views: **New FD & PE** and **New money** (moved here from Sources; it holds the deals not on the lists yet).
- Every unmarked desk-sized lead (Today's own gates, owned abroad included) with a new finance director, a private equity buyer or a new owner in the window: 14, 30, 60 (the default) or 120 days. Newest first, then the lead score.
- Filters: All, New FD, Private equity, New owner.
- Each card says what changed, how long ago and links the record: "New FD 4 days ago — … · Record ↗". One line a kind (the newest; the firmer record on the same day).
- What counts: a finance director or CFO appointed (the register, the news, or the directors' list in accounts), an FD advert or an FD leaving (a new one is coming); a PE buyout on the ownership register or in the news, buyout-style debt; a new owner abroad, an employee ownership trust, a new corporate owner. A person who becomes an owner doesn't count.
- The same cards, marks, keys, notes and LinkedIn button as Today. A mark takes the company off.

**On Today.** A block, **New FD or new owner** (the last 30 days), claims its leads after Going abroad and Like your wins, and gets up to 15 places in the 60 before the hit rates share out the rest (`TODAY_PLAN.moves`), so they are never rationed out. The card's headline says it: "Bought by PE 12 days ago".

**Openers** (`opener.js`). A new FD: "Congratulations on joining Acme — an exciting time to be taking on the finance role." or "Congratulations on your recent appointment at Acme." A PE buyer: "Congratulations on the new investment — an exciting new chapter for Acme." An employee ownership trust and a new owner abroad have their own. Good news only: nothing for the debt behind a buyout, an FD who left, or a role still advertised.

**On a phone** the section bar is now two rows of four and three.

Tests: `moves.test.js`; the two older tests that expected a new FD under "Moment to call" now expect the new block.

### Email opener (16 Dec 2026)

Zac first asked: "above the CRM we also want a good 1 liner we can add to the email that shows we have taken the time to look at the business, ie if they have had 20% rev growth last year mention that". After the first version he sent examples and said: "we just want a good 1 liner like say its a family run business or increased revenue etc, offer alternatives like this". So each line is a genuine compliment that recognises an achievement, not their business explained back to them.

**Where it shows:** above the "For CRM" button. Today's cards and the lead cards show the best line, with a link for "N more options". The company page shows all the options. Each line has **Copy** and **Source ↗** (the filing, register page or article it rests on).

**How the lines are made:** by rule, no AI (`src/accounts/opener.js`), up to 5 lines mixed across angles, with what's new first:
- **Going abroad, or a deal or investment in the last 120 days:** "Congratulations on the new subsidiary in Germany — an exciting step for Acme."
  A deal names the company bought only when the linked article itself names it; otherwise it says "the recent
  acquisition". (16 Dec 2026: Zac found a line congratulating a company on an older deal, taken from its list of
  acquisitions, beside a Source link to an article about a newer one. The name and the link now come from the same
  article.)
  Family-run (17 Dec 2026): never said of a company owned from abroad, by private equity, or by another company with
  no person among its owners. Zac's screenshot: a US group's UK arm, whose directors happened to share a surname, was
  "a family-run business". The finder's own flag (`signals.family_run`) drops it for company-owned companies too, and
  the card's "Family-run" chip follows the same rule.
- **Family-run.** The register says two or more directors or owners share a surname (`family_run`). "Independent" is added only when the company is owned by people, with no company, investor or foreign parent behind it:
  - "It's great to see an independent, family-run business like Acme doing so well, particularly in the metals industry."
  - "Building a family-run business to nearly £36m in turnover is a real achievement …"
  - "… continuing to grow whilst keeping its independence."
  - "a second-generation family business …"
- **An independent business, not family-run:** "It's great to see an independent business like Acme doing so well."
- **Revenue growth** of 10% or more, from accounts to a date in the last two years. At 20% or more: "Growing revenue by 24% in a single year is a real achievement — congratulations to the team at Acme." Between 10% and 20%: "Congratulations on another strong year, with revenue up 15% to over £50m."
- **An international business built from the UK:** 30%+ of sales abroad (their turnover note), else their subsidiaries abroad.
- **Decades in business:** 20 years or more since incorporation, e.g. "More than 40 years in business is a real achievement …"

**The sector words** come from its own SIC codes ("particularly in the metals industry"), else "such a competitive industry". **Turnover is rounded** the way a person says it ("nearly £36m", "over £35m").

**What it never uses:** an estimate, a customs-derived country, an FX loss, a lender, a borrowing or a forward contract. Good news only.

**Coverage:** on the 16 Dec list, 5,626 of 6,191 leads have at least one line.

## One message button, email or LinkedIn, written like a good cold email (30 Dec 2026)

Zac sent screenshots of a cold email he'd saved ("6 things this cold email does so well"): a subject that reads like a thread they're already in, a first line about their own news, the history between you, the provider they already use named with a one-line reason to switch, a short ask, and a way to say no. The one criticism was the length. He asked: "say I click the LinkedIn message, it will either send an email or LinkedIn message … like this".

**The button.** The card's "LinkedIn ↗" button is now **"Message ↗"**. It opens the message, with a line listing what it was built from (each part linked to its source), and two buttons:
- **Email it** opens his mail app with the subject and body filled. He adds the address from Cognism, which stays in Cognism.
- **LinkedIn** copies the short note (300 characters, LinkedIn's limit for a connection note) and opens the person's profile or a people search.

**Rules.** He sends it himself; nothing is sent from the page, per Priority 15 and CLAUDE.md's LinkedIn rule (one at a time, on his click, never automated). "I sent it" logs the touch with the channel he used.

**How it's written.** `message.js` `personalMessage`, rule-based (no AI per company):
- **Subject:** their news as a thread, e.g. "Your new role at Acme", "Bramble Foods' new chapter", or "Revisiting FX at Acme" when he's been in touch before.
- **First line:** the best of the opening lines (`opener.js`: good news only, each from a source).
- **The bank they use, by name, and Investec as a whole.** Zac, the same day: "we want the message way more general because we are not just FX". The bank is the UK bank on its own record (a charge or its accounts); Investec itself never counts. The line: "Lots of businesses like Acme bank with Barclays and use Investec alongside them: a specialist bank with one team across deposits, FX and commodity hedging, who get to know the business properly." The three areas are the products its own records point to (`pitch.js`: cash, currency, debt, growth, sector), with FX named once at most. With nothing on its record, the three are "lending, FX and deposits", and with no bank on record it says "their main bank".
- **The ask:** "Worth 15 minutes for a quick introduction?". The subject with no news is "Investec and Acme". It ends with "Not the right time? Just reply and I'll stop reaching out."
- **Length:** kept to about six short lines, one sentence a line, as he writes them.

**Left out on purpose.**
- A greeting in the person's own language: we'd be guessing their language from the parent's country or the register's nationality, and a wrong guess reads worse than none.
- Accents restored on names: the register spells names in capitals without them.


**A first message of its own, not a follow-up (30 Dec 2026).** Zac: "this isn't a follow-up, this is like a brand-new message … we can call it personalised message … then we'll have a new section … nothing to do with follow-ups".
- The button is now **"Personalised message ↗"**.
- The message is always a first message. The history line and "Picking up with…" subject are gone.
- "I sent it" saves it as its own record (`checks[n].personal` = "email" | "linkedin", with `personal_at`; API `personal_sent`), not a contact. No follow-up is made and nothing goes on the Contacted list.
- The company leaves Today's list (it's been dealt with). The card shows "sent by LinkedIn today".
- **Pipeline → Personalised messages** (a view on the Pipeline tab, not a new tab) lists every one: company, email or LinkedIn, the date, and Undo.
