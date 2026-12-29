# FX Discovery Engine — Claude instructions

The rules that bind every change, a map of the code, and where the detail lives. Before changing an area, read its doc
in `docs/`; after changing it, update that doc (plain words, dated, with the why). Keep this file to rules and the map —
it was 1,866 lines of history until 28 Nov 2026, now in `docs/`.

## What this is

A lead engine for Zac on a UK bank's FX desk (Investec): it finds UK companies with real foreign-currency flows, sized
for the desk, and the moment to call them, and puts them on a password-protected dashboard he works from each day.

- **The lead sourcer** (live) — `lead-sourcer/` (Python) finds and reads the companies; the dashboard's Accounts page
  (`apps/web`, React + Vite on Cloudflare Pages) ranks them and holds Zac's marks. Docs: `docs/lead-sourcer.md`,
  `docs/scoring.md`, `docs/signals.md`, `docs/dashboard.md`, `docs/data-and-runs.md`. It is the one dashboard — seven tabs
  by job (Today, Good leads, Pipeline, Leads, New FD & PE, Sources, Your day), `/` opens it, plus /moves; add a view to
  one of the seven rather than a new tab or page (28 Nov 2026: "there's like a million different dashboards … we need
  to really streamline it"). The seventh, New FD & PE, was Zac's own ask (29 Dec 2026: "build this as a separate tab").
- **The market-event engine** (mostly paused since Nov 2026) — `packages/` (TypeScript), `discovery.yml`: the weekday run
  only refreshes market events (one AI call) for the /moves page's "why it moved"; the full pipeline runs by hand. Its
  three-brain architecture, gates and priorities bind any work on it: `docs/event-engine.md`. (Code comments citing "CLAUDE.md
Priority N" mean those priorities, kept there verbatim.)

**The steer (10 Nov 2026): discovery, not finances.** Build nothing more for reading companies' accounts, currency pairs,
wallet sizes or charts — Zac sees those in his paid tools (Zint, Cognism). New work goes into finding the right companies
(uncontacted niches, new sources of FX-heavy companies) and the moment to call them (new FD, refinancing, expansion
abroad, hiring), and getting those to him fast. The benchmark: would Zac call this company today, and does the page
say why?

## Rules that bind every change

**Cost (Priority 1).** No AI per company, lead, website or message: discovery, scoring and classification are rule-based.
The event engine makes one AI call per market event (Groq by default; Grok/xAI never). The one exception, agreed by Zac on
16 Nov 2026: the ownership check (`lead-sourcer/sourcer/owner_search.py`) on his good leads only — Gemini with Google
Search (≤ 3 searches a company, stopped at 4,500 a month; 5,000 are free), Groq reading search results as the fallback,
every call logged, an owner kept only when a source backs it. Everything runs on free tiers: the public repo's free
Actions minutes, Cloudflare's free plan (a store item ≤ 25 MB; the database's syncs keep to 40,000 rows written a day of
its 100,000), free API allowances. Ask before anything paid.

**The bank and its systems.** Nothing from the bank's CRM or other systems comes into the repo, the store, the database or
the logs. Zac's marks are his own clicks ("Open lead" never says why; the learning uses marks only in totals). What
Cognism returns stays in Cognism — never loaded back (names typed on the Send-out tab live in that browser tab only).
Credit-reference data only through a licensed API the bank has. Never act as a logged-in user on the bank's systems.

**Public repo.** Anyone can read the code, the docs and the workflow logs:
- logs print counts and company names only — a person as "a person", and never Zac's good leads or marks by name;
- no real people's names, Zac's leads, the bank's clients or CRM figures in code, tests, comments or docs — use made-up
  names (ACME …, "Sam Whitfield"); git history keeps what was there before 28 Nov 2026;
- no workflow run attachments; keys only in GitHub secrets, never printed.

**Banned (Priority 12).** Never scrape LinkedIn or social sites, look up phone numbers, store personal emails, automate a
browser or work around bot detection, or send anything to a prospect. A company's own website only (robots.txt
respected, a few pages), generic company emails only. Google / LinkedIn *search links* are fine — made, never fetched.
A source whose terms or robots.txt don't allow it isn't imported (the growth lists wait on their publishers).
LinkedIn outreach is allowed (Zac, 14 Dec 2026: "LinkedIn is fine, change that permanently"): the page drafts a message,
copies it and opens LinkedIn (a people search made, never fetched, or a contact's profile link); Zac sends it himself and
logs the touch. An official LinkedIn integration he connects may send one message at a time on his click; never browser
automation, his login cookie or an unofficial API, and never in bulk — those break LinkedIn's terms and risk his account.

**Automate the workflow, not the relationship (Priority 15).** The page reminds, sequences and suggests (follow-up dates,
copy-ready drafts, call lines, LinkedIn messages); Zac reviews and sends everything. No auto-send, no campaigns.

**Evidence.** Every fact names and links its source (the filing and page, the charge, the register entry); blank beats a
guess; an estimate says it is one and its basis; every score lists its reasons; weights are logged in the docs and
recalibrated from Zac's marks.

**Safety.**
- A push to a working branch is a test: the data workflows run read-only on a sample (`STORE_READ_ONLY`); only main
  writes live data.
- The Cloudflare key (`CLOUDFLARE_API_TOKEN`, which reads and writes the leads, the marks and the site) lives in the
  GitHub environment `production`, which only `main` can use. Every job that needs it names that environment on main and
  none elsewhere; branch and pull-request runs get `CLOUDFLARE_READ_TOKEN`, a read-only key, instead (29 Dec 2026, Zac:
  "only the scanner can see it", so a bot added to the repo can't). Never give a bot or app Actions, workflow or secrets
  access, and never add a job that uses the key without the environment line.
- `lead-sourcer/` is standard-library Python (plus pdftotext / Tesseract installed by the workflow); ask before adding a
  package anywhere.
- Companies House: keep to the key's rate limit; a refusal is never worked around.
- The coding agent can't start a workflow by hand: a run is started by a push that touches its files (backfills: push a
  change to `lead-sourcer/tools/fx_filings_backfill.txt`).

## Map

| What | Where |
|---|---|
| The nightly finder | `lead-sourcer/main.py`, `lead-sourcer/sourcer/*.py` (readers: `accounts`, `fx_notes`, `fx_text`, `turnover_text`, `pdf`; `hooks`, `incumbent`, `qualify`, `group`, `niches`, `hmrc`, `currency` …) |
| Its tools | `lead-sourcer/tools/` — `fx_filings.py` (filings scan), `niche_hits.py` (niches, ranking inputs), `ch_alerts.py` (alerts, news, jobs), `psc_deals.py` (owners, deals, groups), `find_domains.py`, `parents_from_accounts.py`, `owner_search.py`, `niche_search.py`, `gleif_owners.py`, `arm_clues.py`, `finance_people.py`, `going_abroad.py` |
| Niches | `lead-sourcer/config/fx_niches.json` (+ emerging niches measured weekly, `niches/stats`) |
| The dashboard | `apps/web/src/accounts/AccountsApp.jsx` (every tab), `format.js` (lead score, filters, briefs), `control.js` (ownership, where finance is decided), `ranking.js`, `sequence.js`, `followups.js`, `crm.js`, `sendout.js`, `wrapped.js`, `pitch.js`, `email.js` / `templates.js`, `xlsx.js` |
| Its API | `apps/web/api/accounts.mjs` (behind the password), `api/feed.mjs` (Power Automate feed, own key), `api/db.mjs` (the database), `api/kv.mjs`; Cloudflare wrappers in `apps/web/functions/` |
| Workflow scripts | `apps/web/scripts/` — `store.mjs` (the store, retries), `d1.mjs`, `db-sync.mjs`, `upload-accounts.mjs`, `rank-leads.mjs`, `*-store.mjs`, `status.mjs`, `cloudflare-setup.mjs`, `clock-deploy.mjs` |
| The clock | `apps/web/clock/worker.mjs` (Cloudflare Cron Trigger that starts the workflows on time) |
| Market moves (/moves) | `market-moves/`, `fx-market-moves.yml` |
| The event engine | `packages/core`, `packages/pipeline`, `discovery.yml`, `evergreen.yml` |

**Data.** The store: Cloudflare Workers KV `fx-dashboard-store` (keys `<store>/<key>`; the Accounts list `latest` — in parts
past 20 MB, `latest/1`, read with `readList` — its detail shards `details/0..15`, `filings/<month>`, `leads/ranked`, `feed/all`, `alerts`, `moments`, `deals`, `niches/stats`,
`owners`, `parents`, `domains`, `sendout` …). The database: Cloudflare D1 `fx-dashboard-db` (`companies`, `signals`,
`marks` — Zac's marks live here — `meta`), mirrored from the store by `db-sync.mjs`. Details: `docs/data-and-runs.md`.

**Workflows** (UTC; the clock starts them on time once `CLOCK_GITHUB_TOKEN` is set, GitHub's late schedule is the
fallback behind `gate.yml`):

| Workflow | When | Does |
|---|---|---|
| FX company finder | 19:43 | checks up to 6,000 candidates, uploads the Accounts list |
| Niche hits | when the finder ends (04:23 fallback) | measures niches, ranks every lead, deals, groups, websites, owners |
| Alerts | every 3 h; 06:41 with news, job adverts, digest | Companies House streams, triggers, new leads |
| FX filings | 09:23 Tue–Sat | the day's filed accounts scanned for FX |
| Niche search | hourly | Zac's product-word searches |
| Finance people | every 2 h | the Mail list's finance decision makers (officers, own website, news) |
| Going abroad | hourly | leads' latest accounts read for a move abroad (Today's Going abroad section) |
| FX market moves | 06:07, 15:37 weekdays | ECB rates, the /moves page |
| FX Discovery | 05:00 weekdays | market events (the event engine) |
| FX filings cross-check | Sunday | the weekly accuracy audit |
| Deploy dashboard to Cloudflare | push to main | the site, the store setup, the clock |
| Checks | every PR | Python and web tests |

## Working here

- Tests: `cd lead-sourcer && python3 -m unittest discover -s tests`; `cd apps/web && npx vitest run && npx vite build`.
- A PR runs Checks (python, typescript) plus the read-only test run of any data workflow whose files it touches (Niche
  hits takes ~11 minutes).
- Changing what the page or the finder does: the doc for that area gets a dated note — what changed, why, Zac's words
  where he gave them (never a lead's name).
- Never rewrite history on a shared branch; merge `main` in.
