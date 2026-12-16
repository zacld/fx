// FX signals (Zac, 2 Dec 2026: a Zint-style FX read, built only from the public records the finder already reads —
// Companies House filings and registers, HMRC's importer/exporter lists, both under the Open Government Licence): a
// simple FX score out of 100 with every point shown, from checks the finder and the filings scan already run. No AI and
// nothing new fetched; the weights are here, in one place. Not part of the lead score (that one ranks the leads).
//
// Each item: {key, label, points, value, evidence, url, date, type} — type "recorded" when a filing or a register says
// it, "estimate" when it's worked out (a customs code's usual currency, a lean on where FX is decided).
import { financeSeat } from "./control.js";
import { SORTS, findPhrase, fxBigEnough, fxLine, fxSizeLine, fxSizeOf, inCoreBand, money } from "./format.js";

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
  // whole names only, plurals allowed, longest first, each match blanked so "Canadian dollars" isn't also a US dollar and
  // "European" / "brand" aren't currencies
  let rest = t;
  for (const [name, code] of Object.entries(NAMES).sort((a, b) => b[0].length - a[0].length)) {
    const rx = new RegExp(`\\b${name.replace(/ /g, "\\s+")}(?:S|ES)?\\b`, "g");
    if (rx.test(rest)) { add(code); rest = rest.replace(rx, " "); }
  }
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
  // each with the words to Ctrl+F in the filing (format.js findPhrase): the FX line's label, the turnover row, a sentence
  const kindOf = (key) => (key.startsWith("fxGainLoss") ? "fx" : key === "sizeBand" ? "turnover" : "");
  const add = (key, label, points, value, evidence = "", url = "", date = "", type = "recorded") =>
    items.push({ key, label, points, value, evidence, url, find: /uktradeinfo/.test(url) ? "" : findPhrase(evidence, kindOf(key)), date, type });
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
  const said = String(r.control_clues || "").split(" ‖ ").map((c) => c.split("|")).find(([, kind]) => kind === "own_fx_policy")?.[2] || "";
  // counted as hedging only when it names an instrument (a forward, option, swap, derivative or hedging contract) — not
  // monitoring exposure or a "natural hedge"
  const policy = /\b(?:forwards?|options?|swaps?|derivatives?|hedging\s+(?:instruments?|contracts?)|(?:currency|exchange)\s+contracts?)\b/i.test(said)
    && !/natural(?:ly)?\s+hedg/i.test(said) ? said : "";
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
  const traded = tradeCodes.filter((c) => !filedCodes.includes(c));
  const tradeEvidence = r.currency_evidence || (r.currency_source ? `from ${r.currency_source}` : "the usual currencies of what it imports / exports (HMRC customs codes)");
  const currencies = {
    codes: [...filedCodes, ...traded], filed: filedCodes, traded,
    type: traded.length ? "estimate" : "recorded",
    evidence: [filedCodes.length && (r.currencies_in_accounts_evidence || r.fx_forwards_evidence || `in its accounts: ${filedCodes.join(", ")}`),
      traded.length && `${traded.join(", ")}: ${tradeEvidence}`].filter(Boolean).join(" · "),
    url: filedCodes.length ? r.fx_notes_url || r.accounts_url || "" : "https://www.uktradeinfo.com/trade-data/",
  };
  if (currencies.codes.length >= 2) {
    // recorded only when its accounts name two; with a currency worked out from its trade, an estimate
    add("currencies", "Two or more currencies", weights.currencies, currencies.codes.join(", "), currencies.evidence, currencies.url, filed,
      filedCodes.length >= 2 ? "recorded" : "estimate");
  }

  // 5. Size — the desk's band on filed turnover (or the group's), or £5m+ FX a year; trading 2+ years
  const age = yearsSince(r.incorporated_on, today);
  const banded = inCoreBand(r), bigFx = !banded && fxBigEnough(r);
  // 2+ years trading must be known (Companies House incorporation date), not assumed
  if ((banded || bigFx) && age !== null && age >= 2) {
    const t = Number(r.turnover_gbp) || 0, converted = !t && Number(r.turnover_foreign_gbp) || 0;
    add("sizeBand", banded ? "In the size band" : "£5m+ FX a year (estimate)", weights.sizeBand,
      [t ? `turnover ${money(t)}` : converted ? `turnover about ${money(converted)} (converted from its own currency)` : "",
        bigFx ? r.fx_estimate || "FX estimate £5m+" : "", `trading ${Math.floor(age)} years`].filter(Boolean).join(" · "),
      r.turnover_source || r.size_basis || "", r.turnover_url || r.accounts_url || "", r.turnover_period_end || filed,
      banded && t ? "recorded" : "estimate");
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
  return { score, items, confidence, currencies: { ...currencies, find: currencies.filed.length ? findPhrase(currencies.evidence) : "" },
    hedging: { ...hedging, find: hedging.value ? findPhrase(hedging.evidence) : "" } };
}
// The list's filter and sort read it many times a render: once per row object (a re-scored list brings new objects)
const scoreCache = new WeakMap();
export const fxSignalScore = (r) => {
  if (!r || typeof r !== "object") return 0;
  if (!scoreCache.has(r)) scoreCache.set(r, fxSignals(r).score);
  return scoreCache.get(r);
};
// The lead list's sort by it (best first, then our rank)
SORTS.fxSignals = { label: "FX score (signals)", key: (r) => -fxSignalScore(r) * 1e6 + (r.rank || 0) };

