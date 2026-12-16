// The email's opening line (Zac, 16 Dec 2026: "a good 1 liner we can add to the email that shows we have taken the time to
// look at the business ie if they have had 20% rev growth last year mention that"). Rule-based, no AI: each line is made
// from one fact with a source he can open (the accounts, the register, the article) — never an estimate, and never a
// forward contract, lender, borrowing or FX loss quoted back (the email's golden rule: researched, not invasive). Only
// good news, as a congratulation or an observation. [{key, line, basis, url}], best first: what's new beats what's big.
import { abroadOf, goingAbroad, money, signalsOf, turnoverYears } from "./format.js";
import { naturalCompany, regionsAbroad } from "./email.js";

export const OPENER = { growthMin: 10, recentDays: 120, overseasMin: 30, overseasRiseMin: 5 };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
// "2026-03-31" -> "the year to March 2026"
const yearTo = (day) => {
  const m = /^(\d{4})-(\d\d)-\d\d$/.exec(String(day || ""));
  return m ? `the year to ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "your latest accounts";
};
const pct = (v) => parseFloat(String(v ?? "").replace(/[+%]/g, ""));
// "Germany (EUR): new subsidiary" -> "setting up a new subsidiary in Germany"
const ABROAD_WORDS = {
  "new subsidiary": (c) => `setting up a new subsidiary in ${c}`,
  "new office or site": (c) => `opening in ${c}`,
  "new operations": (c) => `starting operations in ${c}`,
  "entered the market": (c) => `expanding into ${c}`,
  "bought a business there": (c) => `the acquisition in ${c}`,
  "plans to set up there": (c) => `your plans for ${c}`,
};
const THE = /^(?:United Kingdom|Netherlands|Czech Republic|UAE|Philippines)$/;
const place = (c) => (/^(?:United States|USA)$/.test(c) ? "the US" : THE.test(c) ? `the ${c}` : c);

export function openingLines(r = {}, { signals = signalsOf(r.company_number), today = new Date() } = {}) {
  const out = [];
  const add = (key, line, basis, url = "") => out.push({ key, line, basis, url });
  const accounts = r.accounts_url || "";

  // 1. Going abroad: the newest thing their own accounts say
  const abroad = abroadOf(r);
  if (abroad && goingAbroad(r, today).length) {
    const [first] = goingAbroad(r, today);
    const m = /^(.+?) \([A-Z]{3}\): (.+)$/.exec(first);
    const say = m && ABROAD_WORDS[m[2]];
    if (say) {
      const plan = m[2] === "plans to set up there";
      add("abroad", plan ? `I read about ${say(place(m[1]))} in your latest accounts — an exciting next step.`
        : `Congratulations on ${say(place(m[1]))} — I saw it in your latest accounts.`, `Their accounts: ${abroad.evidence || first}`, abroad.url);
    }
  }
  // 2. A deal in the news or the register lately (bought a business, raised money)
  const cutoff = new Date(today.getTime() - OPENER.recentDays * 864e5).toISOString().slice(0, 10);
  const recent = (kind) => signals.filter((s) => s.kind === kind && String(s.at || "") >= cutoff && /^https?:\/\//.test(s.url || ""))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const bought = recent("acquired");
  const named = String(r.acquisitions || "").split("; ").map((x) => x.replace(/ \(abroad\)$/, "").trim()).filter((x) => x && !/^Bought a subsidiary/i.test(x));
  if (bought) add("deal", named.length ? `Congratulations on the acquisition of ${naturalCompany(named[0])}.` : "Congratulations on the recent acquisition.",
    `${bought.title} (${String(bought.at).slice(0, 10)})`, bought.url);
  else if (named.length) add("deal", `I saw the acquisition of ${naturalCompany(named[0])} in your latest accounts — congratulations.`,
    `Their accounts: ${r.acquisitions_evidence || r.acquisitions}`, accounts);
  const funding = recent("news_funding");
  if (funding) add("funding", "Congratulations on the recent investment — exciting times for the business.", `${funding.title} (${String(funding.at).slice(0, 10)})`, funding.url);

  // 3. Revenue growth (Zac's example): "up 24% to £50.5m in the year to March 2026"
  const { now, growth } = turnoverYears(r);
  // only from a recent year: accounts to a date in the last two years
  const end = String(r.turnover_period_end || r.period_end || "");
  const fresh = !/^\d{4}-\d\d-\d\d$/.test(end) || (today - new Date(end)) / 864e5 <= 730;
  if (now && fresh && growth !== null && growth >= OPENER.growthMin && growth < 500) {
    add("growth", `Congratulations on a strong year — revenue up ${Math.round(growth)}% to ${money(now)} in ${yearTo(end)}.`,
      `Turnover ${money(now)}, ${r.turnover_growth} on the year before, from their filed accounts`, r.turnover_url || accounts);
  }
  // 4. Sales abroad: growing, or a big part of the business — the regions from their own turnover note
  const share = pct(r.overseas_turnover_share), prior = pct(r.overseas_turnover_share_prior);
  const regions = regionsAbroad(r.turnover_regions).map(place);
  if (Number.isFinite(share) && Number.isFinite(prior) && share >= OPENER.overseasMin && share - prior >= OPENER.overseasRiseMin) {
    add("overseas", `I noticed international sales have grown to ${Math.round(share)}% of revenue${regions.length ? `, with ${listOf(regions.slice(0, 2))} leading the way` : ""}.`,
      `Sales abroad ${Math.round(share)}% of turnover, from ${Math.round(prior)}% the year before (their turnover note)`, r.turnover_regions_url || accounts);
  } else if (Number.isFinite(share) && share >= OPENER.overseasMin && regions.length) {
    add("overseas", `With ${Math.round(share)}% of your sales now outside the UK, across ${listOf(regions)}, the international side of the business clearly matters.`,
      `Sales abroad ${Math.round(share)}% of turnover (their turnover note): ${r.turnover_regions}`, r.turnover_regions_url || accounts);
  }
  // 5. Their own offices abroad
  const subs = String(r.subsidiaries_abroad || "").split(/,\s*/).map((s) => s.replace(/\s*\([A-Z]{3}\)$/, "").trim()).filter(Boolean).map(place);
  if (subs.length) add("subsidiaries", `I can see the group has operations in ${listOf([...new Set(subs)].slice(0, 3))} as well as the UK.`,
    `Subsidiaries abroad in their accounts: ${r.subsidiaries_abroad}`, accounts);
  return out;
}
