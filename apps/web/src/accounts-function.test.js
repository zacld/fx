import { describe, expect, it } from "vitest";
import { STRUCTURE_PREFIX, detailShard, splitStructures, alertsSummary, applyEmail, carryOver, filingsCalls, filingsLosses, filingsMonth, handle, markFirstSeen, markedCompanies, readList, recordStatus, splitList, trimToFit } from "../api/accounts.mjs";

const list = { made_at: "2026-10-21T06:00:00+00:00", count: 1, rows: [{ company_name: "A LTD", rank: 1 }] };
// An in-memory Blobs store: the list under "latest", Zac's contacted marks under "contacted".
const memory = (data = list, marks = null) => {
  const blobs = { latest: data, contacted: marks, notes: null };
  return Object.assign(() => ({ get: async (k) => blobs[k] ?? null, setJSON: async (k, v) => { blobs[k] = v; } }), { blobs });
};
const store = (data = list) => memory(data);
const get = (auth) => new Request("https://x/api/accounts", { headers: auth ? { authorization: auth } : {} });
const post = (body, auth = "Bearer s3cret") =>
  new Request("https://x/api/accounts", { method: "POST", headers: { authorization: auth }, body: JSON.stringify(body) });

describe("/api/accounts", () => {
  it("returns the list for the right password, never cached", async () => {
    const res = await handle(get("Bearer s3cret"), { password: "s3cret", store: store(), delay: 0 });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).rows[0].company_name).toBe("A LTD");
  });

  it("refuses a wrong or missing password without the list", async () => {
    for (const auth of ["Bearer nope", "", "Bearer s3cre"]) {
      const res = await handle(get(auth), { password: "s3cret", store: store(), delay: 0 });
      expect(res.status).toBe(401);
      expect(JSON.stringify(await res.json())).not.toContain("A LTD");
    }
  });

  it("is closed until a password is set, and says when nothing is uploaded", async () => {
    expect((await handle(get("Bearer x"), { password: "", store: store(), delay: 0 })).status).toBe(503);
    expect((await handle(get("Bearer s3cret"), { password: "s3cret", store: store(null), delay: 0 })).status).toBe(404);
    const put = new Request("https://x/api/accounts", { method: "PUT", headers: { authorization: "Bearer s3cret" } });
    expect((await handle(put, { password: "s3cret", store: store(), delay: 0 })).status).toBe(405);
  });

  it("marks and unmarks a company contacted, and returns the marks with the list", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const res = await handle(post({ company_number: "01234567", contacted: true }), opts);
    expect(res.status).toBe(200);
    expect(Object.keys((await res.json()).contacted)).toEqual(["01234567"]);
    expect((await (await handle(get("Bearer s3cret"), opts)).json()).contacted["01234567"].at).toMatch(/^\d{4}-/);
    await handle(post({ company_number: "01234567", contacted: false }), opts);
    expect(s.blobs.contacted).toEqual({});
    expect(s.blobs.latest).toBe(list);                        // the finder's list is never rewritten
  });

  it("returns the Recent FX filings list on ?view=filings, behind the same password", async () => {
    const s = memory();
    const filings = { made_at: "2026-11-05T07:00:00+00:00", rows: [{ company_number: "01234567", company_name: "B LTD" }],
                      files_done: ["Accounts_Bulk_Data-2026-11-04.zip"] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const view = (auth) => new Request("https://x/api/accounts?view=filings", { headers: { authorization: auth } });
    expect((await handle(view("Bearer s3cret"), opts)).status).toBe(404);   // not scanned yet
    s.blobs.filings = filings;
    const res = await handle(view("Bearer s3cret"), opts);
    const body = await res.json();
    expect(body.rows[0].company_name).toBe("B LTD");
    expect(body.files_done).toBeUndefined();                                // bookkeeping stays in the store
    expect(body.contacted).toBeUndefined();
    expect((await handle(view("Bearer nope"), opts)).status).toBe(401);
    // a year of filings is kept one month per item: the index lists the months, ?month= returns one
    s.blobs.filings = { made_at: "x", months: [{ month: "2026-09", count: 1 }], files_done: ["a.zip"] };
    s.blobs["filings/2026-09"] = { month: "2026-09", rows: [{ company_number: "02", company_name: "C LTD" }] };
    expect((await (await handle(view("Bearer s3cret"), opts)).json()).months).toEqual([{ month: "2026-09", count: 1 }]);
    const month = (m) => new Request(`https://x/api/accounts?view=filings&month=${m}`, { headers: { authorization: "Bearer s3cret" } });
    expect((await (await handle(month("2026-09"), opts)).json()).rows[0].company_name).toBe("C LTD");
    expect((await (await handle(month("2026-08"), opts)).json()).rows).toEqual([]);
    expect((await handle(month("../latest"), opts)).status).toBe(400);
  });

  it("returns the year's FX losses on ?view=losses, biggest first and trimmed to what the tab shows", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const view = (auth) => new Request("https://x/api/accounts?view=losses", { headers: { authorization: auth } });
    expect((await (await handle(view("Bearer s3cret"), opts)).json()).rows).toEqual([]);   // none saved yet
    const losses = filingsLosses([
      { company_number: "01", company_name: "A LTD", fx_gain_loss_gbp: "-20000", fx_mentions: ["long text"], filed: "2026-10-01" },
      { company_number: "02", company_name: "B LTD", fx_gain_loss_gbp: "35000" },
      { company_number: "03", company_name: "C LTD", fx_gain_loss_gbp: "-900000", fx_forwards: "" },
    ]);
    expect(losses.map((r) => r.company_number)).toEqual(["03", "01"]);
    expect(losses[1].fx_mentions).toBeUndefined();
    expect("fx_forwards" in losses[0]).toBe(false);   // empty fields left out
    s.blobs["filings/losses"] = { made_at: "x", count: 2, rows: losses };
    expect((await (await handle(view("Bearer s3cret"), opts)).json()).count).toBe(2);
    expect((await handle(view("Bearer nope"), opts)).status).toBe(401);
  });

  it("keeps the lead checklist's CRM tick (a date only) and returns it with the list", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", crm_checked: "yes" })).status).toBe(400);
    const ticked = await (await post({ company_number: "01234567", crm_checked: true })).json();
    expect(Object.keys(ticked.checks)).toEqual(["01234567"]);
    expect(ticked.checks["01234567"].crm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const got = await (await handle(new Request("https://x/api/accounts", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(Object.keys(got.checks)).toEqual(["01234567"]);
    expect((await (await post({ company_number: "01234567", crm_checked: false })).json()).checks).toEqual({});
  });

  it("keeps a personalised message he sent (email or LinkedIn) as its own record, and takes it off", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", personal_sent: "phone" })).status).toBe(400);
    const sent = (await (await post({ company_number: "01234567", personal_sent: "linkedin" })).json()).checks["01234567"];
    expect(sent.personal).toBe("linkedin");
    expect(sent.personal_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await (await post({ company_number: "01234567", personal_sent: null })).json()).checks).toEqual({});
  });

  it("keeps the Simplified dash's review (open lead / added to mine / owned abroad) beside the CRM tick", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", review: "client" })).status).toBe(400);
    await post({ company_number: "01234567", crm_checked: true });
    const marked = (await (await post({ company_number: "01234567", review: "abroad" })).json()).checks["01234567"];
    expect(marked.review).toBe("abroad");
    expect(marked.crm).toBeTruthy();                                       // the CRM tick is kept
    const cleared = (await (await post({ company_number: "01234567", crm_checked: false })).json()).checks["01234567"];
    expect(cleared).toEqual({ review: "abroad", review_at: marked.review_at });   // and the review survives the tick going
    expect((await (await post({ company_number: "01234567", review: null })).json()).checks).toEqual({});
  });

  it("keeps the Niche search's requests and serves them with the workflow's results and the lookalikes", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = () => handle(new Request("https://x/api/accounts?view=search", { headers: { authorization: "Bearer s3cret" } }), opts);
    expect((await post({ niche_search: "  " })).status).toBe(400);
    expect((await post({ niche_search: "x".repeat(201) })).status).toBe(400);
    const first = (await (await post({ niche_search: "  Marble,   granite " })).json()).searches;
    expect(first).toHaveLength(1);
    expect(first[0].text).toBe("Marble, granite");
    const again = (await (await post({ niche_search: "marble, GRANITE" })).json()).searches;   // the same search: asked again
    expect(again).toHaveLength(1);
    expect(again[0].asked_at >= first[0].asked_at).toBe(true);
    await post({ niche_search: "saffron" });
    s.blobs.search_results = { made_at: "x", results: { [first[0].id]: { text: "Marble, granite", rows: [{ company_number: "01" }] } } };
    s.blobs.lookalikes = { made_at: "y", items: [{ company_number: "02", like: "01" }] };
    const got = await (await view()).json();
    expect(got.searches.map((x) => x.text)).toEqual(["saffron", "Marble, granite"]);
    expect(got.results[first[0].id].rows).toHaveLength(1);
    expect(got.lookalikes.items[0].company_number).toBe("02");
    expect((await post({ niche_search_again: "nope" })).status).toBe(400);
    const left = (await (await post({ niche_search_remove: first[0].id })).json()).searches;
    expect(left.map((x) => x.text)).toEqual(["saffron"]);
  });

  it("freezes the week's send-out batch once, swaps a company for the next and marks the gifts sent", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = async () => (await (await handle(new Request("https://x/api/accounts?view=sendout", { headers: { authorization: "Bearer s3cret" } }), opts)).json()).batches;
    expect(await view()).toEqual([]);
    expect((await post({ sendout: { week: "26 Nov", companies: ["01234567"] } })).status).toBe(400);
    expect((await post({ sendout: { week: "2026-11-25", companies: ["not a number"] } })).status).toBe(400);
    expect((await post({ sendout: { week: "2026-11-25", companies: Array(31).fill("01234567") } })).status).toBe(400);
    await post({ sendout: { week: "2026-11-25", companies: ["01234567", "07654321"] } });
    await post({ sendout: { week: "2026-11-25", companies: ["99999999"] } });   // another device, same week: the first batch stays
    await post({ sendout: { week: "2026-11-18", companies: ["11111111"] } });
    let batches = await view();
    expect(batches.map((b) => b.week)).toEqual(["2026-11-25", "2026-11-18"]);
    expect(batches[0].companies).toEqual(["01234567", "07654321"]);
    await post({ sendout_swap: { week: "2026-11-25", out: "01234567", in: "22222222" } });
    batches = await view();
    expect(batches[0].companies).toEqual(["22222222", "07654321"]);
    expect(batches[0].skipped).toEqual(["01234567"]);
    await post({ sendout_swap: { week: "2026-11-25", out: "07654321", in: null } });   // nothing left to bring in
    expect((await view())[0].companies).toEqual(["22222222"]);
    expect((await post({ sendout_swap: { week: "2026-01-01", out: "22222222" } })).status).toBe(400);
    await post({ sendout_sent: { week: "2026-11-25", sent: true } });
    expect((await view())[0].sent_at).toBeTruthy();
    await post({ sendout_swap: { week: "2026-11-25", out: "22222222", in: "09999999" } });   // a sent batch isn't changed
    expect((await view())[0].companies).toEqual(["22222222"]);
    await post({ sendout_sent: { week: "2026-11-25", sent: false } });
    expect((await view())[0].sent_at).toBeUndefined();
    expect(JSON.stringify(s.blobs.sendout)).not.toMatch(/first_name|last_name/);   // names are typed on the page only
    // gifts sent by hand: kept in the week's hand list, apart from its picked companies
    await post({ sendout_add: { week: "2026-11-11", companies: ["03333333", "03333333"] } });
    batches = await view();
    expect(batches.find((b) => b.week === "2026-11-11")).toMatchObject({ companies: [], hand: ["03333333"] });
    await post({ sendout_add: { week: "2026-11-25", companies: ["04444444"] } });
    expect((await view()).find((b) => b.week === "2026-11-25")).toMatchObject({ companies: ["22222222"], hand: ["04444444"] });
    // a week with only hand-sent gifts still gets its batch picked, without them
    await post({ sendout: { week: "2026-11-11", companies: ["03333333", "05555555"] } });
    expect((await view()).find((b) => b.week === "2026-11-11")).toMatchObject({ companies: ["05555555"], hand: ["03333333"] });
    await post({ sendout: { week: "2026-11-11", companies: ["06666666"] } });   // then the first pick stands
    expect((await view()).find((b) => b.week === "2026-11-11").companies).toEqual(["05555555"]);
    // a batch saved by hand before the hand list reads as hand-sent
    s.blobs.sendout = { batches: [{ week: "2026-10-28", picked_at: "x", companies: ["07777777"], sent_at: "x", by_hand: true }] };
    await post({ sendout_add: { week: "2026-10-28", companies: ["08888888"] } });
    expect((await view())[0]).toMatchObject({ companies: [], hand: ["07777777", "08888888"] });
    // logged by mistake: back off the hand list (and pickable again if a swap took it out); a week left empty goes
    s.blobs.sendout.batches.push({ week: "2026-10-21", companies: ["09999999"], skipped: ["08888888"] });
    await post({ sendout_unhand: { week: "2026-10-28", company: "08888888" } });
    expect((await view()).find((b) => b.week === "2026-10-21").skipped).toEqual([]);
    expect((await view()).find((b) => b.week === "2026-10-28").hand).toEqual(["07777777"]);
    await post({ sendout_unhand: { week: "2026-10-28", company: "07777777" } });
    expect((await view()).some((b) => b.week === "2026-10-28")).toBe(false);
    expect((await post({ sendout_unhand: { week: "2026-01-07", company: "07777777" } })).status).toBe(400);
    // his whole sent list in one paste: hand lists keep only those (the rest back, pickable again), missing ones added
    s.blobs.sendout = { batches: [
      { week: "2026-11-25", companies: ["01000001"], skipped: ["03000003"], hand: ["02000002", "03000003", "04000004"] },
      { week: "2026-11-11", companies: [], hand: ["05000005"] },
      { week: "2026-11-18", companies: ["06000006"], sent_at: "x" },
    ] };
    await post({ sendout_hand_exactly: { week: "2026-11-25", companies: ["02000002", "05000005", "07000007"] } });
    const after = await view();
    expect(after.find((b) => b.week === "2026-11-25")).toMatchObject({ companies: ["01000001"], hand: ["02000002", "07000007"], skipped: [] });
    expect(after.find((b) => b.week === "2026-11-11").hand).toEqual(["05000005"]);
    expect(after.find((b) => b.week === "2026-11-18")).toMatchObject({ companies: ["06000006"], sent_at: "x" });   // a sent week stays
    expect((await post({ sendout_hand_exactly: { week: "2026-11-25", companies: [] } })).status).toBe(400);
    expect((await post({ sendout_add: { week: "2026-11-25", companies: [] } })).status).toBe(400);
  });

  it("saves a checked send-to address per company, kept through every batch change", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = async () => (await (await handle(new Request("https://x/api/accounts?view=sendout", { headers: { authorization: "Bearer s3cret" } }), opts)).json());
    await post({ sendout: { week: "2026-12-02", companies: ["01234567"] } });
    const address = { company_name: "ACME Ltd", address_1: "2nd Floor, 5 Mill Lane", postcode: "YO1 1AA", city: "York", note: "their website" };
    expect((await post({ sendout_address: { company: "01234567", address } })).status).toBe(200);
    expect((await view()).addresses["01234567"]).toMatchObject(address);
    await post({ sendout_swap: { week: "2026-12-02", out: "01234567", in: "07654321" } });   // a batch change keeps the addresses
    const after = await view();
    expect(after.batches[0].companies).toEqual(["07654321"]);
    expect(after.addresses["01234567"].address_1).toBe("2nd Floor, 5 Mill Lane");
    expect((await post({ sendout_address: { company: "01234567", address: { address_1: "x" } } })).status).toBe(400);   // no postcode
    expect((await post({ sendout_address: { company: "nope", address } })).status).toBe(400);
    expect((await post({ sendout_address: { company: "01234567", address: { ...address, city: "y".repeat(61) } } })).status).toBe(400);
    await post({ sendout_address: { company: "01234567", address: null } });   // back to the registered office
    expect((await view()).addresses).toEqual({});
    expect((await view()).batches[0].companies).toEqual(["07654321"]);
  });

  it("keeps the good leads he targets, one press on and one off", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = async () => (await (await handle(new Request("https://x/api/accounts?view=targets", { headers: { authorization: "Bearer s3cret" } }), opts)).json()).targets;
    expect(await view()).toEqual({});
    await post({ target: { company: "01234567", on: true } });
    const first = (await view())["01234567"];
    expect(first).toBeTruthy();
    await post({ target: { company: "01234567", on: true } });   // pressed again while on: keeps when it was targeted
    expect((await view())["01234567"]).toBe(first);
    await post({ target: { company: "01234567", on: false } });
    expect(await view()).toEqual({});
    expect((await post({ target: { company: "nope", on: true } })).status).toBe(400);
    expect((await post({ target: { company: "01234567" } })).status).toBe(400);
  });

  it("saves his parent-check answers by month, one a company, and clears one on Unchecked", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = async () => (await (await handle(new Request("https://x/api/accounts?view=parent_checks", { headers: { authorization: "Bearer s3cret" } }), opts)).json()).months;
    expect(await view()).toEqual({});
    await post({ parent_check: { company: "01234567", month: "2026-12", answer: "right", parent: "Acme Macchine S.p.A.", label: "Family / person-owned group" } });
    await post({ parent_check: { company: "07654321", month: "2026-12", answer: "type" } });
    let months = await view();
    expect(Object.keys(months["2026-12"])).toEqual(["01234567", "07654321"]);
    expect(months["2026-12"]["01234567"]).toMatchObject({ answer: "right", parent: "Acme Macchine S.p.A." });
    await post({ parent_check: { company: "07654321", month: "2026-12", answer: "" } });
    months = await view();
    expect(Object.keys(months["2026-12"])).toEqual(["01234567"]);
    expect((await post({ parent_check: { company: "01234567", month: "Dec", answer: "right" } })).status).toBe(400);
    expect((await post({ parent_check: { company: "01234567", month: "2026-12", answer: "maybe" } })).status).toBe(400);
  });

  it("keeps the sheet from his base as company numbers only, replaced whole by each paste", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const view = async () => (await (await handle(new Request("https://x/api/accounts?view=base", { headers: { authorization: "Bearer s3cret" } }), opts)).json()).base;
    expect(await view()).toEqual({ numbers: [], at: "" });
    expect((await post({ base_set: ["01234567", "sc123456", "01234567"] })).status).toBe(200);
    expect((await view()).numbers).toEqual(["01234567", "SC123456"]);
    await post({ base_set: ["07654321"] });
    expect((await view()).numbers).toEqual(["07654321"]);
    expect((await post({ base_set: [{ name: "Sam Whitfield" }] })).status).toBe(400);   // numbers only, never a person
    expect((await post({ base_set: "ACME" })).status).toBe(400);
  });

  it("saves many marks in one request without losing any", async () => {
    const s = memory();
    s.blobs.checks = { "00000001": { crm: "2026-11-01" } };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const send = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const res = await send({ marks: [{ company_number: "00000001", review: "mine" }, { company_number: "00000002", review: "open" },
      { company_number: "00000003", verdict: "not_fit", reason: "No real FX" }, { company_number: "00000004", verdict: "good" }] });
    expect(res.status).toBe(200);
    expect(s.blobs.checks["00000001"]).toMatchObject({ crm: "2026-11-01", review: "mine" });   // the CRM tick kept
    expect(s.blobs.checks["00000002"].review).toBe("open");
    expect(s.blobs.verdicts["00000003"]).toMatchObject({ verdict: "not_fit", reason: "No real FX" });
    expect(s.blobs.verdicts["00000004"].verdict).toBe("good");
    expect((await send({ marks: [{ company_number: "00000001", review: "maybe" }] })).status).toBe(400);
    expect((await send({ marks: [{ company_number: "00000001", verdict: "not_fit", reason: "client" }] })).status).toBe(400);
    expect((await send({ marks: [] })).status).toBe(400);
    // a whole list pasted at once (Zac, 2 Dec 2026) is tagged bulk; his own click on the company later drops the tag
    await send({ marks: [{ company_number: "00000005", review: "open" }, { company_number: "00000006", verdict: "not_fit", reason: "Too small" }], bulk: true });
    expect(s.blobs.checks["00000005"]).toMatchObject({ review: "open", bulk: true });
    expect(s.blobs.verdicts["00000006"]).toMatchObject({ verdict: "not_fit", bulk: true });
    await send({ company_number: "00000005", review: "mine" });
    expect(s.blobs.checks["00000005"].bulk).toBeUndefined();
    await send({ marks: [{ company_number: "00000005", review: "open" }] });
    expect(s.blobs.checks["00000005"].bulk).toBeUndefined();   // a plain paste stays his own
    // undoing a paste (Zac, 2 Dec 2026: a list with no heading went in as Added to mine): each mark goes back to the one it replaced
    // the marks above were saved moments ago — date them earlier so they can't share the paste's time in this fast test
    for (const c of Object.values(s.blobs.checks)) if (c.review_at) c.review_at = "2026-11-01T09:00:00.000Z";
    for (const v of Object.values(s.blobs.verdicts)) if (v.at) v.at = "2026-11-01T09:00:00.000Z";
    s.blobs.checks["00000007"] = { review: "skip", review_at: "2026-12-01T09:00:00.000Z" };
    s.blobs.verdicts["00000008"] = { verdict: "not_fit", reason: "Too small", at: "2026-12-01T09:00:00.000Z" };
    const pasted = await (await send({ marks: [{ company_number: "00000007", review: "mine" }, { company_number: "00000009", review: "mine" },
      { company_number: "00000008", verdict: "good" }], bulk: true })).json();
    const at = pasted.checks["00000009"].review_at;
    expect(pasted.checks["00000007"]).toMatchObject({ review: "mine", bulk: true, bulk_was: { review: "skip" } });
    const undone = await (await send({ undo_pastes: [at] })).json();
    expect(undone.undone).toBe(3);
    expect(s.blobs.checks["00000007"]).toEqual({ review: "skip", review_at: "2026-12-01T09:00:00.000Z" });
    expect(s.blobs.checks["00000009"]).toBeUndefined();
    expect(s.blobs.verdicts["00000008"]).toMatchObject({ verdict: "not_fit", reason: "Too small" });
    expect(s.blobs.checks["00000002"].review).toBe("open");   // marks from other times untouched
    expect((await send({ undo_pastes: ["yesterday"] })).status).toBe(400);
  });

  it("serves one company's corporate structure from its shard, names only for its own companies (Zac, 2 Dec 2026)", async () => {
    const data = { companies: { "01234567": { up: [["00000010", "ACME UK HOLDINGS LIMITED", 0]], abroad: [["ACME AG", "Germany"]],
      subs: [["00000013", 1, "01234567"]], sisters: ["00000012"] } },
      nodes: { "00000010": ["ACME UK HOLDINGS LIMITED", "active", "GROUP", "70100"], "00000013": ["ACME TRADING LIMITED", "active", "FULL", "46420"],
        "00000012": ["ACME SISTER LIMITED", "dissolved", "", ""], "99999999": ["SOMEONE ELSE LIMITED", "active", "", ""] } };
    const shards = splitStructures(data);
    expect(shards).toHaveLength(16);
    const entry = shards[detailShard("01234567")]["01234567"];
    expect(Object.keys(entry.nodes).sort()).toEqual(["00000010", "00000012", "00000013"]);   // not another company's
    const s = memory();
    shards.forEach((sh, i) => { s.blobs[`${STRUCTURE_PREFIX}${i}`] = sh; });
    const opts = { password: "s3cret", store: s, delay: 0 };
    const got = await (await handle(new Request("https://x/api/accounts?view=structure&company=01234567", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(got.structure).toMatchObject({ abroad: [["ACME AG", "Germany"]], sisters: ["00000012"] });
    const none = await (await handle(new Request("https://x/api/accounts?view=structure&company=07654321", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(none.structure).toBeNull();
  });

  it("keeps Zac's verdicts (good / not a fit with a listed reason) and returns them with the list", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", verdict: "client" })).status).toBe(400);
    expect((await post({ company_number: "01234567", verdict: "not_fit", reason: "Already banks with us" })).status).toBe(400);
    const v = await (await post({ company_number: "01234567", verdict: "not_fit", reason: "Too small" })).json();
    expect([v.verdicts["01234567"].verdict, v.verdicts["01234567"].reason]).toEqual(["not_fit", "Too small"]);
    const got = await (await handle(new Request("https://x/api/accounts", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(Object.keys(got.verdicts)).toEqual(["01234567"]);
    expect((await (await post({ company_number: "01234567", verdict: null })).json()).verdicts).toEqual({});
  });

  it("rates a good lead 1–4: with the verdict, or on its own for a listed lead, without moving when it was judged", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }, { company_number: "07654321", company_name: "B LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", verdict: "good", rating: 5 })).status).toBe(400);
    expect((await post({ company_number: "01234567", verdict: "good", rating: "3" })).status).toBe(400);
    const first = (await (await post({ company_number: "01234567", verdict: "good", rating: 2 })).json()).verdicts["01234567"];
    expect(first).toMatchObject({ verdict: "good", rating: 2 });
    const again = (await (await post({ company_number: "01234567", rating: 3 })).json()).verdicts["01234567"];
    expect(again).toMatchObject({ verdict: "good", rating: 3, at: first.at });   // re-rated: still judged when it was
    const kept = (await (await post({ company_number: "01234567", verdict: "good" })).json()).verdicts["01234567"];
    expect([kept.rating, kept.at]).toEqual([3, first.at]);   // Good lead again keeps its rating and its time
    // a lead on a list has no verdict: the rating sits on its own, and isn't a verdict
    const solo = (await (await post({ company_number: "07654321", rating: 1 })).json()).verdicts["07654321"];
    expect(solo.verdict).toBeUndefined();
    expect(solo.rating).toBe(1);
    expect((await (await post({ company_number: "07654321", rating: null })).json()).verdicts["07654321"]).toBeUndefined();
    expect((await post({ company_number: "07654321", rating: 0 })).status).toBe(400);
    expect((await post({ marks: [{ company_number: "07654321", verdict: "good", rating: 3 }] })).status).toBe(200);
    expect(s.blobs.verdicts["07654321"]).toMatchObject({ verdict: "good", rating: 3 });
  });

  it("keeps a good lead's points of contact (the kinds only) with its verdict, or changed on their own", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", verdict: "good", rating: 4, contacts: "sam@acme.example" })).status).toBe(400);
    const first = (await (await post({ company_number: "01234567", verdict: "good", rating: 4, contacts: "email_phones" })).json()).verdicts["01234567"];
    expect(first).toMatchObject({ verdict: "good", rating: 4, contacts: "email_phones" });
    const kept = (await (await post({ company_number: "01234567", verdict: "good", rating: 3 })).json()).verdicts["01234567"];
    expect([kept.rating, kept.contacts, kept.at]).toEqual([3, "email_phones", first.at]);
    const changed = (await (await post({ company_number: "01234567", contacts: "email" })).json()).verdicts["01234567"];
    expect(changed).toMatchObject({ verdict: "good", rating: 3, contacts: "email" });
    expect((await (await post({ company_number: "01234567", contacts: null })).json()).verdicts["01234567"].contacts).toBeUndefined();
    expect((await post({ company_number: "01234567", contacts: "lots" })).status).toBe(400);
    expect((await (await post({ company_number: "01234567", verdict: "not_fit", contacts: "email" })).json()).verdicts["01234567"].contacts).toBeUndefined();
  });

  it("keeps Zac's call / chocolate-mailing / email lists, one list a company", async () => {
    const s = memory();
    s.blobs.latest = { rows: [{ company_number: "01234567", company_name: "A LTD" }] };
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    expect((await post({ company_number: "01234567", list: "spam" })).status).toBe(400);
    await post({ company_number: "01234567", list: "call" });
    const moved = await (await post({ company_number: "01234567", list: "post" })).json();
    expect(moved.lists["01234567"].list).toBe("post");
    const parked = await (await post({ company_number: "01234567", list: "post", missing: true })).json();
    expect([parked.lists["01234567"].missing, parked.lists["01234567"].at]).toEqual([true, moved.lists["01234567"].at]);
    const got = await (await handle(new Request("https://x/api/accounts", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(Object.keys(got.lists)).toEqual(["01234567"]);
    expect((await post({ company_number: "01234567", sequence: { start: "nope" } })).status).toBe(400);
    const seq = await (await post({ company_number: "01234567", sequence: { start: "2026-11-11", gift: "2026-11-05", done: { 1: "2026-11-11" } } })).json();
    expect(seq.lists["01234567"].seq.done).toEqual({ 1: "2026-11-11" });
    const kept = await (await post({ company_number: "01234567", list: "email" })).json();
    expect(kept.lists["01234567"].seq.start).toBe("2026-11-11");   // moving list keeps the sequence
    expect((await (await post({ company_number: "01234567", list: null })).json()).lists).toEqual({});
  });

  it("serves the alerts and the leads they found", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const view = (auth) => handle(new Request("https://x/api/accounts?view=alerts", { headers: { authorization: auth } }), opts);
    expect(await (await view("Bearer s3cret")).json()).toEqual({ items: [], discoveries: [] });
    s.blobs.alerts = { made_at: "x", count: 1, items: [{ id: "a", kind: "new_fd", hot: true }] };
    s.blobs.discoveries = { rows: [{ company_number: "09999999" }] };
    const body = await (await view("Bearer s3cret")).json();
    expect([body.count, body.items[0].kind, body.discoveries.length]).toEqual([1, "new_fd", 1]);
    expect((await view("Bearer nope")).status).toBe(401);
  });

  it("keeps the filings list's Call today candidates and serves them", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const calls = filingsCalls([
      { company_number: "01", turnover_gbp: "30000000", filed_fx_score: 60, rank_score: 60, fx_gain_loss_gbp: "-1000" },
      { company_number: "02", turnover_gbp: "30000000", filed_fx_score: 90, rank_score: 90, triggers: "new charge (2026-08)" },
      { company_number: "03", turnover_gbp: "30000000", filed_fx_score: 90, fx_gain_loss_gbp: "5000" },          // no loss, no trigger
      { company_number: "04", turnover_gbp: "500000000", filed_fx_score: 90, triggers: "x" },                      // above the band
      { company_number: "05", turnover_gbp: "30000000", filed_fx_score: 40, triggers: "x" },                       // weak proof
    ]);
    expect(calls.map((r) => r.company_number)).toEqual(["02", "01"]);
    s.blobs["filings/calls"] = { made_at: "x", count: 2, rows: calls };
    const res = await handle(new Request("https://x/api/accounts?view=calls", { headers: { authorization: "Bearer s3cret" } }), opts);
    expect((await res.json()).count).toBe(2);
  });

  it("keeps the Email generator's companies on the site: add, edit, reset, remove", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const row = { company_number: "01234567", company_name: "A LTD", fx_mentions: ["not kept"], finance_contact: "Jane Smith" };
    let res = await handle(post({ company_number: "01234567", email: { row } }), opts);
    expect(res.status).toBe(200);
    expect(s.blobs.emails["01234567"]).toMatchObject({ row: { company_name: "A LTD", finance_contact: "Jane Smith" }, text: null });
    expect(s.blobs.emails["01234567"].row.fx_mentions).toBeUndefined();
    await handle(post({ company_number: "01234567", email: { text: "Hi Jane" } }), opts);
    expect(s.blobs.emails["01234567"]).toMatchObject({ text: "Hi Jane", row: { company_name: "A LTD" } });
    await handle(post({ company_number: "01234567", email: { text: null } }), opts);
    expect(s.blobs.emails["01234567"].text).toBe(null);
    expect((await handle(post({ company_number: "01234567", email: { text: 5 } }), opts)).status).toBe(400);
    expect((await handle(post({ company_number: "bad", email: null }), opts)).status).toBe(400);
    await handle(post({ company_number: "01234567", email: null }), opts);
    expect(s.blobs.emails).toEqual({});
    expect((await handle(post({ company_number: "01234567", email: null }, "Bearer nope"), opts)).status).toBe(401);
    const many = Array.from({ length: 105 }, (_, i) => i).reduce((e, i) =>
      applyEmail(e, String(i).padStart(8, "0"), { row: { company_name: `C${i}` } }, `2026-11-08T00:${String(i % 60).padStart(2, "0")}:${String(Math.floor(i / 60)).padStart(2, "0")}Z`), {});
    expect(Object.keys(many)).toHaveLength(100);
  });

  it("records each workflow's last outcome and when it last worked", () => {
    let st = recordStatus({}, "finder", { at: "2026-11-08T20:00:00Z", state: "ok" });
    st = recordStatus(st, "finder", { at: "2026-11-09T20:00:00Z", state: "failed", run: "https://github.com/x" });
    expect(st.jobs.finder).toEqual({ at: "2026-11-09T20:00:00Z", state: "failed", run: "https://github.com/x", last_ok: "2026-11-08T20:00:00Z" });
  });

  it("files a filing under the month it was filed", () => {
    expect([filingsMonth("2026-11-04"), filingsMonth("September 2026"), filingsMonth("")]).toEqual(["2026-11", "2026-09", "unknown"]);
  });

  it("saves, returns and deletes a company's notes", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const res = await handle(post({ company_number: "01234567", notes: "  Spoke to FD, call back Jan  " }), opts);
    expect((await res.json()).notes["01234567"].text).toBe("Spoke to FD, call back Jan");
    expect(s.blobs.contacted).toBe(null);                      // a note doesn't touch the contacted marks
    expect((await (await handle(get("Bearer s3cret"), opts)).json()).notes["01234567"].text).toBe("Spoke to FD, call back Jan");
    await handle(post({ company_number: "01234567", notes: "" }), opts);
    expect(s.blobs.notes).toEqual({});
    expect((await handle(post({ company_number: "01234567", notes: "x".repeat(4001) }), opts)).status).toBe(400);
  });

  it("logs touches by channel, a reply and a chosen follow-up date", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    await handle(post({ company_number: "01234567", contacted: true, channel: "phone" }), opts);
    await handle(post({ company_number: "01234567", contacted: true, channel: "email" }), opts);
    await handle(post({ company_number: "01234567", follow_up_at: "2026-11-05" }), opts);
    const res = await handle(post({ company_number: "01234567", response: "replied" }), opts);
    const mark = (await res.json()).contacted["01234567"];
    expect(mark.touches.map((t) => t.channel)).toEqual(["phone", "email"]);
    expect([mark.follow_up_at, mark.response]).toEqual(["2026-11-05", "replied"]);
    expect((await handle(post({ company_number: "01234567", channel: "fax", contacted: true }), opts)).status).toBe(400);
    expect((await handle(post({ company_number: "01234567", response: "maybe" }), opts)).status).toBe(400);
  });

  it("refuses a bad contacted mark, and any mark without the password", async () => {
    const s = memory();
    for (const body of [{ company_number: "../x", contacted: true }, { company_number: "01234567" }, {}]) {
      expect((await handle(post(body), { password: "s3cret", store: s, delay: 0 })).status).toBe(400);
    }
    expect((await handle(post({ company_number: "01234567", contacted: true }, "Bearer no"), { password: "s3cret", store: s, delay: 0 })).status).toBe(401);
    expect(s.blobs.contacted).toBe(null);
  });
});

