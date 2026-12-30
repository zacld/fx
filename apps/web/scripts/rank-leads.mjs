// Rank every lead we've scanned (src/accounts/ranking.js) and save it for the Accounts page (leads/ranked):
//   node scripts/rank-leads.mjs enrich.json [order.json]   — enrich.json from tools/niche_hits.py --enrich-out; order.json:
//   every live lead's company number, best first (for tools/find_domains.py)
// Reads the Accounts list, the Recent FX filings list, the measured niches and the alerts from the site's private store.
// Prints counts, company names, scores and niche learnings — no people's names (the repo is public).
import { readFile, writeFile } from "node:fs/promises";
import { ALERTS_KEY, ARM_CLUES_KEY, CHECKS_KEY, DEALS_KEY, FEED_KEY, FILINGS_KEY, KEY, LISTS_KEY, MOMENTS_KEY, NICHES_KEY, RANKED_KEY, STORE, VERDICTS_KEY, armRead, dealSignals, filingsMonthKey, signalsByCompany, readList } from "../api/accounts.mjs";
import { KEY as MARKET_KEY, STORE as MARKET_STORE } from "../api/market.mjs";
import { FIT, groupKey, isOut, leadSource, likeGoodLeads, markClass, movesByCurrency, movesList, movesOf, reasonsNotToProgress, reviewLearnings, score100, setKnownGroups, setKnownLei, setKnownSignals, setScoreScale } from "../src/accounts/format.js";
import { feedRows, filedMonth, leadRows, learningRows, nicheLearnings, rankLeads, verdictLearnings } from "../src/accounts/ranking.js";
import { SENDOUT } from "../src/accounts/sendout.js";
import { STAFF_FEW, abroadCheck, foreignOwner, runFromUk, setKnownArmClues, setKnownArmRead, ukArmFit } from "../src/accounts/control.js";
import { fxSignals } from "../src/accounts/fxsignals.js";
import { openStore } from "./store.mjs";

// orderPath: company numbers, best lead first (find_domains.py); groupsPath: each company's top UK parent (psc_deals.py);
// goodPath: Zac's new prospects, best rated and newest first (owner_search.py --first)
// armPath: the UK-arm candidates (control.js ukArmFit 40+), best match first — tools/arm_clues.py reads their whole accounts
const [enrichPath, orderPath, groupsPath, gleifPath, goodPath, armPath] = process.argv.slice(2);
// each tracked company's owner from the Global LEI register (tools/gleif_owners.py), slimmed for the page
let gleifOf = {};
try {
  const all = gleifPath ? (JSON.parse(await readFile(gleifPath, "utf8")).companies || {}) : {};
  for (const [n, v] of Object.entries(all)) {
    gleifOf[n] = Object.fromEntries(Object.entries({ ultimate: v.ultimate, ultimate_country: v.ultimate_country, direct: v.direct,
      direct_country: v.direct_country, exception: v.exception, lei: v.lei ? 1 : 0,
      // the parent check (13 Dec 2026): its group's size and countries, who owns the top, and whether the parent was found by name
      top_lei: v.top_lei, top_name: v.top_name, group_size: v.group_size, group_countries: v.group_countries, top_owner: v.top_owner, by_name: v.parent_found_by === "name" ? 1 : 0 }).filter(([, x]) => x));
  }
} catch { /* no LEI owners this run */ }
let groupOf = {};
try { groupOf = groupsPath ? (JSON.parse(await readFile(groupsPath, "utf8")).groups || {}) : {}; } catch { /* no groups this run */ }
const enrich = enrichPath ? (JSON.parse(await readFile(enrichPath, "utf8")).companies || {}) : {};
const store = await openStore(STORE);
const [list, index, niches, alerts, deals, moments] = await Promise.all([KEY, FILINGS_KEY, NICHES_KEY, ALERTS_KEY, DEALS_KEY, MOMENTS_KEY]
  .map((k) => (k === KEY ? readList((key) => store.get(key, "json")) : store.get(k, "json"))));
