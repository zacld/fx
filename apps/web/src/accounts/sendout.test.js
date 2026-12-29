import { describe, expect, it } from "vitest";
import { CEDAR_COLUMNS, DEFAULT_MESSAGE, SENDOUT, sendTo, addWeeks, addressFlags, contactFor, contactFromNote, handWeek, matchSent, sendoutBatch, sendoutCheck, sentOut, cedarRow, companyLabel, fillMessage, inBatches, sendoutLive, sendoutPick, sendoutWeek, splitAddress, teamName } from "./sendout.js";
import { setKnownGroups } from "./format.js";

describe("The send-out week: from Wednesday 18:00 UK time", () => {
  it("is the latest Wednesday whose 18:00 has passed, in UK time", () => {
    expect(sendoutWeek(new Date("2026-11-25T17:59:00Z"))).toBe("2026-11-18");   // Wednesday 17:59 GMT: still last week's
    expect(sendoutWeek(new Date("2026-11-25T18:00:00Z"))).toBe("2026-11-25");   // Wednesday 18:00 GMT: this week's
    expect(sendoutWeek(new Date("2026-11-27T10:00:00Z"))).toBe("2026-11-25");   // Friday
    expect(sendoutWeek(new Date("2026-12-01T09:00:00Z"))).toBe("2026-11-25");   // the next Tuesday
    expect(sendoutWeek(new Date("2026-12-02T18:30:00Z"))).toBe("2026-12-02");
  });
  it("counts 18:00 in British Summer Time (17:00 UTC) as the start", () => {
    expect(sendoutWeek(new Date("2026-07-01T16:59:00Z"))).toBe("2026-06-24");
    expect(sendoutWeek(new Date("2026-07-01T17:00:00Z"))).toBe("2026-07-01");
  });
  it("picks batches from the first week on, and before it only shows what it would pick", () => {
    expect(SENDOUT.firstWeek).toBe("2026-12-02");
    expect(sendoutLive(sendoutWeek(new Date("2026-11-27T19:00:00Z")))).toBe(false);   // a Friday before the first Wednesday
    expect(sendoutLive(sendoutWeek(new Date("2026-12-02T17:59:00Z")))).toBe(false);   // the first Wednesday, before 6pm
    expect(sendoutLive(sendoutWeek(new Date("2026-12-02T18:00:00Z")))).toBe(true);
    expect(sendoutLive("2027-01-06")).toBe(true);
    expect(sendoutLive("")).toBe(false);
  });
});

describe("Registered offices in the Cedar sheet's columns", () => {
  it("drops the county, keeps the town and joins a short unit number to its street", () => {
    expect(splitAddress({ registered_address: "Unit 3, Harbour Trade Park, Mill Lane Industrial Estate, Chepstow, Monmouthshire", postcode: "NP16 9ZZ" }))
      .toEqual({ care_of: "", line1: "Unit 3, Harbour Trade Park", line2: "Mill Lane Industrial Estate", city: "Chepstow", postcode: "NP16 9ZZ" });
    expect(splitAddress({ registered_address: "12 Mill Street, Canal Wharf, Bradford, West Yorkshire", postcode: "BD1 9ZZ" }))
      .toEqual({ care_of: "", line1: "12 Mill Street", line2: "Canal Wharf", city: "Bradford", postcode: "BD1 9ZZ" });
    expect(splitAddress({ registered_address: "Ash House, Station Road, Honley, Huddersfield, West Yorkshire", postcode: "HD9 9ZZ" }))
      .toMatchObject({ line1: "Ash House", line2: "Station Road, Honley", city: "Huddersfield" });
  });
  it("handles a one-street address, a repeated premises, the postcode or country inside the line, and care of", () => {
    expect(splitAddress({ registered_address: "Unit 9 Riverside Industrial Estate, Preston", postcode: "PR1 9ZZ" }))
      .toMatchObject({ line1: "Unit 9 Riverside Industrial Estate", line2: "", city: "Preston" });
    expect(splitAddress({ registered_address: "Brook House, Brook House, Willow Industrial Estate, Carlisle, England, CA1 9ZZ", postcode: "CA1 9ZZ" }))
      .toMatchObject({ line1: "Brook House", line2: "Willow Industrial Estate", city: "Carlisle" });
    expect(splitAddress({ registered_address: "C/O Example Accountants LLP, 2 High Street, Lincoln", postcode: "LN1 9ZZ" }))
      .toMatchObject({ care_of: "C/O Example Accountants LLP", line1: "2 High Street", city: "Lincoln" });
    expect(splitAddress({})).toEqual({ care_of: "", line1: "", line2: "", city: "", postcode: "" });
  });
  it("flags an address that may not reach the team", () => {
    const kinds = (r, shared) => addressFlags(r, { shared }).map((f) => f.kind);
    expect(kinds({ registered_address: "2 High Street, Lincoln", postcode: "LN1 9ZZ" }, 124)).toEqual(["shared"]);
    expect(addressFlags({ registered_address: "2 High Street, Lincoln" }, { shared: 124 })[0].text).toMatch(/^124 companies are registered at this postcode/);
    expect(kinds({ registered_address: "2 High Street, Lincoln" }, SENDOUT.sharedMin - 1)).toEqual([]);
    expect(kinds({ registered_address: "C/O Example Accountants LLP, 2 High Street, Lincoln" }, 0)).toEqual(["care_of"]);
    expect(kinds({ registered_address: "PO Box 123, Leeds" }, 0)).toEqual(["po_box"]);
    expect(kinds({}, 0)).toEqual(["none"]);
  });
});

