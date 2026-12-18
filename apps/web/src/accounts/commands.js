// Commands typed into the Find a lead box (Zac, 18 Dec 2026: "an AI agent on the website … I just put, change this to
// this, change that to that, like this is meeting booked"). He chose fixed command words over an AI: instant, free, and
// nothing he types leaves the page. "Acme Steels meeting booked", "Bramble good lead 3 stars direct", "Castle Marine call
// back Tuesday", "note Delta Textiles: wants euro rates". The page shows what it understood and he clicks Do it: nothing
// is saved from the words alone. Rule-based, no AI; the same saves as the buttons on the cards.
import { searchLeads } from "./format.js";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plusDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
export const dayLabel = (day) => (day ? new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "");

// A day in his words, the next one on or after today: "today", "tomorrow", "Tuesday", "next week", "in 3 days",
// "in 2 weeks", "22 Dec", "22/12". {day: "YYYY-MM-DD", text: the words matched} or null.
export function parseDay(text, today = new Date()) {
  const t = String(text || "").toLowerCase();
  const found = (re, f) => { const m = re.exec(t); if (!m) return null; const d = f(m); return d ? { day: iso(d), text: m[0] } : null; };
  return found(/\btoday\b/, () => today)
    || found(/\btomorrow\b|\btmrw\b/, () => plusDays(today, 1))
    || found(/\bin\s+(\d{1,2}|a|one|two|three|four|six)\s+(day|week|month)s?\b/, (m) => {
      const n = { a: 1, one: 1, two: 2, three: 3, four: 4, six: 6 }[m[1]] || Number(m[1]);
      if (m[2] === "month") { const x = new Date(today.getFullYear(), today.getMonth() + n, today.getDate()); return x; }
      return plusDays(today, n * (m[2] === "week" ? 7 : 1));
    })
    || found(/\bnext\s+week\b/, () => plusDays(today, ((8 - today.getDay()) % 7) || 7))
    || found(/\bnext\s+month\b/, () => new Date(today.getFullYear(), today.getMonth() + 1, 1))
    || found(/\b(next\s+)?(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/, (m) => {
      const want = DAYS.findIndex((d) => d.startsWith(m[2].slice(0, 3)));
      return plusDays(today, (want - today.getDay() + 7) % 7 || 7);   // "(next) Tuesday": the coming one
    })
    || found(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/, (m) => dateAhead(today, MONTHS.indexOf(m[2].slice(0, 3)), Number(m[1])))
    || found(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/, (m) => dateAhead(today, MONTHS.indexOf(m[1].slice(0, 3)), Number(m[2])))
    || found(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => (m[3]
      ? new Date(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]) - 1, Number(m[1]))
      : dateAhead(today, Number(m[2]) - 1, Number(m[1]))));
}
const dateAhead = (today, month, date) => {
  if (month < 0 || month > 11 || date < 1 || date > 31) return null;
  const d = new Date(today.getFullYear(), month, date);
  return d < plusDays(today, 0) ? new Date(today.getFullYear() + 1, month, date) : d;
};

