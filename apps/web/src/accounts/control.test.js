import { describe, expect, it } from "vitest";
import { financeSeat, foreignOwner, runFromUk } from "./control.js";
import { leadScore } from "./format.js";

describe("Where finance decisions sit (16 Nov 2026)", () => {
  const owned = { company_number: "1", company_name: "ACME LIMITED", owners: "ACME HOLDING GMBH (corporate, Germany); J SMITH (individual, England)" };
  it("reads the foreign owner from the register", () => {
    expect(foreignOwner(owned)).toEqual({ name: "ACME HOLDING GMBH", country: "Germany" });
    expect(foreignOwner({ owners: "ACME GROUP LIMITED (corporate, England)" })).toBeNull();
    expect(foreignOwner({ owner: "Owned by ACME SA (France)" })).toEqual({ name: "ACME SA", country: "France" });
    expect(foreignOwner({ owner: "Owned by ACME GROUP LIMITED (UK, 01234567)" })).toBeNull();
  });
  it("owned abroad alone: ask; with its own UK facility and hedging: decided here", () => {
    expect(financeSeat(owned).lean).toBe("unclear");
    const own = financeSeat({ ...owned, incumbent_bank: "HSBC UK BANK PLC: all-assets debenture", fx_forwards: "to buy €2m",
      board_line: "3 of 4 directors live in the UK" });
    expect(own.lean).toBe("uk");
    expect(own.signs.map((x) => x.text).join(" ")).toMatch(/HSBC.*UK bank/);
  });
  it("a UK hub or money run here tips an owned-abroad company to the UK (29 Nov 2026)", () => {
    const hub = financeSeat({ ...owned, regional_role: "European headquarters | Runs group treasury", regional_role_kind: "treasury hub" });
    expect(hub.signs.map((s) => [s.text, s.points])).toEqual(expect.arrayContaining([["Runs money here: Runs group treasury", 20],
      ["A regional role in the UK: European headquarters", 10]]));
    expect(hub.lean).toBe("uk");
  });
  it("its own currency policy, UK bankers and a UK management board tip an owned-abroad company to the UK (29 Nov 2026)", () => {
    const seat = financeSeat({ ...owned, board_line: "1 of 2 directors live in the UK",
      control_clues: "uk|own_fx_policy|The company achieves a natural hedge of a large proportion of its exposure. ‖ uk|uk_bankers|Bankers HSBC UK Bank plc ‖ uk|uk_management|members of the senior management board" });
    expect(seat.signs.map((s) => s.points)).toEqual(expect.arrayContaining([15, 10, 5]));
    expect(seat.lean).toBe("uk");
  });
  it("group treasury, cash pool or a US bank tip it abroad", () => {
    const run = financeSeat({ ...owned, control_clues: "abroad|group_treasury|Treasury is managed centrally by the parent. ‖ abroad|cash_pool|The company is in the group cash pool.",
      incumbent_bank: "JPMORGAN CHASE BANK N.A.", board_line: "1 of 4 directors live in the UK" });
    expect(run.lean).toBe("abroad");
    expect(run.signs.some((x) => /US bank/.test(x.text))).toBe(true);
    expect(run.questions[0]).toMatch(/group treasury in Germany/);
  });
  it("a UK-owned company is decided here, and the lead score follows the lean", () => {
    expect(financeSeat({ company_name: "ACME LIMITED", owners: "J SMITH (individual, England)" }).lean).toBe("uk-owned");
    const today = new Date("2026-11-16T12:00:00Z");
    const away = leadScore({ ...owned, control_clues: "abroad|fx_by_group|FX is managed by the group." }, { today });
    expect(away.parts.find(([w]) => w.startsWith("Likely run from abroad"))[1]).toBe(-20);
    const here = leadScore({ ...owned, incumbent_bank: "BARCLAYS BANK PLC", fx_today: "Uses forward contracts" }, { today });
    expect(here.parts.find(([w]) => w.startsWith("Owned abroad, but decides in the UK"))[1]).toBe(5);
  });
});

