import { afterEach, describe, expect, it } from "vitest";
import { agoLabel, cardTrigger, movesList, movesOf, setKnownSignals, todaysBlocks } from "./format.js";
import { openingLines } from "./opener.js";

// New FD & PE (29 Dec 2026): every new finance director and new owner on a lead, newest first, each with its record
const today = new Date("2026-12-29T12:00:00Z");
const lead = (n, extra = {}) => ({ company_number: n, company_name: `ACME ${n} LIMITED`, lead_fit: 100, lead_score: 50, turnover_gbp: "40000000",
  accounts_category: "full", sic_codes: "46900", filed_fx_score: 60, ...extra });
const CH = "https://find-and-update.company-information.service.gov.uk/company";

afterEach(() => setKnownSignals({}));

describe("New FD & PE: who has a new finance director or a new owner", () => {
  it("one line a type, the newest, each with its record and how long ago", () => {
    setKnownSignals({ "00000001": [
      { kind: "new_fd", at: "2026-12-20T09:00:00", title: "Finance director appointed: a person, Chief Financial Officer" },
      { kind: "hiring_fd", at: "2026-11-01", title: "Hiring a finance director: Finance Director", url: "https://example.org/advert" },
      { kind: "pe_buyout", at: "2026-12-01", title: "bought by Acme Bidco Limited", url: `${CH}/00000001/persons-with-significant-control` },
      { kind: "pe_debt", at: "2026-12-05", title: "Buyout-style debt", url: `${CH}/00000001/charges/x` },
    ] });
    const got = movesOf(lead("00000001"), { today });
    expect(got.map((m) => [m.type, m.label, m.ago])).toEqual([["fd", "New FD", 9], ["pe", "Buyout-style debt", 24]]);
    expect(got[0].url).toBe(`${CH}/00000001/officers`);   // the register, when the alert has no link of its own
  });

  it("a new FD named in the accounts counts while it's recent; a person who became an owner doesn't", () => {
    setKnownSignals({ "00000002": [{ kind: "new_owner", at: "2026-12-10", title: "New individual with significant control" }] });
    expect(movesOf(lead("00000002", { new_fd_in_accounts: "Sam Whitfield (appointed 3 November 2026)" }), { today }).map((m) => [m.kind, m.day]))
      .toEqual([["accounts_fd", "2026-11-03"]]);
    expect(movesOf(lead("00000002", { new_fd_in_accounts: "Sam Whitfield (appointed 3 March 2026)" }), { today })).toEqual([]);
  });

  it("the window, the kind picked, newest first, and a mark takes it off", () => {
    setKnownSignals({
      "00000003": [{ kind: "news_pe", at: "2026-12-27", title: "Acme bought by a private equity firm", url: "https://example.org/news" }],
      "00000004": [{ kind: "news_fd", at: "2026-12-02", title: "Acme names new CFO", url: "https://example.org/cfo" }],
      "00000005": [{ kind: "overseas_buyer", at: "2026-10-01", title: "bought by Acme GmbH (Germany)", url: `${CH}/00000005/persons-with-significant-control` }],
    });
    const rows = [lead("00000004"), lead("00000003"), lead("00000005")];
    const numbers = (opts, marks = {}) => movesList(rows, marks, { today, ...opts }).map((x) => x.r.company_number);
    expect(numbers({})).toEqual(["00000003", "00000004"]);
    expect(numbers({ days: 120 })).toEqual(["00000003", "00000004", "00000005"]);
    expect(numbers({ type: "fd" })).toEqual(["00000004"]);
    expect(numbers({}, { verdicts: { "00000003": { verdict: "good" } } })).toEqual(["00000004"]);
  });

  it("leads Today's card and has its own block there", () => {
    setKnownSignals({ "00000006": [{ kind: "news_fd", at: new Date(Date.now() - 3 * 864e5).toISOString(), title: "Acme names new CFO", url: "https://example.org/cfo" }] });
    const r = lead("00000006");
    expect(cardTrigger(r)).toMatchObject({ key: "fdpe", label: "New FD 3 days ago", url: "https://example.org/cfo" });
    expect(todaysBlocks([r]).find((b) => b.key === "fdpe").rows.map((x) => x.company_number)).toEqual(["00000006"]);
    expect([0, 1, 12].map(agoLabel)).toEqual(["today", "yesterday", "12 days ago"]);
  });
});

