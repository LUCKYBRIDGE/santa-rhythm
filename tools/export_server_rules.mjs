// Copy the wallet rules the account server replays into new-knolstory/server/santa/rules (planning/world/account.md).
// Usage: node tools/export_server_rules.mjs <destination folder>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { REGION_FIELDS, regions } from "../planning/world/data/regions.mjs";

const destination = process.argv[2];
if (!destination) throw new Error("Pass the destination folder.");
mkdirSync(destination, { recursive: true });
const id = REGION_FIELDS.indexOf("id");
const children = REGION_FIELDS.indexOf("children");
const files = Object.fromEntries(["gift-ledger.mjs", "gift-wallet-core.mjs", "santa-gym-core.mjs"]
  .map(name => [name, readFileSync(new URL("../web/" + name, import.meta.url), "utf8")]));
files["region-targets.mjs"] = "// Child targets per area, from planning/world/data/regions.mjs.\nexport const CHILD_TARGETS = Object.freeze("
  + JSON.stringify(Object.fromEntries(regions.map(row => [row[id], row[children]])), null, 1) + ");\n";
const manifest = {};
for (const [name, text] of Object.entries(files)) {
  writeFileSync(join(destination, name), text);
  manifest[name] = createHash("sha256").update(text).digest("hex");
}
writeFileSync(join(destination, "manifest.json"), JSON.stringify({ source: "LUCKYBRIDGE/santa-rhythm", files: manifest }, null, 2) + "\n");
console.log(`Exported ${Object.keys(files).length} rule files to ${destination}`);
