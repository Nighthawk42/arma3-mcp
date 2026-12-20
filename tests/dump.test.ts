import { describe, expect, it } from "vitest";
import type { ClassEntry } from "../src/config/classes.js";
import { mergeDump, parseDump } from "../src/config/dump.js";

const line = (...f: string[]) => `12:00:01 "##ARMAMCP##${f.join("\t").replaceAll('"', '""')}"`;
const tank = ["CfgVehicles", "vn_tank", "Tank_F", "vn", "vn_armor", 'The "Duster"', "2", "1", "", "", "", ""];

describe("parseDump", () => {
  it("reads quoted log lines and unescapes their quotes", () => {
    const rpt = [line("BEGIN"), "12:00:01 noise", line("CLASS", ...tank), line("DONE", "1")].join("\r\n");
    expect(parseDump(rpt)).toMatchObject([
      { name: "vn_tank", parent: "Tank_F", displayName: 'The "Duster"', scope: 2, side: 1, mod: "@SOG Prairie Fire" },
    ]);
  });

  it("rejects missing, unfinished and damaged dumps", () => {
    expect(() => parseDump("nothing")).toThrow(/no class dump/);
    expect(() => parseDump([line("BEGIN"), line("CLASS", ...tank)].join("\n"))).toThrow(/did not finish/);
    expect(() => parseDump([line("BEGIN"), line("DONE", "1")].join("\n"))).toThrow(/damaged/);
  });
});

describe("mergeDump", () => {
  it("adds only unknown classes and links them to scanned ancestors", () => {
    const base = { root: "CfgVehicles", ancestors: [], addon: "" };
    const scanned: ClassEntry[] = [{ ...base, name: "Tank_F", parent: "", mod: "@ArmA3" }];
    const merged = mergeDump(scanned, [
      { ...base, name: "tank_f", parent: "", mod: "x" },
      { ...base, name: "vn_tank", parent: "Tank_F", mod: "@SOG Prairie Fire" },
    ]);
    expect(merged.map((c) => c.name)).toEqual(["Tank_F", "vn_tank"]);
    expect(merged[1].ancestors).toEqual(["Tank_F"]);
  });
});
