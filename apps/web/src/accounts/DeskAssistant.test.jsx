import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DeskAssistant, { DeskReminders } from "./DeskAssistant.jsx";
const row = { company_number: "00000001", company_name: "ACME TRADING LIMITED" };
const task = { id: "t1234567890123456", company_number: row.company_number, kind: "call", due: "2026-12-03", created_at: "2026-12-03T08:00:00Z" };
describe("desk assistant user interface", () => {
  it("has a discoverable fixed assistant control without exposing anything on a locked page", () => {
    const html = renderToStaticMarkup(<DeskAssistant rows={[row]} tasks={[task]} tasksReady password="private" onApply={() => {}} onDone={() => {}} onOpen={() => {}} />);
    expect(html).toContain("Desk assistant");
    expect(html).toContain("aria-expanded=\"false\"");
    expect(html).not.toContain("private");
    expect(html).not.toContain("ACME TRADING");
  });
  it("lists scheduled work on Today with company link and Done control", () => {
    const html = renderToStaticMarkup(<DeskReminders rows={[row]} tasks={[task]} today="2026-12-03" onOpen={() => {}} onDone={() => {}} />);
    expect(html).toContain("My task reminders");
    expect(html).toContain("ACME TRADING LIMITED");
    expect(html).toContain("Done");
  });
});
