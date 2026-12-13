import { markClass, ownership, ukNamed } from "./format.js";
import { foreignOwner, parentCheck, ukBankOwn } from "./control.js";

// Order independently of scores and outcomes. Rotate each UTC month.
function order(key) {
  let value = 2166136261;
  for (const c of key) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return value >>> 0;
}

export function parentAudit({ rows, register, checks, verdicts, lists, meetings }, month = new Date().toISOString().slice(0, 7)) {
  const groups = new Map(), seen = new Set(), candidates = [];
  const counts = Object.fromEntries(["family", "widely held", "other group", "unknown"].map(k =>
    [k, { total: 0, good: 0, abroad: 0, meetings: 0 }]));
  let covered = 0;
  for (const row of rows) {
    const n = row.company_number;
    if (!n || row.dropped || seen.has(n)) continue;
    seen.add(n);
    const reg = register[n] || {};
    if (reg.top_lei) {
      if (!groups.has(reg.top_lei)) groups.set(reg.top_lei, []);
      groups.get(reg.top_lei).push({ row, bank: ukBankOwn(row), hedge: Boolean(row.fx_forwards || /\|own_fx_policy\|/.test(row.control_clues || "")) });
    }
    const owner = ownership(row);
    if (!ukNamed(row) && !foreignOwner(row) && owner.status !== "foreign") continue;
    const parent = reg.top_name || reg.ultimate || reg.direct || owner.owner || foreignOwner(row)?.name;
    const { kind, label } = parentCheck(row);
    const bucket = !parent || !kind ? "unknown" : kind === "family" || kind === "widely held" ? kind : "other group";
    if (bucket !== "unknown") covered++;
    const tally = counts[bucket];
    tally.total++;
    if (!checks[n]?.bulk) {
      if (checks[n]?.review === "abroad") tally.abroad++;
      else if (markClass(n, { checks, verdicts, lists }) === "good") tally.good++;
    }
    const booked = Boolean(meetings[n]);
    if (booked) tally.meetings++;
    candidates.push({ row, parent, label, booked, lei: reg.top_lei, order: order(month + n) });
  }
  const sampled = new Set();
  const sample = candidates.filter(x => x.parent).sort((a,b) => a.order - b.order).filter(x => {
    const key = x.lei || x.parent.toUpperCase();
    if (sampled.has(key)) return false;
    sampled.add(key);
    return true;
  }).slice(0, 50);
  return { counts, covered, total: candidates.length, sample, groups, booked: candidates.filter(x => x.booked) };
}
