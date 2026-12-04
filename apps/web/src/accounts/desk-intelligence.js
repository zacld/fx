// Local desk intelligence. Read-only answers over the same already-loaded records
// and the SAME shared scoring, ownership, search, marks and sequence functions as the dashboard.
// No model, external API, dependency, new scoring weights, or free-text persistence.
import { financeSeat } from "./control.js";
import {
  foreignOwned, growthPct, industryOf, leadFacts, markClass, markLabel, money,
  peBackedOf, reviewLearnings, score100, searchLeads, sourceDocuments, whyHere,
} from "./format.js";
import { todayQueue } from "./sequence.js";
import { followUp } from "./followups.js";
import { deskTasksDue, deskTasksUpcoming } from "./desk-tasks.js";

const number = (text, defaultValue = 7) => {
  const m = String(text).match(/\b(?:top|first|show|find|give me|list)\s+(\d{1,2})\b/i);
  return m ? Math.min(20, Math.max(1, Number(m[1]))) : defaultValue;
};
const amount = (text) => {
  const m = String(text || "").match(/£\s*(\d+(?:\.\d+)?)\s*(bn|billion|m|million|k|thousand)?\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n * (/^b/i.test(m[2] || "") ? 1e9 : /^m/i.test(m[2] || "") ? 1e6 : /^k|thousand/i.test(m[2] || "") ? 1e3 : 1) : null;
};
const dueMap = (tasks, day) => ({
  due: deskTasksDue(tasks, day),
  upcoming: deskTasksUpcoming(tasks, day),
});
const tidy = (r) => ({
  company_number: r.company_number,
  company_name: r.company_name || r.company_number,
  turnover: Number(r.turnover_gbp) > 0 ? money(Number(r.turnover_gbp)) : "",
  score: r.lead_score === undefined || r.lead_score === null ? null : Number(score100(r.lead_score)),
  reasons: whyHere(r, 3).filter(Boolean),
  status: "",
  url: r.accounts_url || r.fx_gain_loss_url || r.companies_house_url || "",
});
const moneyOf = (r) => Number(r.turnover_gbp) || Number(r.turnover_foreign_gbp) || 0;
const safeRows = (rows) => [...new Map((rows || []).filter((r) => r?.company_number && !r.dropped).map((r) => [r.company_number, r])).values()];

export function describeLead(r, marks = {}) {
  if (!r) return { kind: "message", text: "Open a company first, or include its Companies House number." };
  const facts = leadFacts(r, 6).map((f) => ({
    text: f.text,
    kind: f.kind,
    // Don't manufacture an evidence link: the existing sourceDocuments() lists genuine links.
  }));
  const docs = sourceDocuments(r).filter((x) => Array.isArray(x) && /^https:\/\//i.test(x[1] || ""))
    .slice(0, 4).map(([title, url]) => ({ title, url }));
  const status = markLabel(r.company_number, marks);
  const seat = foreignOwned(r) ? financeSeat(r) : null;
  const detail = [
    Number(r.turnover_gbp) > 0 ? `Filed turnover: ${money(r.turnover_gbp)}` : "",
    Number(r.fx_gain_loss_gbp) < 0 ? `FX loss in the recorded accounts: ${money(-Number(r.fx_gain_loss_gbp))}` : "",
    r.fx_forwards ? "Its accounts mention forward contracts" : "",
    seat ? `UK treasury assessment: ${seat.verdict}` : "",
  ].filter(Boolean);
  return {
    kind: "lead", title: r.company_name || r.company_number, text: `Your status: ${status}. Only supported public-file evidence and existing dashboard scoring are shown.`,
    items: [{ ...tidy(r), status, reasons: [...detail, ...facts.map((f) => f.text)].slice(0, 9) }],
    sources: docs,
  };
}

export function findDeskLeads(question, ctx = {}) {
  const q = String(question || "").toLowerCase();
  // Refuse unsupported constraints instead of silently dropping them and producing
  // an unrelated top-leads list. Never claim a lead is absent from the bank CRM.
  const unsupportedNegative = /\b(?:without|exclude|excluding|under|below|less\s+than|between|except|no\s+fx)\b/.test(q)
    || /\bnot\b/.test(q.replace(/\bnot\s+(?:yet\s+)?(?:contacted|reviewed|judged|marked)\b/g, ""));
  const poundAmounts = [...q.matchAll(/£\s*\d+(?:\.\d+)?\s*(?:bn|billion|million|thousand|m|k)?\b/g)];
  if (unsupportedNegative || poundAmounts.length > 1 || /\b(?:crm\s+(?:new|unknown|absent)|not\s+in\s+(?:the\s+)?crm)\b/.test(q)) {
    return { kind: "message", title: "That filter isn't supported",
      text: "I can't reliably apply exclusions, lower/upper ranges, multiple money thresholds or bank CRM criteria. Try one positive evidence filter at a time, such as ‘Show 5 companies with FX losses over £100k’. I haven't returned an unfiltered list." };
  }
  const all = safeRows(ctx.rows);
  const marks = { checks: ctx.checks || {}, verdicts: ctx.verdicts || {}, lists: ctx.lists || {} };
  // Only recognised filters may be applied; never pretend to have tested an unsupported condition.
  const filters = [];
  if (/\b(?:fx|currency|foreign.exchange)\s+loss(?:es)?\b|\bloss(?:es)?\s+(?:on\s+)?(?:fx|currency)\b/.test(q)) filters.push(["FX losses", (r) => Number(r.fx_gain_loss_gbp) < 0]);
  if (/\b(?:strong|proven|confirmed)\s+fx\b/.test(q)) filters.push(["Strong recorded FX evidence", (r) => Number(r.filed_fx_score) >= 50]);
  if (/\b(?:new\s+(?:finance\s+director|fd|cfo)|recently\s+appointed\s+(?:fd|cfo))\b/.test(q))
    filters.push(["New finance leadership", (r) => Boolean(r.lead_flags?.newFd) && !/^hiring/i.test(String(r.lead_flags?.fdWhy || ""))]);
  if (/\b(?:pe.backed|private.equity)\b/.test(q)) filters.push(["PE backed", (r) => Boolean(peBackedOf(r))]);
  if (/\b(?:foreign.owned|overseas.owned|owned\s+abroad)\b/.test(q)) filters.push(["Overseas ownership indicated", (r) => foreignOwned(r)]);
  if (/\b(?:run\s+from\s+(?:the\s+)?uk|uk\s+treasury|treasury\s+(?:run|managed|decided)\s+(?:in|from)\s+(?:the\s+)?uk)\b/.test(q))
    filters.push(["Evidence suggesting UK treasury control", (r) => foreignOwned(r) && financeSeat(r).lean === "uk"]);
  if (/\b(?:already\s+hedg(?:ing|ed)|uses?\s+forwards?|forward\s+contracts?)\b/.test(q))
    filters.push(["Recorded hedging", (r) => Boolean(r.fx_forwards) || /^Uses\b/.test(String(r.fx_today || ""))]);
  if (/\b(?:growing|growth|grew)\b/.test(q)) filters.push(["Turnover growth", (r) => growthPct(r) > 0]);
  const growth = q.match(/(?:growth|growing|grew)\s*(?:by|over|above|at least|more than)?\s*(\d{1,3})\s*%/);
  if (growth) filters.push([`Growth at least ${growth[1]}%`, (r) => growthPct(r) >= Number(growth[1])]);
  const turnover = /\b(?:turnover|revenue|sales|company\s+size)\b/.test(q);
  const moneyMin = amount(q);
  if (turnover && moneyMin != null && /\b(?:over|above|more\s+than|at\s+least|greater\s+than|minimum)\b/.test(q))
    filters.push([`Turnover at least ${money(moneyMin)}`, (r) => moneyOf(r) >= moneyMin]);
  if (!turnover && moneyMin != null && /\b(?:fx|currency)\s+loss(?:es)?\b/.test(q))
    filters.push([`FX loss at least ${money(moneyMin)}`, (r) => -Number(r.fx_gain_loss_gbp) >= moneyMin]);
  if (/\bunreviewed\b|\bnot\s+(?:yet\s+)?(?:reviewed|judged|marked)\b|\bnew\s+to\s+(?:me|us|the\s+desk)\b/.test(q))
    filters.push(["Not yet marked in this dashboard (not proof of CRM novelty)", (r) => markClass(r.company_number, marks) == null]);
  if (/\b(?:on\s+my\s+)?call\s+list\b/.test(q))
    filters.push(["On your Call list", (r) => ctx.lists?.[r.company_number]?.list === "call"]);
  if (/\b(?:on\s+my\s+)?email\s+list\b/.test(q))
    filters.push(["On your Email list", (r) => ctx.lists?.[r.company_number]?.list === "email"]);
  if (/\bgood\s+leads?\b|\bmy\s+good\b/.test(q))
    filters.push(["Marked good", (r) => markClass(r.company_number, marks) === "good"]);
  // Accept only a small number of explicitly named categories. No creative industry inference.
  const sectors = ["food", "manufactur", "software", "technology", "transport", "logistics", "retail", "wholesale", "construction", "pharma", "engineering", "agriculture", "import"];
  const sector = sectors.find((s) => new RegExp(`\\b${s}`).test(q));
  if (sector) filters.push([`Industry/niche mentions “${sector}”`, (r) =>
    String(industryOf(r) + " " + (r.fx_niche || "")).toLowerCase().includes(sector)]);
  if (!filters.length && /\b(?:with|where|having|over|above|at\s+least|minimum|fx\s+exposure|currency|hedg|turnover|revenue|foreign|owned|treasury|new\s+fd)\b/.test(q)) {
    return { kind: "message", title: "I couldn't apply that condition",
      text: "That specific filter isn't supported by the local assistant yet. I won't replace it with a generic lead ranking. Try ‘FX losses’, ‘turnover over £50m’, ‘new finance director’, ‘foreign-owned run from UK’ or ‘on my Call list’." };
  }
  const listOnly = filters.some(([name]) => /On your .* list/.test(name) || name === "Marked good");
  const matches = all.filter((r) => {
    if (r.qualified === "Out" || (!listOnly && ctx.contacted?.[r.company_number])) return false;
    if (!listOnly && ["bad", "taken", "neutral"].includes(markClass(r.company_number, marks))) return false;
    return filters.every(([, fn]) => fn(r));
  });
  matches.sort((a, b) => (Number(b.lead_score) || 0) - (Number(a.lead_score) || 0));
  const count = matches.length, limit = number(q, 7);
  return {
    kind: "results", title: filters.length ? "Matching leads" : "Top leads to review",
    text: `${count.toLocaleString("en-GB")} ${count === 1 ? "company" : "companies"} in the loaded dashboard matched ${filters.length ? filters.map(([s]) => s).join(" + ") : "your available prospects"}. Displaying ${Math.min(limit, count)} by existing lead score. The dashboard doesn't verify whether a lead is new to the bank's CRM.`,
    items: matches.slice(0, limit).map((r) => ({ ...tidy(r), status: markLabel(r.company_number, marks) })),
  };
}

export function answerDeskQuestion(question, ctx = {}) {
  const text = String(question || "").trim();
  if (!text || text.length > 280) return null;
  const q = text.toLowerCase();
  const rows = safeRows(ctx.rows);
  const marks = { checks: ctx.checks || {}, verdicts: ctx.verdicts || {}, lists: ctx.lists || {}, contacted: ctx.contacted || {} };
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  if (/\b(?:my\s+)?(?:reminders?|tasks?)\b|\b(?:what(?:'s| is)?\s+due|what\s+do\s+i\s+have\s+to\s+do|my\s+day|my\s+schedule)\b/.test(q)
      && !/\b(?:add|create|set|remind\s+me|schedule|delete|remove|mark|complete)\b/.test(q)) {
    const { due, upcoming } = dueMap(ctx.tasks || [], today);
    const sequences = todayQueue(rows, ctx.lists || {}, { perDay: 0, today: new Date(today + "T12:00:00Z") });
    const contactsDue = rows.filter((r) => ["due", "overdue", "replied"].includes(followUp(ctx.contacted?.[r.company_number], r, new Date(today + "T12:00:00Z"))?.state)).length;
    const byNumber = new Map(rows.map((r) => [r.company_number, r]));
    const items = [...due, ...upcoming.slice(0, 5)].slice(0, 12).map((t) => ({
      company_number: t.company_number,
      company_name: byNumber.get(t.company_number)?.company_name || t.company_number,
      reasons: [`${t.kind === "call" ? "Call" : "Follow-up"}: ${t.due}${t.due < today ? " (overdue)" : ""}`],
      status: "",
    }));
    return {
      kind: "tasks", title: "Your desk priorities",
      text: `${due.length} manual reminders due/overdue, ${upcoming.length} upcoming. Separately: ${sequences.calls.length} calls, ${sequences.emails.length} emails, ${sequences.linkedin.length} LinkedIn steps due in existing sequences; ${contactsDue} contacted-company follow-ups due/overdue. These systems may overlap; counts are not deduplicated.`,
      items,
    };
  }
  if (/\b(?:how\s+(?:am\s+i|are\s+my\s+leads)|(?:my|the)\s+(?:new[ -]?lead\s+(?:review\s+)?rate|success\s+rate|review\s+(?:stats|results|rate))|new[ -]?lead\s+(?:review\s+)?rate|(?:what|how)\s+many\s+(?:new\s+)?(?:leads\s+)?(?:have\s+i\s+)?(?:marked|reviewed))\b/.test(q)) {
    const result = reviewLearnings(rows, ctx.checks || {}, ctx.verdicts || {}, undefined, ctx.lists || {});
    return { kind: "stats", title: "Your lead review results",
      text: `${result.reviewed} leads judged individually; ${result.usual}% marked as new prospects by your own marks. This excludes bulk imports and skips; it measures review outcomes, not meeting conversion.`,
      items: (result.niche || []).filter((n) => n.reviewed >= 5).sort((a, b) => b.good_share - a.good_share)
        .slice(0, 5).map((n) => ({ company_number: "", company_name: n.key, reasons: [`${n.good_share}% new · ${n.reviewed} judged`], status: "" })),
    };
  }
  if (/\b(?:summari[sz]e|brief|explain|why\s+(?:is|should|would)|tell\s+me\s+about|prepare\s+(?:for\s+)?(?:a\s+)?call|what\s+do\s+we\s+know)\b/.test(q)) {
    const explicitNumber = q.match(/\b(?:\d{8}|[a-z]{2}\d{6})\b/i)?.[0]?.toUpperCase();
    const r = rows.find((x) => x.company_number === explicitNumber)
      || (ctx.currentCompany && /\b(?:this|current|selected|that)\s+(?:lead|company|account)\b|\bthis\s+one\b/.test(q)
        ? rows.find((x) => x.company_number === ctx.currentCompany) : null);
    if (r) return describeLead(r, marks);
    return { kind: "message", text: "Open a company and ask ‘summarise this lead’, or include its exact Companies House number." };
  }
  if (/\b(?:find|search|look\s+up|locate|open)\b/.test(q) && !/\b(?:list|loss|leads|companies\s+with|sector)\b/.test(q)) {
    const term = text.replace(/^.*?\b(?:find|search(?:\s+for)?|look\s+up|locate|open)\b\s*/i, "")
      .replace(/\b(?:company|lead|please)\b/gi, " ").trim();
    if (!term || term.length < 2) return { kind: "message", text: "Give me a company name or Companies House number." };
    const hits = searchLeads(rows, term, { max: 8 });
    return { kind: "results", title: "Company search",
      text: hits.length ? `${hits.length} closest matches in your loaded leads. Select one to open its page.` : "No company matched this text in the loaded records.",
      items: hits.map((r) => ({ ...tidy(r), status: markLabel(r.company_number, marks) })),
    };
  }
  if (/\b(?:show|find|list|which|suggest|recommend|top|give\s+me|how\s+many)\b/.test(q)
      && /\b(?:leads?|prospects?|companies|businesses|call\s+list|email\s+list|fx|loss|turnover|growth|owned|treasury|food|manufactur|software|pharma|logistics|hedg|pe.backed|director)\b/.test(q))
    return findDeskLeads(text, ctx);
  return null;
}
