import { describe, expect, it } from "vitest";
import { addToNote, commandCompanies, parseDay, readCommand } from "./commands.js";

const today = new Date(2026, 11, 18, 10);   // Friday 18 Dec 2026
const rows = [
  { company_number: "00000001", company_name: "ACME STEELS LIMITED", lead_score: 50 },
  { company_number: "00000002", company_name: "BRAMBLE FOODS LTD", lead_score: 40 },
  { company_number: "00000003", company_name: "CASTLE MARINE ENGINEERING LIMITED", lead_score: 30 },
  { company_number: "00000004", company_name: "DELTA TEXTILES IMPORTS LTD", lead_score: 20 },
];
const read = (t) => readCommand(t, today);
const kinds = (t) => read(t).actions.map((a) => a.kind === "response" ? a.value : a.kind === "touch" ? a.channel : a.kind === "review" || a.kind === "list" ? a.value : a.kind);

describe("Commands in the Find a lead box", () => {
  it("a plain search is not a command", () => {
    expect(read("Acme Steels")).toBeNull();
    expect(read("01234567")).toBeNull();
    expect(read("good energy")).toBeNull();   // a name with "good" in it is still a search
  });

  it("meeting booked, in the ways he'd say it", () => {
    for (const t of ["Acme Steels meeting booked", "meeting booked Acme Steels", "Acme Steels - booked a meeting", "acme steels meeting"]) {
      const c = read(t);
      expect(c.actions).toEqual([{ kind: "response", value: "booked" }]);
      expect(commandCompanies(rows, c.query)[0].company_number).toBe("00000001");
    }
  });

  it("a meeting's day goes in the note; a call-back day is the follow-up", () => {
    expect(read("Acme meeting booked Tuesday").actions).toEqual([{ kind: "response", value: "booked" }, { kind: "note", text: "Meeting Tue 22 Dec" }]);
    expect(read("Castle Marine call back Tuesday").actions).toEqual([{ kind: "follow", day: "2026-12-22" }]);
    expect(read("Castle Marine called, call back in 2 weeks").actions).toEqual([{ kind: "follow", day: "2027-01-01" }, { kind: "touch", channel: "phone" }]);
    expect(commandCompanies(rows, read("Castle Marine call back Tuesday").query)[0].company_number).toBe("00000003");
  });

  it("good lead with stars and points of contact; not enough FX; the lists and reviews", () => {
    expect(read("Bramble good lead 3 stars direct").actions).toEqual([{ kind: "verdict", verdict: "good", rating: 3, contacts: "email_mobile" }]);
    expect(read("Bramble extra good switchboard").actions).toEqual([{ kind: "verdict", verdict: "good", rating: 4, contacts: "email_office" }]);
    expect(read("Delta not enough FX").actions).toEqual([{ kind: "verdict", verdict: "not_fit", reason: "Not enough FX" }]);
    expect(kinds("Delta Textiles call list")).toEqual(["call"]);
    expect(kinds("Delta Textiles research harder")).toEqual(["research"]);
    expect(kinds("Acme opportunity")).toEqual(["opportunity"]);
    expect(kinds("Acme emailed")).toEqual(["email"]);
    expect(kinds("Acme not interested")).toEqual(["not_interested"]);
  });

  it("a note, and words after a colon on any command", () => {
    expect(read("note Delta Textiles: spoke to Sam, wants euro rates").actions).toEqual([{ kind: "note", text: "spoke to Sam, wants euro rates" }]);
    expect(commandCompanies(rows, read("note Delta Textiles: spoke to Sam").query)[0].company_number).toBe("00000004");
    expect(read("Acme meeting booked: FD and MD, 10am").actions).toEqual([{ kind: "response", value: "booked" }, { kind: "note", text: "FD and MD, 10am" }]);
    expect(addToNote("Old line", "wants euro rates", today)).toBe("Old line\n18 Dec: wants euro rates");
  });

  it("the company found from the words left, dropping extra words from the end", () => {
    expect(commandCompanies(rows, read("Acme Steels spoke to Sam").query)[0].company_number).toBe("00000001");
    expect(commandCompanies(rows, "nothing like it")).toEqual([]);
    expect(read("undo")).toEqual({ undo: true, query: "", actions: [] });
  });

  it("days in his words", () => {
    expect(parseDay("tomorrow", today).day).toBe("2026-12-19");
    expect(parseDay("monday", today).day).toBe("2026-12-21");
    expect(parseDay("friday", today).day).toBe("2026-12-25");   // the coming one, never today
    expect(parseDay("next week", today).day).toBe("2026-12-21");
    expect(parseDay("5 jan", today).day).toBe("2027-01-05");
    expect(parseDay("22/12", today).day).toBe("2026-12-22");
    expect(parseDay("in 3 days", today).day).toBe("2026-12-21");
    expect(parseDay("acme", today)).toBeNull();
  });
});
