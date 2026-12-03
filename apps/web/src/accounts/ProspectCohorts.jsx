import { useEffect, useMemo, useState } from "react";
import { COHORT_PRESETS, COHORT_SIGNALS, MIN_TURNOVERS, cohortRecord, companySignals, jobsByCompany, recordLine, runCohort, signalLabel } from "./cohorts.js";
import { markClass } from "./format.js";

const API = "/api/accounts";
const GROUPS = ["FX", "Ownership", "Operations", "Change", "Hiring"];
const money = (n) => (n >= 1e6 ? `£${Math.round(n / 1e6)}m` : n ? `£${Math.round(n / 1e3)}k` : "");
const LIFT_CLASS = { better: "cohort-better", worse: "cohort-worse" };

// Prospect cohorts (Zac, 3 Dec 2026, from his Sellbird comparison: "create prospect groups based on combinations of
// signals … save these as sourcing strategies and compare their success rates"). Read-only over the leads: it changes no
// score, mark or list, and sends nothing. The only things saved are the cohorts he names (signal ids, no companies).
export default function ProspectCohorts({ rows = [], onOpen, password = "", checks = {}, verdicts = {}, lists = {}, contacted = {}, sent = new Map() }) {
  const [query, setQuery] = useState({ name: COHORT_PRESETS[0].name, all: COHORT_PRESETS[0].all, exclude: COHORT_PRESETS[0].exclude, minTurnover: 0 });
  const [onlyNew, setOnlyNew] = useState(true);
  const [shown, setShown] = useState(30);
  const [jobs, setJobs] = useState({});
  const [saved, setSaved] = useState([]);
  const [error, setError] = useState("");
  const [saveAs, setSaveAs] = useState("");
  const auth = { authorization: `Bearer ${password}` };
  useEffect(() => {
    let live = true;
    const load = (view, then) => fetch(`${API}?view=${view}`, { headers: auth, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => { if (live && body) then(body); }).catch(() => {});
    load("jobs", (body) => setJobs(jobsByCompany(body)));
    load("cohorts", (body) => setSaved(body.cohorts || []));
    return () => { live = false; };
  }, [password]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => ({ jobs }), [jobs]);
  const marks = useMemo(() => ({ checks, verdicts, lists }), [checks, verdicts, lists]);
  const run = (q) => runCohort(rows, { all: q.all, exclude: q.exclude, minTurnover: q.minTurnover ?? q.min_turnover ?? 0 }, ctx);
  const matches = useMemo(() => run(query), [rows, query, ctx]);   // eslint-disable-line react-hooks/exhaustive-deps
  const record = useMemo(() => cohortRecord(matches, rows, marks), [matches, rows, marks]);
  // the scoreboard: every idea, its record from his marks — the strategies he saved first
  const board = useMemo(() => [...saved.map((c) => ({ ...c, saved: true })), ...COHORT_PRESETS]
    .map((c) => ({ c, rec: cohortRecord(run(c), rows, marks) })), [saved, rows, marks, ctx]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the list to work: not yet judged, not contacted, never sent a gift (switch off to see the whole cohort)
  const fresh = (r) => !markClass(r.company_number, marks) && !contacted[r.company_number] && !sent.has(r.company_number);
  const listed = onlyNew ? matches.filter(fresh) : matches;
  const pick = (c) => { setQuery({ name: c.name, all: [...c.all], exclude: [...(c.exclude || [])], minTurnover: c.min_turnover || c.minTurnover || 0, id: c.saved ? c.id : undefined }); setShown(30); setSaveAs(""); };
  const toggle = (id, kind) => {
    setQuery((q) => {
      const all = kind === "all" ? (q.all.includes(id) ? q.all.filter((x) => x !== id) : [...q.all, id]) : q.all.filter((x) => x !== id);
      const exclude = kind === "exclude" ? (q.exclude.includes(id) ? q.exclude.filter((x) => x !== id) : [...q.exclude, id]) : q.exclude.filter((x) => x !== id);
      return { ...q, all, exclude, name: "", id: undefined };
    });
    setShown(30);
  };
  const post = async (body) => {
    setError("");
    const res = await fetch(API, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (!res?.ok) { setError(got?.error || "Couldn't save — try again."); return false; }
    setSaved(got.cohorts || []);
    return true;
  };
  const save = async () => {
    const name = saveAs.trim() || query.name;
    if (await post({ cohort_save: { id: query.id, name, all: query.all, exclude: query.exclude, min_turnover: query.minTurnover } })) {
      setQuery((q) => ({ ...q, name })); setSaveAs("");
    }
  };
  return <div className="list">
    <div className="cohort-panel">
      <h2>Prospect cohorts</h2>
      <p className="muted">Combine signals from the public record to test where new prospects come from. Each idea's record is from your own marks: of the companies
        in it you've judged, how many were new against already open. These are signals, not proof of who decides FX; a signal not shown means not on the record, not a no.
        Nothing here changes a score, mark or list.</p>
      <table className="cohort-board">
        <thead><tr><th>Idea</th><th>Companies</th><th>Judged</th><th>New</th><th>vs your usual</th></tr></thead>
        <tbody>{board.map(({ c, rec }) => (
          <tr key={c.id} className={query.name === c.name ? "on" : ""}>
            <td><button type="button" className="linkish" onClick={() => pick(c)}>{c.name}</button>{c.saved && <span className="muted"> · saved</span>}</td>
            <td>{rec.matches.toLocaleString("en-GB")}</td>
            <td>{rec.judged}</td>
            <td>{rec.judged ? `${rec.share}%` : "—"}</td>
            <td className={LIFT_CLASS[rec.lift] || ""}>{rec.lift === "too few" ? "too few judged" : rec.lift === "same" ? `about ${rec.usual}%` : `${rec.lift} (${rec.usual}%)`}</td>
          </tr>))}</tbody>
      </table>
    </div>
    <div className="cohort-panel">
      <h3>{query.name || "Your own idea"}</h3>
      <p className="cohort-record">{recordLine(record)}</p>
      {GROUPS.map((g) => <div key={g} className="cohort-group">
        <span className="groups-l">{g}</span>
        <div className="cohort-grid">
          {COHORT_SIGNALS.filter((s) => s.group === g).map((s) => <div className="cohort-signal" key={s.id}>
            <span>{s.label}</span>
            <div className="seg" role="group" aria-label={s.label}>
              <button type="button" aria-pressed={query.all.includes(s.id)} className={query.all.includes(s.id) ? "on" : ""} onClick={() => toggle(s.id, "all")}>Require</button>
              <button type="button" aria-pressed={query.exclude.includes(s.id)} className={query.exclude.includes(s.id) ? "on" : ""} onClick={() => toggle(s.id, "exclude")}>Exclude</button>
            </div>
          </div>)}
        </div>
      </div>)}
      <div className="filters">
        <label>Turnover at least <select className="input" value={query.minTurnover} onChange={(e) => { setQuery((q) => ({ ...q, minTurnover: Number(e.target.value), id: q.id })); setShown(30); }}>
          {MIN_TURNOVERS.map((n) => <option key={n} value={n}>{n ? money(n) : "Any"}</option>)}
        </select></label>
        <label className="check"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Only ones you haven't judged, contacted or sent a gift</label>
      </div>
      <div className="filters">
        <input className="input" placeholder={query.name || "Name this idea to save it"} value={saveAs} onChange={(e) => setSaveAs(e.target.value)} aria-label="Name for this cohort" />
        <button type="button" className="btn-sm" disabled={!query.all.length || !(saveAs.trim() || query.name)} onClick={save}>{query.id ? "Save changes" : "Save idea"}</button>
        {query.id && <button type="button" className="btn-sm" onClick={async () => { if (window.confirm(`Remove "${query.name}"?`) && await post({ cohort_remove: query.id })) setQuery((q) => ({ ...q, id: undefined })); }}>Remove</button>}
      </div>
      {error && <div className="save-error" role="alert">{error}</div>}
    </div>
    <p className="muted">{listed.length.toLocaleString("en-GB")} {onlyNew ? "not yet judged" : "companies"}{onlyNew && matches.length > listed.length ? ` (of ${matches.length.toLocaleString("en-GB")})` : ""}, best lead score first.</p>
    {listed.slice(0, shown).map((r) => {
      // every signal it shows, the ones this idea requires first
      const why = companySignals(r, ctx).sort((a, b) => Number(query.all.includes(b.id)) - Number(query.all.includes(a.id)));
      return <div className="cohort-result" key={r.company_number}>
        <button type="button" className="cohort-company" onClick={() => onOpen(r.company_number)}>{r.company_name || r.company_number}</button>
        <span className="muted">{[money(Number(r.turnover_gbp) || 0), `lead score ${Math.round(Number(r.lead_score) || 0)}`].filter(Boolean).join(" · ")}</span>
        <ul className="cohort-why">{why.map((s) => <li key={s.id} className={query.all.includes(s.id) ? "req" : ""}>
          <b>{signalLabel(s.id)}:</b> {s.why}{s.url && <> · <a href={s.url} target="_blank" rel="noreferrer">advert ↗</a></>}
        </li>)}</ul>
      </div>;
    })}
    {!listed.length && <div className="empty">{matches.length ? "Every company in this idea is judged already — untick the box to see them." : "No matches. Try requiring one signal fewer."}</div>}
    {listed.length > shown && <button type="button" className="btn-sm more" onClick={() => setShown((n) => n + 30)}>Show more ({listed.length - shown} left)</button>}
    <style>{`
      .cohort-panel{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
      .cohort-panel h2{margin:0 0 8px;font-size:20px}.cohort-panel h3{margin:0 0 4px;font-size:16px}
      .cohort-board{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
      .cohort-board th,.cohort-board td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
      .cohort-board tr.on td{background:var(--surface-2)}
      .cohort-better{color:var(--good,#1a7f37);font-weight:600}.cohort-worse{color:var(--bad,#b42318)}
      .cohort-record{font-size:13px;margin:0 0 10px}
      .cohort-group{margin:10px 0}
      .cohort-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-top:6px}
      .cohort-signal{border:1px solid var(--line);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:13px}
      .cohort-signal .seg{display:flex}.cohort-signal .seg button{flex:1}
      .cohort-result{border-bottom:1px solid var(--line);padding:12px 4px;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
      .cohort-company{font-family:inherit;font-size:16px;font-weight:600;color:var(--accent);border:0;background:transparent;cursor:pointer;text-align:left;padding:0}
      .cohort-why{flex:1 1 100%;margin:4px 0 0;padding-left:18px;font-size:13px;color:var(--text-2)}
      .cohort-why li.req b{color:var(--text)}
      @media (max-width:640px){.cohort-board th:nth-child(3),.cohort-board td:nth-child(3){display:none}}
    `}</style>
  </div>;
}
