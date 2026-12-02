// FX signals (Zac, 2 Dec 2026: a Zint-style FX read, built only from the public records the finder already reads —
// Companies House filings and registers, HMRC's importer/exporter lists, both under the Open Government Licence): a
// simple FX score out of 100 with every point shown, from checks the finder and the filings scan already run. No AI and
// nothing new fetched; the weights are here, in one place. Not part of the lead score (that one ranks the leads).
//
// Each item: {key, label, points, value, evidence, url, date, type} — type "recorded" when a filing or a register says
// it, "estimate" when it's worked out (a customs code's usual currency, a lean on where FX is decided).
import { financeSeat } from "./control.js";
import { SORTS, fxBigEnough, fxLine, inCoreBand, money } from "./format.js";

export const FX_SIGNAL_WEIGHTS = {
  hmrcTrader: 25,        // on HMRC's monthly importer / exporter lists
  fxGainLoss: 20,        // an FX gain or loss in the filed accounts
  fxGainLossGrowing: 5,  // … bigger than the year before
  hedging: 20,           // forward contracts / hedging in its own accounts, or an FX provider's charge
  currencies: 10,        // two or more currencies tied to the business
  sizeBand: 15,          // the desk's size band (or £5m+ FX a year), trading 2+ years
  groupTreasury: -20,    // owned abroad and the records lean to the group running its money — not every foreign
                         // parent: one that banks, hedges and decides in the UK keeps its points (control.js financeSeat)
};
export const OGL_CREDIT = "Contains public sector information licensed under the Open Government Licence v3.0.";

const NAMES = { "US DOLLAR": "USD", DOLLAR: "USD", EURO: "EUR", "STERLING": "GBP", YEN: "JPY", YUAN: "CNY", RENMINBI: "CNY",
  "SWISS FRANC": "CHF", "CANADIAN DOLLAR": "CAD", "AUSTRALIAN DOLLAR": "AUD", "HONG KONG DOLLAR": "HKD", RUPEE: "INR",
  "DANISH KRONE": "DKK", "SWEDISH KRONA": "SEK", "NORWEGIAN KRONE": "NOK", ZLOTY: "PLN", "RAND": "ZAR", "DIRHAM": "AED" };
const CODES = new Set(["USD", "EUR", "JPY", "CNY", "CHF", "CAD", "AUD", "HKD", "INR", "DKK", "SEK", "NOK", "PLN", "ZAR", "AED",
  "SGD", "NZD", "CZK", "HUF", "TRY", "MXN", "BRL", "KRW", "TWD", "THB", "MYR", "SAR", "ILS", "RON", "IDR", "PHP", "VND"]);
// The currencies a text names, as ISO codes (sterling left out: it's home), in the order first seen.
export function currencyCodes(text = "") {
  const t = String(text).toUpperCase(), out = [];
  const add = (c) => { if (c && c !== "GBP" && !out.includes(c)) out.push(c); };
  for (const m of t.matchAll(/\b[A-Z]{3}\b/g)) if (CODES.has(m[0])) add(m[0]);
  for (const [name, code] of Object.entries(NAMES).sort((a, b) => b[0].length - a[0].length)) if (t.includes(name)) add(code);
  if (/US\$/.test(t)) add("USD");
  if (/€/.test(t)) add("EUR");
  return out;
}

const yearsSince = (iso, today) => {
  const d = /^\d{4}-\d{2}-\d{2}/.test(iso || "") ? Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) : NaN;
  return Number.isFinite(d) ? (today - d) / (365.25 * 86_400_000) : null;
};