// The words that make it a command, each with what it does. Checked in this order; a phrase's words are taken out of the
// text before what's left is looked up as the company.
const RULES = [
  { re: /\bmeetings?\s+(?:is\s+|has\s+been\s+)?(?:booked|set(?:\s+up)?|arranged|confirmed|in(?:\s+the\s+diary)?)\b|\bbooked\s+(?:in\s+)?(?:a\s+)?meeting\b|\bmeeting\b/, act: { kind: "response", value: "booked" } },
  { re: /\bopportunit(?:y|ies)\b|\bopp\b/, act: { kind: "response", value: "opportunity" } },
  { re: /\bnot\s+interested\b|\bno\s+interest\b|\bsaid\s+no\b/, act: { kind: "response", value: "not_interested" } },
  { re: /\b(?:replied|got\s+back(?:\s+to\s+me)?|responded|came\s+back)\b/, act: { kind: "response", value: "replied" } },
  { re: /\b(?:e-?mailed|sent\s+(?:an?\s+)?e-?mail|email\s+sent)\b/, act: { kind: "touch", channel: "email" } },
  { re: /\b(?:called|rang|phoned|spoke\s+to|spoken\s+to|left\s+(?:a\s+)?voicemail)\b/, act: { kind: "touch", channel: "phone" } },
  { re: /\b(?:linkedin(?:'?d)?|messaged\s+on\s+linkedin|inmail(?:ed)?)\b/, act: { kind: "touch", channel: "linkedin" } },
  { re: /\b(?:sent\s+(?:a\s+)?letter|letter\s+sent|posted\s+(?:a\s+)?letter)\b/, act: { kind: "touch", channel: "letter" } },
  { re: /\bextra\s+good\b/, act: { kind: "verdict", verdict: "good", rating: 4 } },
  { re: /\bgood\s+lead\b|\bgood\s+(?=[1-4]\s*(?:stars?|\*|★|\/\s*4))|\bgood\s+(?=★)/, act: { kind: "verdict", verdict: "good" } },
  { re: /\bnot\s+(?:a\s+)?fit\b|\bnot\s+enough\s+fx\b|\bno\s+fx\b|\btoo\s+small\b|\bnot\s+fx\b/, act: { kind: "verdict", verdict: "not_fit", reason: "Not enough FX" } },
  { re: /\bresearch(?:\s+harder)?\b/, act: { kind: "review", value: "research" } },
  { re: /\b(?:open\s+lead|already\s+open)\b/, act: { kind: "review", value: "open" } },
  { re: /\badded\s+to\s+mine\b|\b(?:add\s+)?to\s+mine\b/, act: { kind: "review", value: "mine" } },
  { re: /\bowned\s+abroad\b/, act: { kind: "review", value: "abroad" } },
  { re: /\bcolleague\b/, act: { kind: "review", value: "later" } },
  { re: /\bskip(?:ped)?\b/, act: { kind: "review", value: "skip" } },
  { re: /\bcall\s+list\b/, act: { kind: "list", value: "call" } },
  { re: /\bemail\s+list\b/, act: { kind: "list", value: "email" } },
];
const FOLLOW = /\b(?:call\s+(?:them\s+)?back|ring\s+(?:them\s+)?back|follow[\s-]?up|chase(?:\s+up)?|remind\s+me|try\s+again|back\s+in\s+touch|next\s+(?:call|step))\b(?:\s+(?:on|for|by|from))?/;
const STARS = /\b([1-4])\s*(?:stars?|\*|★)|★{1,4}|\b([1-4])\s*\/\s*4\b|\brat(?:ed?|ing)\s+([1-4])\b/;
const POINTS = [[/\bdirect\b.*\boffice\b|\bmobile\b.*\boffice\b/, "email_mobile_office"], [/\bdirect\b|\bmobile\b/, "email_mobile"],
  [/\bswitchboard\b|\blandline\b/, "email_office"], [/\bemail\s+only\b/, "email"], [/\bphone\s+only\b/, "phone"], [/\bno\s+contacts?\b|\bnone\s+found\b/, "none"]];
const FILLER = /\b(?:mark|marked|set|put|as|is|has|have|was|the|a|an|for|with|at|to|on|and|just|i|we|me|it|them|they|today|lead|please|via|from|our|my)\b/g;

export const RESPONSE_WORDS = { booked: "Meeting booked", opportunity: "Opportunity", not_interested: "Not interested", replied: "Replied" };
const CHANNEL_WORDS = { email: "Email sent", phone: "Called", linkedin: "LinkedIn message", letter: "Letter sent" };
const REVIEW_WORDS = { research: "Research harder", open: "Open lead", mine: "Added to mine", abroad: "Owned abroad", later: "Good lead, contacted by a colleague", skip: "Skip (no FD found)" };
const POINT_WORDS = { email_mobile_office: "email + mobile + office", email_mobile: "email + mobile", email_office: "switchboard", email: "email only", phone: "phone only", none: "none found yet" };

/** What one action does, in his words. */
export function actionLabel(a) {
  if (a.kind === "response") return RESPONSE_WORDS[a.value];
  if (a.kind === "touch") return CHANNEL_WORDS[a.channel];
  if (a.kind === "follow") return `Follow up ${dayLabel(a.day)}`;
  if (a.kind === "verdict") return a.verdict === "not_fit" ? "Not enough FX"
    : `Good lead${a.rating ? ` ${"★".repeat(a.rating)}` : ""}${a.contacts ? ` · contacts: ${POINT_WORDS[a.contacts]}` : ""}`;
  if (a.kind === "review") return REVIEW_WORDS[a.value];
  if (a.kind === "list") return a.value === "call" ? "Call list" : "Email list";
  if (a.kind === "note") return `Note: “${a.text}”`;
  return "";
}

/**
 * What a line typed in the box asks for, or null when it's just a search.
 * {query: the words left for the company, actions: [...], undo: true for "undo"}
 */
export function readCommand(text, today = new Date()) {
  const raw = String(text || "").trim();
  if (/^undo(?:\s+(?:that|last|it))?$/i.test(raw)) return { undo: true, query: "", actions: [] };
  // "note Acme: …", "Acme note: …", and anything after a colon on another command, is a note
  let head = raw, note = "";
  const colon = raw.indexOf(":");
  if (colon > 0) { head = raw.slice(0, colon); note = raw.slice(colon + 1).trim(); }
  let t = ` ${head.toLowerCase()} `;
  const actions = [];
  const isNote = /\bnotes?\b/.test(t);
  t = t.replace(/\bnotes?\b/, " ");
  // a follow-up day first, so "call back Tuesday" isn't read as a call
  const follow = FOLLOW.exec(t);
  if (follow) {
    const rest = t.slice(follow.index + follow[0].length);
    const day = parseDay(rest, today);
    if (day) { actions.push({ kind: "follow", day: day.day }); t = t.slice(0, follow.index) + " " + rest.replace(day.text, " "); }
    else t = t.replace(follow[0], " ");
  }
  for (const { re, act } of RULES) {
    const m = re.exec(t);
    if (!m) continue;
    t = t.replace(m[0], " ");
    if (actions.some((a) => a.kind === act.kind && act.kind !== "touch")) continue;
    actions.push({ ...act });
  }
  const verdict = actions.find((a) => a.kind === "verdict" && a.verdict === "good");
  if (verdict) {
    const s = STARS.exec(t);
    if (s) { verdict.rating = verdict.rating || Number(s[1] || s[3] || s[4] || s[0].length); t = t.replace(s[0], " "); }
    const p = POINTS.find(([re]) => re.test(t));
    if (p) { verdict.contacts = p[1]; t = t.replace(p[0], " "); }
  }
  // a meeting's day goes in the note ("meeting booked Tuesday" — the day of the meeting, not a follow-up)
  const meeting = actions.find((a) => a.kind === "response" && a.value === "booked");
  if (meeting && !actions.some((a) => a.kind === "follow")) {
    const day = parseDay(t, today);
    if (day && !/^\d+$/.test(day.text)) { t = t.replace(day.text, " "); note = [`Meeting ${dayLabel(day.day)}`, note].filter(Boolean).join(" — "); }
  }
  if (note && (isNote || actions.length)) actions.push({ kind: "note", text: note.slice(0, 1000) });
  else if (isNote && !note) return null;
  if (!actions.length) return null;
  const query = t.replace(/[,;.!?—–-]+/g, " ").replace(FILLER, " ").replace(/\s+/g, " ").trim();
  return { query, actions };
}

/**
 * The companies the command could mean, best first: the words left, then fewer of them from the end ("Acme Steels Sam"
 * finds Acme Steels when no company is called that).
 */
export function commandCompanies(rows, query, { notes = {} } = {}) {
  const words = String(query || "").split(" ").filter(Boolean);
  for (let n = words.length; n >= 1; n--) {
    const q = words.slice(0, n).join(" ");
    if (q.length < 2) continue;
    const hits = searchLeads(rows, q, { notes, max: 6 });
    if (hits.length) return hits;
  }
  return [];
}

/** A note with a dated line added at the end: "18 Dec: wants euro rates". */
export function addToNote(text, line, today = new Date()) {
  const dated = `${today.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${line}`;
  return [String(text || "").trim(), dated].filter(Boolean).join("\n").slice(-4000);
}