describe("markFirstSeen", () => {
  it("keeps when each company first appeared, so only the latest scan's additions are new", () => {
    const old = { made_at: "2026-10-27", rows: [{ company_number: "01", first_seen: "2026-10-01" }, { company_number: "02" }] };
    const next = { made_at: "2026-10-28", rows: [{ company_number: "01" }, { company_number: "02" }, { company_number: "03" }] };
    expect(markFirstSeen(old, next).rows.map((r) => r.first_seen)).toEqual(["2026-10-01", "2026-10-27", "2026-10-28"]);
    expect(markFirstSeen(null, next).rows.every((r) => r.first_seen === "2026-10-28")).toBe(true);
  });
});

describe("The nightly list keeps every company Zac has marked", () => {
  const row = (n) => ({ company_number: n });
  it("carries a marked company the night didn't re-check, and after a stopped night every company", () => {
    const previous = ["01", "02", "03", "04"].map(row);
    const fresh = ["01", "05"].map(row);
    const marked = new Set(["03", "09"]);
    expect(carryOver(previous, fresh, { marked }).map((r) => r.company_number)).toEqual(["03"]);
    expect(carryOver(previous, fresh, { carry: true, marked }).map((r) => r.company_number)).toEqual(["02", "03", "04"]);
    expect(carryOver([], fresh, { marked })).toEqual([]);
  });

  it("leaves out the lowest-ranked to fit the store item, never a marked one", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(String(i).padStart(2, "0")));
    const size = (rs) => rs.length * 100;
    const fit = trimToFit(rows, 650, size, new Set(["09", "08"]));
    expect(fit.rows.map((r) => r.company_number)).toEqual(["00", "01", "02", "03", "08", "09"]);   // 07, 06, 05, 04 went
    expect(fit.trimmed).toBe(4);
    expect(trimToFit(rows, 5000, size).trimmed).toBe(0);
    // nothing left that may go: stops rather than dropping a marked company
    expect(trimToFit(rows.slice(0, 2), 50, size, new Set(["00", "01"])).rows).toHaveLength(2);
  });

  it("knows every company with a mark of any kind", async () => {
    const items = { contacted: { "01": {} }, verdicts: { "02": { rating: 2 } }, checks: { "03": { review: "skip" } }, lists: { "04": { list: "call" } },
                    notes: { "05": { text: "x" } }, emails: { "06": { text: "y" } } };
    const store = { get: async (key) => items[key] ?? null };
    expect([...(await markedCompanies(store))].sort()).toEqual(["01", "02", "03", "04", "05", "06"]);
  });
});

