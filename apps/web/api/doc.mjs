// /api/doc — open a company's filed accounts at the exact line, not page 1 (Zac, 2 Dec 2026: "when I click the hyperlink
// to look at the document it just takes me to the first page — ideally we'd go to the exact page").
//   GET /api/doc?u=<the accounts' Companies House document link>&k=fx|turnover&q=<the quoted words>
// An electronic (iXBRL) filing opens as Companies House's own web page of it (format=xhtml), scrolled to the element
// nearest the figure's tag (k) or the quoted words (q). A filing with no web page, or a line not found, opens the PDF
// as before. Only Companies House document links are followed; nothing is stored; public filings only (no password,
// nothing from the dashboard's data in the request beyond the link and the quote it already shows).
const CH = /^https:\/\/find-and-update\.company-information\.service\.gov\.uk\/company\/[A-Z0-9]{8}\/filing-history\/[A-Za-z0-9_-]+\/document$/;
const CONCEPTS = {
  fx: /\sname="[^"]*(?:ForeignExchange|ExchangeDifference|ExchangeGain|ExchangeLoss|ExchangeRate)[^"]*"/i,
  turnover: /\sname="[^"]*:(?:TurnoverRevenue|Turnover|Revenue)\b[^"]*"/i,
};
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The words to look for: a quoted line's label ("Exchange differences 150,529 …" → "Exchange differences"), else the
// sentence's first words. Up to 6 words, letters only, joined loosely (tags, entities and spaces between them).
export function quoteWords(q = "") {
  const inner = /"([^"]+)"/.exec(q)?.[1] || q;
  const label = inner.split(/\s(?=[(£$€-]?\d)/)[0];
  return label.replace(/&[a-z]+;/gi, " ").match(/[A-Za-z][A-Za-z'’-]*/g)?.slice(0, 6) || [];
}

// Where in the document the line is: the figure's tag, else the quoted words. -1 when not found.
export function findLine(html, { kind = "", quote = "" } = {}) {
  const body = Math.max(0, html.search(/<body\b/i));
  if (CONCEPTS[kind]) {
    const m = CONCEPTS[kind].exec(html.slice(body));
    if (m) return body + m.index;
  }
  const words = quoteWords(quote);
  if (words.length >= 2) {
    const rx = new RegExp(words.map(escapeRx).join("(?:\\s|&nbsp;|&#160;|<[^>]{0,200}>){1,12}"), "i");
    const m = rx.exec(html.slice(body));
    if (m) return body + m.index;
  }
  return -1;
}

// The id of the last element opened before `pos`: where the browser scrolls to for #id.
export function anchorBefore(html, pos) {
  const before = html.slice(Math.max(0, pos - 400_000), pos);
  let last = "";
  for (const m of before.matchAll(/<[A-Za-z][\w:.-]*\s[^>]*?\bid="([^"]+)"/g)) last = m[1];
  return last;
}

export async function handle(request, { fetcher = fetch } = {}) {
  const p = new URL(request.url).searchParams;
  const raw = String(p.get("u") || "");
  const [path] = raw.split("#")[0].split("?");
  if (!CH.test(path)) return new Response("not a Companies House document link", { status: 400 });
  const pdf = `${path}?format=pdf&download=0`;
  const xhtml = `${path}?format=xhtml&download=0`;
  const go = (to) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
  if (/#page=\d+/.test(raw)) return go(raw);   // a PDF the finder read page by page: already at its page
  try {
    const res = await fetcher(xhtml, { redirect: "follow" });
    if (!res.ok || !/xhtml|html/i.test(res.headers.get("content-type") || "")) return go(pdf);
    const html = await res.text();
    const pos = findLine(html, { kind: p.get("k") || "", quote: p.get("q") || "" });
    const id = pos >= 0 ? anchorBefore(html, pos) : "";
    return go(id ? `${xhtml}#${encodeURIComponent(id)}` : pdf);
  } catch {
    return go(pdf);
  }
}
