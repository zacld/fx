// A workflow's outcome for the Accounts page's freshness strip, in the site's private store (fx-accounts/status):
//   node scripts/status.mjs <finder|filings|market|audit|alerts> <ok|partial|failed> [note] [extra.json]
// The last step of each data workflow (if: always()), so a failed or stalled run shows on the page instead of passing
// unnoticed. extra.json's fields are added (the finder's search allowance). Skipped without store secrets.
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { STATUS_KEY, STORE, recordStatus } from "../api/accounts.mjs";
import { cloudflareConfigured, netlifyConfigured, openStore } from "./store.mjs";

// Counts cover the whole feed, before filtering to tracked companies.
export function streamStatus(report, previous = {}, saved = true) {
  const streams = {};
  let state = saved ? "ok" : "failed";
  for (const name of ["officers", "charges", "psc", "filings", "insolvency"]) {
    const item = report?.[name];
    const events = item?.events ?? 0;
    const reason = item?.reason || "no report";
    const error = !["caught up", "time up"].includes(reason);
    const issue = error ? reason : (!events ? "empty" : "");
    const streak = issue ? (previous[name]?.streak || 0) + 1 : 0;
    streams[name] = { events, issue, streak };
    if (streak >= 2) state = "failed";
    else if (streak && state === "ok") state = "partial";
  }
  const note = Object.entries(streams).filter(([, s]) => s.issue)
    .map(([name, s]) => `${name} ${s.issue} (${s.streak} consecutive)`).join(", ");
  return { streams, state, note: [!saved && "Alerts run failed", note].filter(Boolean).join(" · ") };
}

export function watchStatus(streams, report, prior = {}) {
  const issue = !report ? "missing report" : report.reason || (!report.checked ? "no companies checked" : "");
  const streak = issue ? (prior.streak || 0) + 1 : 0;
  const state = streams.state === "failed" || streak >= 2 ? "failed" : issue ? "partial" : streams.state;
  return { ...streams, state, watch: { ...report, issue, streak },
    note: [streams.note, issue && `Filing watch ${issue} (${streak} consecutive)`].filter(Boolean).join(" · ") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [job, state, note = "", extraPath = "", watchPath = ""] = process.argv.slice(2);
  if (!job || !["ok", "partial", "failed"].includes(state)) {
    console.error("usage: node scripts/status.mjs <job> <ok|partial|failed> [note] [extra.json]");
    process.exit(2);
  }
  if (!cloudflareConfigured() && !netlifyConfigured()) {
    console.log("No store secrets: status not recorded");
    process.exit(0);
  }
  let extra = {};
  if (extraPath) {
    try { extra = JSON.parse(await readFile(extraPath, "utf8")); } catch { /* no extra this run */ }
  }
  const run = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const store = await openStore(STORE);
  const previous = await store.get(STATUS_KEY);
  if (job === "alerts") extra = streamStatus(extra, previous?.jobs?.alerts?.streams, state === "ok");
  if (job === "alerts" && watchPath) {
    let report;
    try { report = JSON.parse(await readFile(watchPath, "utf8")); } catch { /* explicitly flag a missing report */ }
    extra = watchStatus(extra, report, previous?.jobs?.alerts?.watch);
  }
  const status = recordStatus(previous, job, { at: new Date().toISOString(), state, note, run, ...extra });
  await store.set(STATUS_KEY, status);
  console.log(`status: ${job} ${status.jobs[job].state}`);
}