describe("The Accounts list in parts, past one store item", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ company_number: String(i).padStart(2, "0"), name: "x".repeat(50) }));
  it("splits a big list in rank order and puts it back together; a list that fits stays one item", async () => {
    const pieces = splitList({ made_at: "m", count: 10, rows }, { maxBytes: 400 });
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces[0]).toMatchObject({ made_at: "m", count: 10, parts: pieces.length });
    expect(pieces.flatMap((p) => p.rows).map((r) => r.company_number)).toEqual(rows.map((r) => r.company_number));
    const stored = { latest: pieces[0], ...Object.fromEntries(pieces.slice(1).map((p, i) => [`latest/${i + 1}`, p])) };
    const back = await readList(async (k) => stored[k] ?? null);
    expect(back.rows.map((r) => r.company_number)).toEqual(rows.map((r) => r.company_number));
    expect(splitList({ made_at: "m", rows: rows.slice(0, 2) }, { maxBytes: 400 })).toEqual([{ made_at: "m", rows: rows.slice(0, 2) }]);
    expect(await readList(async () => null)).toBeNull();
    // a part missing from the store: the best-ranked first part still comes back
    expect((await readList(async (k) => (k === "latest" ? stored.latest : null))).rows).toEqual(stored.latest.rows);
  });

  it("hands the page each part past the first as stored", async () => {
    const s = memory();
    s.blobs["latest/1"] = JSON.stringify({ part: 1, rows: [{ company_number: "09" }] });
    const ask = (n) => handle(new Request(`https://x/api/accounts?view=part&n=${n}`, { headers: { authorization: "Bearer s3cret" } }),
                              { password: "s3cret", store: s, delay: 0 });
    expect((await (await ask(1)).json()).rows).toEqual([{ company_number: "09" }]);
    expect((await (await ask(2)).json()).rows).toEqual([]);   // none stored: an empty part
    expect((await ask(0)).status).toBe(400);
    expect((await ask(9)).status).toBe(400);
    const locked = await handle(new Request("https://x/api/accounts?view=part&n=1"), { password: "s3cret", store: s, delay: 0 });
    expect(locked.status).toBe(401);
  });
});

