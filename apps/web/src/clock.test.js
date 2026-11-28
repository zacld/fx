import { afterEach, describe, expect, it, vi } from "vitest";
import { CLOCK, TICK_MINUTES, cronMatches, dispatch, dueBetween, tick } from "../clock/worker.mjs";

const at = (iso) => new Date(iso);

describe("The clock: GitHub's late schedules started on time", () => {
  it("reads the workflows' cron times in UTC", () => {
    expect(cronMatches("43 19 * * *", at("2026-11-28T19:43:00Z"))).toBe(true);
    expect(cronMatches("43 19 * * *", at("2026-11-28T19:44:00Z"))).toBe(false);
    expect(cronMatches("17 */3 * * *", at("2026-11-28T03:17:00Z"))).toBe(true);
    expect(cronMatches("17 */3 * * *", at("2026-11-28T04:17:00Z"))).toBe(false);
    expect(cronMatches("23 9 * * 2-6", at("2026-12-01T09:23:00Z"))).toBe(true);    // a Tuesday
    expect(cronMatches("23 9 * * 2-6", at("2026-11-29T09:23:00Z"))).toBe(false);   // a Sunday
    expect(cronMatches("0 5 * * 1-5", at("2026-11-30T05:00:00Z"))).toBe(true);     // a Monday
    expect(cronMatches("7 6,15 * * *", at("2026-11-30T15:07:00Z"))).toBe(true);
  });

  it("starts each job once, in the tick its minute falls in", () => {
    const names = (iso) => dueBetween(CLOCK, new Date(at(iso).getTime() - TICK_MINUTES * 60e3), at(iso)).map((e) => e.workflow);
    expect(names("2026-11-28T19:45:00Z")).toEqual(["fx-company-finder.yml", "niche-search.yml"]);   // 19:41 and 19:43
    expect(names("2026-11-28T19:40:00Z")).toEqual([]);
    // a whole week of ticks: every entry as often as its own schedule says
    const counts = {};
    for (let t = at("2026-11-30T00:00:00Z").getTime(); t < at("2026-12-07T00:00:00Z").getTime(); t += TICK_MINUTES * 60e3) {
      for (const e of dueBetween(CLOCK, new Date(t - TICK_MINUTES * 60e3), new Date(t))) {
        const k = `${e.workflow} ${e.cron}`;
        counts[k] = (counts[k] || 0) + 1;
      }
    }
    expect(counts["fx-company-finder.yml 43 19 * * *"]).toBe(7);
    expect(counts["ch-alerts.yml 17 */3 * * *"]).toBe(56);
    expect(counts["ch-alerts.yml 41 6 * * *"]).toBe(7);
    expect(counts["fx-filings.yml 23 9 * * 2-6"]).toBe(5);
    expect(counts["niche-search.yml 41 * * * *"]).toBe(168);
    expect(counts["discovery.yml 0 5 * * 1-5"]).toBe(5);
  });

  it("asks GitHub to start the workflow on main, with its inputs", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 204 }); };
    await dispatch({ workflow: "ch-alerts.yml", inputs: { daily: "no" } }, "tok", fetchImpl);
    expect(calls[0].url).toBe("https://api.github.com/repos/zacld/fx/actions/workflows/ch-alerts.yml/dispatches");
    expect(calls[0].init.headers).toMatchObject({ authorization: "Bearer tok", "user-agent": "fx-clock" });
    expect(JSON.parse(calls[0].init.body)).toEqual({ ref: "main", inputs: { daily: "no" } });
    const refused = async () => new Response("Bad credentials", { status: 401 });
    await expect(dispatch({ workflow: "x.yml" }, "tok", refused)).rejects.toThrow(/401 Bad credentials/);
  });

  it("starts everything due at a tick and reports each one, a failure not stopping the rest", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchImpl = async (url) => new Response(null, { status: url.includes("niche-search") ? 500 : 204 });
    const results = await tick(Date.parse("2026-11-28T19:45:00Z"), { GITHUB_TOKEN: "tok" }, fetchImpl);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(await tick(Date.parse("2026-11-28T19:40:00Z"), {}, fetchImpl)).toEqual([]);   // nothing due: no token needed
    await expect(tick(Date.parse("2026-11-28T19:45:00Z"), {}, fetchImpl)).rejects.toThrow(/no GITHUB_TOKEN/);
    console.log.mockRestore();
  });
});

describe("Putting the clock on Cloudflare (clock-deploy.mjs)", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("says what's missing and never fails the deploy", async () => {
    const lines = [];
    const { deployClock } = await import("../scripts/clock-deploy.mjs");
    expect(await deployClock({ token: "", log: (l) => lines.push(l) })).toBe(false);
    expect(lines[0]).toMatch(/CLOCK_GITHUB_TOKEN/);

    Object.assign(process.env, { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" });
    vi.stubGlobal("fetch", async (url) => new Response("{}", { status: String(url).includes("api.github.com") ? 401 : 200 }));
    expect(await deployClock({ token: "expired", log: (l) => lines.push(l) })).toBe(false);
    expect(lines[1]).toMatch(/can't read this repository's workflows \(GitHub answered 401\)/);

    vi.stubGlobal("fetch", async (url) => (String(url).includes("api.github.com") ? Response.json([])
      : Response.json({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }, { status: 403 })));
    expect(await deployClock({ token: "ok", log: (l) => lines.push(l) })).toBe(false);
    expect(lines[2]).toMatch(/Workers Scripts: Edit/);
  });

  it("uploads the Worker with the token as its secret and sets the 5-minute trigger", async () => {
    Object.assign(process.env, { CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" });
    const calls = [];
    vi.stubGlobal("fetch", async (url, init = {}) => {
      calls.push({ url: String(url), init });
      return String(url).includes("api.github.com") ? Response.json({ workflows: [] }) : Response.json({ success: true, result: {} });
    });
    const lines = [];
    const { deployClock } = await import("../scripts/clock-deploy.mjs");
    expect(await deployClock({ token: " ghtok\n", log: (l) => lines.push(l) })).toBe(true);
    const upload = calls.find((c) => c.url.endsWith("/workers/scripts/fx-clock"));
    expect(upload.init.method).toBe("PUT");
    const meta = JSON.parse(await upload.init.body.get("metadata").text());
    expect(meta).toMatchObject({ main_module: "worker.mjs", bindings: [{ type: "secret_text", name: "GITHUB_TOKEN", text: "ghtok" }] });
    expect(await upload.init.body.get("worker.mjs").text()).toMatch(/export default/);
    const schedule = calls.find((c) => c.url.endsWith("/workers/scripts/fx-clock/schedules"));
    expect(JSON.parse(schedule.init.body)).toEqual([{ cron: "*/5 * * * *" }]);
    expect(lines.join("\n")).toMatch(/The clock is on Cloudflare Workers/);
    expect(lines.join("\n")).not.toMatch(/ghtok/);   // the token is never printed
  });
});
