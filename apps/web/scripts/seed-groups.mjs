// The foreign groups to find sister companies of (30 Nov 2026: Zac chose more leads like his best ones — companies owned abroad
// but run from the UK; his best niche ran dry in a day). From the Accounts list and his own marks: the companies he
// marked good, and the ones whose records pass this week's strict test (control.js runFromUk) unless he marked them not
// for us — an open lead counts too, the group is still the right kind. Written for tools/gleif_owners.py --seeds:
// {numbers: their company numbers (the LEI step finds their parents), names: their owners abroad}.
//   node scripts/seed-groups.mjs <out.json> <checks.json> <verdicts.json> <lists.json>
// Public repo: prints counts only — never a lead's or an owner's name.
import { readFile, writeFile } from "node:fs/promises";
import { STORE, readList } from "../api/accounts.mjs";
import { seedGroups } from "../src/accounts/format.js";
import { openStore } from "./store.mjs";

const [out, checksPath, verdictsPath, listsPath] = process.argv.slice(2);
if (!out) {
  console.error("usage: node scripts/seed-groups.mjs <out.json> <checks.json> <verdicts.json> <lists.json>");
  process.exit(2);
}
const json = async (p) => { try { return p ? JSON.parse(await readFile(p, "utf8")) || {} : {}; } catch { return {}; } };
const [checks, verdicts, lists] = await Promise.all([json(checksPath), json(verdictsPath), json(listsPath)]);

const store = await openStore(STORE);
const list = await readList((key) => store.get(key, "json"));
const s = seedGroups(list?.rows || [], { checks, verdicts, lists });
await writeFile(out, JSON.stringify({ numbers: s.numbers, names: s.names }));
console.log(`Sister-company seeds: ${s.numbers.length.toLocaleString()} companies (${s.good} you marked good, ${s.strict} more `
  + `owned abroad and run from the UK), ${s.names.length.toLocaleString()} owners abroad`);