let moves = {};
try { moves = movesByCurrency(await (await openStore(MARKET_STORE)).get(MARKET_KEY, "json")); } catch { /* no market data: no currency moments */ }
let filingRows = index?.rows || [];
for (const { month } of index?.months || []) filingRows = filingRows.concat((await store.get(filingsMonthKey(month), "json"))?.rows || []);
const listRows = list?.rows || [];

// the feedback loop: Zac's own marks (review buttons, verdicts, his lists) lean the score by niche and source
const verdicts = (await store.get(VERDICTS_KEY, "json")) || {};
const checks = (await store.get(CHECKS_KEY, "json")) || {};
const lists = (await store.get(LISTS_KEY, "json")) || {};
setKnownGroups(groupOf);   // PE up the chain, a holding company's group activity: read by the score as on the page
setKnownLei(gleifOf);      // holds an LEI (needed to trade FX forwards): read by the score as on the page
// the whole-accounts read (tools/arm_clues.py): its clues and which companies it has read — the owned-abroad second check
const armStore = (await store.get(ARM_CLUES_KEY, "json")) || {};
setKnownArmClues(Object.fromEntries(Object.entries(armStore.companies || {}).filter(([, a]) => a?.clues).map(([n, a]) => [n, a.clues])));
setKnownArmRead(armRead(armStore));
// each company once, with the niche the page shows — the rows the page learns from too (ranking.js learningRows; until
// 24 Nov 2026 every list row plus every filings row, so a company on both lists counted twice)
const marked = learningRows(listRows, leadRows(listRows, filingRows, { enrich, niches: niches?.niches || {}, groups: groupOf }));
const reviews = reviewLearnings(marked, checks, verdicts, undefined, lists);
// lookalikes by profile: the unmarked leads most like the ones Zac marked good (format.js likeGoodLeads)
const likes = likeGoodLeads(marked, checks, verdicts, lists);
const { rows, ruled_out, niche_of, shy_of, scored } = rankLeads(listRows, filingRows, { enrich, niches: niches?.niches || {}, moves, reviews, likes, groups: groupOf,
  signals: signalsByCompany([...(alerts?.items || []), ...dealSignals(deals?.items || []), ...(moments?.items || [])]) });
// the score out of 100 (format.js score100) is where a lead stands among all of them: the feed and the verdict bands use it
setScoreScale(scored.filter((s) => !s.absurd).map((s) => s.score));
const learn = nicheLearnings(scored);
const reviewed = verdictLearnings(scored, verdicts, { shyOf: shy_of });
// registered offices shared by many companies (an accountant's or a registered-office service): the weekly gift
// send-out flags them (src/accounts/sendout.js) — only those, so the item stays small
const shared_of = Object.fromEntries(Object.entries(enrich).filter(([, e]) => (Number(e.postcode_companies) || 0) >= SENDOUT.sharedMin)
  .map(([n, e]) => [n, Number(e.postcode_companies)]));
console.log(`Shared registered offices: ${Object.keys(shared_of).length.toLocaleString()} companies at a postcode with ${SENDOUT.sharedMin}+ companies registered`);
const made_at = new Date().toISOString();
await store.set(RANKED_KEY, { made_at, count: rows.length, rows, ruled_out, niche_of, shy_of, group_of: groupOf, gleif_of: gleifOf, niches: learn, verdicts: reviewed, reviews, likes, shared_of });
const feed = feedRows(scored, listRows, filingRows);
await store.set(FEED_KEY, { made_at, count: feed.length, rows: feed });
console.log(`Power Automate feed: ${feed.length.toLocaleString()} companies saved (feed/all)`);

const live = scored.filter((s) => !s.absurd);
// the order the website, parents and owner lookups work through: Zac's new prospects first (Good lead, Research harder,
// Added to mine, a list — best rated, then newest: Zac, 23 Nov 2026, "a Gemini search dedicated to each lead"), then
// Fit 90+ (the best-fitting companies, which Cognism needs a website to match), best fit first, then everyone else by
// lead score
const markedAt = (n) => String(lists[n]?.at || checks[n]?.review_at || verdicts[n]?.at || "");
const good = scored.filter((s) => markClass(s.company_number, { checks, verdicts, lists }) === "good")
  .sort((a, b) => (Number(verdicts[b.company_number]?.rating) || 0) - (Number(verdicts[a.company_number]?.rating) || 0)
    || markedAt(b.company_number).localeCompare(markedAt(a.company_number)));
