import { describe, expect, it } from "vitest";
import { LINKEDIN_MAX, bankSaid, mailtoFor, personalMessage } from "./message.js";

const today = new Date("2026-12-30T12:00:00Z");
const r = { company_number: "123", company_name: "ACME TRADING LIMITED", main_bank: "BARCLAYS BANK UK PLC", main_currency: "USD",
  currency_source: "currency named in accounts", turnover_gbp: "24000000", turnover_growth: "+31%", turnover_period_end: "2026-03-31" };
const signals = [{ kind: "new_fd", at: "2026-12-01", title: "Sam Whitfield appointed finance director", url: "https://find-and-update.company-information.service.gov.uk/company/123/officers" }];

describe("The personal message (30 Dec 2026)", () => {
  it("opens on their news, names the bank they use, asks short and gives a way out", () => {
    const m = personalMessage(r, { first: "Sam", signals, today });
    expect(m.subject).toBe("Your new role at Acme Trading");
    const lines = m.email.split("\n");
    expect(lines[0]).toBe("Hi Sam,");
    expect(lines[1]).toMatch(/^Congratulations on joining Acme Trading/);
    expect(m.email).toMatch(/bank with Barclays and use Investec alongside them: a specialist bank with one team across FX and working capital/);
    expect(m.email).not.toMatch(/look after FX/);
    expect(m.email).toMatch(/Not the right time\? Just reply and I'll stop reaching out\./);
    expect(lines.length).toBeLessThanOrEqual(8);
    expect(m.parts.map((p) => p.what)).toEqual(["Their news", "The bank they use", "What we'd talk about"]);
  });
  it("brings in his history with them and makes the ask a revisit", () => {
    const m = personalMessage(r, { first: "Sam", signals, today, touches: [{ at: "2026-09-14T10:00:00Z", channel: "phone" }] });
    expect(m.subject).toBe("Picking up with Acme Trading");
    expect(m.email).toMatch(/We spoke back in September, so I wanted to revisit it\./);
    expect(m.email).toMatch(/Worth 15 minutes to pick it back up\?/);
    expect(m.linkedin).toMatch(/We spoke a while back\./);
  });
  it("keeps the LinkedIn note within LinkedIn's 300 characters, and says the bank generally when none is on record", () => {
    const m = personalMessage({ ...r, main_bank: "" }, { signals, today });
    expect(m.linkedin.length).toBeLessThanOrEqual(LINKEDIN_MAX);
    expect(m.email).toMatch(/^Hi \[First name\],/);
    expect(m.email).toMatch(/use Investec alongside their main bank/);
    // nothing on its record to point at: the general three
    const plain = personalMessage({ company_number: "9", company_name: "ACME SERVICES LIMITED" }, { today, signals: [] });
    expect(plain.email).toMatch(/one team across lending, FX and deposits/);
    expect(plain.subject).toBe("Investec and Acme Services");
    expect(bankSaid("HSBC UK BANK PLC")).toBe("HSBC");
    expect(bankSaid("INVESTEC BANK PLC")).toBe("");
  });
  it("writes a name ending in s as Foods', not Foods's", () => {
    const m = personalMessage({ ...r, company_name: "BRAMBLE FOODS LTD" }, { signals: [{ kind: "pe_buyout", at: "2026-12-18", title: "bought by Acme Bidco Limited", url: "https://example.org/x" }], today });
    expect(m.subject).toBe("Bramble Foods' new chapter");
  });
  it("opens his mail app with no address (he adds it)", () => {
    const url = mailtoFor({ subject: "A b", email: "Hi Sam,\nLine" });
    expect(url).toMatch(/^mailto:\?subject=A%20b&body=Hi%20Sam%2C%0ALine$/);
  });
});
