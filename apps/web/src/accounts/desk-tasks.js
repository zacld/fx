// Private dashboard task reminders. These are Zac's own actions, not CRM records or outreach.
// Store only a company number, a task kind, and a calendar date; never store a prompt or bank notes.
export const DESK_TASKS_MAX = 500;
export const TASK_KINDS = ["call", "follow_up"];
const NUMBER = /^[A-Z0-9]{8}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function validDay(value) {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const d = new Date(value + "T12:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
export function applyDeskTask(tasks = [], body = {}, at = new Date().toISOString()) {
  const previous = Array.isArray(tasks) ? tasks : [];
  if ("desk_task_remove" in body) {
    const id = body.desk_task_remove;
    if (typeof id !== "string" || !/^t[a-f0-9]{16}$/.test(id)) return { error: "invalid task id" };
    if (!previous.some((t) => t.id === id)) return { error: "task not found" };
    return { tasks: previous.filter((t) => t.id !== id) };
  }
  if ("desk_task_done" in body) {
    const { id, done } = body.desk_task_done || {};
    if (typeof id !== "string" || !/^t[a-f0-9]{16}$/.test(id) || typeof done !== "boolean") return { error: "invalid completion change" };
    if (!previous.some((t) => t.id === id)) return { error: "task not found" };
    return { tasks: previous.map((t) => t.id === id ? { ...t, ...(done ? { done_at: at } : { done_at: "" }) } : t) };
  }
  if (!("desk_task" in body)) return { error: "unknown task action" };
  const task = body.desk_task || {};
  if (!NUMBER.test(task.company_number || "") || !TASK_KINDS.includes(task.kind) || !validDay(task.due)) {
    return { error: "task needs company_number, kind (call or follow_up), and due (YYYY-MM-DD)" };
  }
  // Limit unreasonable dates. Keep existing overdue reminders, but don't create tasks years away.
  const due = Date.parse(task.due), base = Date.parse(String(at).slice(0, 10));
  if (!Number.isFinite(base) || due > base + 366 * 86400000 || due < base - 30 * 86400000) {
    return { error: "task due date must be within the past month or next year" };
  }
  const company_number = task.company_number.toUpperCase();
  if (previous.some((t) => t.company_number === company_number && t.kind === task.kind && t.due === task.due && !t.done_at)) {
    return { tasks: previous, duplicate: true };
  }
  // Completed tasks are history, not an ever-growing quota. Keep all active tasks and
  // only as many recently completed records as fit below the store cap.
  const active = previous.filter((t) => !t.done_at);
  if (active.length >= DESK_TASKS_MAX) return { error: `at most ${DESK_TASKS_MAX} active tasks; finish some first` };
  const completed = previous.filter((t) => t.done_at).sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
  const keep = [...active, ...completed.slice(0, Math.max(0, DESK_TASKS_MAX - active.length - 1))];
  const id = "t" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  return { tasks: [{ id, company_number, kind: task.kind, due: task.due, created_at: at }, ...keep] };
}
export const deskTasksDue = (tasks = [], today = "") => [...tasks]
  .filter((t) => !t.done_at && validDay(t.due) && (!today || t.due <= today))
  .sort((a, b) => a.due.localeCompare(b.due) || a.created_at.localeCompare(b.created_at));
export const deskTasksUpcoming = (tasks = [], today = "") => [...tasks]
  .filter((t) => !t.done_at && validDay(t.due) && t.due > today)
  .sort((a, b) => a.due.localeCompare(b.due) || a.created_at.localeCompare(b.created_at));
