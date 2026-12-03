import { describe, expect, it } from "vitest";
import { handle } from "../api/accounts.mjs";
import { interpretDeskAI, validateDeskAIResult } from "../api/desk-ai.mjs";
const fakeResponse = (data) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
const aiResponse = (payload) => fakeResponse({ choices: [{ message: { content: JSON.stringify(payload) } }] });
const store = () => {
  const items = {};
  return { items, factory: () => ({ get: async (key) => items[key] || null, setJSON: async (key, value) => { items[key] = value; } }) };
};
const post = (text, auth = "Bearer secret") => new Request("https://example.test/api/accounts", {
  method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ assistant_interpret: text })
});
const view = () => new Request("https://example.test/api/accounts?view=desk_ai", { headers: { authorization: "Bearer secret" } });
describe("optional desk AI interpreter", () => {
  it("accepts a narrow model proposal, rejecting unsafe actions and missing dates", () => {
    expect(validateDeskAIResult({ intent: "call", company: "this lead", due: "2026-12-04" })).toEqual({ intent: "call", company: "this lead", due: "2026-12-04" });
    expect(validateDeskAIResult({ intent: "send_email", company: "this lead", due: "" })).toBeNull();
    expect(validateDeskAIResult({ intent: "follow_up", company: "this lead", due: "" })).toBeNull();
    expect(validateDeskAIResult({ intent: "call_list", company: "this lead", due: "any" }).due).toBe("");
  });
  it("never sends the lead list; only a typed instruction goes to the provider", async () => {
    let sent = null;
    const f = async (url, options) => { sent = { url, options }; return aiResponse({ intent: "call_list", company: "this lead", due: "" }); };
    expect(await interpretDeskAI("add this lead to my call list", "2026-12-03", "fake", f)).toMatchObject({ intent: "call_list" });
    expect(sent.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(sent.options.body);
    expect(body.messages.map((m) => m.content).join(" ")).not.toContain("companies_house");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.messages[1].content).toBe("add this lead to my call list");
  });
  it("is unavailable without explicit configuration and stores no prompts", async () => {
    const m = store(), options = { password: "secret", store: m.factory, delay: 0 };
    expect((await (await handle(view(), options)).json()).available).toBe(false);
    expect((await handle(post("please call today"), options)).status).toBe(503);
    expect(m.items["desk/ai-usage"]).toBeUndefined();
  });
  it("keeps model key server-side, caps requests, and never performs a write", async () => {
    const m = store(); let calls = 0;
    const options = { password: "secret", store: m.factory, delay: 0, ai: {
      enabled: true, key: "private-secret", fetcher: async () => { calls++; return aiResponse({ intent: "call", company: "this lead", due: "2026-12-04" }); }
    }};
    expect((await (await handle(view(), options)).json()).available).toBe(true);
    expect((await handle(post("call this lead tomorrow", "Bearer wrong"), options)).status).toBe(401);
    const res = await handle(post("call this lead tomorrow"), options);
    expect(res.status).toBe(200);
    expect((await res.json()).intent).toBe("call");
    expect(calls).toBe(1);
    expect(m.items["desk/tasks"]).toBeUndefined();
    expect(m.items.contacted).toBeUndefined();
    expect(m.items.lists).toBeUndefined();
    const usageKey = Object.keys(m.items).find((k) => k.startsWith("desk/ai-usage/"));
    expect(m.items[usageKey].count).toBe(1);
    m.items[usageKey].count = 20;
    expect((await handle(post("call this lead tomorrow"), options)).status).toBe(429);
  });
});
