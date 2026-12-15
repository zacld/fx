import { describe, expect, it } from "vitest";
import { mailAddressee, mailRecipient, samePerson } from "./format.js";

const fc = { company_number: "01234567", finance_contact: "Sam Whitfield", finance_contact_role: "Financial Controller", finance_contact_confidence: "Confirmed" };
const found = (best) => ({ best, people: best ? [best] : [] });
const web = { name: "Jo Bloggs", role: "Finance Director", source: "company website", confidence: "Confirmed" };
const news = { name: "Jo Bloggs", role: "Finance Director", source: "news, 2021-03-01", confidence: "Likely" };

describe("Mail list recipient: one rule for the card and the export", () => {
  it("both backed by good evidence: keeps the record's confirmed contact and flags it for review", () => {
    const to = mailRecipient(fc, found(web));
    expect([to.name, to.role, to.from]).toEqual(["Sam Whitfield", "Financial Controller", "record"]);
    expect(to.review).toMatch(/Sam Whitfield \(Financial Controller\).*Jo Bloggs \(Finance Director\) from company website/);
    expect(mailAddressee(fc, found(web))).toBe("Sam Whitfield, Financial Controller");
  });

  it("a confirmed contact beats an unverified lookup, with no flag", () => {
    const to = mailRecipient(fc, found(news));
    expect([to.name, to.review]).toEqual(["Sam Whitfield", ""]);
  });

  it("a backed lookup beats a merely likely contact on the record", () => {
    const to = mailRecipient({ ...fc, finance_contact_confidence: "Likely" }, found(web));
    expect([to.name, to.role, to.from, to.review]).toEqual(["Jo Bloggs", "Finance Director", "lookup", ""]);
  });

  it("older lookups without a confidence are judged by their source", () => {
    expect(mailRecipient(fc, found({ ...web, confidence: undefined })).review).not.toBe("");
    expect(mailRecipient(fc, found({ ...news, confidence: undefined })).review).toBe("");
  });

  it("the same person under two spellings is one recipient, never a flag", () => {
    expect(samePerson("Mr S. Whitfield", "Sam Whitfield")).toBe(true);
    expect(samePerson("Jo Bloggs", "Sam Whitfield")).toBe(false);
    const to = mailRecipient(fc, found({ ...web, name: "Mr S Whitfield" }));
    expect([to.name, to.review]).toEqual(["Sam Whitfield", ""]);
  });

  it("only one of them: that one; neither: the role", () => {
    expect(mailRecipient(fc, null).name).toBe("Sam Whitfield");
    expect(mailRecipient({ company_number: "1" }, found(web)).name).toBe("Jo Bloggs");
    expect(mailRecipient({ company_number: "1", finance_contact: "A Guess", finance_contact_confidence: "Guess" }, found(null)))
      .toEqual({ name: "", role: "Finance Director", from: "", review: "" });
    expect(mailAddressee({ company_number: "1", no_fd_likely: true }, null)).toBe("The Managing Director");
  });
});