import { keyPoints } from "./format.js";
describe("Key points on a card (16 Nov 2026: summarise)", () => {
  it("gives at most four short lines: why now, FX, who decides, pitch", () => {
    const r = { company_number: "1", company_name: "ACME LIMITED", fx_gain_loss_gbp: "-320000", main_currency: "USD",
      currency_source: "forward contracts in the accounts", overseas_turnover_share: "40%", owners: "J SMITH (individual, England)",
      lead_flags: { newFd: true, fdWhy: "New finance director appointed 3 March 2026" } };
    const k = keyPoints(r, "Corporate deposits · FX spot and forwards");
    expect(k.map(([l]) => l)).toEqual(["Why now", "FX", "Owner", "Pitch"]);
    expect(k[0][1]).toBe("New finance director appointed 3 March 2026");
    expect(k[1][1]).toBe("FX loss £320k · USD · no hedging named · 40% of sales abroad");
    expect(k[2][1]).toBe("UK-owned");
    expect(k[2][2]).toMatch(/google\.com\/search\?q=who%20owns%20ACME%20LIMITED/);
    expect(keyPoints({ company_number: "2" }).map(([l]) => l)).toEqual(["Why now", "FX", "Owner"]);
  });
});

import { ownershipOf } from "./control.js";
describe("Who owns it, up the chain (16 Nov 2026)", () => {
  it("the accounts' ultimate parent first, then the register's chain, then the owners list", () => {
    const fromAccounts = ownershipOf({ company_name: "ACME LIMITED", ultimate_parent: "Acme Holding GmbH", ultimate_parent_country: "Germany" },
      { top: "1", top_name: "ACME UK HOLDINGS LIMITED", hops: 1, abroad: "" });
    expect([fromAccounts.status, fromAccounts.country]).toEqual(["foreign", "Germany"]);
    expect(fromAccounts.chain).toEqual(["ACME LIMITED", "ACME UK HOLDINGS LIMITED (UK)", "Acme Holding GmbH (Germany)"]);
    const viaRegister = ownershipOf({ company_name: "WIDGETS LIMITED" }, { top: "2", top_name: "WIDGET GROUP LIMITED", hops: 2, abroad: "WIDGET INC (United States)" });
    expect([viaRegister.status, viaRegister.owner, viaRegister.country]).toEqual(["foreign", "WIDGET INC", "United States"]);
    const home = ownershipOf({ company_name: "BRICKS LIMITED", owners: "J SMITH (individual, England)" }, { top: "3", top_name: "BRICK HOLDINGS LIMITED", hops: 1, abroad: "" });
    expect([home.status, home.owner]).toEqual(["uk", "BRICK HOLDINGS LIMITED"]);
    // nothing on the register above it: not known (was read as UK-owned)
    expect(ownershipOf({ company_name: "MANGO LIMITED" }, { top: "4", hops: 0, abroad: "" }).status).toBe("unknown");
    expect(ownershipOf({ company_name: "SEA LIMITED" }, { top: "5", hops: 0, abroad: "SEA HOLDINGS LIMITED" }).status).toBe("unknown");
    expect(ownershipOf({ company_name: "P LIMITED", owners: "A PERSON (individual, Spain)" }).status).toBe("foreign");
    expect(home.searches.map(([l]) => l)).toEqual(["Who owns BRICKS LIMITED?", "Where is BRICK HOLDINGS LIMITED based?", "BRICKS LIMITED parent company"]);
    expect(ownershipOf({ company_name: "X LIMITED" }).status).toBe("unknown");
    expect(ownershipOf({ company_name: "Y LIMITED", owners: "J SMITH (individual, England)" }).status).toBe("uk");
  });
  it("shows a parent its accounts name without a country, as not known", () => {
    const o = ownershipOf({ company_name: "ACME LIMITED", ultimate_parent: "Acme Holdings Limited", ultimate_parent_country: "" },
      { top: "1", top_name: "ACME UK HOLDINGS LIMITED", hops: 1, abroad: "" });
    expect([o.status, o.owner]).toEqual(["unknown", "Acme Holdings Limited"]);
    expect(o.chain).toEqual(["ACME LIMITED", "ACME UK HOLDINGS LIMITED (UK)", "Acme Holdings Limited"]);
    // a source that says where (the register's foreign owner) still decides the status
    const abroad = ownershipOf({ company_name: "ACME LIMITED", ultimate_parent: "Acme Holdings Limited" },
      { top: "1", top_name: "ACME UK HOLDINGS LIMITED", hops: 1, abroad: "ACME INC (United States)" });
    expect([abroad.status, abroad.country]).toEqual(["foreign", "United States"]);
  });
  it("names the owner the web search found over the holding company", () => {
    const o = ownershipOf({ company_name: "TXO SYSTEMS LTD" }, { top: "1", top_name: "Txo Delta Topco Ltd", hops: 2, abroad: "" }, null,
      { owner: "TowerBrook Capital Partners", kind: "pe", country: "United States", quote: "acquired by TowerBrook", url: "https://x" });
    expect([o.status, o.owner, o.kind]).toEqual(["foreign", "TowerBrook Capital Partners", "pe"]);
    expect(o.chain.join(" → ")).toBe("TXO SYSTEMS LTD → Txo Delta Topco Ltd (UK) → TowerBrook Capital Partners (United States)");
    const p = ownershipOf({ company_name: "SENZA GROUP LIMITED" }, { top: "2", top_name: "NLC GROUP OF COMPANIES LIMITED", hops: 1, abroad: "" }, null,
      { owner: "NLC Group", kind: "company", country: "" });
    expect([p.status, p.owner]).toEqual(["unknown", "NLC Group"]);
  });
  it("keeps the register's foreign parent when the search names another country", () => {
    const o = ownershipOf({ company_name: "MOTOROLA SOLUTIONS UK LIMITED" }, { top: "1", top_name: "MOTOROLA SOLUTIONS UK HOLDING ONE LIMITED", hops: 1, abroad: "Motorola Solutions, Inc (Delaware)" }, null,
      { owner: "Motorola Solutions Israel Limited", kind: "company", country: "Israel" });
    expect([o.status, o.owner, o.country]).toEqual(["foreign", "Motorola Solutions, Inc", "Delaware"]);
  });
});

