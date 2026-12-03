// Natural-language routing for the desk assistant. No AI, network or private data involved.
// A command is only a proposed action; the user must confirm it before any write.
import { validDay } from "./desk-tasks.js";

export const deskDay = (date = new Date()) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(date);
  const part = (key) => p.find((x) => x.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const plus = (day, days) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const clean = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\b(?:limited|ltd|plc)\b/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
export function parseDue(text, today = deskDay()) {
  const s = String(text || "").toLowerCase().trim();
  if (!validDay(today)) return "";
  const iso = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return validDay(iso[1]) ? iso[1] : "";
  if (/\b(today|tonight)\b/.test(s)) return today;
  if (/\btomorrow\b/.test(s)) return plus(today, 1);
  const rel = s.match(/\bin\s+(\d{1,2})\s+(day|days|week|weeks)\b/);
  if (rel) return plus(today, Number(rel[1]) * (rel[2].startsWith("week") ? 7 : 1));
  const wd = s.match(/\b(?:(next|this)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (wd) {
    const day = WEEKDAYS.indexOf(wd[2]), current = new Date(today + "T12:00:00Z").getUTCDay();
    let shift = (day - current + 7) % 7;
    if (wd[1] === "next" && shift === 0) shift = 7;
    return plus(today, shift);
  }
  const monthName = MONTHS.map((m) => m.slice(0, 3)).join("|");
  const full = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthName}|january|february|march|april|may|june|july|august|september|october|november|december)(?:\\s+(\\d{4}))?\\b`, "i");
  const date = s.match(full);
  if (date) {
    const m = MONTHS.findIndex((x) => x.startsWith(date[2].slice(0, 3)));
    const baseYear = Number(today.slice(0, 4));
    const format = (year) => `${year}-${String(m + 1).padStart(2, "0")}-${date[1].padStart(2, "0")}`;
    const value = format(date[3] ? Number(date[3]) : baseYear);
    if (!validDay(value)) return "";
    return !date[3] && value < today ? format(baseYear + 1) : value;
  }
  return "";
}
const companyIds = (text) => String(text || "").toUpperCase().match(/\b(?:\d{8}|[A-Z]{2}\d{6})\b/g) || [];
export function resolveCompany(text, rows = [], currentCompany = "") {
  const unique = [...new Map(rows.filter((r) => r?.company_number && r.company_name).map((r) => [r.company_number, r])).values()];
  const ids = companyIds(text);
  if (ids.length) return { matches: unique.filter((r) => ids.includes(r.company_number.toUpperCase())), explicit: true };
  const mentionsCurrent = /\b(?:this|current|selected|that)\s+(?:lead|company|account)\b|\bthis one\b/i.test(text);
  if (mentionsCurrent && currentCompany) return { matches: unique.filter((r) => r.company_number === currentCompany), explicit: true };
  // Strip action and date words before matching company names: without this, a business
  // called “Call Ltd” could be selected merely because the instruction says “call”.
  const normal = clean(text).replace(/\b\d{1,2}\s+(?:days?|weeks?|january|february|march|april|may|june|july|august|september|october|november|december)\b/g, " ");
  const stripped = normal.replace(/\b(?:please|could|you|can|add|put|move|place|send|set|create|make|remind|me|to|my|the|a|on|for|with|about|in|from|list|call|phone|ring|today|tomorrow|next|this|follow|up|task|reminder|check|back|contact|tuesday|wednesday|thursday|friday|saturday|sunday|monday|at|of|company|lead|account)\b/g, " ").replace(/\b\d{4}\s+\d{2}\s+\d{2}\b/g, " ").replace(/\s+/g, " ").trim();
  if (!stripped || stripped.length < 3) return { matches: [], explicit: false };
  const named = unique.filter((r) => { const name = clean(r.company_name); return name.length >= 3 && stripped.includes(name); });
  if (named.length) return { matches: named, explicit: true };
  const partial = unique.filter((r) => { const name = clean(r.company_name); return name.startsWith(stripped) || name.split(" ").some((w) => w.length >= 4 && w === stripped); });
  return { matches: partial.slice(0, 20), explicit: true };
}
export function classifyDeskCommand(text, today = deskDay()) {
  const s = String(text || "").trim();
  if (!s || s.length > 240) return { error: "Enter a short instruction (up to 240 characters)." };
  let intent = "";
  if (/\b(?:email|e-mail)\s+list\b/i.test(s)) intent = "email_list";
  else if (/\b(?:mail|post|chocolate|gift)\s+list\b/i.test(s)) intent = "post_list";
  else if (/\b(?:call|phone|ring)\s+list\b/i.test(s)) intent = "call_list";
  else if (/\bfollow[ -]?up\b|\bchase\b|\bcheck back\b/i.test(s)) intent = "follow_up";
  else if (/\b(?:call|ring|phone|dial)\b/i.test(s) && /\b(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d\d-\d\d|in\s+\d+\s+days?|on\s+\d+)\b/i.test(s)) intent = "call";
  else if (/\b(?:today.s?\s+(?:work|tasks?)|on\s+(?:the\s+)?today\s+(?:list|page))\b/i.test(s)) intent = "call";
  else if (/\bremind\b/i.test(s)) intent = /\bcall\b/i.test(s) ? "call" : "follow_up";
  if (!intent) return { error: "Try: ‘add this lead to my call list’, ‘call this lead today’, or ‘follow up with this lead next Tuesday’." };
  const due = ["call_list", "email_list", "post_list"].includes(intent) ? "" : parseDue(s, today) || (/\b(?:today.s?\s+(?:work|tasks?)|on\s+(?:the\s+)?today\s+(?:list|page))\b/i.test(s) ? today : "");
  if (!["call_list", "email_list", "post_list"].includes(intent) && !due) return { error: "Which day? Try ‘tomorrow’, ‘next Tuesday’ or ‘2026-12-10’." };
  return { intent, due };
}
export function proposeDeskCommand(text, rows = [], currentCompany = "", today = deskDay(), hint = null) {
  const action = hint || classifyDeskCommand(text, today);
  if (action.error) return { error: action.error };
  if (!["call", "call_list", "email_list", "post_list", "follow_up"].includes(action.intent)) return { error: "I can prepare lists and dated reminders, but never contact prospects." };
  if (!["call_list", "email_list", "post_list"].includes(action.intent) && !validDay(action.due)) return { error: "The reminder needs a valid date." };
  const found = resolveCompany(hint?.company || text, rows, currentCompany);
  if (!found.matches.length) return { error: "I couldn't identify the company. Open its page and say ‘this lead’, or use its Companies House number." };
  return { ...action, companies: found.matches, company: found.matches.length === 1 ? found.matches[0] : null, ambiguous: found.matches.length > 1 };
}