describe("Names on the card", () => {
  it("cases a name filed in capitals and keeps one filed in mixed case", () => {
    expect(companyLabel("ACME TEXTILES LIMITED")).toBe("Acme Textiles Limited");
    expect(companyLabel("NORTHERN BRANDS (LICENSING) LIMITED")).toBe("Northern Brands (Licensing) Limited");
    expect(companyLabel("HILLSIDE PRODUCE PLC")).toBe("Hillside Produce PLC");
    expect(companyLabel("JW SMITH AND SONS LTD")).toBe("JW Smith and Sons Ltd");
    expect(companyLabel("Bright Games Ltd")).toBe("Bright Games Ltd");
  });
  it("names the team as people say it, deal vehicles dropped", () => {
    expect(teamName("ACME TEXTILES LIMITED")).toBe("Acme Textiles");
    expect(teamName("KESTREL GROUP LIMITED")).toBe("Kestrel");
    expect(teamName("FALCON TOPCO LTD")).toBe("Falcon");
  });
  it("fills the message, leaving a placeholder where no first name is typed", () => {
    expect(fillMessage(DEFAULT_MESSAGE, { first: "Sam", team: "Acme Textiles", owner: "Alex Smith" }))
      .toMatch(/^Dear Sam,\n\n.*the wider Acme Textiles team\.[\s\S]*Best wishes,\nAlex$/);
    expect(fillMessage(DEFAULT_MESSAGE, {})).toMatch(/^Dear \[First name\],/);
    expect(fillMessage("Hi {first_name} at {team}", { first: "Priya", team: "Hillside Dairy" })).toBe("Hi Priya at Hillside Dairy");
  });
  it("lays a row out as the Cedar sheet's twelve columns", () => {
    expect(CEDAR_COLUMNS.map(([, h]) => h)).toEqual(["Owner (Sales Person)", "Owners email address", "Owners telephone number", "First Name",
      "Last Name", "Company Name", "Address 1", "Address 2", "Postcode", "City", "Gift", "Message to be included"]);
    const row = cedarRow({ company_name: "RIVERSIDE TRADING LIMITED", registered_address: "Unit 9 Riverside Industrial Estate, Preston", postcode: "PR1 9ZZ" },
      { owner: "Alex", gift: "Biscuits", first: " Jo ", last: "Bloggs" });
    expect(row).toMatchObject({ owner: "Alex", first_name: "Jo", last_name: "Bloggs", company_name: "Riverside Trading Limited",
      address_1: "Unit 9 Riverside Industrial Estate", address_2: "", postcode: "PR1 9ZZ", city: "Preston", gift: "Biscuits" });
    expect(row.message).toMatch(/^Dear Jo,[\s\S]*wider Riverside Trading team/);
    expect(Object.keys(row)).toEqual(CEDAR_COLUMNS.map(([k]) => k));
    expect(cedarRow({ company_name: "X LTD" }, { message: "My own words" }).message).toBe("My own words");
  });
});