describe("Alert banner summary", () => {
  it("lists the last 7 days' hot alerts, newest first, and counts the last day's", () => {
    const now = new Date("2026-11-14T12:00:00Z");
    const items = [{ at: "2026-11-14T09:00:00", hot: true, title: "Changed bank", company_number: "01" },
      { at: "2026-11-13T09:00:00", hot: false, title: "New director", company_number: "02" },
      { at: "2026-11-01T09:00:00", hot: true, title: "Old", company_number: "03" },
      { at: "2026-11-12T09:00:00", hot: true, title: "Funding round likely", company_number: "04", company_name: "ACME" }];
    const s = alertsSummary(items, now);
    expect(s.hot.map((a) => a.title)).toEqual(["Changed bank", "Funding round likely"]);
    expect(s.day).toBe(1);
  });
});

describe("List slimmed: long text in detail items", () => {
  it("splits the evidence and other long text into shards by company number, and serves one company's", async () => {
    const { splitDetails, detailShard, DETAILS_PREFIX } = await import("../api/accounts.mjs");
    const rows = [{ company_number: "01234567", company_name: "A LTD", fx_forwards: "to buy US$4m", fx_forwards_evidence: "\"The forwards…\" (p23)",
      all_directors: "Jo Bloggs", turnover_gbp: "40000000" }, { company_number: "SC123456", company_name: "B LTD" }];
    const { rows: slim, shards } = splitDetails(rows);
    expect(slim[0]).toEqual({ company_number: "01234567", company_name: "A LTD", fx_forwards: "to buy US$4m", turnover_gbp: "40000000" });
    expect(shards[detailShard("01234567")]["01234567"]).toEqual({ fx_forwards_evidence: "\"The forwards…\" (p23)", all_directors: "Jo Bloggs" });
    expect(shards.flatMap((s) => Object.keys(s))).toEqual(["01234567"]);
    const items = { [`${DETAILS_PREFIX}${detailShard("01234567")}`]: shards[detailShard("01234567")] };
    const store = () => ({ get: async (k) => items[k] ?? null, set: async () => {} });
    const res = await handle(new Request("https://x/api/accounts?view=details&company=01234567", { headers: { authorization: "Bearer pw" } }),
      { password: "pw", store, delay: 0 });
    expect((await res.json()).details.all_directors).toBe("Jo Bloggs");
  });
});

