import { useEffect, useMemo, useRef, useState } from "react";
import { deskDay, proposeDeskCommand } from "./desk-assistant.js";
import { deskTasksDue, deskTasksUpcoming } from "./desk-tasks.js";

const API = "/api/accounts";
const label = (task) => task.kind === "call" ? "Call" : "Follow up";
const displayDate = (day) => day ? new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "";
const actionText = (p) => p.intent === "call_list" ? "Add to Call list" : p.intent === "call" ? `Schedule a call for ${displayDate(p.due)}` : `Remind me to follow up on ${displayDate(p.due)}`;

export function DeskReminders({ rows = [], tasks = [], onOpen, onDone, today = deskDay() }) {
  const due = deskTasksDue(tasks, today);
  const future = deskTasksUpcoming(tasks, today).slice(0, 3);
  if (!due.length && !future.length) return null;
  const byNumber = new Map(rows.map((r) => [r.company_number, r.company_name]));
  const item = (task) => <div className="desk-reminder" key={task.id}>
    <span><b>{label(task)}</b> · {task.due < today ? `Overdue · ${displayDate(task.due)}` : displayDate(task.due)}</span>
    <button type="button" className="linkish" onClick={() => onOpen(task.company_number)}>{byNumber.get(task.company_number) || task.company_number}</button>
    <button type="button" className="btn-sm" onClick={() => onDone(task.id)}>Done</button>
  </div>;
  return <details className="due-block desk-reminder-block" open={due.length > 0}>
    <summary>My task reminders <span className="tab-n">{due.length} due · {future.length} upcoming</span></summary>
    {due.map(item)}
    {future.length > 0 && <><p className="muted">Upcoming</p>{future.map(item)}</>}
  </details>;
}