describe("Picking the week's batch", () => {
  const row = (n, extra = {}) => ({ company_number: n, company_name: `COMPANY ${n} LIMITED`, lead_score: 50,
    registered_address: `${n} Mill Lane, Bradford`, postcode: "BD4 9ZZ", ...extra });   // an address of its own: picked
  const good = (...ns) => Object.fromEntries(ns.map((n, i) => [n, { verdict: "good", rating: 1, at: `2026-11-${10 + i}T10:00:00Z` }]));
  it("takes his good leads in the Top 20 order, skipping the contacted, the out and those already in a batch", () => {
    setKnownGroups({});
    const rows = ["01", "02", "03", "04", "05", "06"].map((n) => row(n));
    rows[4].qualified = "Out";
    const marks = { verdicts: { ...good("01", "02", "03", "04", "05"), "02": { verdict: "good", rating: 3, at: "2026-11-20T10:00:00Z" } }, checks: {}, lists: {} };
    const picked = sendoutPick(rows, marks, { contacted: { "03": {} }, batches: [{ week: "2026-11-18", companies: ["04"] }], n: 15 });
    expect(picked).toEqual(["02", "01"]);   // 02 rated ★★★ first; 03 contacted, 04 sent last week, 05 out, 06 not a good lead
  });
  it("stops at n, keeps one company a group, leaves out one already gifted from the Mail list, and keeps a swap's survivors first", () => {
    setKnownGroups({ "02": { top: "01", hops: 1 } });
    const rows = ["01", "02", "03", "04"].map((n) => row(n));
    const marks = { verdicts: good("01", "02", "03", "04"), checks: {}, lists: { "03": { list: "post", seq: { start: "2026-11-01", gift: "2026-11-01" } } } };
    // newest mark first among equals: 04, 03 (already gifted from the Mail list), 02, then 01 (02's group)
    expect(sendoutPick(rows, marks, { n: 15 })).toEqual(["04", "02"]);
    expect(sendoutPick(rows, marks, { n: 1 })).toEqual(["04"]);
    // a swap: 04 stays first, 02 (swapped out) isn't picked again, so its group's other company can come in
    expect(sendoutPick(rows, marks, { keep: ["04"], batches: [{ week: "2026-11-25", companies: ["04"], skipped: ["02"] }], n: 15 })).toEqual(["04", "01"]);
    setKnownGroups({});
  });
  it("skips a good lead whose address, accounts or FX seat fail the check, and takes the next best (2 Dec 2026)", () => {
    setKnownGroups({});
    const today = Date.parse("2026-12-02T18:00:00Z");
    const ok = { registered_address: "Unit 3, Mill Lane, Bradford", postcode: "BD4 9ZZ", accounts_filed_on: "2026-06-30" };
    const rows = [
      row("01", { ...ok }),
      row("02", { ...ok, postcode: "EC1V 9ZZ" }),                                   // a registered-office service postcode
      row("03", { ...ok, accounts_filed_on: "2022-05-01" }),                        // nothing filed for over two years
      row("04", { ...ok, ultimate_parent: "Kumo Seiki KK", ultimate_parent_country: "Japan", board_line: "0 of 3 directors live in the UK",
        control_clues: "abroad|cash_pool|The company is part of the group's cash pool arrangement." }),   // FX run from abroad
      row("05", { ...ok, registered_address: "c/o Example Accountants LLP, 1 High Street, Leeds" }),
      row("06", { ...ok }),
    ];
    const marks = { verdicts: good("01", "02", "03", "04", "05", "06"), checks: {}, lists: {} };
    const shared = { "02": 73959 };
    expect(sendoutPick(rows, marks, { n: 15, shared, today })).toEqual(["06", "01"]);
    expect(sendoutCheck(rows[1], { shared: 73959, today }).map((x) => x.kind)).toEqual(["address"]);
    expect(sendoutCheck(rows[2], { today }).map((x) => x.kind)).toEqual(["stale"]);
    expect(sendoutCheck(rows[3], { today }).map((x) => x.kind)).toEqual(["abroad"]);
    expect(sendoutCheck(rows[0], { today })).toEqual([]);
  });
  it("turns away a foreign group's UK arm with no UK bank of its own, keeps one that banks here (2 Dec 2026)", () => {
    const today = Date.parse("2026-12-02T18:00:00Z");
    const base = { registered_address: "Unit 3, Mill Lane, Harlow", postcode: "CM17 9ZZ", accounts_filed_on: "2026-06-30" };
    const usArm = { ...base, company_name: "ACME ELECTRONICS (UK) LIMITED", ultimate_parent: "Acme Electronics, Inc", ultimate_parent_country: "United States" };
    expect(sendoutCheck(usArm, { today }).map((x) => x.text)).toEqual(["Owned from United States with no UK bank in its own name — FX likely decided by the group"]);
    // owned from Japan, a UK bank holds a charge / its accounts name UK bankers: run from here, kept
    const japanArm = { ...base, ultimate_parent: "Kumo Seiki KK", ultimate_parent_country: "Japan" };
    expect(sendoutCheck({ ...japanArm, banking_relationships: "HSBC UK BANK PLC" }, { today })).toEqual([]);
    expect(sendoutCheck({ ...japanArm, bankers: "National Westminster Bank plc" }, { today })).toEqual([]);
    // a charge to Investec only isn't a UK bank of its own (that's a client already); a group-run cash pool isn't either
    expect(sendoutCheck({ ...japanArm, banking_relationships: "INVESTEC BANK PLC" }, { today }).map((x) => x.kind)).toEqual(["abroad"]);
    expect(sendoutCheck({ ...japanArm, bankers: "HSBC", control_clues: "abroad|cash_pool|The company is part of the group's cash pool." }, { today })
      .map((x) => x.kind)).toEqual(["abroad"]);
    // UK-owned: no bank on record doesn't matter
    expect(sendoutCheck(base, { today })).toEqual([]);
  });
  it("knows every company ever in a batch, picked or swapped out", () => {
    expect([...inBatches([{ companies: ["01", "02"], skipped: ["03"] }, { companies: ["04"] }])]).toEqual(["01", "02", "03", "04"]);
  });
});

