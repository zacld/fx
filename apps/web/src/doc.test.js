import { describe, expect, it } from "vitest";
import { anchorBefore, findLine, handle, quoteWords } from "../api/doc.mjs";
import { docLink } from "./accounts/format.js";

const DOC = "https://find-and-update.company-information.service.gov.uk/company/01234567/filing-history/ABC123def/document";
const HTML = `<html><head><ix:header><xbrli:context id="c0"/></ix:header></head><body>
  <div id="BASE_1"><p>Strategic report</p><p>The company uses forward&nbsp;foreign currency <span>contracts</span> to reduce exposure.</p></div>
  <div id="BASE_2"><td>Turnover</td><td><ix:nonFraction name="core:TurnoverRevenue" contextRef="c0">45,000</ix:nonFraction></td></div>
  <div id="BASE_3"><td>Exchange differences</td><td><ix:nonFraction name="core:GainLossOnForeignExchange" contextRef="c0">150</ix:nonFraction></td></div>
</body></html>`;
const fake = (body, type = "application/xhtml+xml") => async () => new Response(body, { status: 200, headers: { "content-type": type } });
const go = async (qs, fetcher) => (await handle(new Request(`https://x/api/doc?${qs}`), { fetcher })).headers.get("location");

describe("open a filing at the exact line (Zac, 2 Dec 2026: 'it just takes me to the first page')", () => {
  it("finds the figure's tag, or the quoted words across tags and entities, and the element to scroll to", () => {
    expect(anchorBefore(HTML, findLine(HTML, { kind: "fx" }))).toBe("BASE_3");
    expect(anchorBefore(HTML, findLine(HTML, { kind: "turnover" }))).toBe("BASE_2");
    expect(anchorBefore(HTML, findLine(HTML, { quote: "The company uses forward foreign currency contracts to reduce exposure." }))).toBe("BASE_1");
    expect(quoteWords('accounts text: "Exchange differences 150,529 41,380"')).toEqual(["Exchange", "differences"]);
    expect(findLine(HTML, { quote: "Nothing like this anywhere" })).toBe(-1);
  });
  it("redirects to the web version at the line, else the PDF; only Companies House documents", async () => {
    expect(await go(`u=${encodeURIComponent(DOC + "?format=pdf&download=0")}&k=fx`, fake(HTML))).toBe(`${DOC}?format=xhtml&download=0#BASE_3`);
    expect(await go(`u=${encodeURIComponent(DOC)}&q=${encodeURIComponent("not in it at all")}`, fake(HTML))).toBe(`${DOC}?format=pdf&download=0`);
    expect(await go(`u=${encodeURIComponent(DOC)}&k=fx`, fake("%PDF", "application/pdf"))).toBe(`${DOC}?format=pdf&download=0`);   // no web version
    expect(await go(`u=${encodeURIComponent(DOC + "?format=pdf&download=0#page=12")}`, fake(HTML))).toBe(`${DOC}?format=pdf&download=0#page=12`);
    expect((await handle(new Request(`https://x/api/doc?u=${encodeURIComponent("https://evil.example/x")}`))).status).toBe(400);
  });
  it("routes only Companies House accounts links without a page", () => {
    expect(docLink(`${DOC}?format=pdf&download=0`, { kind: "fx", quote: 'accounts text: "Exchange differences 150"' }))
      .toBe(`/api/doc?u=${encodeURIComponent(`${DOC}?format=pdf&download=0`)}&k=fx&q=${encodeURIComponent('"Exchange differences 150"')}`);
    expect(docLink(`${DOC}?format=pdf&download=0#page=4`)).toBe(`${DOC}?format=pdf&download=0#page=4`);
    expect(docLink("https://find-and-update.company-information.service.gov.uk/company/01234567/charges")).toMatch(/\/charges$/);
    expect(docLink("")).toBe("");
  });
});
