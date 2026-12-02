// Each tracked company's corporate structure into the store (Zac, 2 Dec 2026: a Zint-style structure from the free
// ownership snapshot — tools/psc_deals.py --structure-out), in 16 shards like the company details:
//   node scripts/structure-store.mjs put structure.json
// Counts and sizes only in the log (public repo).
import { readFile } from "node:fs/promises";
import { STORE, STRUCTURE_PREFIX, splitStructures } from "../api/accounts.mjs";
import { openStore } from "./store.mjs";

const [command, file] = process.argv.slice(2);
if (command !== "put" || !file) {
  console.error("usage: node scripts/structure-store.mjs put structure.json");
  process.exit(2);
}
const data = JSON.parse(await readFile(file, "utf8"));
const shards = splitStructures(data);
const store = await openStore(STORE);
let bytes = 0;
for (const [i, shard] of shards.entries()) {
  bytes += JSON.stringify(shard).length;
  await store.set(`${STRUCTURE_PREFIX}${i}`, shard);
}
console.log(`structure: ${Object.keys(data.companies || {}).length.toLocaleString()} companies in ${shards.length} shards, `
  + `${(bytes / 1e6).toFixed(1)} MB (${store.where})`);