describe("runFromUk — this week's niche: owned abroad, run from the UK (Zac, 29 Nov 2026)", () => {
  const base = { company_name: "ACME MACHINERY EUROPE LIMITED", ultimate_parent: "Acme Holdings Inc", ultimate_parent_country: "United States",
    main_bank: "HSBC UK Bank plc", board_line: "2 of 3 directors live in the UK" };
  it("strict: a parent abroad, its own UK bank and a mostly UK board", () => {
    const x = runFromUk(base);
    expect([x.strict, x.partly, x.bank, x.board, x.owner.country]).toEqual([true, false, "HSBC", "2 of 3 directors live in the UK", "United States"]);
    expect(runFromUk({ ...base, main_bank: "", incumbent_bank: "Barclays Bank UK PLC" }).bank).toBe("Barclays");
    expect(runFromUk({ ...base, main_bank: "", control_clues: "uk|uk_bankers|Bankers Lloyds Bank plc" }).bank).toBe("UK bankers named in its accounts");
    expect(runFromUk({ ...base, board_line: "1 of 2 directors live in the UK" }).strict).toBe(true);   // half counts
    // the finder's own bank names (sourcer/banks.py), every UK one
    for (const b of ["HSBC", "Barclays", "Lloyds", "NatWest", "Santander", "Virgin Money", "Metro Bank", "TSB", "Close Brothers",
      "Shawbrook", "Allica", "Arbuthnot", "OakNorth", "Hampshire Trust", "Unity Trust", "Aldermore", "Cynergy", "Starling", "Triodos"]) {
      expect([b, runFromUk({ ...base, main_bank: b }).strict]).toEqual([b, true]);
    }
    for (const b of ["Deutsche Bank", "JPMorgan", "MUFG", "BNP Paribas", "Investec"]) expect([b, runFromUk({ ...base, main_bank: b }).strict]).toEqual([b, false]);
  });
  it("not strict when one of the signs is missing — those are the 'partly' block", () => {
    const noBank = runFromUk({ ...base, main_bank: "" });
    expect([noBank.strict, noBank.partly]).toEqual([false, true]);
    const boardAbroad = runFromUk({ ...base, board_line: "1 of 3 directors live in the UK" });
    expect([boardAbroad.strict, boardAbroad.partly, boardAbroad.board]).toEqual([false, true, ""]);
    expect(runFromUk({ ...base, board_line: "" }).strict).toBe(false);   // residence unknown is not a UK board
  });
  it("the group's own bank, Investec itself, or a group treasury in its accounts never count", () => {
    expect(runFromUk({ ...base, main_bank: "Investec Bank plc" }).strict).toBe(false);            // already banks with us
    expect(runFromUk({ ...base, own_bank_client: "yes" }).strict).toBe(false);
    expect(runFromUk({ ...base, incumbent_bank: "JPMorgan Chase Bank" }).bank).toBe("");           // a US group bank holds a charge
    const group = runFromUk({ ...base, control_clues: "abroad|group_treasury|Treasury is managed centrally by the parent." });
    expect([group.strict, group.partly, group.groupRun]).toEqual([false, false, true]);
  });
  it("a UK-owned company is in neither block", () => {
    const uk = runFromUk({ ...base, ultimate_parent: "Acme Group Ltd", ultimate_parent_country: "England" });
    expect([uk.strict, uk.partly, uk.owner]).toEqual([false, false, null]);
  });
});