describe("A send-out done by hand (2 Dec 2026)", () => {
  // made-up companies only (public repo)
  const rows = [
    { company_number: "01234567", company_name: "ACME TRADING LIMITED" },
    { company_number: "07654321", company_name: "TRADING LIMITED" },
    { company_number: "02222222", company_name: "BRISTOL FOODS PLC" },
    { company_number: "03333333", company_name: "HARBOUR TEXTILES LTD" },
  ];
  it("picks 30 a week now", () => expect(SENDOUT.n).toBe(30));
  it("finds companies in the Cedar sheet pasted as one run of text, the longest name first", () => {
    const text = "Sam Whitfieldsam@example.com0118 000 0000SamWhitfieldAcme Trading Limited4 Mill LaneBD4 9ZZSam Whitfieldsam@example.com"
      + "0118 000 0000JoBloggsBristol Foods PLC12 Quay StreetBS1 9ZZ";
    const got = matchSent(text, rows);
    expect(got.rows.map((r) => r.company_number).sort()).toEqual(["01234567", "02222222"]);   // not TRADING LIMITED inside ACME's name
  });
  it("still reads a name a line, a number, and says what it couldn't match", () => {
    const got = matchSent("Harbour Textiles Ltd\n07654321\nNobody Here Ltd", rows);
    expect(got.rows.map((r) => r.company_number)).toEqual(["03333333", "07654321"]);
    expect(got.unmatched).toEqual(["Nobody Here Ltd"]);
  });
  it("reads an ampersand and 'and' as the same in run-together text", () => {
    const got = matchSent("SamWhitfieldSMITH AND JONES TRADING LIMITED1 High St", [{ company_number: "05555555", company_name: "SMITH & JONES TRADING LIMITED" }]);
    expect(got.rows.map((r) => r.company_number)).toEqual(["05555555"]);
  });
  it("keeps hand-sent gifts apart from the picked batch, never picked again; an older by-hand batch reads the same", () => {
    expect(sendoutBatch({ week: "2026-11-25", companies: ["01"], sent_at: "x", by_hand: true })).toEqual({ week: "2026-11-25", companies: [], hand: ["01"] });
    expect(inBatches([{ week: "2026-11-25", companies: [], hand: ["01"] }]).has("01")).toBe(true);
    expect(handWeek([{ week: "2026-12-09", companies: [], hand: ["01"] }], "2026-12-09")).toBe("2026-12-02");
  });
  it("files it under this week until this week's batch is picked, else last week", () => {
    expect(addWeeks("2026-12-02", -1)).toBe("2026-11-25");
    expect(handWeek([], "2026-11-25")).toBe("2026-11-25");                     // Wed 2 Dec before 6pm: still the week of 25 Nov
    expect(handWeek([], "2026-12-02")).toBe("2026-11-25");                     // from 6pm, the first live week
    expect(handWeek([{ week: "2026-12-09", companies: [] }], "2026-12-09")).toBe("2026-12-02");
  });
});

