import { describe, expect, it } from "vitest";
import { applyDeskTask, deskTasksDue, deskTasksUpcoming, validDay } from "./desk-tasks.js";
const at = "2026-12-03T10:00:00.000Z";
describe("private desk reminders", () => {
  it("validates dates and company numbers", () => {
    expect(validDay("2026-12-31")).toBe(true);
    expect(validDay("2026-02-30")).toBe(false);
    expect(applyDeskTask([], { desk_task: { company_number: "bad", kind: "call", due: "2026-12-03" } }, at).error).toBeTruthy();
    expect(applyDeskTask([], { desk_task: { company_number: "00000001", kind: "email", due: "2026-12-03" } }, at).error).toBeTruthy();
    expect(applyDeskTask([], { desk_task: { company_number: "00000001", kind: "call", due: "2028-12-03" } }, at).error).toMatch(/date/);
  });
  it("adds a task containing only minimal fields, once", () => {
    const request = { desk_task: { company_number: "00000001", kind: "call", due: "2026-12-03", note: "SENSITIVE CRM" } };
    const first = applyDeskTask([], request, at);
    expect(first.tasks).toHaveLength(1);
    expect(first.tasks[0]).toMatchObject({ company_number: "00000001", kind: "call", due: "2026-12-03", created_at: at });
    expect(first.tasks[0]).not.toHaveProperty("note");
    expect(applyDeskTask(first.tasks, request, at)).toMatchObject({ duplicate: true, tasks: first.tasks });
  });
  it("marks tasks done and permits undo without changing contact history", () => {
    const first = applyDeskTask([], { desk_task: { company_number: "00000001", kind: "follow_up", due: "2026-12-04" } }, at);
    const id = first.tasks[0].id;
    const done = applyDeskTask(first.tasks, { desk_task_done: { id, done: true } }, at);
    expect(done.tasks[0].done_at).toBe(at);
    const undone = applyDeskTask(done.tasks, { desk_task_done: { id, done: false } }, at);
    expect(undone.tasks[0].done_at).toBe("");
    expect(applyDeskTask(undone.tasks, { desk_task_remove: id }, at).tasks).toEqual([]);
    expect(applyDeskTask([], { desk_task_remove: id }, at).error).toMatch(/not found/);
  });
  it("lists overdue and upcoming work by due date", () => {
    const tasks = [
      { id: "t1234567890123456", company_number: "00000001", kind: "call", due: "2026-12-03", created_at: at },
      { id: "t1234567890123457", company_number: "00000002", kind: "follow_up", due: "2026-12-10", created_at: at },
      { id: "t1234567890123458", company_number: "00000003", kind: "call", due: "2026-12-01", created_at: at },
    ];
    expect(deskTasksDue(tasks, "2026-12-03").map((x) => x.id)).toEqual(["t1234567890123458", "t1234567890123456"]);
    expect(deskTasksUpcoming(tasks, "2026-12-03").map((x) => x.id)).toEqual(["t1234567890123457"]);
  });
  it("does not exhaust capacity with old completed reminders", () => {
    const completed = Array.from({ length: 500 }, (_, i) => ({ id: "t" + String(i).padStart(16, "0"), company_number: "00000001", kind: "call", due: "2026-12-03", created_at: at, done_at: at }));
    const next = applyDeskTask(completed, { desk_task: { company_number: "00000002", kind: "call", due: "2026-12-04" } }, at);
    expect(next.error).toBeUndefined();
    expect(next.tasks).toHaveLength(500);
    expect(next.tasks[0]).toMatchObject({ company_number: "00000002", due: "2026-12-04" });
  });

});