import { ukArmFit } from "./control.js";
import { todaysBlocks, cardTrigger, askFor, googleFd, likeGoodLeads } from "./format.js";
// A foreign group's UK sales arm (made-up names): buys from its Italian parent in euros, carries the FX itself, no FD
const ARM = {
  company_number: "09000001", company_name: "ACME MACCHINE UK LIMITED", owners: "Acme Macchine S.p.A. (corporate, Italy)",
  trade_countries: "from IT 31%, DE 12%; to FR 12%", import_currencies: "EUR 67%, USD 22%", sic_codes: "46140",
  fx_gain_loss_gbp: "-346000", fx_today: "Uses forward contracts", turnover_gbp: "46000000", board_line: "1 of 2 directors live in the UK", filed_fx_score: "45",
};
describe("UK arms nobody calls (12 Dec 2026)", () => {
  it("scores a foreign group's UK arm that carries its own FX, each point with its reason", () => {
    const a = ukArmFit(ARM);
    expect(a.fit).toBe(true);
    expect(a.why.map(([w]) => w)).toEqual(expect.arrayContaining(["Buys from Italy (31% of its imports)", "Pays mostly in EUR (67% of imports)",
      "FX loss in its own accounts (£346k)", "“UK” in its name — the arm other banks pass by"]));
    expect(a.score).toBe(25 + 15 + 10 + 20 + 5 + 10 + 10 + 5 + 5);
  });
  it("isn't one when the group runs its money, a group bank holds its charges, it's huge or UK-owned", () => {
    expect(ukArmFit({ ...ARM, control_clues: "abroad|cash_pool|Cash pooling with the group" }).fit).toBe(false);
    expect(ukArmFit({ ...ARM, incumbent_bank: "DEUTSCHE BANK AG" }).fit).toBe(false);
    expect(ukArmFit({ ...ARM, turnover_gbp: "400000000" }).fit).toBe(false);
    expect(ukArmFit({ ...ARM, owners: "J Smith (individual, England)" }).fit).toBe(false);
    expect(ukArmFit({ ...ARM, pe_backed: "yes" }).fit).toBe(false);
  });
  it("asks for the finance controller, searches for one, and leads Today's list in its own block", () => {
    expect(askFor(ARM)).toBe("Ask for the Financial Controller");
    expect(googleFd(ARM)).toContain("financial+controller");
    expect(cardTrigger(ARM)).toMatchObject({ key: "ukarm", label: "UK arm nobody calls", focus: true });
    const other = { ...ARM, company_number: "09000002", company_name: "BETA FOODS LIMITED", owners: "B Jones (individual, England)" };
    const scored = [ARM, other].map((r) => ({ ...r, lead_fit: 90, lead_score: 50 }));
    const blocks = todaysBlocks([scored[1]], {}, 20, { abroadRows: scored });
    expect(blocks.find((b) => b.key === "ukarm").rows.map((r) => r.company_number)).toEqual(["09000001"]);
  });
  it("keeps an arm the customs records show buying from its parent, even with no FX read from its accounts", () => {
    const unread = { ...ARM, filed_fx_score: "", fx_gain_loss_gbp: "", fx_today: "", lead_fit: 60, lead_score: 40 };
    expect(ukArmFit(unread).fit).toBe(true);
    expect(todaysBlocks([], {}, 20, { abroadRows: [unread] }).find((b) => b.key === "ukarm").rows).toHaveLength(1);
    const noCustoms = { ...unread, trade_countries: "", import_currencies: "" };
    expect(todaysBlocks([], {}, 20, { abroadRows: [noCustoms] }).find((b) => b.key === "ukarm")).toBeUndefined();
  });
  it("drops the “UK”-name penalty for one, and ranks it higher", () => {
    const parts = (r) => leadScore(r).parts.map(([w]) => w);
    expect(parts(ARM).some((w) => /^UK arm nobody calls/.test(w))).toBe(true);
    expect(parts(ARM).some((w) => /^Name ends in UK/.test(w))).toBe(false);
  });
});

