// The personal message — about Investec as a whole, not only FX (Zac, same day: "way more general because we are not just
// FX": the products its records point to, pitch.js) — (Zac, 30 Dec 2026, from a cold email he saved — "6 things this cold email does so well": a subject
// that reads like a thread they're already in, a first line about their own news, the history between you, the provider
// they already use named with a one-line reason to talk, a short ask, a way to say no; "the only thing I'd change: the
// length"): "say I click the LinkedIn message, it will either send an email or LinkedIn message … like this".
// Rule-based from the company's own records (no AI per company — Priority 1): the news is the best of openingLines (each
// with its source), the history is his own logged touches on this page, the provider is the UK bank on its own record.
// Two versions of one message: an email (subject + a few short lines) and a LinkedIn note (300 characters, LinkedIn's
// limit for a connection note). Nothing is sent from here: the page opens his mail app or LinkedIn with it, he sends it
// himself (Priority 15; CLAUDE.md: never auto-send, never in bulk).
import { naturalCompany } from "./email.js";
import { openingLines } from "./opener.js";
import { ukBankOwn } from "./control.js";
import { pitchFor } from "./pitch.js";

// each product (pitch.js) as a person would say it; FX once
const AREA = { deposits: "deposits", currencyDeposits: "deposits", fxForwards: "FX", fxOptions: "FX", rateHedging: "interest rate hedging",
  fxDebt: "lending", commodityHedging: "commodity hedging", workingCapital: "working capital", refinance: "lending",
  acquisitionFinance: "acquisition finance", growthFinance: "growth finance", assetFinance: "asset finance" };
const GENERAL = ["lending", "FX", "deposits"];
const listOf = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export const LINKEDIN_MAX = 300;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHANNEL_SAID = { email: "emailed", phone: "spoke", linkedin: "messaged", letter: "wrote", in_person: "met" };
// "BARCLAYS BANK UK PLC" -> "Barclays", "HSBC UK BANK PLC" -> "HSBC", "NATWEST" -> "NatWest"
const BANK_SAID = [[/barclays/i, "Barclays"], [/hsbc/i, "HSBC"], [/natwest|national westminster/i, "NatWest"], [/lloyds/i, "Lloyds"],
  [/santander/i, "Santander"], [/royal bank of scotland|\bRBS\b/i, "RBS"], [/bank of scotland/i, "Bank of Scotland"],
  [/handelsbanken/i, "Handelsbanken"], [/metro bank/i, "Metro Bank"], [/close brothers/i, "Close Brothers"], [/allica/i, "Allica"],
  [/shawbrook/i, "Shawbrook"], [/clydesdale|virgin money/i, "Virgin Money"], [/coutts/i, "Coutts"]];
export const bankSaid = (b = "") => (BANK_SAID.find(([rx]) => rx.test(b)) || [])[1] || "";
// the subject: the news it opens with, as a thread they're in — never a question about their money
const its = (n) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);   // "Bramble Foods'", "Acme's"
const SUBJECT = { abroad: (n) => `${its(n)} move abroad`, deal: (n) => `${its(n)} acquisition`, funding: (n) => `The investment in ${n}`,
  fd: (n) => `Your new role at ${n}`, owner: (n) => `${its(n)} new chapter`, growth: (n) => `${its(n)} growth`,
  international: (n) => `${n} abroad`, family: (n) => n, independent: (n) => n, years: (n) => n };