// The FX insight (Zac, 2 Dec 2026: Zint's "magic FX", replicated without AI): two or three plain sentences and the
// positive / negative factors, each worked out by a rule from the facts above and carrying the quote and link behind it —
// nothing said that a record doesn't. {summary, positives: [factor], negatives: [factor]}; factor {text, evidence, url, type}.
const pct = (v) => parseFloat(String(v || "")) || 0;
export function fxInsight(r = {}, opts = {}) {
  const fx = fxSignals(r, opts);
  const has = (k) => fx.items.find((x) => x.key === k);
  const seat = financeSeat(r);
  const size = fxSizeOf(r);
  const loss = Number(r.fx_gain_loss_gbp) || 0;
  const prior = r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "" ? null : Number(r.fx_gain_loss_prior_gbp);
  const imp = Number(r.hmrc_import_months) || 0, exp = Number(r.hmrc_export_months) || 0;
  const abroadShare = pct(r.overseas_turnover_share);

  const trade = [imp && `imports through customs ${imp} month${imp === 1 ? "" : "s"} a year`, exp && `exports ${exp} month${exp === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
  const sentences = [];
  const goods = r.hmrc_goods ? ` (${r.hmrc_goods.split(",").slice(0, 2).join(",").trim()})` : "";
  const who = [trade && `${trade}${goods}`, abroadShare >= 10 && `sells ${Math.round(abroadShare)}% abroad`].filter(Boolean);
  if (who.length) sentences.push(`It ${who.join(", and ")}.`);
  if (loss) {
    const grew = prior !== null && Math.abs(loss) > Math.abs(prior);
    sentences.push(`Its latest accounts show an FX ${loss < 0 ? "loss" : "gain"} of ${money(Math.abs(loss))}${prior !== null && prior ? `, ${grew ? "up" : "down"} from ${money(Math.abs(prior))} ${prior < 0 ? "lost" : "gained"} the year before` : ""}.`);
  }
  const cut = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t);
  if (fx.hedging.value && !r.fx_forwards && !/^Uses\b/.test(r.fx_today || "")) sentences.push(`Its accounts say it hedges: “${cut(fx.hedging.evidence, 150)}”`);
  else if (fx.hedging.value) sentences.push(`It hedges (${fx.hedging.text})${fx.currencies.codes.length ? `, in ${fx.currencies.codes.join(", ")}` : ""}.`);
  else if (fx.currencies.codes.length) sentences.push(`It deals in ${fx.currencies.codes.join(", ")}${fx.currencies.type === "estimate" ? " (estimated from what it trades)" : ""}; no hedging found in its filings.`);
  else if (loss || who.length) sentences.push("No hedging found in its filings.");
  if (seat.owner) sentences.push(`Owned from ${seat.owner.country} (${seat.owner.name}); ${seat.verdict.toLowerCase()}.`);
  const summary = sentences.slice(0, 4).join(" ");

  const positives = [], negatives = [];
  const find = (text, evidence, url) => (!url || /uktradeinfo/.test(url) ? "" : findPhrase(evidence, /FX (?:loss|gain|swing)/.test(text) ? "fx" : ""));
  const pos = (text, evidence = "", url = "", type = "recorded") => positives.push({ text, evidence, url, find: find(text, evidence, url), type });
  const neg = (text, evidence = "", url = "", type = "recorded") => negatives.push({ text, evidence, url, find: find(text, evidence, url), type });
  if (loss < 0 && !fx.hedging.value) pos("An FX loss and no hedging named — the cost of unmanaged FX is on its books", r.fx_gain_loss_evidence, r.fx_gain_loss_url || r.accounts_url);
  else if (loss) pos(`FX ${loss < 0 ? "loss" : "gain"} of ${money(Math.abs(loss))} in its accounts`, r.fx_gain_loss_evidence, r.fx_gain_loss_url || r.accounts_url);
  if (has("fxGainLossGrowing")) pos("The FX swing grew on the year before", has("fxGainLossGrowing").value, has("fxGainLossGrowing").url);
  if (imp >= 6 || exp >= 6) pos("Trades through customs most months — a steady currency flow", has("hmrcTrader")?.evidence || "", has("hmrcTrader")?.url || "");
  if (abroadShare >= 30) pos(`${Math.round(abroadShare)}% of sales abroad`, r.turnover_regions || "", r.turnover_regions_url || r.accounts_url || "");
  if (r.subsidiaries_abroad) pos(`Subsidiaries abroad: ${r.subsidiaries_abroad}`, r.subsidiaries_abroad_evidence || "", r.accounts_url || "");
  if (r.expanding_abroad) pos(`Going abroad: ${r.expanding_abroad}`, r.expanding_abroad_evidence || "", r.accounts_url || "");
  if (size && size.high >= 5_000_000) pos(`About ${fxSizeLine(size)} of FX a year (estimate)`, size.basis, "", "estimate");
  if (fx.hedging.value) pos("Already hedges — it buys FX products, so there's a conversation to have", fx.hedging.evidence, fx.hedging.url);
  // only with a record behind it: no owner found isn't "UK-owned"
  if ((seat.lean === "uk" || seat.lean === "uk-owned") && seat.signs.some((x) => x.points > 0)) pos(seat.lean === "uk" ? "Owned abroad but decides in the UK" : "UK-owned — decided here",
    seat.signs.filter((x) => x.points > 0).map((x) => x.text).join(" · "), "", "estimate");

  if (has("groupTreasury")) neg("The records lean to group treasury abroad running its money", has("groupTreasury").evidence, has("groupTreasury").url, "estimate");
  else if (seat.lean === "unclear" && seat.owner) neg(`Owned from ${seat.owner.country} — ask where FX is decided`, seat.signs.map((x) => x.text).join(" · "), "", "estimate");
  if (size && size.high < 5_000_000) neg(`FX looks small: about ${fxSizeLine(size)} a year (estimate)`, size.basis, "", "estimate");
  if (!loss && !fx.hedging.value && !fx.currencies.codes.length && !(imp || exp)) neg("Nothing about FX in its filings or customs records yet");
  if (/provider/i.test(r.fx_today || "")) neg(`Has an FX provider already: ${r.fx_today}`, r.fx_today_evidence || "", r.fx_today_url || "");
  return { summary, positives, negatives, score: fx.score, confidence: fx.confidence };
}
