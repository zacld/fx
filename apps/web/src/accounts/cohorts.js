// Signal-based, read-only prospect cohorts. No CRM data, network requests or model calls.
// A missing value is never interpreted as a positive signal.
import { financeSeat } from "./control.js";

const named = (r, text) => [String(r?.found_via || ""), String(r?.triggers || ""), String(r?.new_fd_in_accounts || ""),
  String(r?.lead_parts || "")].some((x) => x.toLowerCase().includes(text));
const hasAbroad = (r) => Boolean(String(r?.subsidiaries_abroad || "").trim()) ||
  /job advert.*(?:poland|india|philippines|south africa|overseas|abroad)/i.test(String(r?.found_via || ""));

export const COHORT_SIGNALS = [
  { id: "fx_proof", label: "Evidence of FX", test: (r) => Boolean(r.filed_fx || r.fx_forwards || r.fx_today || Number(r.filed_fx_score) > 0 || Number(r.fx_gain_loss_gbp)) },
  { id: "fx_loss", label: "Reported FX loss", test: (r) => Number(r.fx_gain_loss_gbp) < 0 },
  { id: "foreign_owned", label: "Foreign ownership indicated", test: (r) => Boolean(r.ultimate_parent_country && !/^(?:united kingdom|uk|gb|england|scotland|wales|northern ireland)$/i.test(String(r.ultimate_parent_country).trim())) || /owned abroad|foreign owner|owned from /i.test(String(r.owner || "")) },
  { id: "uk_treasury", label: "Evidence of UK financial control", test: (r) => ["uk", "uk-owned"].includes(financeSeat(r).lean) },
  { id: "treasury_hiring", label: "Treasury / FX hiring", test: (r) => /hiring_treasury|job advert.*(?:treasury|hedging|foreign exchange|\bfx\b)/i.test(String(r.found_via || "") + " " + String(r.triggers || "")) },
  { id: "new_fd", label: "New finance leadership", test: (r) => Boolean(r.new_fd_in_accounts) || named(r, "new fd") || named(r, "finance director appointed") },
  { id: "international_ops", label: "Overseas operations", test: hasAbroad },
  { id: "pe", label: "PE involvement", test: (r) => Boolean(r.pe_backed || r.pe_sponsor) },
  { id: "regional_hub", label: "UK regional / treasury hub", test: (r) => /hub|treasury/i.test(String(r.regional_role_kind || "")) },
];

export const COHORT_PRESETS = [
  { id: "uk-control", name: "Foreign-owned, run from UK", all: ["foreign_owned", "uk_treasury"], exclude: [] },
  { id: "international", name: "International operating models", all: ["international_ops", "fx_proof"], exclude: [] },
  { id: "finance-change", name: "FX exposure with leadership change", all: ["fx_proof", "new_fd"], exclude: [] },
  { id: "treasury-hiring", name: "Treasury recruitment", all: ["treasury_hiring"], exclude: [] },
  { id: "pe-fx", name: "PE-backed with FX", all: ["pe", "fx_proof"], exclude: [] },
];

export const selectedSignals = (row) => COHORT_SIGNALS.filter((s) => s.test(row)).map((s) => s.id);
export function matchesCohort(row, { all = [], exclude = [] } = {}) {
  if (!row || row.dropped || row.qualified === "Out") return false;
  const signalSet = new Set(selectedSignals(row));
  return all.every((id) => signalSet.has(id)) && exclude.every((id) => !signalSet.has(id));
}
export function runCohort(rows, query, { limit = Infinity } = {}) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const output = [];
  for (const row of rows) {
    if (!row?.company_number || seen.has(row.company_number) || !matchesCohort(row, query)) continue;
    seen.add(row.company_number);
    output.push(row);
  }
  return output.sort((a, b) => (Number(b.lead_score) || 0) - (Number(a.lead_score) || 0)).slice(0, limit);
}