export default function DeskAssistant({ rows = [], currentCompany = "", password = "", tasks = [], tasksReady = false,
  tasksError = "", lists = {}, onApply, onDone, onOpen }) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiRequested, setAiRequested] = useState(false);
  const field = useRef(null);
  const today = deskDay();
  const byNumber = useMemo(() => new Map(rows.map((r) => [r.company_number, r.company_name])), [rows]);
  const due = deskTasksDue(tasks, today);
  const upcoming = deskTasksUpcoming(tasks, today);
  useEffect(() => {
    if (!open) return;
    field.current?.focus();
    let active = true;
    fetch(`${API}?view=desk_ai`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => res.ok ? res.json() : null)
      .then((body) => { if (active) setAiAvailable(Boolean(body?.available)); })
      .catch(() => { if (active) setAiAvailable(false); });
    return () => { active = false; };
  }, [open, password]);
  const preview = (hint = null) => {
    const proposed = proposeDeskCommand(instruction, rows, currentCompany, deskDay(), hint);
    setProposal(proposed.error ? null : proposed);
    setError(proposed.error || "");
    setNotice("");
  };
  const askAI = async () => {
    if (!aiAvailable || !instruction.trim() || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await fetch(API, { method: "POST",
        headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
        body: JSON.stringify({ assistant_interpret: instruction }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.error) throw new Error(body.error || "Couldn't interpret that");
      preview(body);
      setAiRequested(true);
    } catch (e) { setProposal(null); setError(e.message); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!proposal?.company || busy || !tasksReady) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await onApply({ intent: proposal.intent, due: proposal.due, company_number: proposal.company.company_number });
      setNotice(`Saved: ${actionText(proposal)} — ${proposal.company.company_name}`);
      setInstruction(""); setProposal(null); setAiRequested(false);
    } catch (e) { setError(e.message || "Couldn't save the change."); }
    finally { setBusy(false); }
  };
  const choose = (number) => setProposal((p) => ({ ...p, company: p.companies.find((c) => c.company_number === number) || null }));
  const active = rows.find((r) => r.company_number === currentCompany);
  const moveList = proposal?.intent === "call_list" && lists[proposal.company?.company_number]?.list;
  const allTasks = [...due, ...upcoming].slice(0, 20);
  return <>
    <button type="button" className="desk-fab" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="fx-desk-panel">
      <span aria-hidden="true">✦</span> Desk assistant {due.length > 0 && <span className="desk-count">{due.length}</span>}
    </button>
    {open && <aside id="fx-desk-panel" className="desk-panel" aria-label="Desk assistant">
      <div className="desk-header">
        <div><strong>Desk assistant</strong><div className="muted">Actions, not automated outreach</div></div>
        <button type="button" className="btn-sm" aria-label="Close assistant" onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="desk-content">
        {active && <p className="desk-context">Current company: <b>{active.company_name}</b></p>}
        <p className="muted">Try “add this lead to my call list”, “call this lead today” or “remind me to follow up with 01234567 next Tuesday”.</p>
        <form onSubmit={(e) => { e.preventDefault(); preview(); }}>
          <label htmlFor="desk-instruction">What would you like to do?</label>
          <textarea id="desk-instruction" ref={field} className="input desk-input" rows={3} maxLength={240}
            value={instruction} onChange={(e) => { setInstruction(e.target.value); setProposal(null); setError(""); setNotice(""); setAiRequested(false); }}
            placeholder="Add this lead to my Call list…" />
          <button type="submit" className="btn-primary" disabled={!instruction.trim() || busy}>Review action</button>
          {aiAvailable && <button type="button" className="btn-sm" onClick={askAI} disabled={!instruction.trim() || busy}
            title="Only your typed text goes to Groq. No leads, CRM records or marks are sent.">Interpret with AI</button>}
          {aiAvailable && <p className="muted">Optional AI sends only what you type to Groq. Don't paste bank, client or CRM information.</p>}
          {!aiAvailable && <p className="muted">Local language commands are available. External AI is disabled unless separately approved and configured.</p>}
        </form>
        {proposal && <div className="desk-preview" role="status">
          <strong>Review before saving</strong>
          <p>{actionText(proposal)}</p>
          {proposal.ambiguous && <p className="muted">Several companies match. Choose the right one:</p>}
          {proposal.companies.length > 1
            ? <select className="input" aria-label="Confirm company" value={proposal.company?.company_number || ""}
                onChange={(e) => choose(e.target.value)}>
                <option value="">Choose company…</option>
                {proposal.companies.map((r) => <option key={r.company_number} value={r.company_number}>{r.company_name} ({r.company_number})</option>)}
              </select>
            : <p>{proposal.company?.company_name} ({proposal.company?.company_number})</p>}
          {moveList && moveList !== "call" && <p className="desk-warning">This company is currently on another list. Confirming will move it to the Call list.</p>}
          <p className="muted">{proposal.intent === "call_list" ? "Changes your existing Call list only." : "Creates a private dashboard reminder under Today. It does not mark the company contacted."}</p>
          <button type="button" className="btn-primary" onClick={confirm} disabled={!proposal.company || busy || !tasksReady}>
            {busy ? "Saving…" : "Confirm and save"}
          </button>
          <button type="button" className="btn-sm" onClick={() => setProposal(null)} disabled={busy}>Cancel</button>
        </div>}
        {notice && <p className="desk-success" role="status">{notice}</p>}
        {error && <p className="save-error" role="alert">{error}</p>}
        {tasksError && <p className="save-error" role="alert">{tasksError}</p>}
        {!tasksReady && !tasksError && <p className="muted">Loading reminders…</p>}
        {tasksReady && <>
          <h3>My reminders <span className="tab-n">{due.length} due · {upcoming.length} upcoming</span></h3>
          {!allTasks.length && <p className="muted">No pending reminders yet.</p>}
          {allTasks.map((task) => <div className="desk-mini-task" key={task.id}>
            <div><b>{label(task)}</b> · {displayDate(task.due)}{task.due < today ? " · overdue" : ""}</div>
            <button type="button" className="linkish" onClick={() => { onOpen(task.company_number); setOpen(false); }}>{byNumber.get(task.company_number) || task.company_number}</button>
            <button type="button" className="btn-sm" disabled={busy} onClick={async () => {
              setBusy(true); setError("");
              try { await onDone(task.id); } catch (e) { setError(e.message); }
              finally { setBusy(false); }
            }}>Done</button>
          </div>)}
        </>}
      </div>
    </aside>}
    <style>{`
      .desk-fab{position:fixed;bottom:20px;right:20px;z-index:70;border:1px solid var(--line);background:var(--text);color:var(--surface);padding:12px 16px;border-radius:999px;font:600 13px inherit;cursor:pointer;box-shadow:0 4px 16px #0002}
      .desk-count{display:inline-block;border-radius:20px;padding:0 6px;background:var(--warn);color:white}
      .desk-panel{position:fixed;bottom:78px;right:20px;z-index:71;width:min(420px,calc(100vw - 32px));max-height:min(720px,calc(100dvh - 104px));background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 40px #0003;display:flex;flex-direction:column}
      .desk-header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}
      .desk-header .muted{font-size:12px}
      .desk-content{padding:16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px}
      .desk-content form{display:flex;flex-direction:column;gap:8px}
      .desk-content label{font-size:13px;font-weight:600}
      .desk-input{resize:vertical;min-height:74px;width:100%;box-sizing:border-box}
      .desk-context,.desk-preview{border:1px solid var(--line);border-radius:8px;padding:10px}
      .desk-preview p{font-size:13px;margin:8px 0}
      .desk-warning{color:var(--warn)}
      .desk-success{color:var(--good);font-weight:600}
      .desk-content h3{font-size:15px;margin:4px 0 0}
      .desk-mini-task,.desk-reminder{padding:9px 0;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .desk-mini-task>div,.desk-reminder>span{flex:1 1 100%;font-size:13px}
      .desk-mini-task .linkish,.desk-reminder .linkish{flex:1;text-align:left}
      .desk-reminder-block{margin-top:8px}
      @media(max-width:640px){.desk-fab{bottom:calc(12px + env(safe-area-inset-bottom));right:12px}
      .desk-panel{right:0;left:0;bottom:0;width:auto;max-height:calc(100dvh - 46px);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom)}}
    `}</style>
  </>;
}