describe("meetings teach the lookalikes first (12 Dec 2026)", () => {
  it("a lead like a company he booked a meeting with says so", () => {
    const met = { ...ARM };
    const like = { ...ARM, company_number: "09000003", company_name: "ACME TECNICA UK LIMITED" };
    const out = likeGoodLeads([met, like], {}, {}, {}, { "09000001": "2026-12-10" });
    expect(out["09000003"]).toMatchObject({ like: "09000001", meeting: true });
    expect(likeGoodLeads([met, like], {}, {}, {})["09000003"]).toBeUndefined();   // no meeting, no good lead: nothing to learn from
  });
});

import { setKnownArmClues } from "./control.js";
describe("the UK arms' whole-accounts read (12 Dec 2026)", () => {
  it("leaves out an arm whose accounts say the group runs its money, and says why", () => {
    expect(ukArmFit(ARM).fit).toBe(true);
    setKnownArmClues({ "09000001": "abroad|cash_pool|The company participates in the group cash pooling arrangement." });
    try {
      expect(ukArmFit(ARM).fit).toBe(false);
      expect(financeSeat(ARM).signs.map((s) => s.text).join(" ")).toContain("Part of a group cash pool");
    } finally { setKnownArmClues({}); }
    setKnownArmClues({ "09000001": "uk|own_fx_policy|Acme Macchine UK mitigates currency risk with forward contracts." });
    try {
      expect(ukArmFit({ ...ARM, fx_today: "" }).why.map(([w]) => w)).toContain("Hedges its own currency");
    } finally { setKnownArmClues({}); }
  });
});

import { parentCheck, setKnownParentRegister } from "./control.js";
describe("the parent check (13 Dec 2026)", () => {
  it("a family's small group counts for an arm; a widely held, big or listed one against, each with its source", () => {
    const base = ukArmFit(ARM).score;
    setKnownParentRegister({ "09000001": { top_owner: "individuals", group_size: 12, group_countries: 5, lei: 1 } });
    try {
      const pc = parentCheck(ARM);
      expect(pc.kind).toBe("family");
      expect(pc.label).toBe("Family / person-owned group, 12 companies in 5 countries");
      expect(pc.points).toBe(10 + 5 + 5);
      expect(ukArmFit(ARM).score).toBe(base + 20);
    } finally { setKnownParentRegister({}); }
    setKnownParentRegister({ "09000001": { top_owner: "no controlling owner", group_size: 640, group_countries: 70 } });
    try {
      expect(parentCheck(ARM)).toMatchObject({ kind: "widely held", points: -20 });
    } finally { setKnownParentRegister({}); }
    setKnownArmClues({ "09000001": "abroad|listed_parent|The ultimate parent's shares are listed on the Euronext Brussels stock exchange." });
    try {
      expect(parentCheck(ARM).signs.map(([t]) => t)).toContain("Its accounts say the group's shares are listed on a stock exchange");
    } finally { setKnownArmClues({}); }
    expect(parentCheck(ARM)).toMatchObject({ kind: "", points: 0, signs: [] });   // nothing known: nothing claimed
  });
});

