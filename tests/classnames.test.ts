import { describe, expect, it } from "vitest";
import type { ClassEntry } from "../src/config/classes.js";
import { fromClassnameFiles, toClassnameFiles } from "../src/config/classnames.js";

const cls = (name: string, parent: string, mod: string, displayName?: string): ClassEntry => ({
  name, parent, mod, displayName, root: "CfgVehicles", ancestors: [], addon: "a", scope: 2, model: "x.p3d",
});
const files = toClassnameFiles([
  cls("Tank_F", "", "@ArmA3", "$STR_MISSING"),
  cls("rhs_t72", "Tank_F", "@RHSAFRF", "T-72B\t(obr. 1984g.)"),
  cls("tank_f", "", "@RHSAFRF"),
  cls("secret", "Tank_F", "@Some Private Mod"),
]);

describe("classname files", () => {
  it("lists shared mods only, each class once", () => {
    const header = "root\tname\tparent\tscope\tdisplayName\n";
    expect(Object.fromEntries(files)).toEqual({
      "ArmA3.tsv": `${header}CfgVehicles\tTank_F\t\t2\t\n`,
      "RHSAFRF.tsv": `${header}CfgVehicles\trhs_t72\tTank_F\t2\tT-72B (obr. 1984g.)\n`,
    });
  });

  it("reads back with ancestors resolved across files", () => {
    expect(fromClassnameFiles(files).find((c) => c.name === "rhs_t72")).toMatchObject({
      mod: "@RHSAFRF", scope: 2, displayName: "T-72B (obr. 1984g.)", ancestors: ["Tank_F"],
    });
  });
});