describe("Openers for a new FD and a new owner: good news only", () => {
  const base = { company_number: "00000007", company_name: "ACME STEELS LIMITED", accounts_url: "https://example.org/accounts" };
  const keyed = (signals, r = {}) => openingLines({ ...base, ...r }, { today, signals }).filter((x) => ["fd", "owner"].includes(x.key));
  it("congratulates a new finance director, from the register or the accounts", () => {
    const got = keyed([{ kind: "new_fd", at: "2026-12-20", title: "Finance director appointed", url: `${CH}/00000007/officers` }]);
    expect(got.map((x) => x.line)).toEqual(["Congratulations on joining Acme Steels — an exciting time to be taking on the finance role.",
      "Congratulations on your recent appointment at Acme Steels."]);
    expect(keyed([], { new_fd_in_accounts: "Sam Whitfield (appointed 1 December 2026)" })[0].url).toBe("https://example.org/accounts");
  });
  it("a new investor or owner, never the debt behind it, and nothing for an FD who left", () => {
    expect(keyed([{ kind: "pe_buyout", at: "2026-12-01", title: "bought by Acme Bidco Limited", url: `${CH}/00000007/persons-with-significant-control` }])[0].line)
      .toBe("Congratulations on the new investment — an exciting new chapter for Acme Steels.");
    expect(keyed([{ kind: "pe_debt", at: "2026-12-01", title: "Buyout-style debt", url: `${CH}/00000007/charges` },
      { kind: "fd_left", at: "2026-12-01", title: "Finance director left", url: `${CH}/00000007/officers` },
      { kind: "hiring_fd", at: "2026-12-01", title: "Hiring a finance director", url: "https://example.org/ad" }])).toEqual([]);
  });
});

describe("The new FD by name, with a LinkedIn search (29 Dec 2026)", () => {
  it("the register's name rides the alert to the card, with a people search made for them", async () => {
    const { signalsByCompany } = await import("../../api/accounts.mjs");
    const { linkedinPeople, newFdPerson } = await import("./format.js");
    setKnownSignals(signalsByCompany([{ company_number: "00000008", kind: "new_fd", at: "2026-12-20", title: "New finance director",
      detail: "Sam Whitfield (Chief Financial Officer)", person: "Sam Whitfield", url: `${CH}/00000008/officers` }]));
    const r = lead("00000008", { company_name: "ACME STEELS LIMITED" });
    const [m] = movesOf(r, { today });
    expect(m).toMatchObject({ label: "New FD", detail: "Sam Whitfield (Chief Financial Officer)", person: "Sam Whitfield" });
    expect(newFdPerson(r, { today }).person).toBe("Sam Whitfield");
    expect(decodeURIComponent(linkedinPeople("Sam Whitfield", r)).replace(/\+/g, " ")).toContain("keywords=Sam Whitfield Acme Steels");
    expect(decodeURIComponent(linkedinPeople("", r)).replace(/\+/g, " ")).toContain("keywords=Acme Steels finance director");
  });

  it("the LinkedIn note goes to the new FD, congratulating first, and opens their search", async () => {
    const { linkedinFor } = await import("./AccountsApp.jsx");
    setKnownSignals({ "00000009": [{ kind: "new_fd", at: new Date(Date.now() - 5 * 864e5).toISOString(), title: "New finance director",
      detail: "Sam Whitfield (Finance Director)", person: "Sam Whitfield" }] });
    const m = linkedinFor(lead("00000009", { company_name: "ACME STEELS LIMITED" }));
    expect(m.text).toMatch(/^Hi Sam, congratulations on the new role at Acme Steels\./);
    expect(decodeURIComponent(m.url).replace(/\+/g, " ")).toContain("Sam Whitfield");
  });
});

describe("A new FD the headline doesn't name: the finance person looked up for the company", () => {
  it("names them, says where from, and never uses the fallback director or the secretary", async () => {
    const { setKnownFinancePeople } = await import("./format.js");
    setKnownSignals({ "00000010": [{ kind: "news_fd", at: "2026-12-22", title: "In the news: new finance director", detail: "Acme appoints CFO (2026-12-22)", url: "https://example.org/n" }] });
    setKnownFinancePeople({ "00000010": { people: [{ name: "Jo Example", role: "Company secretary (often finance)", source: "Companies House" },
      { name: "Sam Whitfield", role: "Chief Financial Officer", source: "company website" }] } });
    expect(movesOf(lead("00000010"), { today })[0]).toMatchObject({ person: "Sam Whitfield", named: "Chief Financial Officer, company website" });
    setKnownFinancePeople({ "00000010": { people: [{ name: "Jo Example", role: "Managing Director", source: "Companies House (fallback: the lead director)" }] } });
    expect(movesOf(lead("00000010"), { today })[0].person).toBeUndefined();
    setKnownFinancePeople({});
  });
});

