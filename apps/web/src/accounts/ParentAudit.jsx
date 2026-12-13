import React, { useMemo, useState } from "react";
import { parentAudit } from "./parentAudit.js";

export default function ParentAudit({ rows, register, checks, verdicts, lists, meetings, onOpen }) {
  const month = new Date().toISOString().slice(0, 7);
  const audit = useMemo(() => parentAudit({ rows, register, checks, verdicts, lists, meetings }, month),
    [rows, register, checks, verdicts, lists, meetings, month]);
  const [answers, setAnswers] = useState({});
  const { counts, covered, total, sample, groups, booked } = audit;
  const key = x => JSON.stringify([month, x.row.company_number, x.parent, x.label]);
  const results = sample.map(x => answers[key(x)]).filter(Boolean);
  const percent = (n,d) => d ? Math.round(100*n/d) + "%" : "—";
  const company = row => <button type="button" className="chip" onClick={() => onOpen(row.company_number)}>{row.company_name}</button>;
  const review = x => <li key={x.row.company_number}>
    {company(x.row)} {x.parent || "Parent unknown"} · {x.label || "Type unknown"}{" "}
    <a target="_blank" rel="noreferrer" href={`https://find-and-update.company-information.service.gov.uk/company/${x.row.company_number}/persons-with-significant-control`}>Register ↗</a>{" "}
    <a target="_blank" rel="noreferrer" href={`https://find-and-update.company-information.service.gov.uk/company/${x.row.company_number}/filing-history?category=accounts`}>Accounts ↗</a>{" "}
    {x.lei && <a target="_blank" rel="noreferrer" href={`https://search.gleif.org/#/record/${x.lei}`}>GLEIF ↗</a>}
  </li>;
  return <details className="panel-p">
    <summary><b>Parent check</b> · {covered}/{total} UK-arm candidates with a name and group type ({percent(covered,total)}) · {results.length} checked this session</summary>
    <p>Includes foreign-owned companies and UK names, even when ruled out. Group size alone counts as a generic group. A widely held classification does not confirm a listing.</p>
    <table><thead><tr>{["Group", "Candidates", "Good", "Owned abroad", "Good share of these two marks", "Meetings"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{Object.entries(counts).map(([k,c]) => <tr key={k}><td>{k}</td><td>{c.total}</td><td>{c.good}</td><td>{c.abroad}</td><td>{percent(c.good,c.good+c.abroad)}</td><td>{c.meetings}</td></tr>)}</tbody>
    </table>
    <p>Bulk marks excluded. Meetings can overlap marks. These outcomes measure sales fit, not accuracy.</p>
    {booked.length > 0 && <details><summary>Booked meetings</summary><ul>{booked.map(review)}</ul></details>}
    <details><summary>Check {sample.length} parents for {month} · {percent(results.filter(v => v === "right").length,results.length)} correct</summary>
      <p>Start with the first 30. Verify both parent and type against the records. Leave uncertain cases unchecked. Answers clear when you leave this view.</p>
      <ol>{sample.map(x => <li key={key(x)}><ul>{review(x)}</ul>
        <select aria-label={`Check ${x.row.company_name}`} value={answers[key(x)] || ""} onChange={e => setAnswers({...answers,[key(x)]: e.target.value})}>
          <option value="">Unchecked</option><option value="right">Both correct</option><option value="parent">Wrong parent</option><option value="type">Wrong type</option>
        </select></li>)}</ol>
    </details>
    <details><summary>UK companies sharing a parent LEI</summary>
      <p>Only companies in the loaded lists. A lender or FX policy on one record does not establish control at its sisters.</p>
      {[...groups].filter(([,members]) => members.length > 1).map(([lei,members]) => <details key={lei}>
        <summary>{register[members[0].row.company_number].top_name || lei} · {members.length} companies</summary>
        {members.map(({row,bank,hedge}) => <div key={row.company_number}>{company(row)} {bank} {hedge && "· FX forward or policy signal"}</div>)}
      </details>)}
    </details>
  </details>;
}
