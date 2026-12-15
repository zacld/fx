import { describe, expect, it } from "vitest";
import { chNumber, setKnownSites, zintCsv, zintRows, ZINT_HEADERS } from "./format.js";

describe("Zint upload (Company Matcher CSV)", () => {
  it("uses Zint's headers in Zint's order", () => {
    expect(zintCsv([], "2026-12-15")).toBe("Company Number,Company Name,Address,Website,Phone Number,Upload Date,Assigned Owner");
    expect(ZINT_HEADERS).toHaveLength(7);
  });

  it("restores leading zeros and keeps letter-prefixed numbers", () => {
    expect(chNumber("3655237")).toBe("03655237");
    expect(chNumber(3655237)).toBe("03655237");
    expect(chNumber("sc809134")).toBe("SC809134");
    expect(chNumber("")).toBe("");
  });

  it("one row per company: address with its postcode, a confirmed website, no phone, the upload date", () => {
    setKnownSites({ "01234567": "www.acme-trading.co.uk/about" });
    const out = zintRows([
      { company_number: "1234567", company_name: "ACME TRADING LIMITED", registered_address: "1 Mill Lane,, Leeds ", postcode: "LS1 9ZZ" },
      { company_number: "01234567", company_name: "ACME TRADING LIMITED (again)" },
      { company_number: "SC000001", company_name: "ACME, \"SCOTLAND\" LTD", registered_address: "2 Quay Street, Glasgow G1 9ZZ", postcode: "G1 9ZZ", website: "https://acme.scot" },
      { company_name: "No number Ltd" },
    ], "2026-12-15", " Sam Whitfield ");
    setKnownSites({});
    expect(out).toEqual([
      { "Company Number": "01234567", "Company Name": "ACME TRADING LIMITED", Address: "1 Mill Lane, Leeds, LS1 9ZZ", Website: "https://acme-trading.co.uk", "Phone Number": "", "Upload Date": "2026-12-15", "Assigned Owner": "Sam Whitfield" },
      { "Company Number": "SC000001", "Company Name": "ACME, \"SCOTLAND\" LTD", Address: "2 Quay Street, Glasgow G1 9ZZ", Website: "https://acme.scot", "Phone Number": "", "Upload Date": "2026-12-15", "Assigned Owner": "Sam Whitfield" },
    ]);
  });

  it("quotes commas and quotes so the CSV keeps its seven columns; no owner leaves the column blank", () => {
    const csv = zintCsv([{ company_number: "SC000001", company_name: "ACME, \"SCOTLAND\" LTD", registered_address: "2 Quay Street, Glasgow" }], "2026-12-15");
    expect(csv.split("\n")[1]).toBe('SC000001,"ACME, ""SCOTLAND"" LTD","2 Quay Street, Glasgow",,,2026-12-15,');
  });
});
