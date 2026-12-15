import { describe, expect, it } from "vitest";
import { chNumber, zintCsv, zintRows, ZINT_HEADERS } from "./format.js";

describe("Zint upload (Company Matcher CSV)", () => {
  it("three columns: Companies House number, name, Assigned Owner as Unassigned", () => {
    expect(ZINT_HEADERS).toEqual(["Company Number", "Company Name", "Assigned Owner"]);
    expect(zintCsv([])).toBe("Company Number,Company Name,Assigned Owner");
  });

  it("restores leading zeros and keeps letter-prefixed numbers", () => {
    expect(chNumber("3655237")).toBe("03655237");
    expect(chNumber(3655237)).toBe("03655237");
    expect(chNumber("sc809134")).toBe("SC809134");
    expect(chNumber("")).toBe("");
  });

  it("one row per company; rows without a number left out", () => {
    expect(zintRows([
      { company_number: "1234567", company_name: "ACME TRADING LIMITED", registered_address: "1 Mill Lane, Leeds" },
      { company_number: "01234567", company_name: "ACME TRADING LIMITED (again)" },
      { company_number: "SC000001", company_name: "ACME SCOTLAND LTD" },
      { company_name: "No number Ltd" },
    ])).toEqual([
      { "Company Number": "01234567", "Company Name": "ACME TRADING LIMITED", "Assigned Owner": "Unassigned" },
      { "Company Number": "SC000001", "Company Name": "ACME SCOTLAND LTD", "Assigned Owner": "Unassigned" },
    ]);
  });

  it("quotes commas and quotes so the CSV keeps its three columns", () => {
    expect(zintCsv([{ company_number: "SC000001", company_name: "ACME, \"SCOTLAND\" LTD" }]).split("\n")[1])
      .toBe('SC000001,"ACME, ""SCOTLAND"" LTD",Unassigned');
  });
});
