import { useMemo, useState } from "react";
import { COHORT_PRESETS, COHORT_SIGNALS, runCohort, selectedSignals } from "./cohorts.js";

// A read-only discovery workspace. It neither modifies lead ranks nor stores new CRM data.
export default function ProspectCohorts({ rows = [], onOpen }) {
  const [preset, setPreset] = useState(COHORT_PRESETS[0].id);
  const [required, setRequired] = useState(COHORT_PRESETS[0].all);
  const [excluded, setExcluded] = useState([]);
  const [minimum, setMinimum] = useState(0);
  const [shown, setShown] = useState(30);
  const matches = useMemo(() => runCohort(rows, { all: required, exclude: excluded })
    .filter((r) => (Number(r.lead_score) || 0) >= minimum), [rows, required, excluded, minimum]);
  const changePreset = (id) => {
    const next = COHORT_PRESETS.find((p) => p.id === id);
    setPreset(id); setRequired([...next.all]); setExcluded([...next.exclude]); setShown(30);
  };
  const toggle = (id, kind) => {
    if (kind === "required") {
      setRequired((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
      setExcluded((p) => p.filter((x) => x !== id));
    } else {
      setExcluded((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
      setRequired((p) => p.filter((x) => x !== id));
    }
    setShown(30);
  };
  return <div className="list">
    <div className="cohort-panel">
      <h2>Prospect cohorts <span className="tab-n">{matches.length.toLocaleString("en-GB")} matches</span></h2>
      <p className="muted">Combine public-data signals to test sourcing hypotheses. These are indicators, not proof of decision-making authority or CRM novelty. Nothing is saved or sent.</p>
      <div className="filters">
        <label>Start with <select className="input" aria-label="Cohort preset" value={preset} onChange={(e) => changePreset(e.target.value)}>
          {COHORT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <label>Minimum lead score <select className="input" aria-label="Minimum lead score" value={minimum} onChange={(e) => { setMinimum(Number(e.target.value)); setShown(30); }}>
          {[0, 30, 50, 70].map((n) => <option key={n} value={n}>{n || "Any"}</option>)}
        </select></label>
      </div>
      <p className="muted">For each signal: <strong>Require</strong> to include it, <strong>Exclude</strong> to remove it, or leave both empty.</p>
      <div className="cohort-grid">
        {COHORT_SIGNALS.map((s) => <div className="cohort-signal" key={s.id}>
          <strong>{s.label}</strong>
          <div className="seg" role="group" aria-label={s.label}>
            <button type="button" aria-pressed={required.includes(s.id)} className={required.includes(s.id) ? "on" : ""} onClick={() => toggle(s.id, "required")}>Require</button>
            <button type="button" aria-pressed={excluded.includes(s.id)} className={excluded.includes(s.id) ? "on" : ""} onClick={() => toggle(s.id, "excluded")}>Exclude</button>
          </div>
        </div>)}
      </div>
    </div>
    <p className="muted">{matches.length.toLocaleString("en-GB")} matching companies, sorted by existing lead score. No data leaves this page.</p>
    {matches.slice(0, shown).map((r) => <div className="cohort-result" key={r.company_number}>
      <button type="button" className="cohort-company" onClick={() => onOpen(r.company_number)}>{r.company_name || r.company_number}</button>
      <span className="muted">Lead score {Math.round(Number(r.lead_score) || 0)}</span>
      <div className="cohort-tags">{selectedSignals(r).map((id) => <span className="cohort-tag" key={id}>{COHORT_SIGNALS.find((s) => s.id === id)?.label}</span>)}</div>
      <button type="button" className="btn-sm" onClick={() => onOpen(r.company_number)}>Open company</button>
    </div>)}
    {!matches.length && <div className="empty">No matches. Try removing one of the required signals.</div>}
    {matches.length > shown && <button type="button" className="btn-sm more" onClick={() => setShown((n) => n + 30)}>Show more ({matches.length - shown} left)</button>}
    <style>{`
      .cohort-panel{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:18px;margin-bottom:18px}
      .cohort-panel h2{margin:0 0 10px;font-size:20px}
      .cohort-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:10px;margin-top:14px}
      .cohort-signal{border:1px solid var(--line);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:9px}
      .cohort-signal .seg{display:flex}
      .cohort-signal .seg button{flex:1}
      .cohort-result{border-bottom:1px solid var(--line);padding:14px 4px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
      .cohort-company{font-family:inherit;font-size:16px;font-weight:600;color:var(--accent);border:0;background:transparent;cursor:pointer;text-align:left}
      .cohort-tags{flex:1 1 100%;display:flex;flex-wrap:wrap;gap:6px}
      .cohort-tag{background:var(--surface-2);border-radius:5px;padding:4px 8px;font-size:12px}
    `}</style>
  </div>;
}