const goodSet = new Set(good.map((s) => s.company_number));
const topFit = live.filter((s) => (s.fit || 0) >= 90 && !goodSet.has(s.company_number)).sort((a, b) => (b.fit || 0) - (a.fit || 0) || b.score - a.score);
const topSet = new Set([...goodSet, ...topFit.map((s) => s.company_number)]);
if (orderPath) await writeFile(orderPath, JSON.stringify([...good, ...topFit, ...live.filter((s) => !topSet.has(s.company_number))].map((s) => s.company_number)));
if (goodPath) await writeFile(goodPath, JSON.stringify({ companies: good.map((s) => s.company_number) }));
if (armPath) {
  const arms = rows.map((r) => [r.company_number, ukArmFit(r).score]).filter(([n, s]) => n && s >= 40).sort((a, b) => b[1] - a[1]);
  // then the owned-abroad leads the second check can't decide without their whole accounts (30 Dec 2026, abroadCheck),
  // best lead first: read, they are marked down or kept
  const armSet = new Set(arms.map(([n]) => n));
  const live2 = new Map(live.map((s) => [s.company_number, s.score]));
  const checkRows = listRows.filter((r) => live2.has(r.company_number) && !markClass(r.company_number, { checks, verdicts, lists }));
  const checked = checkRows.map((r) => [r, abroadCheck(r)]).filter(([, c]) => c.state);
  const toRead = checked.filter(([r, c]) => c.state === "unknown" && c.missing.some((m) => /accounts/.test(m)) && !armSet.has(r.company_number))
    .sort((a, b) => live2.get(b[0].company_number) - live2.get(a[0].company_number)).map(([r]) => r.company_number);
  await writeFile(armPath, JSON.stringify({ companies: [...arms.map(([n]) => n), ...toRead] }));
  const n = (st) => checked.filter(([, c]) => c.state === st).length;
  console.log(`UK-arm candidates for the accounts read: ${arms.length}; then ${toRead.length} owned-abroad leads for the second check`);
  // checked against his own marks, in totals only (30 Dec 2026): how often the rule would have marked down a lead he
  // judged good, or one he marked owned abroad / not a fit — the rule is only as good as that split
  const judged = listRows.filter((r) => live2.has(r.company_number) && markClass(r.company_number, { checks, verdicts, lists }))
    .map((r) => [markClass(r.company_number, { checks, verdicts, lists }), abroadCheck(r).state]).filter(([, st]) => st);
  const tally = (cls) => { const xs = judged.filter(([c]) => c === cls); return `${xs.length} (${xs.filter(([, st]) => st === "abroad").length} would be marked down, ${xs.filter(([, st]) => st === "unknown").length} not read enough)`; };
  const judgedAbroad = listRows.filter((r) => live2.has(r.company_number) && checks[r.company_number]?.review === "abroad").map((r) => abroadCheck(r).state).filter(Boolean);
  console.log(`Owned-abroad second check against your marks: good ${tally("good")}; already open ${tally("taken")}; not a fit or owned abroad ${tally("bad")} `
    + `— of those you marked "Owned abroad" ${judgedAbroad.length}: ${judgedAbroad.filter((st) => st === "abroad").length} would be marked down`);
  // which sign separates his good owned-abroad leads from the ones he marked "Owned abroad" (totals only)
  const signsOf = (r) => { const u = runFromUk(r); const b = /^(\d+) of (\d+)/.exec(r.board_line || "");
    const ab = abroadCheck(r); const fin = ab.why.find((w) => !/directors live|UK bank/.test(w)) || "";
    return { anyUk: b ? Number(b[1]) > 0 : null, halfUk: b ? Number(b[1]) / Number(b[2]) >= 0.5 : null, allAbroad: b ? Number(b[1]) === 0 : null,
      bank: Boolean(u.bank), finance: ab.state === "uk" && Boolean(fin), group: u.groupRun, read: ab.state !== "unknown",
      // his sharper three (30 Dec 2026): barely any staff, a finance person living in the UK — staff known only
      fewStaff: Number(r.employees) ? Number(r.employees) <= STAFF_FEW : null, staff25: Number(r.employees) ? Number(r.employees) <= 25 : null,
      fdUk: r.finance_contact_based ? /united kingdom|england|scotland|wales|northern ireland/i.test(r.finance_contact_based) : null }; };
  const share = (rs, k) => { const xs = rs.map(signsOf).filter((x) => x[k] !== null); return `${xs.filter((x) => x[k]).length}/${xs.length}`; };
  for (const [label, rs] of [["good", listRows.filter((r) => live2.has(r.company_number) && foreignOwner(r) && markClass(r.company_number, { checks, verdicts, lists }) === "good")],
    ["marked Owned abroad", listRows.filter((r) => live2.has(r.company_number) && foreignOwner(r) && checks[r.company_number]?.review === "abroad")]]) {
    console.log(`  signs on your ${label} (owned abroad): a UK director ${share(rs, "anyUk")}, half the board in the UK ${share(rs, "halfUk")}, `
      + `no UK director ${share(rs, "allAbroad")}, a UK bank ${share(rs, "bank")}, a UK finance sign ${share(rs, "finance")}, group runs its money ${share(rs, "group")}, `
      + `accounts read whole ${share(rs, "read")}, ${STAFF_FEW} staff or fewer ${share(rs, "fewStaff")}, 25 or fewer ${share(rs, "staff25")}, `
      + `its finance person living in the UK ${share(rs, "fdUk")}, marked down now ${rs.filter((r) => abroadCheck(r).state === "abroad").length}/${rs.length}`);
  }
  console.log(`Owned-abroad second check (unmarked leads): ${checked.length} owned abroad — ${n("uk")} with a UK sign, ${n("abroad")} marked down `
    + `as run from abroad, ${n("unknown")} not read enough yet (${checked.filter(([, c]) => c.missing.some((m) => /directors/.test(m))).length} without the directors' residence); `
    + `staff known on ${checked.filter(([r]) => Number(r.employees)).length}, a finance person's residence on ${checked.filter(([r]) => r.finance_contact_based).length}`);
}
console.log(`Lookup order: ${good.length.toLocaleString()} of your new prospects first, then ${topFit.length.toLocaleString()} leads with Fit 90+, then `
  + `${(live.length - topFit.length - good.filter((s) => !s.absurd).length).toLocaleString()} by lead score`);
