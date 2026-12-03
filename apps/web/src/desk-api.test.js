import { describe, expect, it } from "vitest";
import { handle } from "../api/accounts.mjs";
const request = (method, body, password = "Bearer secret") => new Request("https://example.test/api/accounts", {
  method, headers: { authorization: password, ...(body ? { "content-type": "application/json" } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {})
});
const view = (password = "Bearer secret") => new Request("https://example.test/api/accounts?view=desk_tasks", { headers: { authorization: password } });
const memory = () => {
  const db = {};
  return { db, store: () => ({ get: async (key) => db[key] ?? null, setJSON: async (key, value) => { db[key] = value; } }) };
};
describe("authenticated standalone desk reminders", () => {
  it("refuses unauthenticated reads and writes", async () => {
    const mem = memory(), options = { password: "secret", store: mem.store, delay: 0 };
    expect((await handle(view("Bearer wrong"), options)).status).toBe(401);
    expect((await handle(request("POST", { desk_task: { company_number: "00000001", kind: "call", due: "2026-12-04" } }, "Bearer wrong"), options)).status).toBe(401);
    expect(mem.db["desk/tasks"]).toBeUndefined();
  });
  it("stores minimal tasks independently of contacted marks and lists", async () => {
    const mem = memory(), options = { password: "secret", store: mem.store, delay: 0 };
    const before = await (await handle(view(), options)).json();
    expect(before.tasks).toEqual([]);
    const payload = { desk_task: { company_number: "00000001", kind: "follow_up", due: "2026-12-04", note: "Never store secret" } };
    const first = await handle(request("POST", payload), options);
    expect(first.status).toBe(200);
    const tasks = (await first.json()).tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).not.toHaveProperty("note");
    expect(mem.db.contacted).toBeUndefined();
    expect(mem.db.lists).toBeUndefined();
    expect((await (await handle(view(), options)).json()).tasks).toEqual(tasks);
    expect((await (await handle(request("POST", payload), options)).json()).duplicate).toBe(true);
    expect((await (await handle(request("POST", { desk_task_done: { id: tasks[0].id, done: true } }), options)).json()).tasks[0].done_at).toBeTruthy();
    expect((await (await handle(request("POST", { desk_task_remove: tasks[0].id }), options)).json()).tasks).toEqual([]);
  });
  it("rejects malformed company ids, task types and dates", async () => {
    const mem = memory(), options = { password: "secret", store: mem.store, delay: 0 };
    for (const task of [{ company_number: "no", kind: "call", due: "2026-12-04" }, { company_number: "00000001", kind: "email", due: "2026-12-04" }, { company_number: "00000001", kind: "call", due: "2026-02-30" }]) {
      expect((await handle(request("POST", { desk_task: task }), options)).status).toBe(400);
    }
  });
});
