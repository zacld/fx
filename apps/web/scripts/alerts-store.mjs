// The alerts job's files in the site's private store (tools/ch_alerts.py; workflow ch-alerts.yml):
//   node scripts/alerts-store.mjs tracked tracked.json          {company number: name} of the Accounts + FX filings lists
//   node scripts/alerts-store.mjs get alerts|stream|discoveries file.json
//   node scripts/alerts-store.mjs put alerts|stream|discoveries file.json
//   node scripts/alerts-store.mjs get|put niches file.json      each niche's measured numbers (tools/niche_hits.py)
//   node scripts/alerts-store.mjs get checks|verdicts|lists|searches file.json; put search_results|lookalikes file.json
//   node scripts/alerts-store.mjs abroad_candidates out.json   [{n, filed}] for tools/going_abroad.py: Zac's lists first, then
//     every lead whose accounts were filed in the last ~13 months, biggest turnover first
// Counts only in the log (public repo).
import { readFile, writeFile } from "node:fs/promises";
import { ALERTS_KEY, CHECKS_KEY, EMERGING_KEY, JOBS_KEY, DEALS_KEY, LISTS_KEY, LOOKALIKES_KEY, SEARCHES_KEY, SEARCH_RESULTS_KEY, VERDICTS_KEY, DISCOVERIES_KEY, LEI_FINDS_KEY, DOMAINS_KEY, FILINGS_KEY, KEY, MOMENTS_KEY, NICHES_KEY, OWNERS_KEY, PARENTS_KEY, ARM_CLUES_KEY, FINANCE_PEOPLE_KEY, GOING_ABROAD_KEY, RANKED_KEY, STORE, STREAM_KEY, filingsMonthKey, readList } from "../api/accounts.mjs";
import { openStore } from "./store.mjs";

const KEYS = { filing_watch: "filing_watch", alerts: ALERTS_KEY, stream: STREAM_KEY, discoveries: DISCOVERIES_KEY, lei_finds: LEI_FINDS_KEY, niches: NICHES_KEY, deals: DEALS_KEY, domains: DOMAINS_KEY, moments: MOMENTS_KEY, owners: OWNERS_KEY, parents: PARENTS_KEY, arm_clues: ARM_CLUES_KEY, finance_people: FINANCE_PEOPLE_KEY, going_abroad: GOING_ABROAD_KEY,
  checks: CHECKS_KEY, verdicts: VERDICTS_KEY, lists: LISTS_KEY, searches: SEARCHES_KEY, search_results: SEARCH_RESULTS_KEY, lookalikes: LOOKALIKES_KEY, emerging: EMERGING_KEY, jobs: JOBS_KEY };
const [command, name, file] = process.argv.slice(2);
if (["tracked", "abroad_candidates"].includes(command) ? !name : !(["get", "put"].includes(command) && KEYS[name] && file)) {
  console.error("usage: node alerts-store.mjs tracked out.json | get|put alerts|stream|filing_watch|discoveries|lei_finds|niches|deals|domains|moments|owners|parents|arm_clues|finance_people|going_abroad|checks|verdicts|lists|searches|search_results|lookalikes|emerging|jobs file.json");
  process.exit(2);
}
const store = await openStore(STORE);
if (command === "tracked") {
  const tracked = {};
  const list = await readList((key) => store.get(key, "json"));
  for (const r of list?.rows || []) if (r.company_number) tracked[r.company_number] = r.company_name || "";
  const index = await store.get(FILINGS_KEY, "json");
  for (const { month } of index?.months || []) {
    const item = await store.get(filingsMonthKey(month), "json");
    for (const r of item?.rows || []) if (r.company_number && !tracked[r.company_number]) tracked[r.company_number] = r.company_name || "";
  }
  await writeFile(name, JSON.stringify(tracked));
  console.log(`tracked: ${Object.keys(tracked).length} companies (${store.where})`);
} else if (command === "abroad_candidates") {
  const [list, ranked, lists] = await Promise.all([readList((key) => store.get(key, "json")), store.get(RANKED_KEY, "json"), store.get(LISTS_KEY, "json")]);
  const since = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  const by = new Map();
  for (const r of [...(list?.rows || []), ...(ranked?.rows || [])]) {
    const n = r.company_number, filed = String(r.accounts_filed_on || r.filed || "");
    if (n && !by.has(n)) by.set(n, { n, filed, t: Number(r.turnover_gbp) || 0, listed: !!(lists || {})[n] });
  }
  const out = [...by.values()].filter((c) => c.listed || c.filed >= since)
    .sort((a, b) => (b.listed - a.listed) || (b.t - a.t)).map(({ n, filed }) => ({ n, filed }));
  await writeFile(name, JSON.stringify(out));
  console.log(`going abroad candidates: ${out.length} (accounts filed since ${since}, or on a list) of ${by.size} leads (${store.where})`);
} else if (command === "get") {
  const data = await store.get(KEYS[name], "json");
  await writeFile(file, JSON.stringify(data || {}));
  console.log(`${name}: ${data ? "fetched" : "none yet"} (${store.where})`);
} else {
  const data = JSON.parse(await readFile(file, "utf8"));
  await store.set(KEYS[name], data);
  console.log(`${name}: saved${data.count !== undefined ? ` (${data.count})` : ""} (${store.where})`);
}
