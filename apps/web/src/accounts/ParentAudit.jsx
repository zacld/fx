import { useEffect, useMemo, useState } from "react";
import { parentAudit } from "./parentAudit.js";

const API = "/api/accounts";
const ANSWERS = [["", "Unchecked"], ["right", "Both correct"], ["parent", "Wrong parent"], ["type", "Wrong type"]];
const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : "—");
const regUrl = (n, path) => `https://find-and-update.company-information.service.gov.uk/company/${n}/${path}`;

// The parent check's own scorecard on Sources (13 Dec 2026, Zac: "make this parent scanner a 10"): how many UK arms it
// covers, whether the kind of group separates his good leads from his "owned abroad" marks (sales fit), and his hand
// checks of a monthly sample of 50 parents (accuracy) — saved on the site (store key parent_checks), so the accuracy
// figure builds up month by month. Each answer is his own click on the scanner's public-register answer.
export default function ParentAudit({ rows, register, checks, verdicts, lists, meetings, onOpen, password }) {
  const month = new Date().toISOString().slice(0, 7);
  const audit = useMemo(() => parentAudit({ rows, register, checks, verdicts, lists, meetings }, month),
    [rows, register, checks, verdicts, lists, meetings, month]);
  const [months, setMonths] = useState({});
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`${API}?view=parent_checks`, { headers: { authorization: `Bearer ${password}` }, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((body) => { if (live && body?.months) setMonths(body.months); }).catch(() => {});
    return () => { live = false; };
  }, [password]);
  const answer = async (x, value) => {
    setNote("");
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ parent_check: { company: x.row.company_number, month, answer: value, parent: x.parent || "", label: x.label || "" } }) }).catch(() => null);
    const got = res && (await res.json().catch(() => null));
    if (res?.ok && got?.months) setMonths(got.months); else setNote(got?.error || "Couldn't save that answer — try again.");
  };
  const { counts, covered, total, sample, groups, booked } = audit;
  const thisMonth = months[month] || {};
  const all = Object.values(months).flatMap((m) => Object.values(m));
  const right = (list) => list.filter((a) => a.answer === "right").length;
  const done = Object.values(thisMonth);
  const company = (row) => <button type="button" className="linkish" onClick={() => onOpen(row.company_number)}>{row.company_name}</button>;
  const line = (x) => (
    <span className="pa-line">
      {company(x.row)} <span className="muted">— {x.parent || "parent unknown"} · {x.label || "type unknown"}</span>{" "}
      <a target="_blank" rel="noreferrer" href={regUrl(x.row.company_number, "persons-with-significant-control")}>Register ↗</a>{" "}
      <a target="_blank" rel="noreferrer" href={regUrl(x.row.company_number, "filing-history?category=accounts")}>Accounts ↗</a>{" "}
      {x.lei && <a target="_blank" rel="noreferrer" href={`https://search.gleif.org/#/record/${x.lei}`}>GLEIF ↗</a>}
    </span>);
  return (
    <details className="parent-audit">
      <summary><b>Parent check</b> · {covered} of {total} companies owned abroad or "UK"-named have a parent and kind of group ({pct(covered, total)})
        {all.length > 0 && <> · <b>{pct(right(all), all.length)} right</b> on the {all.length} you've checked</>}</summary>
      <p className="muted">Includes companies owned abroad and "UK"-named ones, even when ruled out. A group known only by its size counts as
        "other group"; "widely held" doesn't prove a listing.</p>
      <table className="sheet pa-table">
        <thead><tr>{["Kind of group", "Candidates", "Good", "Owned abroad", "Good share of those two", "Meetings"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{Object.entries(counts).map(([k, c]) => (
          <tr key={k}><td>{k}</td><td>{c.total}</td><td>{c.good}</td><td>{c.abroad}</td><td><b>{pct(c.good, c.good + c.abroad)}</b></td><td>{c.meetings}</td></tr>))}
        </tbody>
      </table>
      <p className="muted">Bulk marks left out; meetings can overlap the marks. This is sales fit, not accuracy — your checks below are accuracy.</p>
      {booked.length > 0 && <details><summary>Meetings booked ({booked.length})</summary><ul className="pa-list">{booked.map((x) => <li key={x.row.company_number}>{line(x)}</li>)}</ul></details>}
      <details>
        <summary>Check {sample.length} parents for {month} · {done.length} checked, {pct(right(done), done.length)} right</summary>
        <p className="muted">Check the parent and the kind of group against the records; leave unsure ones unchecked. Your answers are saved.</p>
        {note && <p className="muted" role="status">{note}</p>}
        <ol className="pa-list">{sample.map((x) => (
          <li key={x.row.company_number}>{line(x)}
            <select className="input pa-pick" aria-label={`Check ${x.row.company_name}`} value={thisMonth[x.row.company_number.toUpperCase()]?.answer || ""}
                    onChange={(e) => answer(x, e.target.value)}>
              {ANSWERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></li>))}
        </ol>
      </details>
      <details>
        <summary>UK companies sharing a parent</summary>
        <p className="muted">Only companies on your lists. A bank or FX policy at one doesn't prove who decides at its sisters.</p>
        {[...groups].filter(([, members]) => members.length > 1).map(([lei, members]) => (
          <details key={lei}>
            <summary>{register[members[0].row.company_number]?.top_name || lei} · {members.length} companies</summary>
            <ul className="pa-list">{members.map(({ row, bank, hedge }) => <li key={row.company_number}>{company(row)} <span className="muted">{bank}{hedge ? " · own FX forwards or policy" : ""}</span></li>)}</ul>
          </details>))}
      </details>
    </details>
  );
}
