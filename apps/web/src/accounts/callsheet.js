// The call sheet on each Call list card (Zac, 1 Dec 2026: "on the call list I want some bullet points I can read while /
// before I call — what type of company, FX exposure, key why we are calling, etc."): a few short lines from the
// company's own records, each saying where it comes from — what it is, why we're calling, its FX, who decides it, the
// bank, who to ask for, what to ask and what to offer, and anything to watch. Rule-based: nothing is guessed — a line
// with nothing behind it is left out, and an estimate says it is one.
import { askFor, cardTrigger, filedLabel, financeSeat, fxPredicted, fxSizeLine, fxSizeOf, growthPct, industryOf, money, naturallyHedged,
  ownership, OWNERSHIP_LABEL, partlyHedged, presentedContact, priorFx, reasonsNotToProgress, timelyReason } from "./format.js";
import { pitchFor } from "./pitch.js";
import { parentCheck } from "./control.js";

const cut = (t, n = 240) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));
const lower = (t) => t.replace(/\b[A-Z][a-z]\w*/g, (w) => w.toLowerCase());

// [{label, text}] — at most one line each, in the order he'd read them before dialling
export function callSheet(r = {}, { note = "" } = {}) {
  const out = [];
  const add = (label, text) => { if (text) out.push({ label, text: cut(text) }); };
  const own = ownership(r);
  const seat = financeSeat(r);

  // the company: what it does, how big, who owns it
  const industry = industryOf(r);
  const kind = !industry || /^other|not known/i.test(industry) ? "A company" : /^manufacturing: /i.test(industry) ? `A ${lower(industry.slice(15))} manufacturer`
    : /^wholesale: /i.test(industry) ? `A ${lower(industry.slice(11))} wholesaler` : `A ${lower(industry)} business`;
  const t = Number(r.turnover_gbp) || 0, g = growthPct(r);
  const size = t ? `${money(t)} turnover${r.turnover_basis === "group" ? " (the group's)" : ""}${Number.isFinite(g) && Math.round(g) ? `, ${g > 0 ? "up" : "down"} ${Math.abs(Math.round(g))}% on the year before` : ""}` : "";
  const owner = own.status === "foreign" ? `owned by ${own.owner || "a parent"}${own.country ? ` (${own.country})` : ""}`
    : own.status === "uk" ? "UK-owned" : "";
  add("The company", [kind + (size ? ` with ${size}` : ""), owner, r.fx_niche && !/filed accounts/i.test(r.fx_niche) ? `niche: ${r.fx_niche}` : ""].filter(Boolean).join(" · "));

  // why we're calling: the card's trigger, else the timely reason
  const trig = cardTrigger(r);
  // (the owner is in the line above: the owned-abroad triggers keep only what makes them run from the UK)
  const detail = trig?.detail && ["focus", "ukdecides"].includes(trig.key) ? trig.detail.split(" · ").filter((x) => !/^owned by /.test(x)).join(" · ") : trig?.detail;
  const why = trig ? `${trig.label}${detail ? ` — ${detail}` : ""}` : timelyReason(r);
  add("Why we're calling", why);

  // the FX: loss or gain and when filed, currency, sales abroad, size, hedging
  const moved = Number(r.fx_gain_loss_gbp) || 0, prior = priorFx(r);
  const fx = [];
  if (Math.abs(moved) >= 10000) {
    fx.push(`${money(Math.abs(moved))} FX ${moved < 0 ? "loss" : "gain"}${filedLabel(r) ? ` (accounts filed ${filedLabel(r)})` : ""}`
      + (prior !== null && Math.abs(prior) >= 10000 ? `, after a ${money(Math.abs(prior))} ${prior < 0 ? "loss" : "gain"} the year before` : ""));
  }
  const cur = r.main_currency && !/niche default/.test(r.currency_source || "") ? r.main_currency : "";
  if (cur) fx.push(`main currency ${cur}${r.currency_direction ? ` (${r.currency_direction})` : ""}`);
  else if (r.currencies_in_accounts) fx.push(`currencies: ${cut(r.currencies_in_accounts, 50)}`);
  if (r.overseas_turnover_share) fx.push(`${r.overseas_turnover_share} of sales abroad`);
  const size5 = fxSizeOf(r);
  if (size5 && (size5.wallet || !r.overseas_turnover_share)) fx.push(`FX about ${fxSizeLine(size5)} a year${size5.wallet ? " (estimate)" : ""}`);
  else if (!size5) {   // predicted from its FX gain or loss (15 Dec 2026), when customs and sales abroad give nothing
    const p = fxPredicted(r);
    if (p) fx.push(`predicted FX about ${fxSizeLine(p)} a year (estimate from its FX result)`);
  }
  const hedges = Boolean(r.fx_forwards || /^Uses/.test(r.fx_today || ""));
  const hasFx = fx.length > 0 || hedges;
  const hedging = r.fx_forwards ? "already uses forwards" : hedges ? lower(cut(r.fx_today, 50))
    : naturallyHedged(r) ? "naturally hedged, its accounts say" : partlyHedged(r) ? "only partly naturally hedged" : hasFx ? "no hedging named" : "";
  if (hedging) fx.push(hedging);
  add("FX exposure", fx.join(" · ") || (r.hmrc_trade ? `Customs records: ${r.hmrc_trade}` : ""));

  // who decides it
  if (own.status === "foreign") {
    const signs = seat.signs.filter((s) => s.points > 0).sort((a, b) => b.points - a.points).slice(0, 2)
      .map((s, i) => { const x = s.text.split(":")[0]; return i && !/^UK\b/.test(x) ? x[0].toLowerCase() + x.slice(1) : x; });
    const kind = parentCheck(r).label;   // what kind of group (13 Dec 2026): a family's, widely held, big
    add("Who decides FX", `${seat.verdict}${signs.length ? ` — ${signs.join(" · ")}` : ""}${kind ? ` · ${kind.toLowerCase()}` : ""}`);
  } else if (own.status === "uk") add("Who decides FX", `${OWNERSHIP_LABEL.uk} — decided here`);

  // the bank today
  const bank = (r.incumbent_bank || r.main_bank || "").split(":")[0].trim();
  if (bank) add("Banks with", bank);

  // who to ask for
  add("Ask for", presentedContact(r) ? `${r.finance_contact}${r.finance_contact_role ? `, ${r.finance_contact_role}` : ""}` : askFor(r).replace(/^Ask for the /, "The "));

  // what to ask: the questions that fit what the records show
  const qs = [];
  if (moved <= -10000) qs.push(`Your accounts show a ${money(-moved)} FX loss — how are you managing the currency now?`);
  if (hedges) qs.push("Who do you use for forwards today — would a second quote be useful?");
  else if (hasFx || r.hmrc_trade) qs.push("Do you fix rates ahead, or buy currency at the spot rate when invoices fall due?");
  if (own.status === "foreign") qs.push(seat.questions[0]);
  add("Ask", qs.slice(0, 2).join(" "));

  // what to offer (pitch.js: each matched to a filed fact)
  const pitch = pitchFor(r).slice(0, 2).map((p) => p.name.split(" — ")[0]);
  add("Offer", pitch.join(" · "));

  // anything to watch: the record's own warnings (serious ones never reach a list), and his note
  const watch = reasonsNotToProgress(r).filter((x) => !x.serious).map((x) => x.text.split(" — ")[0]).slice(0, 2);
  add("Watch", watch.join(" · "));
  add("Your note", note);
  return out;
}

