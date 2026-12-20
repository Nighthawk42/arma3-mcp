/**
 * Incremental corpus update.
 *
 * The expensive part of ingest is fetching 4,700 pages. Almost none of them
 * change in a given week, so this asks the wiki what actually changed since the
 * corpus watermark and refetches only that. A typical run is 2-5 requests.
 *
 *   npx tsx scripts/update.ts
 *
 * Exits 0 with no changes written when nothing relevant changed, so CI can
 * skip the commit.
 */
import fs from "node:fs";
import path from "node:path";
import { WikiClient, chunk } from "../src/wiki/client.js";
import { parseRvPage } from "../src/wiki/rv-parser.js";
import { EVENT_HANDLER_PAGES, parseEventHandlerPage, replacePageEntries } from "../src/wiki/event-handlers.js";
import type { Corpus, Entry } from "../src/types.js";

const OUT = path.resolve("data/corpus.json");

if (!fs.existsSync(OUT)) {
  console.error("no data/corpus.json — run `npm run ingest` for the initial build");
  process.exit(1);
}

const corpus: Corpus = JSON.parse(fs.readFileSync(OUT, "utf8"));
if (!corpus.watermark) {
  console.error("corpus has no watermark; run a full ingest");
  process.exit(1);
}

const client = new WikiClient({ log: (m) => console.error(m) });
const byId = new Map(corpus.entries.map((e) => [e.id, e]));
const knownTitles = new Set(corpus.entries.map((e) => e.title));

console.error(`corpus: ${corpus.entries.length} entries, watermark ${corpus.watermark}`);

const { titles: changed, latest } = await client.changedSince(corpus.watermark);
console.error(`${changed.length} page(s) edited since the watermark`);

// Only refetch pages we already track. A brand-new command page is picked up by
// the next full ingest; recentchanges alone cannot tell us it belongs to a
// category we care about without an extra request per page.
const handlerPages = new Set(EVENT_HANDLER_PAGES);
const relevant = changed.filter((t) => knownTitles.has(t) || handlerPages.has(t));
// A corpus built before event handlers were ingested gets them now: it is one
// request, not a full re-ingest.
if (!corpus.entries.some((e) => e.type === "eventhandler")) {
  for (const t of EVENT_HANDLER_PAGES) if (!relevant.includes(t)) relevant.push(t);
  console.error("corpus has no event handlers yet; fetching their reference pages");
}
console.error(`${relevant.length} of them are pages we track`);

// Pages refused last time. Their edits are behind the watermark, so
// recentchanges will not report them again.
const retries = (corpus.pending ?? []).filter((t) => !relevant.includes(t));
if (retries.length) console.error(`${retries.length} page(s) refused by an earlier run; trying again`);

const pending: string[] = [];
let updated = 0;
let removed = 0;

const batches = [
  ...chunk(relevant).map((titles) => ({ titles, retry: true })),
  ...chunk(retries).map((titles) => ({ titles, retry: false })),
];
for (const { titles, retry } of batches) {
  const { pages, refused } = await client.fetchResilient(titles, { retry });
  pending.push(...refused);
  for (const page of pages) {
    if (page.missing || !page.wikitext || !page.revision) continue;
    if (handlerPages.has(page.title)) {
      const fresh = parseEventHandlerPage({
        title: page.title,
        wikitext: page.wikitext,
        url: client.pageUrl(page.title),
        revision: page.revision,
      });
      const next = replacePageEntries([...byId.values()], page.title, fresh);
      removed += byId.size + fresh.length - next.length;
      byId.clear();
      for (const e of next) byId.set(e.id, e);
      updated += fresh.length;
      console.error(`  ${page.title}: ${fresh.length} event handlers`);
      continue;
    }
    const result = parseRvPage({
      title: page.title,
      wikitext: page.wikitext,
      url: client.pageUrl(page.title),
      revision: page.revision,
    });
    if (result.entry) {
      byId.set(result.entry.id, result.entry);
      updated++;
    } else {
      // The page stopped qualifying (e.g. its last included game tag went away).
      const stale = [...byId.values()].find((e) => e.title === page.title);
      if (stale) {
        byId.delete(stale.id);
        removed++;
      }
    }
  }
}

if (updated === 0 && removed === 0 && latest === corpus.watermark) {
  console.error("no changes — corpus left untouched");
  process.exit(0);
}

const { pending: _previous, ...rest } = corpus;
const entries: Entry[] = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(
  OUT,
  JSON.stringify(
    {
      ...rest,
      generatedAt: new Date().toISOString(),
      watermark: latest,
      ...(pending.length ? { pending: pending.sort() } : {}),
      entries,
    },
    null,
    0,
  ),
);

console.error(`updated ${updated}, removed ${removed}; ${entries.length} entries total`);
if (pending.length) console.error(`refused, kept as they were: ${pending.join(", ")}`);
console.error(`requests: ${client.requestCount}; new watermark ${latest}`);
