/**
 * The tracked classname list: one TSV per mod in data/classnames/, named after
 * the mod folder without its "@".
 *
 * It holds what it takes to find and name a class. Everything else stays in the
 * local scan; see data/NOTICE.md.
 */
import { resolveClasses, type ClassEntry } from "./classes.js";
import { DLC_NAMES } from "./dump.js";

const HEADER = ["root", "name", "parent", "scope", "displayName"].join("\t");
const DLC = new Set(Object.values(DLC_NAMES));

/** Official content and the mods most missions build on, not a whole local mod set. */
export function isSharedMod(mod: string): boolean {
  return (
    DLC.has(mod) ||
    /^@(ArmA3|CBA_A3|RHS(AFRF|GREF|SAF|USAF)|CUP (Units|Weapons|Vehicles|Vehicle Extension|Terrains - .+))$/.test(mod)
  );
}

/** Reduce a local scan to the shared list: file name -> TSV text. */
export function toClassnameFiles(classes: ClassEntry[]): Map<string, string> {
  // Mods reopen each other's classes. Keep the first definition, which is the
  // owner's, unless only a later one names the parent.
  const owners = new Map<string, ClassEntry>();
  for (const c of classes) {
    if (!isSharedMod(c.mod)) continue;
    const key = `${c.root}/${c.name.toLowerCase()}`;
    const first = owners.get(key);
    if (!first) owners.set(key, c);
    else if (!first.parent && c.parent) {
      owners.set(key, {
        ...first,
        parent: c.parent,
        scope: first.scope ?? c.scope,
        displayName: first.displayName ?? c.displayName,
      });
    }
  }

  const rows = new Map<string, string[]>();
  for (const c of owners.values()) {
    // A leftover "$STR_..." key is a failed lookup, not a name.
    const displayName = c.displayName?.startsWith("$") ? "" : (c.displayName ?? "");
    const row = [c.root, c.name, c.parent, c.scope ?? "", displayName.replace(/\s+/g, " ").trim()].join("\t");
    const file = `${c.mod.slice(1)}.tsv`;
    if (!rows.has(file)) rows.set(file, []);
    rows.get(file)!.push(row);
  }
  // Code-unit order, so the files do not depend on the machine's locale.
  return new Map([...rows].map(([file, lines]) => [file, `${[HEADER, ...lines.sort()].join("\n")}\n`]));
}

/** Turn the files back into index entries, with ancestors resolved across mods. */
export function fromClassnameFiles(files: Iterable<[file: string, text: string]>): ClassEntry[] {
  const entries: ClassEntry[] = [];
  for (const [file, text] of files) {
    const mod = `@${file.replace(/\.tsv$/, "")}`;
    for (const line of text.split(/\r?\n/).slice(1)) {
      if (!line) continue;
      const [root, name, parent, scope, displayName] = line.split("\t");
      entries.push({
        name,
        root,
        parent,
        ancestors: [],
        displayName: displayName || undefined,
        scope: scope ? Number(scope) : undefined,
        mod,
        addon: "",
      });
    }
  }
  return resolveClasses(entries, new Map());
}