import { todaysPlan } from "./format.js";
describe("Today's 60 (13 Dec 2026)", () => {
  // made-up leads: FX losses (one source) and UK arms (another), with his past marks giving each a hit rate
  const loss = (i) => ({ company_number: `L${String(i).padStart(7, "0")}`, company_name: `LOSS CO ${i} LIMITED`, lead_fit: 80, lead_score: 60 - i / 100,
    filed_fx_score: "45", fx_gain_loss_gbp: "-200000", lead_flags: { recentLoss: true }, owners: "J Smith (individual, England)" });
  const arm = (i) => ({ ...ARM, company_number: `A${String(i).padStart(7, "0")}`, company_name: `ARM ${i} UK LIMITED`, lead_fit: 80, lead_score: 50 - i / 100 });
  it("shares the places by each source's hit rate, keeps a floor, and makes one list", () => {
    const rows = [...Array.from({ length: 80 }, (_, i) => loss(i)), ...Array.from({ length: 80 }, (_, i) => arm(i))];
    // past marks: 30 judged FX losses, 3 good (10%); 30 judged arms, 9 good (30%)
    const verdicts = {}, checks = {};
    for (let i = 50; i < 80; i++) {
      if (i < 53) verdicts[`L${String(i).padStart(7, "0")}`] = { verdict: "good", at: "2026-12-01" };
      else checks[`L${String(i).padStart(7, "0")}`] = { review: "open", review_at: "2026-12-01" };
      if (i < 59) verdicts[`A${String(i).padStart(7, "0")}`] = { verdict: "good", at: "2026-12-01" };
      else checks[`A${String(i).padStart(7, "0")}`] = { review: "open", review_at: "2026-12-01" };
    }
    const plan = todaysPlan(rows, { checks, verdicts }, { abroadRows: rows });
    expect(plan.picks).toHaveLength(60);
    const places = Object.fromEntries(plan.sources.map((x) => [x.key, x.places]));
    expect(places.ukarm).toBeGreaterThan(places.loss);   // the better source gets more
    expect(places.loss).toBeGreaterThanOrEqual(2);         // the weaker keeps its floor
    expect(plan.picks[0].source).toBe("ukarm");            // best source's best lead first
    expect(new Set(plan.picks.map((x) => x.r.company_number)).size).toBe(60);   // each company once
    expect(plan.picks.some((x) => verdicts[x.r.company_number] || checks[x.r.company_number])).toBe(false);   // marked ones never come back
  });
});

import { sourceHealth, openHint } from "./format.js";
describe("the self-check (13 Dec 2026)", () => {
  it("calls a source dry, untested, slipping or rising from his marks", () => {
    const loss = (i, at) => ({ company_number: `L${String(i).padStart(7, "0")}`, company_name: `LOSS ${i} LIMITED`, lead_flags: { recentLoss: true }, _at: at });
    const rows = Array.from({ length: 60 }, (_, i) => loss(i));
    const verdicts = {}, checks = {};
    // 40 judged long ago, 10 good (25%); 20 judged lately, 1 good (5%): slipping
    for (let i = 0; i < 40; i++) (i < 10 ? (verdicts[rows[i].company_number] = { verdict: "good", at: "2026-10-01" }) : (checks[rows[i].company_number] = { review: "open", review_at: "2026-10-01" }));
    for (let i = 40; i < 60; i++) (i < 41 ? (verdicts[rows[i].company_number] = { verdict: "good", at: "2026-12-10" }) : (checks[rows[i].company_number] = { review: "open", review_at: "2026-12-10" }));
    const h = sourceHealth(rows, { checks, verdicts }, { sources: [{ key: "loss", available: 12 }] }, new Date("2026-12-13"));
    expect(h.find((x) => x.key === "loss").status).toBe("slipping");
    expect(h.find((x) => x.key === "fd").status).toBe("dry");
  });
  it("keeps the 'probably open' hint off until it beats his base rate clearly, and needs 200 marks to try", () => {
    expect(openHint([], {}).on).toBe(false);
    // 300 judged, open or not at random to the signs: no lift, so off
    const rows = Array.from({ length: 300 }, (_, i) => ({ company_number: `X${String(i).padStart(7, "0")}`, company_name: `CO ${i}`, turnover_gbp: String(20e6 + i) }));
    const checks = {}, verdicts = {};
    rows.forEach((r, i) => (i % 2 ? (checks[r.company_number] = { review: "open", review_at: `2026-11-${String(1 + (i % 28)).padStart(2, "0")}` })
      : (verdicts[r.company_number] = { verdict: "good", at: `2026-11-${String(1 + (i % 28)).padStart(2, "0")}` })));
    const o = openHint(rows, { checks, verdicts });
    expect(o.judged).toBe(300);
    expect(o.on).toBe(false);
  });
});

