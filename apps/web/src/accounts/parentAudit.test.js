import { expect, it, afterEach } from "vitest";
import { setKnownLei } from "./format.js";
import { parentAudit } from "./parentAudit.js";

afterEach(() => setKnownLei({}));
const row = n => ({company_number: String(n), company_name: "Example UK Limited"});
it("keeps missing parents and rejected arms in the denominator and meetings separate", () => {
  const family = {top_lei:"L", top_name:"Example", ultimate:"Example", ultimate_country:"Italy", top_owner:"individuals"};
  const register = {1:family, 2:family, 3:{...family, top_lei:"M", top_name:"Another", top_owner:"no controlling owner"}};
  setKnownLei(register);
  const result = parentAudit({rows:[row(1),row(1),row(2),{...row(3),qualified:"Out"},row(4)], register,
    checks:{2:{review:"abroad",bulk:true},3:{review:"abroad"}}, verdicts:{1:{verdict:"good"}}, meetings:{1:true}});
  expect(result.total).toBe(4);
  expect(result.covered).toBe(3);
  expect(result.counts.family).toEqual({total:2,good:1,abroad:0,meetings:1});
  expect(result.counts["widely held"].abroad).toBe(1);
  expect(result.groups.get("L")).toHaveLength(2);
  expect(result.sample).toHaveLength(2);
});
it("rotates a reproducible sample independent of row ordering", () => {
  const rows = Array.from({length:100},(_,i)=>({...row(i),ultimate_parent:"Parent "+i,ultimate_parent_country:"Italy"}));
  const pick = month => parentAudit({rows,register:{},checks:{},meetings:{}},month).sample.map(x=>x.parent);
  const first = pick("2026-12");
  expect(first).toHaveLength(50);
  rows.reverse();
  expect(pick("2026-12")).toEqual(first);
  expect(pick("2027-01")).not.toEqual(first);
});