// The call script (Zac, 7 Dec 2026, his own script tidied): what he says, in order, with the "why I'm calling" lines
// filled from the company's own records — its growth, its FX loss, its bank, a parent abroad — and the rest left as
// [brackets] for him. A hook with nothing behind it in the records is left out; nothing is guessed. [{label, text}].
const bankName = (r) => {
  const b = (r.incumbent_bank || r.main_bank || "").split(":")[0].trim();
  return b && b === b.toUpperCase() && b.length > 4 ? b[0] + b.slice(1).toLowerCase() : b;
};
export function phoneScript(r = {}, { first = "" } = {}) {
  const name = first || "[Name]";
  const own = ownership(r);
  const g = growthPct(r), loss = Number(r.fx_gain_loss_gbp) < 0 ? -Number(r.fx_gain_loss_gbp) : 0;
  const bank = bankName(r);
  const hooks = [];
  if (Number.isFinite(g) && Math.round(g) >= 10) {
    hooks.push(`I had a look through your accounts — congratulations on the ${Math.round(g)}% growth, no small feat. I imagine that comes with more foreign exchange requirements.`);
  }
  if (loss >= 10000) {
    hooks.push(`I noticed in your latest accounts you took an FX loss of ${money(loss)}. The market's been really volatile, and preventing exactly that is what we pride ourselves on at Investec.`);
  }
  if (own.status === "foreign") {
    hooks.push(`I can see the group's owned by ${own.owner || "a parent"}${own.country ? ` in ${own.country}` : ""}${bank ? ` and you bank with ${bank} here` : ""} — I wanted to check: is FX done here in the UK, or by the parent?`);
  } else if (bank) hooks.push(`I saw you bank with ${bank}.`);
  hooks.push("[If they've spoken to us before:] I think you spoke to my colleague [name] a couple of months ago.");
  return [
    { label: "Open", text: `Good afternoon, am I speaking with ${name}? Hi ${name}, it's Zac from Investec's Treasury Solutions desk — how are you, keeping well?` },
    { label: "Permission", text: "I appreciate I've caught you out of the blue — have you got two minutes so I can explain why I'm calling?" },
    { label: "Why I'm calling", text: hooks.join(" ") },
    { label: "Ask", text: `Are you using a UK bank for FX at the moment? Is it mainly spot${bank ? ` with ${bank}` : ""}, going as and when, or have you got hedging strategies in place?` },
    { label: "Close", text: "I don't want to dive into too much detail over the phone, but it'd be great to get 15 minutes in the diary, introduce you to my colleague and talk through what I've picked up — your current treasury arrangements, how you're managing FX exposure and surplus cash — and share some insight into what we're seeing in the market. How are you looking later this week?" },
  ];
}
export const scriptText = (lines) => lines.map((l) => `${l.label}: ${l.text}`).join("\n\n");