import { risingNiches } from "./format.js";
describe("rising niches (13 Dec 2026)", () => {
  const co = (k, i, niche) => ({ company_number: `${k}${String(i).padStart(7, "0")}`, company_name: `${k} ${i} LIMITED`, fx_niche: niche, lead_fit: 80, lead_score: 50,
    filed_fx_score: "45", owners: "J Smith (individual, England)" });
  it("promotes a niche his marks keep calling good, and retires one that slumps lately", () => {
    const hot = Array.from({ length: 30 }, (_, i) => co("H", i, "Made-up sensor makers"));
    const dull = Array.from({ length: 80 }, (_, i) => co("D", i, "Made-up generic wholesalers"));
    const slump = Array.from({ length: 30 }, (_, i) => co("S", i, "Made-up valve makers"));
    const verdicts = {}, checks = {};
    const mark = (r, good, at) => (good ? (verdicts[r.company_number] = { verdict: "good", at }) : (checks[r.company_number] = { review: "open", review_at: at }));
    hot.slice(0, 10).forEach((r, i) => mark(r, i < 5, "2026-12-01"));            // 5 of 10 good
    dull.slice(0, 60).forEach((r, i) => mark(r, i < 6, "2026-12-01"));           // 6 of 60 good: the usual rate is low
    slump.slice(0, 10).forEach((r, i) => mark(r, i < 8, "2026-10-01"));          // 8 of 10 good long ago …
    slump.slice(10, 18).forEach((r) => mark(r, false, "2026-12-10"));            // … none of 8 lately
    const rows = [...hot, ...dull, ...slump];
    const gated = rows.filter((r) => !verdicts[r.company_number] && !checks[r.company_number]);
    const { promoted, retired } = risingNiches(rows, { checks, verdicts }, gated, { today: new Date("2026-12-13") });
    expect(promoted.map((x) => x.niche)).toEqual(["Made-up sensor makers"]);
    expect(retired.map((x) => x.niche)).toEqual(["Made-up valve makers"]);
  });
});

import { setKnownWins, sisterOfWin, likeGoodLeads as likeGood2, cardTrigger as trig2 } from "./format.js";
describe("his wins teach the scanner (13 Dec 2026)", () => {
  it("an opportunity's lookalikes say so and outrank a meeting's", () => {
    const won = { ...ARM };
    const like = { ...ARM, company_number: "09000003", company_name: "ACME TECNICA UK LIMITED" };
    expect(likeGood2([won, like], {}, {}, {}, { "09000001": "opportunity" })["09000003"]).toMatchObject({ like: "09000001", opportunity: true, meeting: true });
    expect(likeGood2([won, like], {}, {}, {}, { "09000001": "booked" })["09000003"].opportunity).toBeUndefined();
  });
  it("a sister company of a win — same foreign owner — is flagged 'same group as a win'", () => {
    const won = { ...ARM };
    const sister = { ...ARM, company_number: "09000009", company_name: "ACME MACCHINE IRELAND LIMITED" };
    const other = { ...ARM, company_number: "09000010", company_name: "OTHER UK LIMITED", owners: "Other GmbH (corporate, Germany)" };
    setKnownWins({ "09000001": "opportunity" }, [won, sister, other]);
    try {
      expect(sisterOfWin(sister)).toMatchObject({ stage: "opportunity" });
      expect(sisterOfWin(won)).toBeNull();      // the win itself isn't its own sister
      expect(sisterOfWin(other)).toBeNull();
      expect(trig2(sister)).toMatchObject({ key: "won", label: "Same group as a win" });
    } finally { setKnownWins({}, []); }
  });
});

import { searchBlocked as blocked2, searchAllowance as allowance2 } from "./format.js";
describe("stale warnings stay off the page (13 Dec 2026)", () => {
  it("drops a contact-search warning from a month before this one", () => {
    const job = { search_month: "2026-11", search_waiting: 1663, search_problems: [{ name: "tavily", why: "monthly allowance of 1,000 used" }],
      search: [{ name: "tavily", used: 1000, cap: 1000 }] };
    expect(blocked2(job, new Date("2026-12-13"))).toBe("");
    expect(allowance2({ jobs: { finder: job } }, new Date("2026-12-13"))).toBe("");
    expect(blocked2(job, new Date("2026-11-20"))).toMatch(/^contact searches blocked/);   // in its own month it still shows
  });
});

import { todayAlarms, statusLines as lines2 } from "./format.js";
describe("Today's alarm (13 Dec 2026)", () => {
  const now = new Date("2026-12-13T15:30:00Z");
  it("names a rejected stream key as the fault it is, and raises it on Today", () => {
    const status = { jobs: { alerts: { at: "2026-12-13T15:20:00Z", state: "partial", note: "stream key rejected", last_ok: "2026-11-01T00:00:00Z", run: "https://example.test/run" },
      finder: { at: "2026-12-13T08:48:00Z", state: "ok", last_ok: "2026-12-13T08:48:00Z" } } };
    expect(lines2(status, now).find((l) => l.job === "alerts").text).toMatch(/stream key rejected/);
    const alarms = todayAlarms(status, now);
    expect(alarms.map((a) => a.label)).toEqual(["Alerts"]);
  });
  it("stays quiet when every run is fine", () => {
    const fine = { jobs: Object.fromEntries(["finder", "filings", "market", "audit", "alerts"].map((j) => [j, { at: now.toISOString(), state: "ok", last_ok: now.toISOString() }])) };
    expect(todayAlarms(fine, now)).toEqual([]);
  });
});

