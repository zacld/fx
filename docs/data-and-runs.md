# Data, the database and how it runs

The store (Cloudflare KV), the database (D1), the workflows, the clock and the freshness strip.

- **The Cloudflare key is main's only** (29 Dec 2026). Zac: "is there a way that only the scanner can see it, i.e. if I wanted to embed a Grok bot on my git it wouldn't be able to see that".
  - **The problem.** The leads, his marks and the site sit behind `CLOUDFLARE_API_TOKEN`. Until now it was a repo-wide secret, handed to 17 workflows, most of which also ran on any `claude/**` branch push. "Read-only" on those runs was our own code's setting (`STORE_READ_ONLY`), not a lock. So anything able to push a branch or edit a workflow (a bot with write access) could have copied the store out.
  - **The change.** Every job that uses the key now names `environment: ${{ github.ref == 'refs/heads/main' && 'production' || '' }}`. Outside the deploy workflow, the key falls back to `secrets.CLOUDFLARE_READ_TOKEN`.
  - **Zac's side, in GitHub:**
    1. Settings → Environments → `production`: Deployment branches = `main` only, no required reviewers. The first main run creates the environment.
    2. Add `CLOUDFLARE_API_TOKEN` there.
    3. Delete the repo-level copy.
    4. Add a repo-level `CLOUDFLARE_READ_TOKEN`: a Cloudflare token with Workers KV Storage: Read and D1: Read only.
  - **After that,** branch and pull-request runs read with the read-only key and can't write anything. Main's scheduled and pushed runs use the full key as before.
  - **Until the read-only key exists,** branch test runs find no key: their store steps skip or fail. The python and typescript checks don't use it and are unaffected.
  - **What a bot would still see:** the code, the docs and the workflow logs, which were already public and print counts and company names only.

