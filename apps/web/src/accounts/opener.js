// The email's opening line (Zac, 16 Dec 2026: "a good 1 liner we can add to the email that shows we have taken the time to
// look at the business ie if they have had 20% rev growth last year mention that", then, with a set of examples: "we just
// want a good 1 liner like say its a family run business or increased revenue etc, offer alternatives like this").
// A genuine compliment that recognises an achievement — not their business explained back to them. Rule-based, no AI:
// each line rests on one or two facts with a source he can open (the accounts, the register, the article); never an
// estimate, and never a forward contract, lender, borrowing or FX loss (the email's golden rule: researched, not
// invasive). Good news only. [{key, line, basis, url}], the most timely first; the page offers them all as options.
import { abroadOf, appointedIso, chCompanyUrl, familyRun, foreignOwned, goingAbroad, industryOf, money, signalsOf, turnoverYears } from "./format.js";
import { naturalCompany, regionsAbroad } from "./email.js";

export const OPENER = { growthMin: 10, bigGrowth: 20, recentDays: 120, overseasMin: 30, overseasRiseMin: 5, yearsMin: 20, max: 5 };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const yearTo = (day) => {
  const m = /^(\d{4})-(\d\d)-\d\d$/.exec(String(day || ""));
  return m ? `the year to ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "the last year";
};
const pct = (v) => parseFloat(String(v ?? "").replace(/[+%]/g, ""));
const THE = /^(?:United Kingdom|Netherlands|Czech Republic|UAE|Philippines)$/i;
// a place as a sentence says it: "the US", "the Netherlands"; "UK and Europe" is Europe
const place = (c) => {
  const s = String(c).replace(/^(?:the\s+)?(?:UK|United Kingdom)\s*(?:&|and)\s*/i, "").trim();
  if (/^(?:the\s+)?(?:United States(?: of America)?|USA|US|America)$/i.test(s)) return "the US";
  if (/^(?:the\s+)?Republic of Ireland$/i.test(s)) return "Ireland";
  return THE.test(s) ? `the ${s}` : s;
};
const capital = (s) => s.replace(/\b(Of|And|The)\b/g, (w) => w.toLowerCase());
const places = (list) => [...new Set(list.map((c) => capital(place(c))).filter((p) => p && !/^(?:the\s+)?(?:UK|United Kingdom)$/i.test(p)))];
// £35.7m -> "nearly £36m", £35.2m -> "over £35m", £1.24bn -> "over £1.2bn"
export function roughly(gbp) {
  const n = Number(gbp) || 0;
  if (n >= 1e9) return `over £${Math.floor(n / 1e8) / 10}bn`;
  if (n < 1e6) return money(n);
  const m = n / 1e6, up = Math.ceil(m), down = Math.floor(m);
  return up !== down && up - m <= 0.4 ? `nearly £${up}m` : `over £${down}m`;
}
// "particularly in {sector}": the industry from its own sector codes (industryOf), in words a person would use
const SECTOR = {
  "Manufacturing: food, drink & tobacco": "food and drink manufacturing", "Wholesale: food, drink & tobacco": "the food and drink trade",
  "Manufacturing: chemicals, pharma & plastics": "chemicals and plastics", "Manufacturing: metals & minerals": "the metals industry",
  "Manufacturing: electronics & electrical": "electronics", "Manufacturing: machinery": "engineering",
  "Manufacturing: textiles & clothing": "textiles and clothing", "Manufacturing: vehicles & transport equipment": "automotive manufacturing",
  "Manufacturing: wood, paper & print": "print and packaging", "Manufacturing: furniture & other": "manufacturing",
  "Wholesale: household & consumer goods": "consumer goods", "Wholesale: fuel, metals, chemicals & materials": "the materials trade",
  "Wholesale: machinery & equipment": "the equipment trade", "Wholesale: IT & electronics": "technology distribution",
  "Wholesale: agricultural goods & live animals": "the agricultural trade", "Wholesale: general": "wholesale",
  "Transport, logistics & freight": "logistics", "Construction": "construction", "Retail": "retail", "Motor trade": "the motor trade",
  "Farming, forestry & fishing": "agriculture", "Hotels & food service": "hospitality", "Energy, water & waste": "the energy sector",
  "Mining & quarrying": "mining and quarrying", "Media, telecoms & IT": "technology", "Trade agents & brokers": "trading",
  "Leisure & other services": "leisure", "Professional services": "professional services", "Business support & rental": "business services",
};
const ABROAD_WORDS = {
  "new subsidiary": (c) => `the new subsidiary in ${c}`, "new office or site": (c) => `opening in ${c}`,
  "new operations": (c) => `starting operations in ${c}`, "entered the market": (c) => `expanding into ${c}`,
  "bought a business there": (c) => `the acquisition in ${c}`, "plans to set up there": (c) => `the plans for ${c}`,
};

// lower case, letters and digits only, company suffixes dropped: "ACME (UK) Ltd." -> "acme uk"
const plain = (t) => String(t || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
  .replace(/\b(?:limited|ltd|plc|llp|llc|inc|gmbh|group|holdings?)\b/g, " ").replace(/\s+/g, " ").trim();

export function openingLines(r = {}, { signals = signalsOf(r.company_number), today = new Date() } = {}) {
  const out = [];
  const add = (key, line, basis, url = "") => { if (!out.some((x) => x.line === line)) out.push({ key, line, basis, url }); };
  // "Mciver" -> "McIver", "Trading CO" -> "Trading Co"
  const name = (naturalCompany(r.company_name || "") || "the business").replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`).replace(/\bCO\b/g, "Co");
  const accounts = r.accounts_url || "";
  const sector = SECTOR[industryOf(r)] || "";
  const { now, growth } = turnoverYears(r);
  const end = String(r.turnover_period_end || r.period_end || "");
  const freshYear = !/^\d{4}-\d\d-\d\d$/.test(end) || (today - new Date(end)) / 864e5 <= 730;
  const grew = now && freshYear && growth !== null && growth < 500 ? growth : null;
  const owners = String(r.owners || "");
  // independent: owned by people — no company, investor or anything abroad behind it on the register
  const independent = Boolean(owners) && !/\((?:corporate|other)/i.test(owners) && !r.pe_backed && !foreignOwned(r);
  const growthUrl = r.turnover_url || accounts, ch = chCompanyUrl(r.company_number);

  // 1. What's new: a move abroad in its latest accounts, a deal in the news lately
  const abroad = abroadOf(r);
  const [move] = abroad ? goingAbroad(r, today) : [];
  const mm = move && /^(.+?) \([A-Z]{3}\): (.+)$/.exec(move);
  if (mm && ABROAD_WORDS[mm[2]]) {
    add("abroad", `Congratulations on ${ABROAD_WORDS[mm[2]](place(mm[1]))} — an exciting step for ${name}.`, `Their accounts: ${abroad.evidence || move}`, abroad.url);
  }
  const cutoff = new Date(today.getTime() - OPENER.recentDays * 864e5).toISOString().slice(0, 10);
  const recent = (kind) => signals.filter((s) => s.kind === kind && String(s.at || "") >= cutoff && /^https?:\/\//.test(s.url || ""))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const bought = recent("acquired"), funding = recent("news_funding");
  const named = String(r.acquisitions || "").split("; ").map((x) => x.replace(/ \(abroad\)$/, "").trim()).filter((x) => x && !/^Bought a subsidiary/i.test(x));
  // the name and the link come from the same source: a company is named only when the linked article names it, else
  // "recent acquisition" (Zac, 16 Dec 2026: an older deal's name was paired with a newer deal's article)
  const said = bought ? plain(bought.title) : "";
  const target = named.map((x) => naturalCompany(x)).find((x) => plain(x).length >= 3 && ` ${said} `.includes(` ${plain(x)} `));
  if (bought) add("deal", `Congratulations on the ${target ? `acquisition of ${target}` : "recent acquisition"} — an exciting time for ${name}.`,
    `${bought.title} (${String(bought.at).slice(0, 10)})`, bought.url);
  if (funding) add("funding", `Congratulations on the recent investment — exciting times for ${name}.`, `${funding.title} (${String(funding.at).slice(0, 10)})`, funding.url);
  // A new finance director or a new owner (29 Dec 2026, Zac: "go hard on the companies which have a new FD or been bought
  // by a PE"): good news only — never the debt behind a buyout, and nothing for an FD who left or a role still advertised
  const fd = recent("new_fd") || recent("news_fd");
  const fdFiled = r.new_fd_in_accounts && appointedIso(r.new_fd_in_accounts) >= cutoff ? appointedIso(r.new_fd_in_accounts) : "";
  if (fd || fdFiled) {
    const basis = fd ? `${fd.title} (${String(fd.at).slice(0, 10)})` : `${r.new_fd_in_accounts} (the directors' list in their accounts)`;
    const url = fd ? fd.url : accounts || `${ch}/officers`;
    add("fd", `Congratulations on joining ${name} — an exciting time to be taking on the finance role.`, basis, url);
    add("fd", `Congratulations on your recent appointment at ${name}.`, basis, url);
  }
  const pe = recent("pe_buyout") || recent("new_owner_pe") || recent("news_pe");
  if (pe) add("owner", `Congratulations on the new investment — an exciting new chapter for ${name}.`, `${pe.title} (${String(pe.at).slice(0, 10)})`, pe.url);
  const eot = recent("eot");
  if (eot) add("owner", `Congratulations on becoming employee-owned — a great move for the team at ${name}.`, `${eot.title} (${String(eot.at).slice(0, 10)})`, eot.url);
  const joined = !pe && !eot && recent("overseas_buyer");
  if (joined) add("owner", `Congratulations on the recent change of ownership — an exciting new chapter for ${name}.`, `${joined.title} (${String(joined.at).slice(0, 10)})`, joined.url);

  // 2. Family-run (two or more directors or owners share a surname — the register), with what it has built
  const family = familyRun(r);
  if (family) {
    const basis = `Companies House: ${family}`;
    add("family", `It's great to see ${independent ? "an independent, " : "a "}family-run business like ${name} doing so well, particularly in ${sector || "such a competitive industry"}.`, basis, `${ch}/officers`);
    if (now >= 5e6) add("family", `Building a family-run business to ${roughly(now)} in turnover is a real achievement${sector ? `, particularly in ${sector}` : ""}.`,
      `${basis}; turnover ${money(now)} in their accounts`, growthUrl);
    if (grew !== null && grew >= 5) add("family", `It's refreshing to see a family-run business like ${name} continuing to grow${independent ? " whilst keeping its independence" : ""}.`,
      `${basis}; turnover up ${Math.round(grew)}% in ${yearTo(end)}`, growthUrl);
    if (/two generations/.test(family)) add("family", `It's great to see a second-generation family business like ${name} going from strength to strength.`, basis, `${ch}/officers`);
  } else if (independent && now >= 5e6) {
    add("independent", `It's great to see an independent business like ${name} doing so well${sector ? ` in ${sector}` : ""}.`,
      `Owned by individuals, no group or investor behind it on the register; turnover ${money(now)}`, `${ch}/persons-with-significant-control`);
  }

  // 3. Revenue growth (Zac's example)
  if (grew !== null && grew >= OPENER.growthMin) {
    add("growth", grew >= OPENER.bigGrowth
      ? `Growing revenue by ${Math.round(grew)}% in a single year is a real achievement — congratulations to the team at ${name}.`
      : `Congratulations on another strong year, with revenue up ${Math.round(grew)}% to ${roughly(now)}.`,
      `Turnover ${money(now)}, ${r.turnover_growth} on the year before (${yearTo(end)}), from their filed accounts`, growthUrl);
  }

  // 4. Built an international business from the UK (their own turnover note), else its own companies abroad
  const share = pct(r.overseas_turnover_share), prior = pct(r.overseas_turnover_share_prior);
  const regions = places(regionsAbroad(r.turnover_regions));
  if (Number.isFinite(share) && share >= OPENER.overseasMin && share <= 100) {
    const rising = Number.isFinite(prior) && share - prior >= OPENER.overseasRiseMin;
    add("international", `Building such a strong international business from the UK is impressive — ${rising ? "growing to " : ""}${Math.round(share)}% of sales now overseas${regions.length ? `, across ${listOf(regions.slice(0, 3))}` : ""}.`,
      `Sales abroad ${Math.round(share)}% of turnover${rising ? `, from ${Math.round(prior)}% the year before` : ""} (their turnover note)`, r.turnover_regions_url || accounts);
  } else {
    const subs = places(String(r.subsidiaries_abroad || "").split(/,\s*/).map((s) => s.replace(/\s*\([A-Z]{3}\)$/, "").trim()).filter(Boolean));
    if (subs.length) add("international", `It's impressive to see a UK business like ${name} building a presence in ${listOf(subs.slice(0, 3))}.`,
      `Subsidiaries abroad in their accounts: ${r.subsidiaries_abroad}`, accounts);
  }

  // 5. Staying power: decades in business
  const born = /^(\d{4})-\d\d-\d\d$/.exec(String(r.incorporated_on || ""));
  const years = born ? today.getUTCFullYear() - Number(born[1]) : 0;
  if (years >= OPENER.yearsMin) {
    const span = years >= 50 ? `Over ${Math.floor(years / 10) * 10}` : `More than ${Math.floor(years / 5) * 5}`;
    add("years", `${span} years in business is a real achievement — ${name} has clearly built something that lasts.`, `Incorporated ${r.incorporated_on} (Companies House)`, ch);
  }
  // a mix of angles, not five on one: the first line of each kind in order, then the seconds, …
  const kinds = [...new Set(out.map((x) => x.key))];
  const mixed = [];
  for (let round = 0; mixed.length < out.length; round++) {
    for (const k of kinds) { const x = out.filter((y) => y.key === k)[round]; if (x) mixed.push(x); }
  }
  return mixed.slice(0, OPENER.max);
}