// {score, items, currencies: {codes, type, evidence, url}, hedging: {value, evidence, url}, confidence}
export function fxSignals(r = {}, { weights = FX_SIGNAL_WEIGHTS, today = Date.now() } = {}) {
  const items = [];
  const add = (key, label, points, value, evidence = "", url = "", date = "", type = "recorded") =>
    items.push({ key, label, points, value, evidence, url, date, type });
  const filed = r.accounts_filed_on || r.turnover_period_end || "";

  // 1. HMRC trader — HMRC's lists carry no company number: matched on the registered name (and postcode where it has one)
  const imp = Number(r.hmrc_import_months) || 0, exp = Number(r.hmrc_export_months) || 0;
  if (imp || exp) {
    const flows = [imp && `imports ${imp} month${imp === 1 ? "" : "s"}`, exp && `exports ${exp} month${exp === 1 ? "" : "s"}`].filter(Boolean).join(", ");
    add("hmrcTrader", "On HMRC's importer / exporter lists", weights.hmrcTrader, flows,
      [r.hmrc_goods && `Goods: ${r.hmrc_goods}`, r.hmrc_match && `match: ${r.hmrc_match}`].filter(Boolean).join(" · ") || r.hmrc_trade || "",
      "https://www.uktradeinfo.com/trade-data/", "", "recorded");
  } else if (r.hmrc_trade) {
    add("hmrcTrader", "On HMRC's importer / exporter lists", weights.hmrcTrader, r.hmrc_trade.replace(/^HMRC customs records: /, ""),
      r.hmrc_trade, "https://www.uktradeinfo.com/trade-data/", "", "recorded");
  }

  // 2. FX gain / loss in the filed accounts, and whether it grew
  const fx = Number(r.fx_gain_loss_gbp);
  if (r.fx_gain_loss_gbp !== undefined && r.fx_gain_loss_gbp !== "" && Number.isFinite(fx) && fx !== 0) {
    add("fxGainLoss", "FX gain or loss in its accounts", weights.fxGainLoss, fxLine(r) || `${money(Math.abs(fx))} ${fx < 0 ? "loss" : "gain"}`,
      r.fx_gain_loss_evidence || "", r.fx_gain_loss_url || r.accounts_url || "", filed, "recorded");
    const prior = r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "" ? null : Number(r.fx_gain_loss_prior_gbp);
    if (prior !== null && Number.isFinite(prior) && Math.abs(fx) > Math.abs(prior)) {
      add("fxGainLossGrowing", "Bigger than the year before", weights.fxGainLossGrowing,
        `${money(Math.abs(fx))} against ${money(Math.abs(prior))}`, "", r.fx_gain_loss_url || r.accounts_url || "", filed, "recorded");
    }
  }

  // its accounts' own words on handling currency risk ("The company uses forward foreign currency contracts to reduce
  // exposure …": lead-sourcer control.text_clues, own_fx_policy — the whole sentence)
  const policy = String(r.control_clues || "").split(" ‖ ").map((c) => c.split("|")).find(([, kind]) => kind === "own_fx_policy")?.[2] || "";
  // 3. Hedging language — the filings scan's reading of the notes (fx_notes: forward contracts with their size, negations
  // such as "does not hedge" left out), or an FX provider's charge on the register
  const hedging = r.fx_forwards ? { value: true, text: r.fx_forwards, evidence: r.fx_forwards_evidence || "", url: r.fx_notes_url || r.accounts_url || "" }
    : /^Uses\b/.test(r.fx_today || "") ? { value: true, text: r.fx_today, evidence: r.fx_today_evidence || "", url: r.fx_today_url || "" }
    : policy ? { value: true, text: "hedges, in its own words", evidence: policy, url: r.accounts_url || "" }
    : { value: null, text: "", evidence: "", url: "" };
  if (hedging.value) add("hedging", "Hedges: forward contracts or an FX provider", weights.hedging, hedging.text, hedging.evidence, hedging.url, filed, "recorded");

  // 4. Currencies — named in its accounts (recorded), else the usual currencies of what it imports / exports (estimate)
  const filedCodes = currencyCodes([r.currencies_in_accounts, r.fx_forwards, r.fx_balances, r.fx_borrowings].filter(Boolean).join(" "));
  const tradeCodes = currencyCodes([r.import_currencies, r.export_currencies, r.main_currency].filter(Boolean).join(" "));
  const currencies = filedCodes.length
    ? { codes: filedCodes, type: "recorded", evidence: r.currencies_in_accounts_evidence || r.fx_forwards_evidence || "", url: r.fx_notes_url || r.accounts_url || "" }
    : { codes: tradeCodes, type: "estimate", evidence: r.currency_evidence || (r.currency_source ? `from ${r.currency_source}` : ""), url: "" };
  if (currencies.codes.length >= 2) {
    add("currencies", "Two or more currencies", weights.currencies, currencies.codes.join(", "), currencies.evidence, currencies.url, filed, currencies.type);
  }

  // 5. Size — the desk's band on filed turnover (or the group's), or £5m+ FX a year; trading 2+ years
  const age = yearsSince(r.incorporated_on, today);
  const banded = inCoreBand(r), bigFx = !banded && fxBigEnough(r);
  if ((banded || bigFx) && (age === null || age >= 2)) {
    const t = Number(r.turnover_gbp) || 0;
    add("sizeBand", banded ? "In the size band" : "£5m+ FX a year (estimate)", weights.sizeBand,
      [t ? `turnover ${money(t)}` : "", bigFx ? r.fx_estimate || "FX estimate £5m+" : "", age !== null ? `trading ${Math.floor(age)} years` : ""].filter(Boolean).join(" · "),
      r.turnover_source || r.size_basis || "", r.turnover_url || r.accounts_url || "", r.turnover_period_end || filed, banded ? "recorded" : "estimate");
  }

  // 6. Group treasury — only where the records lean to the money being run abroad (owned abroad and no UK bank,
  // hedging or board of its own); a foreign-owned company that decides in the UK isn't marked down
  const seat = financeSeat(r);
  if (seat.lean === "abroad" && seat.owner) {
    add("groupTreasury", "Likely run by group treasury abroad", weights.groupTreasury, `${seat.owner.name} (${seat.owner.country})`,
      seat.signs.filter((s) => s.points < 0).map((s) => s.text).join(" · "), r.ultimate_parent_url || r.accounts_url || "", "", "estimate");
  }

  const score = Math.max(0, Math.min(100, items.reduce((n, x) => n + x.points, 0)));
  const recorded = items.filter((x) => x.points > 0 && x.type === "recorded" && x.key !== "sizeBand").length;
  const confidence = recorded >= 3 ? "high" : recorded >= 1 ? "medium" : "low";
  return { score, items, currencies, hedging, confidence };
}
export const fxSignalScore = (r) => fxSignals(r).score;
// The lead list's sort by it (best first, then our rank)
SORTS.fxSignals = { label: "FX score (signals)", key: (r) => -fxSignalScore(r) * 1e6 + (r.rank || 0) };
