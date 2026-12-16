// The clock (28 Nov 2026): GitHub starts its free scheduled runs hours late and drops many — in the week to 28 Nov the
// 3-hourly alerts ran 15 times in 4 days, the 04:23 ranking started at ~14:00 and the 09:23 filings scan at ~19:00.
// This Cloudflare Worker's Cron Trigger fires every TICK_MINUTES and starts each workflow whose time has come with a
// workflow_dispatch, which GitHub starts at once. The workflows keep their own schedules as a fallback: a late scheduled
// start is skipped when the clock has started that workflow lately (.github/workflows/gate.yml).
//
// Deployed by apps/web/scripts/clock-deploy.mjs (in "Deploy dashboard to Cloudflare") with the GitHub token it needs as
// the secret GITHUB_TOKEN: a fine-grained token for this repository with Actions: Read and write, nothing else.

export const REPO = "zacld/fx";
export const TICK_MINUTES = 5;

// Times in UTC, as the workflows' own schedules. The ranking ("Niche hits") isn't here: it starts when the finder ends.
export const CLOCK = [
  { workflow: "fx-company-finder.yml", cron: "43 19 * * *" },                         // the nightly finder
  { workflow: "ch-alerts.yml", cron: "17 */3 * * *", inputs: { daily: "no" } },     // the alerts, every 3 hours
  { workflow: "ch-alerts.yml", cron: "41 6 * * *", inputs: { daily: "yes" } },      // news, job adverts and the digest
  { workflow: "fx-filings.yml", cron: "23 9 * * 2-6", inputs: { mode: "daily" } },  // the day's filed accounts
  { workflow: "niche-search.yml", cron: "41 * * * *" },                             // Zac's niche searches
  { workflow: "going-abroad.yml", cron: "17 * * * *" },                             // leads' accounts read for moves abroad
  { workflow: "fx-market-moves.yml", cron: "7 6 * * 1-5" },                         // yesterday's close
  { workflow: "fx-market-moves.yml", cron: "37 15 * * 1-5" },                       // after the ECB's fix
  { workflow: "discovery.yml", cron: "0 5 * * 1-5" },                               // the day's market events
];

// One cron field ("*", "*/3", "2-6", "1,15", "7") against a value.
function fieldMatches(field, value) {
  return String(field).split(",").some((part) => {
    const [range, stepText] = part.split("/");
    const step = stepText ? Number(stepText) : 1;
    let lo, hi;
    if (range === "*") [lo, hi] = [0, 59];
    else if (range.includes("-")) [lo, hi] = range.split("-").map(Number);
    else [lo, hi] = [Number(range), stepText ? 59 : Number(range)];
    return value >= lo && value <= hi && (value - lo) % step === 0;
  });
}

/** Whether a five-field cron expression (minute hour day-of-month month day-of-week, UTC) fires at this minute. */
export function cronMatches(cron, date) {
  const [min, hour, dom, mon, dow] = String(cron).trim().split(/\s+/);
  return fieldMatches(min, date.getUTCMinutes()) && fieldMatches(hour, date.getUTCHours())
    && fieldMatches(dom, date.getUTCDate()) && fieldMatches(mon, date.getUTCMonth() + 1)
    && fieldMatches(dow, date.getUTCDay());
}

/** The clock's entries due in the minutes after `from` up to and including `to` (one tick), each once. */
export function dueBetween(clock, from, to) {
  const out = [];
  const start = Math.floor(from.getTime() / 60e3) + 1, end = Math.floor(to.getTime() / 60e3);
  for (const entry of clock) {
    for (let m = start; m <= end; m++) {
      if (cronMatches(entry.cron, new Date(m * 60e3))) { out.push(entry); break; }
    }
  }
  return out;
}

/** Starts one workflow on main; GitHub answers 204 when it's queued. */
export async function dispatch(entry, token, fetchImpl = fetch) {
  const res = await fetchImpl(`https://api.github.com/repos/${REPO}/actions/workflows/${entry.workflow}/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "fx-clock",                 // GitHub refuses API calls without one
      "x-github-api-version": "2022-11-28",
    },
    body: JSON.stringify({ ref: "main", ...(entry.inputs ? { inputs: entry.inputs } : {}) }),
  });
  if (res.status !== 204) throw new Error(`${entry.workflow}: GitHub answered ${res.status} ${(await res.text()).slice(0, 200)}`);
  return entry.workflow;
}

export async function tick(scheduledTime, env, fetchImpl = fetch) {
  const to = new Date(scheduledTime);
  const due = dueBetween(CLOCK, new Date(to.getTime() - TICK_MINUTES * 60e3), to);
  if (!due.length) return [];
  if (!env.GITHUB_TOKEN) throw new Error("no GITHUB_TOKEN secret: nothing started");
  const results = await Promise.allSettled(due.map((e) => dispatch(e, env.GITHUB_TOKEN, fetchImpl)));
  for (const r of results) console.log(r.status === "fulfilled" ? `started ${r.value}` : `not started — ${r.reason.message}`);
  return results;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(tick(controller.scheduledTime, env));
  },
  // a plain answer for anyone who opens the Worker's address: what it is, never what it holds
  async fetch() {
    return new Response("fx clock: starts the dashboard's data jobs on time\n", { headers: { "content-type": "text/plain" } });
  },
};