describe("The owned-abroad second check (30 Dec 2026)", async () => {
  const { abroadCheck, setKnownArmRead, setKnownArmClues } = await import("./control.js");
  const { reasonsNotToProgress } = await import("./format.js");
  const arm = { company_number: "77", company_name: "ACME EUROPE LIMITED", owners: "ACME HOLDING GMBH (corporate, Germany)", board_line: "0 of 3 directors live in the UK" };
  it("marks down only when all three are read and none is UK", () => {
    setKnownArmRead([]); setKnownArmClues({});
    expect(abroadCheck(arm)).toMatchObject({ state: "unknown", missing: ["the whole of its latest accounts (bank, who decides finance)"] });
    setKnownArmRead(["77"]);
    const down = abroadCheck(arm);
    expect(down.state).toBe("abroad");
    expect(down.why.join(" ")).toMatch(/no director lives in the UK \(0 of 3/);
    expect(reasonsNotToProgress(arm).find((x) => x.kind === "runabroad")?.serious).toBe(true);
  });
  it("keeps it on any one of his three: a UK director, finance decided here, a UK bank", () => {
    setKnownArmRead(["77"]); setKnownArmClues({});
    expect(abroadCheck({ ...arm, board_line: "1 of 3 directors live in the UK" }).state).toBe("uk");
    expect(abroadCheck({ ...arm, main_bank: "HSBC UK BANK PLC" }).state).toBe("uk");
    expect(abroadCheck({ ...arm, fx_forwards: "Forward contracts" }).state).toBe("uk");
    setKnownArmClues({ 77: "uk|uk_bankers|Bankers: Barclays Bank plc" });
    expect(abroadCheck(arm).state).toBe("uk");
  });
  it("marks down a group-run one at once, and leaves UK-owned and unread boards alone", () => {
    setKnownArmRead([]); setKnownArmClues({ 77: "abroad|cash_pool|The company participates in the group cash pool" });
    expect(abroadCheck({ ...arm, board_line: "2 of 3 directors live in the UK" }).state).toBe("abroad");
    setKnownArmClues({}); setKnownArmRead(["77"]);
    expect(abroadCheck({ ...arm, board_line: "" })).toMatchObject({ state: "unknown", missing: ["where its directors live"] });
    expect(abroadCheck({ company_number: "78", owners: "ACME GROUP LIMITED (corporate, England)" }).state).toBe("");
    setKnownArmRead([]);
  });
});

describe("The second check, sharpened: staff, a UK bank, an FD living in the UK (30 Dec 2026)", async () => {
  const { abroadCheck, setKnownArmRead, setKnownArmClues, STAFF_FEW } = await import("./control.js");
  const arm = { company_number: "88", company_name: "ACME EUROPE LIMITED", owners: "ACME HOLDING GMBH (corporate, Germany)", board_line: "1 of 3 directors live in the UK" };
  it("marks down barely any staff, no UK bank, no UK finance person — even with a UK director", () => {
    setKnownArmRead(["88"]); setKnownArmClues({});
    const c = abroadCheck({ ...arm, employees: "6" });
    expect(c.state).toBe("abroad");
    expect(c.why.join(" ")).toMatch(/barely any people in the UK \(6 staff/);
    expect(STAFF_FEW).toBe(10);
  });
  it("keeps a real UK operation, a UK-based finance person or a UK bank", () => {
    setKnownArmRead(["88"]); setKnownArmClues({});
    expect(abroadCheck({ ...arm, employees: "40" }).state).toBe("uk");
    expect(abroadCheck({ ...arm, employees: "6", finance_contact_role: "Finance Director", finance_contact_based: "England" }).state).toBe("uk");
    expect(abroadCheck({ ...arm, employees: "6", finance_contact_role: "Finance Director", finance_contact_based: "Germany" }).state).toBe("abroad");
    expect(abroadCheck({ ...arm, employees: "6", main_bank: "BARCLAYS BANK PLC" }).state).toBe("uk");
    expect(abroadCheck(arm).state).toBe("uk");   // staff unknown: the UK director still keeps it
    setKnownArmRead([]);
  });
});