describe("Run from the UK? a score on every New FD & PE lead (29 Dec 2026)", () => {
  it("weighs the owner, the bank, its own hedging, the board and where the new FD lives — each with its reason", async () => {
    const { ukRunScore, UK_RUN } = await import("./control.js");
    const uk = ukRunScore({ main_bank: "BARCLAYS BANK PLC", fx_forwards: "yes", board_line: "3 of 3 directors live in the UK" }, { based: "England" });
    expect(uk.score).toBe(95);   // 50 + 20 + 15 + 10 + 10 + 15, capped
    expect(uk.band).toBe("Likely run from the UK");
    expect(uk.why.map(([t]) => t).join(" | ")).toMatch(/UK-owned.*Barclays.*own currency.*UK board.*based in the UK/);
    const abroad = ukRunScore({ owners: "ACME GMBH (corporate, Germany)", banking_relationships: "DEUTSCHE BANK AG",
      control_clues: "x|group_treasury|Treasury is managed centrally by the group", board_line: "1 of 3 directors live in the UK" }, { based: "Germany" });
    expect(abroad.score).toBeLessThanOrEqual(UK_RUN.unlikely);
    expect(abroad.band).toBe("Likely run from abroad");
    expect(abroad.why[0][0]).toMatch(/Owned from Germany/);
    // no residence on the alert: a finance person named on its records counts instead
    const named = ukRunScore({}, { finance: { name: "Sam Whitfield", role: "Financial Controller", source: "company website" } });
    expect(named.why.at(-1)[0]).toMatch(/Sam Whitfield \(Financial Controller, company website\)/);
  });

  it("rides on each lead in the tab, from the alert's residence, and sorts most likely UK-run first", async () => {
    const { movesList, fdProfile } = await import("./format.js");
    setKnownSignals({
      "00000011": [{ kind: "new_fd", at: "2026-12-26", person: "Sam Whitfield", based: "United Kingdom", detail: "Sam Whitfield (CFO)" }],
      "00000012": [{ kind: "new_fd", at: "2026-12-27", person: "Alex Example", based: "France", detail: "Alex Example (CFO)" }],
    });
    const rows = [lead("00000011", { main_bank: "HSBC UK BANK PLC" }), lead("00000012", { owners: "ACME SAS (corporate, France)" })];
    const newest = movesList(rows, {}, { today });
    expect(newest.map((x) => x.r.company_number)).toEqual(["00000012", "00000011"]);
    const ukFirst = movesList(rows, {}, { today, sort: "uk" });
    expect(ukFirst.map((x) => [x.r.company_number, x.uk.band])).toEqual([["00000011", "Likely run from the UK"], ["00000012", "Likely run from abroad"]]);
    expect(fdProfile({ person: "Sam Whitfield" }, { finance_contact_linkedin: "https://www.linkedin.com/in/sam-w", finance_contact_name: "Sam Whitfield" })).toBe("https://www.linkedin.com/in/sam-w");
    expect(fdProfile({ person: "Sam Whitfield" }, { finance_contact_linkedin: "https://www.linkedin.com/in/jo-e", finance_contact_name: "Jo Example" })).toBe("");
  });
});

describe("Where the new FD is based, from his LinkedIn check (29 Dec 2026)", () => {
  it("his UK / US click beats the register, says so, and a Google search is made for it", async () => {
    const { movesList, fdWhereSearch } = await import("./format.js");
    setKnownSignals({ "00000013": [{ kind: "new_fd", at: "2026-12-26", person: "Sam Whitfield", based: "United Kingdom", detail: "Sam Whitfield (CFO)" }] });
    const rows = [lead("00000013", { company_name: "ACME STEELS LIMITED" })];
    const reg = movesList(rows, {}, { today })[0];
    const mine = movesList(rows, { checks: { "00000013": { fd_based: "US" } } }, { today })[0];
    expect(mine.uk.score).toBe(reg.uk.score - 30);
    expect(mine.uk.why.at(-1)[0]).toBe("The new finance director is based abroad (United States, you checked LinkedIn)");
    expect(decodeURIComponent(fdWhereSearch("Sam Whitfield", rows[0])).replace(/\+/g, " ")).toContain('q="Sam Whitfield" "Acme Steels" linkedin');
  });
});
