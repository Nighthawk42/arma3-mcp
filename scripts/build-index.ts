/**
 * Build data/index.sqlite from the corpora.
 *
 * Runs offline against data/corpus.json (wiki, tracked in git) and, when
 * present, data/classes.json (classnames, machine-specific and untracked),
 * falling back to the tracked data/classnames/.
 *
 *   npx tsx scripts/build-index.ts
 */
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { openDatabase, createSchema, entryText, classText, embeddingText, transaction } from "../src/index/store.js";
import { allowModelDownload, embed, MODEL_DIR, toBlob } from "../src/index/embed.js";

// The only step that may fetch the embedding model; the server stays offline.
allowModelDownload();
import type { Corpus } from "../src/types.js";
import type { ClassEntry } from "../src/config/classes.js";
import { fromClassnameFiles } from "../src/config/classnames.js";
import { mergeDump } from "../src/config/dump.js";

const DATA = path.resolve("data");
const OUT = path.join(DATA, "index.sqlite");

for (const stale of [OUT, `${OUT}-wal`, `${OUT}-shm`]) {
  if (fs.existsSync(stale)) fs.unlinkSync(stale);
}

const db = openDatabase(OUT);
createSchema(db);

const setMeta = db.prepare("insert or replace into meta(key, value) values (?, ?)");

// --- wiki corpus ------------------------------------------------------------
const corpusFile = path.join(DATA, "corpus.json");
let entryCount = 0;
if (fs.existsSync(corpusFile)) {
  const corpus: Corpus = JSON.parse(fs.readFileSync(corpusFile, "utf8"));
  const insEntry = db.prepare(
    "insert into entries(id, name, title, type, games, groups, data, url) values (?,?,?,?,?,?,?,?)",
  );
  const insFts = db.prepare("insert into entries_fts(rowid, name, body) values (?,?,?)");
  const insExample = db.prepare("insert into examples(id, entry_id, code) values (?,?,?)");
  const insExampleFts = db.prepare("insert into examples_fts(rowid, code) values (?,?)");
  let exampleId = 0;

  const texts: string[] = [];
  transaction(db, () => {
    corpus.entries.forEach((entry, i) => {
      const id = i + 1;
      insEntry.run(
        id,
        entry.name,
        entry.title,
        entry.type,
        JSON.stringify(entry.games),
        JSON.stringify(entry.groups),
        JSON.stringify(entry),
        entry.url,
      );
      const text = entryText(entry);
      insFts.run(id, entry.name, text);
      for (const ex of entry.examples) {
        exampleId++;
        insExample.run(exampleId, id, ex.code);
        insExampleFts.run(exampleId, `${entry.name} ${ex.code}`);
      }
      texts.push(embeddingText(entry));
    });
  });
  entryCount = corpus.entries.length;
  setMeta.run("corpus.generatedAt", corpus.generatedAt);
  setMeta.run("corpus.watermark", corpus.watermark);

  // Vector arm — wiki prose only. Classnames are identifiers and are far better
  // served by the lexical arm, so embedding 100k of them would cost an hour of
  // CPU to make search worse.
  console.error(`embedding ${texts.length} wiki entries (model cache: ${MODEL_DIR})...`);
  const insVec = db.prepare("insert into entries_vec(rowid, embedding) values (?, ?)");
  const BATCH = 64;
  for (let i = 0; i < texts.length; i += BATCH) {
    const vectors = await embed(texts.slice(i, i + BATCH));
    transaction(db, () => {
      vectors.forEach((v, j) => insVec.run(BigInt(i + j + 1), toBlob(v)));
    });
    process.stderr.write(`  ${Math.min(i + BATCH, texts.length)}/${texts.length}\r`);
  }
  console.error("");
} else {
  console.error("data/corpus.json missing — run `npm run ingest` first");
}

// --- classname corpus -------------------------------------------------------
//
// A local scan wins when present: it covers every mod on this machine and more
// fields. Otherwise the tracked list is used. They are not merged, so results
// never claim a mod is installed when it is not.
const sharedDir = path.join(DATA, "classnames");
const scanFile = ["classes.json", "classes-curated.json.gz"]
  .map((f) => path.join(DATA, f))
  .find((f) => fs.existsSync(f));

function loadClasses(): { source: string; generatedAt?: string; classes: ClassEntry[] } | undefined {
  if (!scanFile) {
    if (!fs.existsSync(sharedDir)) return undefined;
    const files = fs.readdirSync(sharedDir).filter((f) => f.endsWith(".tsv"));
    const texts = files.map((f): [string, string] => [f, fs.readFileSync(path.join(sharedDir, f), "utf8")]);
    return { source: "classnames", classes: fromClassnameFiles(texts) };
  }
  const raw = fs.readFileSync(scanFile);
  const scan = JSON.parse((scanFile.endsWith(".gz") ? zlib.gunzipSync(raw) : raw).toString("utf8"));
  const dumpFile = path.join(DATA, "classes-dump.json");
  if (fs.existsSync(dumpFile)) {
    scan.classes = mergeDump(scan.classes, JSON.parse(fs.readFileSync(dumpFile, "utf8")).classes);
  }
  return { source: path.basename(scanFile), generatedAt: scan.generatedAt, classes: scan.classes };
}

let classCount = 0;
const payload = loadClasses();
if (payload) {
  console.error(`classnames from ${payload.source}`);
  const insClass = db.prepare(
    "insert into classes(id, name, root, parent, displayName, scope, mod, addon, data) values (?,?,?,?,?,?,?,?,?)",
  );
  const insFts = db.prepare("insert into classes_fts(rowid, name, body) values (?,?,?)");
  transaction(db, () => {
    payload.classes.forEach((cls, i) => {
      const id = i + 1;
      insClass.run(
        id,
        cls.name,
        cls.root,
        cls.parent,
        cls.displayName ?? null,
        cls.scope ?? null,
        cls.mod,
        cls.addon,
        JSON.stringify(cls),
      );
      insFts.run(id, cls.name, classText(cls));
    });
  });
  classCount = payload.classes.length;
  if (payload.generatedAt) setMeta.run("classes.generatedAt", payload.generatedAt);
  setMeta.run("classes.source", payload.source);
} else {
  console.error("no classname data — run `npm run scan` to index local mods");
}

setMeta.run("builtAt", new Date().toISOString());
setMeta.run("entries", String(entryCount));
setMeta.run("classes", String(classCount));
db.exec("vacuum");
db.close();

console.error(`index built: ${entryCount} wiki entries, ${classCount} classes -> ${OUT}`);
console.error(`size: ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB`);