describe("Sent out and the contact's name (2 Dec 2026)", () => {
  it("knows every company already sent a gift: by hand, or in a week marked sent — not one only picked", () => {
    const sent = sentOut([
      { week: "2026-12-02", companies: ["05", "06"] },                                  // picked, not sent
      { week: "2026-11-25", companies: [], hand: ["01", "02"] },
      { week: "2026-11-18", companies: ["03", "01"], sent_at: "2026-11-19T10:00:00Z" },
      { week: "2026-11-11", picked_at: "x", companies: ["04"], sent_at: "x", by_hand: true },   // the older by-hand shape
    ]);
    expect([...sent.keys()].sort()).toEqual(["01", "02", "03", "04"]);
    expect(sent.get("01")).toEqual({ week: "2026-11-18", how: "batch" });   // its first send
    expect(sent.get("04")).toEqual({ week: "2026-11-11", how: "hand" });
  });
  it("reads a name next to a role in his note, any case, and leaves notes without one alone", () => {
    expect(contactFromNote("good lead defo worth a send out Sam Whitfield vice president could be in charge")).toEqual({ first: "Sam", last: "Whitfield" });
    expect(contactFromNote("jo bloggs head of finance +44 7000 000000")).toEqual({ first: "Jo", last: "Bloggs" });
    expect(contactFromNote("spoke to the FD, Priya Shah - keen")).toEqual({ first: "Priya", last: "Shah" });
    expect(contactFromNote("Hannah Lowe (CFO) wants a call back")).toEqual({ first: "Hannah", last: "Lowe" });
    // the way he writes them: the name first, next to the role in any case, or an email name (made-up names)
    expect(contactFromNote("Sam Whitfield great lead 1-5 today is fd")).toEqual({ first: "Sam", last: "Whitfield" });
    expect(contactFromNote("Xanthe Okonkwo great lead could be number 1 today")).toEqual({ first: "Xanthe", last: "Okonkwo" });
    expect(contactFromNote("Simon Acre if the fd")).toEqual({ first: "Simon", last: "Acre" });
    expect(contactFromNote("great leed three owners, Xanthe Moss md +44 7000 000000")).toEqual({ first: "Xanthe", last: "Moss" });
    expect(contactFromNote("good leed fd is Peter rivers")).toEqual({ first: "Peter", last: "Rivers" });
    expect(contactFromNote("fc is sarah.whitfield good lead")).toEqual({ first: "Sarah", last: "Whitfield" });
    expect(contactFromNote("Great Lead worth a send out")).toEqual({ first: "", last: "" });
    expect(contactFromNote("good lead worth a touch Johan Du Whitfield slightly complicated parent")).toEqual({ first: "Johan", last: "Du Whitfield" });
    expect(contactFromNote("three owners: Moss & Lane (Shipping) Limited, ACME Freight Limited Hendrik Banks md +44 7000 000000")).toEqual({ first: "Hendrik", last: "Banks" });
    expect(contactFromNote("banks with hsbc, Sam Whitfield Limited is the parent")).toEqual({ first: "", last: "" });
    expect(contactFromNote("Xanthe Lowe (CFO) wants a call back")).toEqual({ first: "Xanthe", last: "Lowe" });   // both written with capitals: trusted
    for (const t of ["give gail the fc a call", "call to clarify if fx is done in the uk", "Owned by ACME Group Limited, director lives in Spain",
      "spoke to md about fx, Keen To Talk", "", "Barclay if FD changes we call", "Contacted Before by the MD, no FX",
      "Grant Thornton are the auditors, FD unknown"]) expect(contactFromNote(t)).toEqual({ first: "", last: "" });
  });
  it("takes the note's name first, else a finance contact on the record (not a guess)", () => {
    const r = { finance_contact: "Alex Rivers", finance_contact_confidence: "Likely" };
    expect(contactFor(r, "FD: Sam Whitfield")).toEqual({ first: "Sam", last: "Whitfield", source: "your notes" });
    expect(contactFor(r, "")).toEqual({ first: "Alex", last: "Rivers", source: "the FD on its record" });
    // a new FD on the register or in the accounts
    expect(contactFor({ lead_flags: { newFd: true, fdWhy: "New finance director: Sam Whitfield (2026-10)" } }, "")).toMatchObject({ first: "Sam", last: "Whitfield" });
    expect(contactFor({ lead_flags: { newFd: true, fdWhy: "New finance director (Jane Smith appointed 3 Nov 2026)" } }, "")).toMatchObject({ first: "Jane", last: "Smith" });
    // the accounts: the name in the sentence the appointment was read from, a full first name only
    const acc = (sentence) => contactFor({ new_fd_in_accounts: "Finance director appointed 1 March 2026", new_fd_in_accounts_evidence: sentence }, "");
    expect(acc("Jo Bloggs was appointed as finance director on 1 March 2026.")).toMatchObject({ first: "Jo", last: "Bloggs" });
    expect(acc("Jo Bloggs (appointed 1 March 2026)")).toMatchObject({ first: "Jo", last: "Bloggs" });
    expect(acc("The finance director, Sam Whitfield, joined in March.")).toMatchObject({ first: "Sam", last: "Whitfield" });
    expect(acc("Mr S Whitfield (appointed 1 March 2026)")).toMatchObject({ first: "" });
    expect(contactFor({ new_fd_in_accounts: "Finance director appointed 1 March 2026" }, "")).toMatchObject({ first: "" });
    expect(contactFor({ lead_flags: { newFd: true, fdWhy: "New finance director appointed 3 March 2026" } }, "")).toMatchObject({ first: "", last: "" });
    expect(contactFor({ lead_flags: { newFd: true, fdWhy: "Hiring a finance director (Group FD, 2026-11-20)" } }, "")).toMatchObject({ first: "" });
    expect(contactFor({ ...r, finance_contact_confidence: "Guess" }, "")).toEqual({ first: "", last: "", source: "" });
  });
  it("falls back to the register's people, the finance-shaped one first, and says so", () => {
    expect(contactFor({ finance_contact_clues: "Sam Q Whitfield — company secretary and director | Jo Bloggs — signed the accounts", lead_director: "Alex Rivers" }))
      .toEqual({ first: "Sam", last: "Whitfield", source: "the register: company secretary and director" });
    expect(contactFor({ finance_contact_clues: "Jo Bloggs — signed the accounts", lead_director: "Alex Rivers" }))
      .toEqual({ first: "Jo", last: "Bloggs", source: "the register: signed the accounts" });
    expect(contactFor({ lead_director: "Alex Rivers" })).toEqual({ first: "Alex", last: "Rivers", source: "the register: lead director" });
    expect(contactFor({ lead_director: "Alex Rivers" }, "fd is Sam Whitfield")).toEqual({ first: "Sam", last: "Whitfield", source: "your notes" });
    expect(contactFor({})).toEqual({ first: "", last: "", source: "" });
  });
  it("sends to the address he saved, over the registered office, and trusts it in the check", () => {
    const r = { company_name: "ACME TRADING LIMITED", registered_address: "C/O Sam Whitfield & Co, 1 High Street, Leeds, LS1 1AA", postcode: "LS1 1AA" };
    const to = { company_name: "ACME Ltd", team: "ACME", address_1: "2nd Floor, 5 Mill Lane", address_2: "", city: "York", postcode: "YO1 1AA", note: "their website" };
    expect(sendoutCheck(r).some((w) => w.kind === "address")).toBe(true);
    expect(sendoutCheck(r, { to }).some((w) => w.kind === "address")).toBe(false);
    const row = cedarRow(r, { first: "Jo", to });
    expect([row.company_name, row.address_1, row.city, row.postcode]).toEqual(["ACME Ltd", "2nd Floor, 5 Mill Lane", "York", "YO1 1AA"]);
    expect(row.message).toContain("the wider ACME team");
    expect(cedarRow(r).address_1).not.toBe("2nd Floor, 5 Mill Lane");
    expect(sendTo(r, to).saved).toBe(true);
    expect(sendTo(r).saved).toBe(false);
  });
});

