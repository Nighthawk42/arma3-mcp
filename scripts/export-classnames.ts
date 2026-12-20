/**
 * Refresh the tracked data/classnames/*.tsv from the local scan and DLC dump.
 * Files of mods this machine does not have are left alone.
 *
 *   npx tsx scripts/export-classnames.ts   # after `npm run scan` and `npm run dump`
 */
import fs from "node:fs";
import path from "node:path";
import { toClassnameFiles } from "../src/config/classnames.js";
import type { ClassEntry } from "../src/config/classes.js";
import { mergeDump } from "../src/config/dump.js";

const DATA = path.resolve("data");
const OUT = path.join(DATA, "classnames");
const read = (name: string): ClassEntry[] | undefined => {
  const file = path.join(DATA, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).classes : undefined;
};

const scan = read("classes.json");
if (!scan) {
  console.error("data/classes.json missing — run `npm run scan` first");
  process.exit(1);
}
const dump = read("classes-dump.json");

fs.mkdirSync(OUT, { recursive: true });
for (const [file, text] of toClassnameFiles(dump ? mergeDump(scan, dump) : scan)) {
  fs.writeFileSync(path.join(OUT, file), text);
  console.error(`  ${file}: ${text.split("\n").length - 2} classes, ${(text.length / 1e6).toFixed(2)} MB`);
}
console.error(`written: ${OUT}`);
