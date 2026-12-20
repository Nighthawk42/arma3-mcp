/**
 * Read the classes that scripts/dump_classnames.sqf wrote to an Arma RPT log.
 *
 * Creator DLC ships in encrypted .ebo archives that the PBO scan cannot read,
 * but the running game has their configs loaded and can list them.
 */
import { resolveClasses, type ClassEntry } from "./classes.js";

const MARK = "##ARMAMCP##";

/** Names for the folders `configSourceMod` reports, in the style of mod folders. */
export const DLC_NAMES: Record<string, string> = {
  vn: "@SOG Prairie Fire",
  gm: "@Global Mobilization",
  csla: "@CSLA Iron Curtain",
  ws: "@Western Sahara",
  spe: "@Spearhead 1944",
  rf: "@Reaction Forces",
  ef: "@Expeditionary Forces",
};

const OFFICIAL = new Set([
  "", "a3", "curator", "expansion", "heli", "jets", "mark", "kart", "orange",
  "argo", "tank", "tacops", "contact", "enoch", "aow",
]);

function modName(source: string): string {
  const key = source.toLowerCase();
  if (OFFICIAL.has(key)) return "@ArmA3";
  return DLC_NAMES[key] ?? source;
}

/** The last dump in the log. Throws when there is none or it is incomplete. */
export function parseDump(rpt: string): ClassEntry[] {
  let current: ClassEntry[] | undefined;
  let finished: ClassEntry[] | undefined;
  for (const line of rpt.split(/\r?\n/)) {
    const at = line.indexOf(MARK);
    if (at < 0) continue;
    let body = line.slice(at + MARK.length);
    // diag_log writes a string quoted, with the quotes inside it doubled.
    if (line[at - 1] === '"') body = body.replace(/"\s*$/, "").replaceAll('""', '"');
    const [kind, ...f] = body.split("\t");

    if (kind === "BEGIN") {
      current = [];
      finished = undefined;
    } else if (kind === "CLASS" && current) {
      const [root, name, parent, mod, addon, ...values] = f;
      const [displayName, scope, side, faction, editorCategory, editorSubcategory, model] = values;
      const number = (v: string) => (v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
      current.push({
        name,
        root,
        parent,
        ancestors: [],
        displayName: displayName || undefined,
        scope: number(scope),
        side: number(side),
        faction: faction || undefined,
        editorCategory: editorCategory || undefined,
        editorSubcategory: editorSubcategory || undefined,
        model: model || undefined,
        mod: modName(mod),
        addon,
      });
    } else if (kind === "DONE" && current) {
      if (Number(f[0]) !== current.length) {
        throw new Error(`dump is damaged: it lists ${f[0]} classes but ${current.length} were read`);
      }
      finished = current;
    }
  }
  if (!finished) throw new Error(current ? "dump did not finish" : "no class dump in this log");
  return finished;
}

/** Add the dumped classes the scan does not have. The scan wins where both do. */
export function mergeDump(scanned: ClassEntry[], dumped: ClassEntry[]): ClassEntry[] {
  const key = (c: ClassEntry) => `${c.root}/${c.name.toLowerCase()}`;
  const known = new Set(scanned.map(key));
  const added = dumped.filter((c) => !known.has(key(c)));
  // Resolved against both, since DLC classes inherit from the base game.
  return [...scanned, ...resolveClasses([...scanned, ...added], new Map()).slice(scanned.length)];
}
