// Puts the clock (clock/worker.mjs) on Cloudflare Workers with its Cron Trigger and the GitHub token it starts workflows
// with — run by "Deploy dashboard to Cloudflare" after the site, safe to repeat. Two things are needed, and without
// either it says which and stops without failing the deploy (the workflows keep their own GitHub schedules meanwhile):
//   - the GitHub secret CLOCK_GITHUB_TOKEN: a fine-grained personal access token for this repository only, with
//     Repository permissions → Actions: Read and write (nothing else);
//   - Account → Workers Scripts: Edit on CLOUDFLARE_API_TOKEN (Cloudflare dashboard → My Profile → API Tokens → edit).
// Public repo: prints what it did and why not, never the token.
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CLOCK, REPO, TICK_MINUTES } from "../clock/worker.mjs";
import { accountIdProblem, cf, cloudflareConfigured } from "./store.mjs";

export const WORKER = "fx-clock";
export const CRON = `*/${TICK_MINUTES} * * * *`;
const WORKER_FILE = fileURLToPath(new URL("../clock/worker.mjs", import.meta.url));

async function why(res) {
  const body = await res.json().catch(() => ({}));
  return (body.errors || []).map((e) => `${e.code}: ${e.message}`).join("; ") || `HTTP ${res.status}`;
}

/** true when the clock is on Cloudflare and ticking; false with the reason printed. Never throws for a missing setup. */
export async function deployClock({ token = process.env.CLOCK_GITHUB_TOKEN, log = console.log } = {}) {
  token = String(token || "").trim();
  if (!token) {
    log("The clock isn't set up yet: add the GitHub secret CLOCK_GITHUB_TOKEN (a fine-grained token for this repository " +
        "with Actions: Read and write). Until then the workflows run on GitHub's own, late schedules.");
    return false;
  }
  if (!cloudflareConfigured() || accountIdProblem()) {
    log(`The clock needs the Cloudflare secrets: ${accountIdProblem() || "CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID not set"}`);
    return false;
  }
  // the token must be able to see this repository's workflows before the clock relies on it
  const gh = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows?per_page=1`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "fx-clock-deploy" },
  });
  if (!gh.ok) {
    log(`The clock isn't on: CLOCK_GITHUB_TOKEN can't read this repository's workflows (GitHub answered ${gh.status}). ` +
        "Make it a fine-grained token for this repository with Actions: Read and write, and check it hasn't expired.");
    return false;
  }
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify({
    main_module: "worker.mjs",
    compatibility_date: "2026-11-01",
    bindings: [{ type: "secret_text", name: "GITHUB_TOKEN", text: token }],
  })], { type: "application/json" }));
  form.append("worker.mjs", new Blob([await readFile(WORKER_FILE, "utf8")], { type: "application/javascript+module" }), "worker.mjs");
  const put = await cf(`/workers/scripts/${WORKER}`, { method: "PUT", body: form });
  if (!put.ok) {
    const reason = await why(put);
    log(`The clock isn't on: putting it on Cloudflare Workers failed — ${reason}.` +
        (put.status === 403 || /10000|authentication/i.test(reason)
          ? " Add Account → Workers Scripts: Edit to CLOUDFLARE_API_TOKEN (Cloudflare dashboard → My Profile → API Tokens → edit the token)." : ""));
    return false;
  }
  const sched = await cf(`/workers/scripts/${WORKER}/schedules`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify([{ cron: CRON }]),
  });
  if (!sched.ok) {
    const reason = await why(sched);
    // 10063: a Cloudflare account that has never had a standalone Worker has no workers.dev subdomain yet (29 Nov 2026)
    log(`The clock is on Cloudflare but its Cron Trigger couldn't be set — ${reason}.` +
        (/10063|workers\.dev subdomain/i.test(reason)
          ? " Open Workers & Pages once in the Cloudflare dashboard (it makes the subdomain), then run this deploy again." : ""));
    return false;
  }
  const workflows = [...new Set(CLOCK.map((e) => e.workflow.replace(/\.yml$/, "")))];
  log(`The clock is on Cloudflare Workers (${WORKER}), ticking ${CRON} UTC: ${CLOCK.length} start times for ${workflows.join(", ")}.`);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  await deployClock().catch((e) => console.log(`The clock isn't on: ${e.message}`));
}