// this log is public (the repo's Actions logs), so Zac's marks never name a company in it: a reason naming one of his good
// leads prints as "one of your good leads", and the lookalikes are counted, not listed by the good lead they're like
const unnamed = (w) => String(w).replace(/^Like your good lead .+?( \(|$)/, "Like one of your good leads$1");
const likeCount = {};
for (const l of Object.values(likes)) likeCount[l.like] = (likeCount[l.like] || 0) + 1;
console.log(`Lookalikes by profile: ${Object.keys(likes).length.toLocaleString()} leads like your good ones`
  + (Object.keys(likeCount).length ? ` — ${Object.keys(likeCount).length} of your good leads have lookalikes, the most for one ${Math.max(...Object.values(likeCount))}` : " — mark some leads good first"));
const groupNiches = Object.entries(groupOf).filter(([, g]) => g.activity).length;
console.log(`Holding companies labelled by their group's trading subsidiaries: ${groupNiches.toLocaleString()}`);
const bucket = (lo, hi) => live.filter((s) => s.score >= lo && s.score < hi).length;
console.log(`Leads scanned: ${scored.length.toLocaleString()} (Accounts list ${listRows.length.toLocaleString()}, FX filings not on it ${rows.length.toLocaleString()}); ` +
            `ruled out as absurd ${Object.keys(ruled_out).length.toLocaleString()}; list companies relabelled ${Object.keys(niche_of).length.toLocaleString()}`);
const momentCount = {};
for (const s of scored) for (const [w] of s.parts) {
  const k = /^(Funding round|New shares|New articles|Changed bank|Auditor|Accounting year-end|New director based|New to importing|Started (importing|exporting)|Customs trade growing|Overseas sales up|FX swung|Forward contracts maturing|Its currency moved|Insolvency|Winding-up)/.exec(w)?.[0];
  if (k) momentCount[k] = (momentCount[k] || 0) + 1;
}
console.log(`Moments in the lead score: ${Object.entries(momentCount).map(([k, n]) => `${k} ${n}`).join(", ") || "none yet"}`);
const hits = scored.filter((x) => !x.absurd && x.parts.some(([w]) => w.startsWith("Hit list")));
console.log(`Hit list (a recent FX loss and a new FD / buying companies / a PE deal): ${hits.length}`);
hits.slice(0, 20).forEach((x) => console.log(`  ${x.score}  ${x.company_name} — ${x.parts.filter(([w]) => /FX loss|finance director|Buying|Private-equity/.test(w)).map(([w]) => unnamed(w).slice(0, 60)).join(" · ")}`));
console.log(`Scores: 80+ ${bucket(80, 1e9)} · 60–79 ${bucket(60, 80)} · 40–59 ${bucket(40, 60)} · under 40 ${bucket(-1e9, 40)}`);
const filedMonths = {};
for (const r of filingRows) filedMonths[filedMonth(r)] = (filedMonths[filedMonth(r)] || 0) + 1;
console.log("FX filings by month filed: " + Object.entries(filedMonths).sort().map(([m, n]) => `${m} ${n}`).join(", "));
const short = (parts) => parts.slice(0, 4).map(([w, p]) => `${unnamed(w).split(" (")[0].slice(0, 40)} ${p > 0 ? "+" : ""}${p}`).join(" · ");
console.log("\nTop 30 leads:");
live.slice(0, 30).forEach((s, i) => console.log(`${String(i + 1).padStart(3)}. ${s.score} (${score100(s.score)}/100)  ${s.company_name}${s.onList ? "" : "  [FX filings]"}  — ${s.niche || "no niche"} — ${short(s.parts)}`));
// FX signals (Zac, 2 Dec 2026: the FX score from public records, fxsignals.js): the top 20 live leads on the Accounts list
// that he hasn't marked good, each with its FX score and the points behind it — the review table. Counts and company
// names only, as the top-30 list above (public log).
try {
  const byNumber = new Map(listRows.map((r) => [r.company_number, r]));
  const pick = live.filter((s) => s.onList && byNumber.has(s.company_number) && markClass(s.company_number, { checks, verdicts, lists }) !== "good").slice(0, 20);
  console.log("\nFX signals — top 20 leads (not your good ones): FX score, then its points");
  for (const s of pick) {
    const fx = fxSignals(byNumber.get(s.company_number));
    console.log(`  ${String(fx.score).padStart(3)}  ${s.company_name.slice(0, 44).padEnd(44)}  ${fx.confidence.padEnd(6)}  `
      + (fx.items.map((x) => `${x.key}${x.points > 0 ? "+" : ""}${x.points}${x.type === "estimate" ? "(est)" : ""}`).join(" ") || "no signal"));
  }
} catch (e) { console.log(`FX signals: couldn't list (${e.message})`); }
console.log("\nNiches by average lead score (8+ leads):");
console.log("  avg  leads  60+  band  FX loss  ruled out  niche");
for (const n of learn) console.log(`${String(n.avg).padStart(5)} ${String(n.leads).padStart(6)} ${String(n.strong).padStart(4)} ${String(n.band).padStart(5)} ${String(n.loss).padStart(8)} ${String(n.ruled_out).padStart(10)}  ${n.niche}`);
const byGroup = {};
for (const s of live) { const g = groupOf[s.company_number]; if (g?.hops) (byGroup[g.top] ||= { name: g.top_name, members: [] }).members.push(s); }
const multi = Object.values(byGroup).filter((g) => g.members.length > 1).sort((a, b) => b.members.length - a.members.length);
console.log(`\nGroups: ${Object.keys(byGroup).length} groups among the leads; ${multi.length} with 2+ leads (${multi.reduce((n, g) => n + g.members.length, 0)} leads → ${multi.length} rows)`);
multi.slice(0, 10).forEach((g) => console.log(`  ${String(g.members.length).padStart(3)}  ${g.name}: ${g.members.slice(0, 4).map((s) => s.company_name).join("; ")}`));
const shyBy = {};
for (const s of live) if (shy_of[s.company_number]) (shyBy[shy_of[s.company_number].niche] ||= []).push(s);
console.log(`\nHard to broker: ${Object.values(shyBy).flat().length} leads`);
for (const [niche, list] of Object.entries(shyBy).sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${String(list.length).padStart(4)}  ${niche}: ${list.slice(0, 4).map((s) => `${s.company_name} (${s.score})`).join("; ")}`);
}
console.log(`\nYour checks (feedback loop): ${reviews.reviewed} leads judged, ${reviews.usual}% new prospects; leaning the score — `
  + (Object.values({ ...reviews.lean.niche, ...reviews.lean.source }).map((l) => `${l.key} ${l.points > 0 ? "+" : ""}${l.points} (${l.share}% new of ${l.reviewed})`).join("; ") || "nothing yet (5+ judged a niche or source)"));
console.log(`\nYour verdicts: ${reviewed.reviewed} leads reviewed` + (reviewed.reviewed ? ` — not a fit because: ${Object.entries(reviewed.reasons).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}` : ""));
for (const kind of ["source", "band", "niche", "sector"]) {
  for (const g of reviewed[kind].slice(0, kind === "niche" ? 15 : 10)) console.log(`  ${kind.padEnd(6)} ${String(g.good_share).padStart(3)}% good (${g.good}/${g.reviewed})  ${g.key}`);
}
// This week's niche (Zac, 29 Nov 2026): owned abroad, run from the UK — how many leads have each sign, and how many
// could fill Today's list's first block (not ruled out, not marked, nothing serious but being owned abroad). Counts only.
{
  const seen = marked.filter((r) => !ruled_out[r.company_number]).map((r) => ({ r, u: runFromUk(r) })).filter(({ u }) => u.owner);
  const open = ({ r }) => !markClass(r.company_number, { checks, verdicts, lists })
    && !reasonsNotToProgress(r).some((x) => x.serious && x.kind !== "abroad");
  const n = (f) => seen.filter(f).length;
  console.log(`\nThis week's niche — owned abroad, run from the UK: ${seen.length.toLocaleString()} leads owned abroad; `
    + `${n(({ u }) => u.bank)} with their own UK bank, ${n(({ u }) => u.board)} with a mostly UK board, ${n(({ u }) => u.groupRun)} with group treasury in their accounts; `
    + `strict ${n(({ u }) => u.strict)} (${seen.filter((x) => x.u.strict && open(x)).length} unmarked and big enough for Today's list), `
    + `partly ${n(({ u }) => u.partly)} (${seen.filter((x) => x.u.partly && open(x)).length} unmarked)`);
}
// The open leads Zac pasted from his own list (Zac, 2 Dec 2026: "we are using this to see if our list has any of these"):
// where they sit among ours — how many fit well and rank high, and which sources and niches colleagues already work.
// Counts, sources and niches only — never a company's name (public log).
try {
  const pasted = new Set(Object.entries(checks).filter(([, c]) => c?.bulk && c.review === "open").map(([n]) => n));
  if (pasted.size) {
    const live = scored.filter((x) => !x.absurd && !ruled_out[x.company_number]);
    const top = new Set(live.slice().sort((a, b) => b.score - a.score).slice(0, 500).map((x) => x.company_number));
    const hit = live.filter((x) => pasted.has(x.company_number));
    const byNumber = new Map(marked.map((r) => [r.company_number, r]));
    const tally = (f) => Object.entries(hit.reduce((o, x) => { const k = f(x) || "(none)"; o[k] = (o[k] || 0) + 1; return o; }, {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join("; ");
    console.log(`\nOpen leads pasted from your list: ${pasted.size} marked, ${hit.length} among our live leads — `
      + `${hit.filter((x) => (x.fit || 0) >= 60).length} Fit 60+, ${hit.filter((x) => top.has(x.company_number)).length} in our top 500`);
    console.log(`  by source: ${tally((x) => (byNumber.has(x.company_number) ? leadSource(byNumber.get(x.company_number)) : "FX filings"))}`);
    console.log(`  by niche:  ${tally((x) => x.niche)}`);
    // the well-fitting leads not on his list and not marked: how many are this week's niche
    const fresh = marked.filter((r) => !ruled_out[r.company_number] && !markClass(r.company_number, { checks, verdicts, lists }));
    const fitOf = new Map(live.map((x) => [x.company_number, x.fit || 0]));
    const good = fresh.filter((r) => (fitOf.get(r.company_number) || 0) >= 60);
    const u = good.map((r) => runFromUk(r));
    console.log(`  not on your list and not marked: ${good.length} Fit 60+ — ${u.filter((x) => x.strict).length} owned abroad and run from the UK, `
      + `${u.filter((x) => x.partly).length} partly`);
  }
} catch (e) { console.log(`Open leads pasted from your list: couldn't count (${e.message})`); }   // never stops the ranking
const reasons = {};
for (const [number, why] of Object.entries(ruled_out)) {
  const k = why.split(" — ")[0].replace(/ \(sector \d+\)/, "").replace(/, by its name/, "");
  (reasons[k] ||= []).push(scored.find((s) => s.company_number === number));
}
console.log("\nRuled out as absurd, by reason (highest scorers shown — what the score alone would have put in front of you):");
for (const [k, list] of Object.entries(reasons).sort((a, b) => b[1].length - a[1].length)) {
  const top = list.filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 5).map((s) => `${s.company_name} (${s.score})`).join("; ");
  console.log(`  ${list.length.toString().padStart(4)}  ${k}: ${top}`);
}

// The New FD & PE tab's funnel (30 Dec 2026, Zac: "two leads on there yesterday … I want to improve that massively"):
// every company with a new FD, PE buyer or new owner in the tab's window, and where each drops out before the tab — not on
// the lists, marked, Fit too low, a serious reason not to progress. Counts only (the repo is public); Contacted marks live
// in the database, so the last step is an upper bound.
try {
  const signals = signalsByCompany([...(alerts?.items || []), ...dealSignals(deals?.items || []), ...(moments?.items || [])]);
  setKnownSignals(signals);
  const withMove = Object.keys(signals).filter((n) => movesOf({ company_number: n }).length);
  const kindsOf = (ns) => { const c = {}; for (const n of ns) for (const m of movesOf({ company_number: n })) c[m.kind] = (c[m.kind] || 0) + 1;
    return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "none"; };
  const fitOf = new Map(scored.map((x) => [x.company_number, x]));
  const pageRows = learningRows(listRows, { rows, ruled_out, niche_of }).map((r) => {
    const x = fitOf.get(r.company_number);
    return x ? { ...r, lead_score: x.score, lead_fit: x.fit } : r;
  });
  const byNumber = new Map(pageRows.map((r) => [r.company_number, r]));
  const marks = { checks, verdicts, lists };
  const why = {};
  const out = (k, n) => (why[k] ||= []).push(n);
  for (const n of withMove) {
    const r = byNumber.get(n);
    if (!r) out("not on the lists (never found, or the finder didn't keep it)", n);
    else if (r.dropped || isOut(r)) out("ruled out (Out)", n);
    else if (markClass(n, marks)) out("already marked by you", n);
    else if ((r.lead_fit || 0) < FIT.min) out(`Fit under ${FIT.min}`, n);
    else if (reasonsNotToProgress(r).some((x) => x.serious && x.kind !== "abroad")) out("a serious reason not to progress", n);
    else out("passes", n);
  }
  const tab = movesList(pageRows, marks);
  console.log(`\nNew FD & PE funnel (last 60 days): ${withMove.length} companies with a move — ${kindsOf(withMove)}`);
  for (const [k, ns] of Object.entries(why).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${String(ns.length).padStart(5)}  ${k}: ${kindsOf(ns)}`);
  console.log(`  on the tab (before Contacted marks and one a group): ${tab.length} — ${kindsOf(tab.map((x) => x.r.company_number))}`);
} catch (e) { console.log(`New FD & PE funnel: couldn't count (${e.message})`); }