- **The database move** (Zac, 14 Nov 2026: "go ahead with the database move", after the architecture review scored
  the key-value storage 4/10 — 25 MB items forced month splits, detail shards and trimming, and the browser loads and
  scores everything): Cloudflare **D1** (SQLite, free plan), `apps/web/api/db.mjs` (schema `SCHEMA`: `companies` — one
  row per company on either list, `row` / `details` JSON plus lead_score, group_key, source, niche, ruled_out columns;
  `signals` — alerts, deals, customs moments; `marks` — contacted, notes, verdict, check, email; `meta`), shared by the
  Functions (binding `FX_DB`, `d1Query`) and the workflows (`scripts/d1.mjs`, Cloudflare's HTTP API; needs **Account →
  D1: Edit** on `CLOUDFLARE_API_TOKEN` — without it everything skips with a note and the site runs from the store).
  `cloudflare-setup.mjs` creates the database `fx-dashboard-db` and the binding on deploy (never writes to it; the syncs
  make the tables). **Free plan's daily limits** (14 Nov 2026: the first day's syncs hit 100,000 rows written — every
  index entry counts as a row, and every company was rewritten): `SCHEMA_VERSION` 2 — tables `WITHOUT ROWID`, no
  secondary indexes (one row written per record; a version change drops and remakes them, refilled by the next sync);
  the hash ignores figures in the lead score's reasons (a currency's % move, a fading moment) so a company is rewritten
  only when something real changes; each sync keeps to `DAILY_WRITES` (40,000 a day — 60,000 until 15 Nov 2026, when the rebuild's table drops cost writes D1 counted but didn't report back and the limit was met at 45,000 by our count, counted from D1's own
  `rows_written`, meta `writes`), marks and signals first, then companies best lead score first, the rest `deferred` to
  the next sync; a sync that meets Cloudflare's limit says so and stops cleanly; only runs on main copy (a branch push runs Niche hits in
  full — 15 Nov 2026 its copy spent 19,600 writes; since 22 Nov 2026 a branch run is a test that writes nothing at all:
  `STORE_READ_ONLY` in "Niche hits" off main and in "Alerts" on a push turns every store write into a log line —
  `store.mjs` `readOnly` / `guardWrites`, db-sync skips — and its website / parents / owner lookups run on a small sample); deletes look each key up by the primary key, `DELETE_BATCH` (1,000) at a time (16 Nov 2026: one DELETE over json_each scanned the
  whole table per key and ~17,000 stale signals ran over D1's CPU time limit, error 7429 — logged as that, not as the write limit);
  each sync logs which fields differ on a sample of the records it
  rewrites (`changedFields`, names and counts only), to find what makes records churn. The Outreach view takes Contacted and Not
  a fit from the store (right even when the database can't be written; contacted groups by key lookups, group members
  in one GROUP BY, so rows read stay low) and isn't served until a full copy exists (`complete`): the page ranks in the
  browser meanwhile. **Stage 1
  (now): a mirror** — `scripts/db-sync.mjs` (step "Database" after the finder upload, the Niche hits ranking and each
  Alerts save; `continue-on-error`) builds every record from the store (`buildRecords`: the page's own `leadScore`,
  `groupKey`, niche corrections, ruled-out reasons) and writes only rows whose hash changed (`syncTable`: batched
  `INSERT … SELECT FROM json_each(?)`, one parameter a batch; deletes what's gone), then checks the database's counts
  against the store's ("match" / "MISMATCH" fails the step). GET `?view=db` says whether the site sees it, when it
  was last copied and how many rows. Tested on Node's own SQLite (`src/db.test.js`). **Stage 2 (started)**: the sync
  also stores each company's outreach inputs (columns `held` — a serious reason
  not to progress — `timely`, `hit`, `shy`, `lead` — the score's parts); GET `?view=outreach&list=letter|call|email&offset
  &limit` ranks the **Outreach tab** in SQL (`outreachPage`: one per group by window function, contacted groups and Not
  a fit left out, the top 40 the letter, then cold call / email by the timely reason — the same lists as `outreachPlan`,
  tested side by side) and the tab uses it when the site has the database ("Ranked in the database (copied …)"), else
  works it out in the browser as before; exports page through the whole list. Every save on the page (contacted,
  notes, verdict, CRM tick, email) is also written to the database at once (`setMark`), never failing the save.
  **Zac's marks live in the database** (22 Nov 2026, the architecture review's next step: the store keeps each kind of
  mark as one item — read, change, write back — and KV can serve another location a minute-old copy, so a save from the
  phone could wipe one made on the laptop): db-sync copies the store's marks in once and sets meta `marks`
  (`adoptMarks`); from then every save (`openMarks` in `api/accounts.mjs`: `change(kind, fn)`) reads that kind from the
  database and writes only the rows it changed (`markDiff` / `writeMarks`: one statement each for sets and deletes, so a
  500-mark paste stays within D1's 50 queries a request), then copies the change into the store item; the page loads
  its marks from the database (`readMarks`). A save the database can't take goes to the store and `marks/unsynced`;
  each db-sync puts those in and rewrites any store copy that differs (`healMarks`), so the workflows reading `checks` /
  `verdicts` stay right. Next:
  the other tabs and the main list served the same way. **Stage 3**: the writers
  go straight to the database and the store's list, detail shards and month items retire.
- **Freshness strip** (top of the Accounts page; `statusLines` / `searchAllowance` in `format.js`): each data
  workflow's last outcome — Accounts list (finder), FX filings, Market moves, Accuracy audit — ok, stale (older than
  its cadence: 30h / 80h / 80h / 8 days) or failed with a link to the run, and the contact searches left this month.
  Each workflow's last step records it (`apps/web/scripts/status.mjs`, store key `status`, `recordStatus`); a run
  that dies part-way shows red here instead of passing unnoticed. When the finder's contact searches are blocked — every search
  provider with a key rejected (401/403), out of credits or its month's allowance used — while sized companies still
  wait, the finder line turns amber and says why ("contact searches blocked (1,296 waiting): Search1api key rejected ·
  Serper out of credits"; `profiles.search_problems` → `search_allowance.json` → `searchBlocked` in `format.js`). The accuracy audit runs weekly on its own (Sunday,
  "FX filings cross-check": a fresh 200-filing draw, `reader_audit.py --strict` fails the run on any broken rule).
  A chained backfill or rescan keeps `chain_left` in the filings list, so a link dropped from GitHub's queue (a newer
  waiting run replaces an older one) is restarted by the next daily scan.
- **Running it:** the GitHub workflow `fx-company-finder.yml` fills the
  dashboard's password-protected Accounts page (no run attachments: the
  repo is public)
  (`/accounts`; the list sits in the private KV store behind `/api/accounts`, never
  in the repo or the public build). A finance director outranks a financial
  controller when picking the contact. Each company's Companies House lookups
  are cached 7 days (`sourcer/register_cache.py`, `REGISTER_CACHE_DAYS`; sooner
  when newer accounts are filed) to keep within the GitHub Actions minutes; its
  website and news lookups likewise (`LOOKUP_CACHE_DAYS`, 7 — they took ~20 min
  of each run). The 6,000 slots a run (`DEFAULT_ENRICH`; 5,000 → 6,000 on 28 Nov 2026, when a night checked its 5,556 in 50 of 180 minutes with 36,771 candidates waiting — the list has room to ~6,800 under the 24 MB item; 3,500 → 5,000 on 14 Nov, when the first run without the contact hunt checked 3,750 in 104 of its 180 minutes and added 1,433 new companies, and the list was slimmed: the long text — every `*_evidence` quote and `DETAIL_FIELDS` in `api/accounts.mjs` — lives in 16 detail items, `details/0..15`, that the company page loads for itself, GET `?view=details&company=…`; the upload prints the biggest fields and, still over the item limit, leaves out the lowest-ranked companies rather than not uploading; forwards maturing within a year is precomputed as `fx_forwards_due`; 14 Nov 2026: a run checked its 2,000 in 13 of its 140 minutes, nearly all
  from the cache — ~30 new companies a night while ~39,000 candidates waited; now the time budget, `FINDER_BUDGET_MIN`
  180, sets the pace, and a night that runs out uploads what it reached with `upload-accounts.mjs --carry`, keeping the
  last list's other companies, so the list never shrinks; a company Zac has marked (any mark) always stays on the list
  with its last reading when a night doesn't re-check it, and is never left out for size (`carryOver`, `trimToFit`,
  `markedCompanies` in `api/accounts.mjs`; 28 Nov 2026, with the slots raised); the upload prints the list's size and refuses one over 24 MB;
  before that 2,000, and 1,200 until 8 Nov 2026 — a run checked those in ~12 of its
  140 minutes, so scanned paper accounts and the filings backlog were waiting on slots, not OCR time) go to companies still in
  the running: ones the cache already shows are out (filed turnover under the
  floor, an unconfirmed subsidiary) don't take one, so the next candidates in line
  get checked. The ranking ("Niche hits") starts the moment the finder finishes (`workflow_run`, 28 Nov 2026: its own
  04:23 schedule was starting ~10 hours late) and keeps the schedule only as a fallback — a gate job skips a scheduled
  start when a run has gone through in the last 16 hours. **The clock** (28 Nov 2026; `apps/web/clock/worker.mjs`, put
  on Cloudflare Workers by `scripts/clock-deploy.mjs` in the deploy workflow): a Cron Trigger every 5 minutes starts the
  finder, alerts (3-hourly with `daily: no`, 06:41 with the news, job adverts and digest), the filings scan, niche
  searches, market moves and market events on time with `workflow_dispatch` (`CLOCK` — GitHub dropped most 3-hourly
  alerts and started the rest hours late). Needs the GitHub secret `CLOCK_GITHUB_TOKEN` (fine-grained, this repository,
  Actions: Read and write) and Workers Scripts: Edit on `CLOUDFLARE_API_TOKEN`; without them the deploy says which is
  missing and the GitHub schedules run as before. Set up 29 Nov 2026: `CLOCK_GITHUB_TOKEN` saved (token `fx-clock`, no
  expiry, `zacld/fx` only, Actions: Read and write; if it's ever deleted the clock stops and the late schedules take
  over), and the deploy's Cloudflare token already had Workers Scripts Write. The deploy can also be started by hand
  (`workflow_dispatch`), to put the clock up without waiting for a push. Each workflow keeps its schedule as a fallback behind
  `.github/workflows/gate.yml` (a reusable job: a scheduled start is skipped when a run of the given kind — the clock's,
  `title`/`exclude` on the run's name: "Alerts · daily", "FX company finder (test, 50)" — went through in the last
  `hours`). 29 Nov 2026: the gate's own script failed on every scheduled start (an apostrophe inside `${…:-…}` read as
  a quote), so the fallback never ran — only the clock's and pushes' starts did; fixed, and checked with `bash -n`.
  The workflows' store and database calls are tried again on a
  Cloudflare 5xx or a dropped connection (`store.mjs` `RETRY`, `d1.mjs` `D1_TRANSIENT`; 26 Nov 2026 one 504 ended a
  day's ranking run). Scheduled every evening, 19:43 UTC (GitHub starts free scheduled runs
  hours late), so the list is ready by the morning (nightly from 8 Nov 2026). `tests/test_lead_sourcer.py`
  `TestEndToEnd` runs the workflow's whole chain (list → CSV → contact search →
  Accounts page file) on every PR.
- **The list in parts** (28 Nov 2026, the database move's first step): one store item capped the Accounts list at
  ~6,800 companies (the 25 MB item limit) while 36,771 candidates waited. Past `LIST_PART_BYTES` (20 MB) the upload
  writes it in rank order across `latest` (the best-ranked rows, with `parts`) and `latest/1`, up to `LIST_MAX_PARTS`
  (2: ~11,000 companies, what a phone still loads quickly) before the lowest-ranked unmarked companies are left out
  (`splitList`, `readList`, `listPartKey` in `api/accounts.mjs`). Every workflow reader takes the whole list with
  `readList` (alerts' tracked list, the ranking, db-sync, the ownership sample, the upload's previous list); anything
  reading `latest` alone still gets the best-ranked companies. The page asks for the parts past the first
  (`?view=part&n=…`, sent as stored, never parsed in the Function), each tried three times; a part that won't come
  leaves the best-ranked showing with "part of the list didn't load — refresh" in the top bar. Next: the finder's
  slots raised to fill its time budget once a night's run time at 6,000 is known, then the page served from the
  database a page at a time.

## The finder ran twice a night (fixed 30 Dec 2026)

The clock starts the finder at 19:43 with the form's default `max_enrich` (5000), but the run's name called any run with a `max_enrich` a test. `gate.yml` leaves tests out, so the clock's run never counted, and GitHub's late 19:43 schedule (around 01:00) ran the whole finder again: twice the Actions time and Companies House calls, and the page's list replaced at 01:40. Now only a `max_enrich` under 200 is a test, as the form says.
