// The company page at a glance (Zac, 2 Dec 2026: "it's a load of information … takes ages to read. We need who they
// bank with, what currencies, what turnover, what FX effect last year — at the top, bold, way more concise"): the
// handful of facts a call needs, each one line with its year and source, everything else in "Full detail" below.
// [{label, value, sub, url}] — a fact the records don't give says so ("not found") rather than guessing.
import { SEAT_LABEL, financeSeat } from "./control.js";
import { bankUrl, cardTrigger, findPhrase, fxPredicted, fxSizeLine, money, ownership } from "./format.js";
import { fxSignals } from "./fxsignals.js";

const year = (iso) => (/^\d{4}/.test(iso || "") ? String(iso).slice(0, 4) : "");
const gainLoss = (v) => `${money(Math.abs(v))} ${v < 0 ? "loss" : "gain"}`;

export function glance(r = {}) {
  const fx = fxSignals(r);
  const seat = financeSeat(r);
  const out = [];
  // find: the words to Ctrl+F in the filing the link opens
  const add = (label, value, sub = "", url = "", find = "") => out.push({ label, value: value || "not found", sub, url, find: value ? find : "", missing: !value });

  const bank = r.main_bank || r.incumbent_bank || r.bankers || "";
  add("Banks with", bank, [r.bank_type, r.lenders && !bank ? r.lenders : ""].filter(Boolean).join(" · "), bank ? bankUrl(r) : "");

  const t = Number(r.turnover_gbp) || 0;
  const ty = year(r.turnover_period_end);
  add("Turnover", t ? `${money(t)}${ty ? ` (${ty})` : ""}` : r.turnover_check ? "check the accounts" : "",
    [r.turnover_growth, r.size_basis].filter(Boolean)[0] || "", r.turnover_url || r.accounts_url || "", findPhrase("", "turnover"));

  const g = r.fx_gain_loss_gbp === undefined || r.fx_gain_loss_gbp === "" ? null : Number(r.fx_gain_loss_gbp);
  const prior = r.fx_gain_loss_prior_gbp === undefined || r.fx_gain_loss_prior_gbp === "" ? null : Number(r.fx_gain_loss_prior_gbp);
  add("FX hit last year", g !== null && Number.isFinite(g) && g !== 0 ? `${gainLoss(g)}${ty ? ` (${ty})` : ""}` : "",
    prior !== null && Number.isFinite(prior) && prior !== 0 ? `year before: ${gainLoss(prior)}` : "",
    r.fx_gain_loss_url || r.accounts_url || "", findPhrase(r.fx_gain_loss_evidence, "fx"));

  add("Currencies", fx.currencies.codes.join(", "),
    fx.currencies.codes.length ? (fx.currencies.type === "recorded" ? "named in its accounts" : "estimate, from what it trades") : "", fx.currencies.url, fx.currencies.find);

  add("Hedging", fx.hedging.value ? fx.hedging.text : "none found", fx.hedging.value ? "in its own filings" : "no forwards or FX provider in its records",
    fx.hedging.url, fx.hedging.find);

  // predicted FX a year (15 Dec 2026): always a line, with how it was worked out
  const size = fxPredicted(r);
  add("Predicted FX", size ? `${fxSizeLine(size)} a year` : "", size ? `estimate: ${size.basis}` : "not enough in its records to estimate");

  const o = ownership(r);
  const owner = seat.owner ? `${seat.owner.name} (${seat.owner.country})` : o.status === "uk" ? `UK-owned${o.owner ? ` · ${o.owner}` : ""}` : "";
  add("Owner", owner, seat.owner ? SEAT_LABEL[seat.lean] || "" : "", "");

  const why = cardTrigger(r);
  if (why) add("Why call now", why.label, why.detail || "", "");
  return out;
}
