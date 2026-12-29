// Recompute the dashboard's picks from the same list, ranked filings and private marks.
// Only company numbers leave this process. Nothing about a mark goes into the watch state.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ARM_CLUES_KEY, CHECKS_KEY, CONTACTED_KEY, DEALS_KEY, DOMAINS_KEY, LISTS_KEY, MOMENTS_KEY,
  NICHES_KEY, OWNERS_KEY, PARENTS_KEY, RANKED_KEY, STORE, VERDICTS_KEY, dealSignals, readList, signalsByCompany } from "../api/accounts.mjs";
import { KEY as MARKET_KEY, STORE as MARKET_STORE } from "../api/market.mjs";
import { setKnownArmClues } from "../src/accounts/control.js";
import { elsewhere, likeGoodLeads, markClass, movesByCurrency, nicheTiers, reviewLearnings, setKnownGroups,
  setKnownLei, setKnownOwnerSearch, setKnownParents, setKnownSignals, setKnownSites, setKnownWins, todaysPlan, withLeadScores } from "../src/accounts/format.js";
import { learningRows } from "../src/accounts/ranking.js";
import { openStore } from "./store.mjs";

export function priorities(allRows, marks) {
  const numbers = rows => rows.map(r => r.company_number);
  const rows = allRows.filter(r => (!elsewhere(r) && marks.checks[r.company_number]?.review !== "abroad") || marks.contacted[r.company_number]);
  const picks = todaysPlan(rows, marks, { abroadRows: allRows }).picks.map(p => p.r);
  const good = Object.keys({ ...marks.checks, ...marks.verdicts }).filter(n => markClass(n, marks) === "good");
  return { priority: [...new Set([...good, ...numbers(picks)])],
    ranked: numbers([...allRows].sort((a, b) => b.lead_score - a.lead_score)) };
}

export async function filingPlan(store, alerts, market) {
  const [list, ranked, checks, verdicts, lists, contacted, niches, deals, moments, arms, sites, owners, parents] = await Promise.all([
    readList(key => store.get(key, "json")), ...[RANKED_KEY, CHECKS_KEY, VERDICTS_KEY, LISTS_KEY, CONTACTED_KEY, NICHES_KEY,
      DEALS_KEY, MOMENTS_KEY, ARM_CLUES_KEY, DOMAINS_KEY, OWNERS_KEY, PARENTS_KEY].map(async k => await store.get(k, "json") || {}),
  ]);
  const signals = signalsByCompany([...(alerts.items || []), ...dealSignals(deals.items), ...(moments.items || [])]);
  setKnownSignals(signals);
  setKnownGroups(ranked.group_of);
  setKnownLei(ranked.gleif_of);
  setKnownArmClues(Object.fromEntries(Object.entries(arms.companies || {}).map(([n, a]) => [n, a?.clues])));
  setKnownSites(Object.fromEntries(Object.entries(sites.sites || {}).map(([n, s]) => [n, s.website])));
  setKnownParents(parents.companies);
  setKnownOwnerSearch(Object.fromEntries(Object.entries(owners.companies || {}).filter(([, o]) => o.owner)
    .map(([n, o]) => [n, { ...o, chain: (o.chain || []).map(c => c.owner) }])));
  const listed = list?.rows || [];
  const base = learningRows(listed, ranked).map((r, i) => i < listed.length ? r : { ...r, rank: 100000 + i - listed.length });
  const wins = Object.fromEntries(Object.entries(contacted).filter(([, v]) => ["booked", "opportunity"].includes(v?.response)).map(([n, v]) => [n, v.response]));
  setKnownWins(wins, base);
  const reviews = reviewLearnings(base, checks, verdicts, undefined, lists);
  const likes = likeGoodLeads(base, checks, verdicts, lists, wins);
  const rows = withLeadScores(base.map(r => verdicts[r.company_number]?.verdict === "not_fit" ? { ...r, qualified: "Out" } : r),
    { niches: nicheTiers(niches.niches), signals, moves: movesByCurrency(market), madeAt: list?.made_at, reviews, likes });
  return priorities(rows, { checks, verdicts, lists, contacted });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const alerts = JSON.parse(await readFile("alerts.json", "utf8"));
  const market = await (await openStore(MARKET_STORE)).get(MARKET_KEY, "json");
  const plan = await filingPlan(await openStore(STORE), alerts, market);
  await writeFile("watch_plan.json", JSON.stringify(plan));
  console.log(`Watch plan: ${plan.priority.length} priority, ${plan.ranked.length} ranked`);
}