// {subject, email, linkedin, parts: [{what, basis, url}]} — `touches` his logged touches with this company (followups.js
// touchesOf), `first` the person's first name when known
export function personalMessage(r = {}, { first = "", touches = [], signals, today = new Date() } = {}) {
  const name = naturalCompany(r.company_name || "") || "the business";
  const parts = [];
  // 1. their news, the opening line (openingLines: good news only, each with its source)
  const [news] = openingLines(r, { ...(signals ? { signals } : {}), today });
  if (news) parts.push({ what: "Their news", basis: news.basis, url: news.url });
  // 2. the history: the last time he was in touch (his own clicks on this page)
  const last = [...touches].filter((t) => t?.at).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const lastDay = last ? new Date(last.at) : null;
  const history = lastDay && !Number.isNaN(lastDay.getTime()) && today - lastDay > 7 * 864e5
    ? `We ${CHANNEL_SAID[last.channel] || "were in touch"} back in ${MONTHS[lastDay.getUTCMonth()]}${lastDay.getUTCFullYear() !== today.getUTCFullYear() ? ` ${lastDay.getUTCFullYear()}` : ""}, so I wanted to revisit it.` : "";
  if (history) parts.push({ what: "Your history", basis: `your last touch: ${String(last.at).slice(0, 10)}` });
  // 3. the provider they use, named, with the one-line reason: sit alongside, a second price, a dealer who calls first
  const bank = bankSaid(ukBankOwn(r) || r.main_bank || "");
  // what we'd talk about: the products its own records point to (pitch.js, each from a fact), in plain words, FX one of
  // them at most — Zac, 30 Dec 2026: "we want the message way more general because we are not just FX"
  const areas = [...new Set(pitchFor(r).map((p) => AREA[p.key]).filter(Boolean))].slice(0, 3);
  const topics = areas.length >= 2 ? listOf(areas) : listOf([...new Set([...areas, ...GENERAL])].slice(0, 3));
  const alongside = bank
    ? `Lots of businesses like ${name} bank with ${bank} and use Investec alongside them: a specialist bank with one team across ${topics}, who get to know the business properly.`
    : `Lots of businesses like ${name} use Investec alongside their main bank: a specialist bank with one team across ${topics}, who get to know the business properly.`;
  parts.push(bank ? { what: "The bank they use", basis: `${bank}, on its record (a charge or its accounts)`, url: r.incumbent_bank_url || r.accounts_url || "" }
    : { what: "The bank they use", basis: "not on its record — said generally" });
  parts.push({ what: "What we'd talk about", basis: areas.length ? pitchFor(r).filter((p) => AREA[p.key]).slice(0, 3).map((p) => p.why.split(" — ")[0]).join("; ") : "nothing specific on its record — said generally" });
  const hi = `Hi ${first || "[First name]"},`;
  const opener = news ? news.line : `I've taken some time to understand a little more about ${name}.`;
  const ask = history ? "Worth 15 minutes to pick it back up?" : "Worth 15 minutes for a quick introduction?";
  const email = [hi, `${opener} I'm Zac from Investec.`, history, alongside, ask,
    "Not the right time? Just reply and I'll stop reaching out.", "Best,", "Zac"].filter(Boolean).join("\n");
  const subject = history ? `Picking up with ${name}` : news ? (SUBJECT[news.key] || (() => name))(name) : `Investec and ${name}`;
  // LinkedIn: the news, who he is, the bank in one clause, the ask — cut to fit
  const shortBank = bank ? ` We work alongside banks like ${bank} on ${topics}.` : ` We work alongside the big banks on ${topics}.`;
  const pieces = [hi, opener, history ? "We spoke a while back." : "", `I'm Zac from Investec.${shortBank}`, "Open to a quick chat?"];
  let linkedin = pieces.filter(Boolean).join(" ");
  if (linkedin.length > LINKEDIN_MAX) linkedin = [hi, opener, `I'm Zac from Investec.${shortBank}`, "Open to a quick chat?"].join(" ");
  if (linkedin.length > LINKEDIN_MAX) linkedin = [hi, opener, "I'm Zac from Investec. Open to a quick chat?"].join(" ");
  if (linkedin.length > LINKEDIN_MAX) linkedin = `${linkedin.slice(0, LINKEDIN_MAX - 1)}…`;
  return { subject, email, linkedin, parts };
}
// his mail app with the draft in it (no address: he adds it from Cognism, which stays in Cognism)
export const mailtoFor = (m) => `mailto:?${new URLSearchParams({ subject: m.subject, body: m.email }).toString().replace(/\+/g, "%20")}`;
