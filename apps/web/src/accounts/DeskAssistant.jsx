// Interactive local research + action assistant. Uses data already loaded by Accounts.
// No new APIs, AI models, downloads or lead scoring. Nothing is executed without a preview.
import { useMemo, useRef, useState } from "react";
import { deskDay, proposeDeskCommand } from "./desk-assistant.js";
import { answerDeskQuestion } from "./desk-intelligence.js";
import { deskTasksDue, deskTasksUpcoming } from "./desk-tasks.js";

const dateLabel = (day) => day ? new Date(day + "T12:00:00Z").toLocaleDateString("en-GB",
  { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "";
const kindLabel = (kind) => kind === "follow_up" ? "Follow up" : "Call";
const listLabel = { call_list: "Call list", email_list: "Email list", post_list: "Mail list" };
const actionLabel = (p) => listLabel[p.intent]
  ? `Move to ${listLabel[p.intent]}`
  : p.intent === "call" ? `Schedule a call for ${dateLabel(p.due)}`
  : `Remind me to follow up on ${dateLabel(p.due)}`;
const QUICK = ["What's due today?", "Which leads should I call today?", "Show 5 companies with FX losses over £100k",
  "Show 5 foreign-owned companies run from the UK", "What's my new-lead review rate?"];
const CLOSE = "Close assistant";

export function DeskReminders({ rows = [], tasks = [], onOpen, onDone, today = deskDay() }) {
  const due = deskTasksDue(tasks, today);
  const future = deskTasksUpcoming(tasks, today);
  if (!due.length && !future.length) return null;
  const company = new Map(rows.map((r) => [r.company_number, r.company_name]));
  const item = (task) => <div className="desk-reminder" key={task.id}>
    <span><b>{kindLabel(task.kind)}</b> · {task.due < today ? "Overdue · " : ""}{dateLabel(task.due)}</span>
    <button type="button" className="linkish" onClick={() => onOpen(task.company_number)}>{company.get(task.company_number) || task.company_number}</button>
    <button type="button" className="btn-sm" onClick={() => onDone(task.id)}>Done</button>
  </div>;
  return <details className="due-block desk-reminder-block" open={due.length > 0}>
    <summary>My task reminders <span className="tab-n">{due.length} due · {future.length} upcoming</span></summary>
    {due.map(item)}
    {future.length > 0 && <><p className="muted">Upcoming</p>{future.slice(0, 3).map(item)}</>}
  </details>;
}

export default function DeskAssistant({ rows = [], currentCompany = "", tasks = [], tasksReady = false,
  tasksError = "", lists = {}, contacted = {}, checks = {}, verdicts = {}, onApply, onDone, onOpen }) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [answer, setAnswer] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const field = useRef(null);
  const today = deskDay();
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r])), [rows]);
  const due = useMemo(() => deskTasksDue(tasks, today), [tasks, today]);
  const upcoming = useMemo(() => deskTasksUpcoming(tasks, today), [tasks, today]);
  const active = byNumber.get(currentCompany);
  const ctx = { rows, currentCompany, tasks, lists, contacted, checks, verdicts, today };
  const clear = () => { setAnswer(null); setProposal(null); setError(""); setNotice(""); };

  function ask(text = instruction) {
    clear(); setInstruction(text);
    const input = text.trim();
    if (!input) { setError("Enter a question or an instruction."); return; }
    if (input.length > 280) { setError("Please use 280 characters or fewer."); return; }
    if (/^(?:help|what can you do|examples|how does this work)\??$/i.test(input)) {
      setAnswer({ kind: "message", title: "What I can do", text:
        "I can search and compare the leads already in this dashboard, explain existing evidence and scores, summarise your daily tasks and review results, and prepare changes to Call, Email or Mail lists and reminders. I don't send messages or access the bank CRM." });
      return;
    }
    const result = answerDeskQuestion(input, ctx);
    if (result) { setAnswer(result); return; }
    const next = proposeDeskCommand(input, rows, currentCompany, today);
    if (next.error) setError(next.error);
    else setProposal(next);
  }
  function prepareCompanyAction(number, intent = "call_list") {
    const cmd = intent === "email_list" ? `Add ${number} to my email list`
      : intent === "post_list" ? `Add ${number} to my mail list`
      : `Add ${number} to my call list`;
    ask(cmd);
  }
  async function confirm() {
    if (!proposal?.company || busy || !tasksReady) return;
    setBusy(true); setError(""); setNotice("");
    const chosen = proposal.company, label = actionLabel(proposal);
    try {
      await onApply({ intent: proposal.intent, due: proposal.due, company_number: chosen.company_number });
      setNotice(`Saved: ${label} — ${chosen.company_name}`);
      setInstruction(""); setAnswer(null); setProposal(null);
    } catch (e) { setError(e?.message || "Couldn't save this change."); }
    finally { setBusy(false); }
  }
  const chosen = proposal?.company;
  const oldList = chosen && lists[chosen.company_number]?.list;
  const newList = proposal?.intent === "call_list" ? "call"
    : proposal?.intent === "email_list" ? "email"
    : proposal?.intent === "post_list" ? "post" : "";
  const examples = active ? [`Summarise this lead`, `Add this lead to my Call list`, `Follow up with this lead next Tuesday`] : QUICK;
  const show = answer?.items?.slice(0, expanded ? 20 : 8) || [];

  return <>
    <button type="button" className="desk-fab" onClick={() => { setOpen((v) => !v); }}
      aria-expanded={open} aria-controls="fx-desk-panel" title="Open local desk assistant">
      <span aria-hidden="true">✦</span> Desk assistant {due.length > 0 && <span className="desk-count">{due.length}</span>}
    </button>
    {open && <aside id="fx-desk-panel" className="desk-panel" aria-label="Desk assistant">
      <div className="desk-header">
        <div><strong>Desk assistant</strong><div className="muted">Your existing lead intelligence · no external AI</div></div>
        <button type="button" className="btn-sm" aria-label={CLOSE} onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="desk-content">
        {active && <p className="desk-context">Working on: <b>{active.company_name}</b></p>}
        <div className="desk-suggestions" aria-label="Example questions">
          {examples.map((q) => <button type="button" className="btn-sm" key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="desk-chat-form">
          <label htmlFor="desk-instruction">Ask about leads or tell me what to do</label>
          <textarea ref={field} id="desk-instruction" className="input desk-input" rows={3} maxLength={280}
            value={instruction} onChange={(e) => { setInstruction(e.target.value); clear(); }}
            placeholder="Find five uncontacted companies with FX losses over £100k…" />
          <button type="submit" className="btn-primary" disabled={!instruction.trim() || busy}>Ask assistant</button>
        </form>
        {answer && <section className="desk-answer" aria-live="polite">
          <h3>{answer.title || "Result"}</h3>
          <p>{answer.text}</p>
          {show.map((item, index) => <div className="desk-result" key={item.company_number || `${index}-${item.company_name}`}>
            {item.company_number
              ? <button type="button" className="linkish desk-result-name" onClick={() => { onOpen(item.company_number); setOpen(false); }}>{item.company_name}</button>
              : <b>{item.company_name}</b>}
            {(item.score != null || item.turnover) && <div className="muted">
              {[item.turnover ? `Turnover ${item.turnover}` : "", item.score != null ? `Lead score ${item.score}` : ""].filter(Boolean).join(" · ")}
            </div>}
            {item.status && <p className="muted">{item.status}</p>}
            {item.reasons?.length > 0 && <ul>{item.reasons.map((line, i) => <li key={i}>{line}</li>)}</ul>}
            {item.url && /^https:\/\//.test(item.url) && <a href={item.url} target="_blank" rel="noopener noreferrer">Public source</a>}
            {item.company_number && !["tasks", "stats"].includes(answer.kind) && <div className="desk-result-actions">
              <button className="btn-sm" type="button" onClick={() => prepareCompanyAction(item.company_number)}>Add to Call list</button>
              <button className="btn-sm" type="button" onClick={() => prepareCompanyAction(item.company_number, "email_list")}>Email list</button>
            </div>}
          </div>)}
          {answer.sources?.map((source) => <a key={source.url} href={source.url} rel="noopener noreferrer" target="_blank">{source.title} ↗</a>)}
          {answer.items?.length > 8 && !expanded && <button type="button" className="btn-sm" onClick={() => setExpanded(true)}>Show all {answer.items.length} results</button>}
          <p className="muted">Answers use only your loaded dashboard records and existing rules. Missing evidence stays unknown; results are not verified against the bank's CRM.</p>
        </section>}
        {proposal && <section className="desk-preview" aria-live="polite">
          <h3>Review before saving</h3>
          <p><b>{actionLabel(proposal)}</b></p>
          {proposal.ambiguous && <p className="muted">Several companies matched. Select the correct one:</p>}
          {proposal.companies.length > 1
            ? <select className="input" aria-label="Confirm company" value={chosen?.company_number || ""}
                onChange={(e) => setProposal((p) => ({ ...p, company: p.companies.find((c) => c.company_number === e.target.value) || null }))}>
                <option value="">Choose a company…</option>
                {proposal.companies.map((r) => <option key={r.company_number} value={r.company_number}>{r.company_name} ({r.company_number})</option>)}
              </select>
            : <p>{chosen?.company_name} ({chosen?.company_number})</p>}
          {newList && oldList && oldList !== newList && <p className="desk-warning">This company is already on your {oldList} list. Confirming moves it to the {newList} list.</p>}
          <p className="muted">{newList ? "Uses the existing list storage; it won't initiate a sequence or send anything." : "Creates a dashboard reminder only (no phone notification). It does not mark the company contacted."}</p>
          <button type="button" className="btn-primary" disabled={!chosen || busy || !tasksReady} onClick={confirm}>{busy ? "Saving…" : "Confirm and save"}</button>
          <button type="button" className="btn-sm" disabled={busy} onClick={() => setProposal(null)}>Cancel</button>
        </section>}
        {notice && <p className="desk-success" role="status">{notice}</p>}
        {error && <p className="save-error" role="alert">{error}</p>}
        {tasksError && <p className="save-error" role="alert">{tasksError}</p>}
        {!tasksReady && !tasksError && <p className="muted">Loading your saved reminders…</p>}
        {tasksReady && <section className="desk-tasks">
          <h3>Reminders <span className="tab-n">{due.length} due · {upcoming.length} upcoming</span></h3>
          {[...due, ...upcoming].slice(0, 10).map((task) => <div className="desk-mini-task" key={task.id}>
            <span><b>{kindLabel(task.kind)}</b> · {dateLabel(task.due)}{task.due < today ? " · overdue" : ""}</span>
            <button type="button" className="linkish" onClick={() => { onOpen(task.company_number); setOpen(false); }}>
              {byNumber.get(task.company_number)?.company_name || task.company_number}</button>
            <button type="button" className="btn-sm" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await onDone(task.id); } catch (e) { setError(e?.message || "Couldn't mark the reminder done."); }
              finally { setBusy(false); }
            }}>Done</button>
          </div>)}
          {!due.length && !upcoming.length && <p className="muted">No pending dashboard reminders.</p>}
        </section>}
        <p className="muted desk-privacy">No new API, external model or data transfer. This is a local natural-language research and task assistant, not a generative LLM.</p>
      </div>
    </aside>}
    <style>{`
      .desk-fab{position:fixed;bottom:20px;right:20px;z-index:70;border:1px solid #ddd;background:#193a52;color:#fff;padding:12px 16px;border-radius:999px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 4px 16px #0002}
      .desk-count{display:inline-block;border-radius:20px;padding:0 6px;background:#b42318;color:#fff}
      .desk-panel{position:fixed;bottom:78px;right:20px;z-index:71;width:min(450px,calc(100vw - 32px));max-height:min(740px,calc(100dvh - 104px));background:var(--surface,#fff);color:var(--text,#222);border:1px solid var(--line,#ddd);border-radius:12px;box-shadow:0 12px 40px #0003;display:flex;flex-direction:column}
      .desk-header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line,#ddd)}
      .desk-header .muted{font-size:12px}
      .desk-content{padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px}
      .desk-content h3{font-size:15px;margin:0 0 5px}
      .desk-content p{font-size:13px;line-height:1.5;margin:5px 0}
      .desk-chat-form{display:flex;flex-direction:column;gap:8px}
      .desk-chat-form label{font-size:13px;font-weight:600}
      .desk-input{resize:vertical;min-height:65px;width:100%;box-sizing:border-box}
      .desk-context,.desk-preview,.desk-answer{border:1px solid var(--line,#ddd);border-radius:8px;padding:12px}
      .desk-suggestions{display:flex;flex-wrap:wrap;gap:6px}
      .desk-suggestions button{font-size:12px;text-align:left}
      .desk-preview{display:flex;flex-direction:column;gap:8px}
      .desk-warning{color:#9d5a0d}
      .desk-success{color:#137333;font-weight:600}
      .desk-result{border-top:1px solid var(--line,#ddd);padding:10px 0;display:flex;flex-direction:column;gap:4px;font-size:13px}
      .desk-result-name{text-align:left;font-weight:700;font-size:13px}
      .desk-result ul{margin:4px 0;padding-left:18px}
      .desk-result li{margin:4px 0}
      .desk-result-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:5px}
      .desk-result-actions button{font-size:11px}
      .desk-mini-task,.desk-reminder{padding:9px 0;border-top:1px solid var(--line,#ddd);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .desk-mini-task>span,.desk-reminder>span{flex:1 1 100%;font-size:13px}
      .desk-mini-task .linkish,.desk-reminder .linkish{flex:1;text-align:left}
      .desk-reminder-block{margin-top:8px}
      .desk-privacy{padding-top:8px;border-top:1px solid var(--line,#ddd)}
      @media(max-width:640px){.desk-fab{bottom:calc(12px + env(safe-area-inset-bottom));right:12px}
      .desk-panel{right:0;left:0;bottom:0;width:auto;max-height:calc(100dvh - 46px);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom)}}
    `}</style>
  </>;
}