import { pendingSendout } from "./sendout.js";
describe("a batch not marked sent stays on the send-out (14 Dec 2026)", () => {
  it("keeps last week's unsent batch with this week's, and drops one once it's marked sent", () => {
    const batches = [{ week: "2026-12-02", companies: ["A1", "A2"] }, { week: "2026-12-09", companies: ["B1"] },
      { week: "2026-11-25", companies: ["C1"], sent_at: "2026-11-27" }, { week: "2026-12-16", companies: ["D1"] }];
    expect(pendingSendout(batches, "2026-12-09").sort()).toEqual(["A1", "A2", "B1"]);   // a future week's isn't pending yet
  });
});

describe("Add to send-out from Today (29 Dec 2026)", () => {
  it("goes on this week's list, or next week's once this week's is marked sent; Wednesday's pick goes on top", async () => {
    const { applySendout } = await import("../../api/accounts.mjs");
    const { chooseWeek, goodMarkedToday, onSendoutAlready } = await import("./sendout.js");
    const week = "2026-12-23", next = "2026-12-30";
    expect(chooseWeek([{ week, companies: ["00000001"], picked_at: "x" }], week)).toBe(week);
    expect(chooseWeek([{ week, companies: ["00000001"], picked_at: "x", sent_at: "y" }], week)).toBe(next);
    // onto next week's, not yet picked: a list of his own
    let { batches } = applySendout([{ week, companies: ["00000001"], picked_at: "x", sent_at: "y" }], { sendout_choose: { week: next, companies: ["00000002", "00000003"] } });
    expect(batches[0]).toMatchObject({ week: next, companies: ["00000002", "00000003"], chosen: ["00000002", "00000003"] });
    expect(applySendout(batches, { sendout_choose: { week, companies: ["00000004"] } }).error).toMatch(/marked sent/);
    // Wednesday's pick keeps his and adds the best on top
    ({ batches } = applySendout(batches, { sendout: { week: next, companies: ["00000005", "00000002"] } }));
    expect(batches[0]).toMatchObject({ companies: ["00000002", "00000003", "00000005"], picked_at: expect.any(String) });
    // and only once
    expect(applySendout(batches, { sendout: { week: next, companies: ["00000006"] } }).batches[0].companies).toHaveLength(3);
    // adding again is a no-op for one already on it
    expect(applySendout(batches, { sendout_choose: { week: next, companies: ["00000003"] } }).batches[0].companies).toHaveLength(3);
    expect([...onSendoutAlready(batches)].sort()).toEqual(["00000001", "00000002", "00000003", "00000005"]);
    // today's good marks, one at a time, not on a send-out already
    const verdicts = { "00000003": { verdict: "good", at: "2026-12-29T10:00:00Z" }, "00000007": { verdict: "good", at: "2026-12-29T11:00:00Z" },
      "00000008": { verdict: "good", at: "2026-12-28T11:00:00Z" }, "00000009": { verdict: "good", at: "2026-12-29T11:00:00Z", bulk: true },
      "00000010": { verdict: "not_fit", at: "2026-12-29T11:00:00Z" } };
    expect(goodMarkedToday(verdicts, batches, "2026-12-29")).toEqual(["00000007"]);
  });
});

describe("A pasted list onto the send-out (29 Dec 2026)", () => {
  it("takes a list of his not-contacted leads, up to 250 a week", async () => {
    const { applySendout, SENDOUT_CHOSEN_MAX } = await import("../../api/accounts.mjs");
    expect(SENDOUT_CHOSEN_MAX).toBe(250);
    const many = Array.from({ length: 118 }, (_, i) => String(10000000 + i));
    const { batches } = applySendout([{ week: "2026-12-23", companies: ["00000001"], picked_at: "x" }], { sendout_choose: { week: "2026-12-23", companies: many } });
    expect(batches[0].companies).toHaveLength(119);
    expect(batches[0].chosen).toHaveLength(118);
  });
});