describe("/api/accounts?view=moments (Today's Moments (Excel))", () => {
  it("serves the day's moments behind the password, the handled ones left out", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const s = memory();
    s.blobs.alerts = { items: [{ kind: "new_fd", at: `${today}T07:00:00`, company_number: "01234567", company_name: "ACME LTD", title: "New finance director appointed" },
      { kind: "hiring_fd", at: `${today}T07:00:00`, company_number: "07654321", company_name: "BETA LTD", title: "Hiring a finance director" }] };
    s.blobs["feed/all"] = { rows: [{ company_number: "01234567", company_name: "ACME LTD", lead_score: 70 }] };
    s.blobs.verdicts = { "07654321": { verdict: "not_fit" } };
    const opts = { password: "s3cret", store: s, delay: 0 };
    expect((await handle(new Request("https://x/api/accounts?view=moments"), opts)).status).toBe(401);
    const body = await (await handle(new Request("https://x/api/accounts?view=moments", { headers: { authorization: "Bearer s3cret" } }), opts)).json();
    expect(body.rows.map((r) => [r.company_number, r.moment, r.lead_score])).toEqual([["01234567", "New finance director", 70]]);
  });
});

describe("/api/accounts send-out: add more, take one off Sent out (9 Dec 2026)", () => {
  it("adds the next best to an unsent week (up to 60) and takes a company out of a week marked sent", async () => {
    const s = memory();
    const opts = { password: "s3cret", store: s, delay: 0 };
    const post = (body) => handle(new Request("https://x/api/accounts", { method: "POST", headers: { authorization: "Bearer s3cret" }, body: JSON.stringify(body) }), opts);
    const first = Array.from({ length: 30 }, (_, i) => String(10000000 + i));
    await post({ sendout: { week: "2026-12-02", companies: first } });
    const more = Array.from({ length: 30 }, (_, i) => String(20000000 + i));
    const got = await (await post({ sendout_more: { week: "2026-12-02", companies: [...more, first[0]] } })).json();
    expect(got.batches.find((b) => b.week === "2026-12-02").companies).toHaveLength(60);
    expect((await post({ sendout_more: { week: "2026-12-02", companies: ["30000000"] } })).status).toBe(400);   // 60 at most
    await post({ sendout_sent: { week: "2026-12-02", sent: true } });
    expect((await post({ sendout_more: { week: "2026-12-02", companies: ["30000001"] } })).status).toBe(400);   // a sent week stays as sent
    const off = await (await post({ sendout_unsend: { week: "2026-12-02", company: first[1] } })).json();
    expect(off.batches.find((b) => b.week === "2026-12-02").companies).not.toContain(first[1]);
  });
});
