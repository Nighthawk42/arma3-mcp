/**
 * List the classes of creator DLC, whose encrypted .ebo archives the PBO scan
 * cannot read, by having the game report its own loaded config.
 *
 *   npx tsx scripts/dump-dlc.ts "<Arma 3 install path>"   # or set ARMA3_PATH
 *
 * Starts the dedicated server that comes with the game, bound to localhost,
 * with the DLC and a throwaway mod whose preStart function runs
 * scripts/dump_classnames.sqf. That happens while the game loads, so no mission
 * or player is needed. The server is stopped as soon as the dump is complete.
 *
 * Writes data/classes-dump.json, which `npm run index` merges with the scan.
 * Like the scan it stays local: see data/NOTICE.md.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDump } from "../src/config/dump.js";

const TIMEOUT_MS = 5 * 60_000;
const OUT = path.resolve("data/classes-dump.json");

const gameDir = process.argv[2] ?? process.env.ARMA3_PATH;
if (!gameDir) {
  console.error('usage: npm run dump -- "<Arma 3 install path>"   (or set ARMA3_PATH)');
  process.exit(1);
}
const server = path.join(gameDir, "arma3server_x64.exe");
if (!fs.existsSync(server)) {
  console.error(`not found: ${server}`);
  process.exit(1);
}

const dlc = fs.readdirSync(gameDir).filter((name) => {
  const addons = path.join(gameDir, name, "addons");
  return fs.existsSync(addons) && fs.readdirSync(addons).some((f) => f.toLowerCase().endsWith(".ebo"));
});
if (dlc.length === 0) {
  console.error("no encrypted DLC installed; `npm run scan` already covers everything");
  process.exit(0);
}

/** A minimal uncompressed PBO. */
function buildPbo(prefix: string, files: Record<string, string>): Buffer {
  const entry = (name: string, method: number, size: number) => {
    const fields = Buffer.alloc(20);
    fields.writeUInt32LE(method, 0);
    fields.writeUInt32LE(size, 16);
    return Buffer.concat([Buffer.from(`${name}\0`), fields]);
  };
  const body = Object.entries(files).map(([name, text]) => ({ name, data: Buffer.from(text) }));
  const content = Buffer.concat([
    entry("", 0x56657273, 0),
    Buffer.from(`prefix\0${prefix}\0\0`),
    ...body.map((f) => entry(f.name, 0, f.data.length)),
    entry("", 0, 0),
    ...body.map((f) => f.data),
  ]);
  return Buffer.concat([content, Buffer.from([0]), createHash("sha1").update(content).digest()]);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "arma-mcp-dump-"));
const mod = path.join(work, "@arma_mcp_dump");
const profile = path.join(work, "profile");
fs.mkdirSync(path.join(mod, "addons"), { recursive: true });
fs.mkdirSync(profile);
fs.writeFileSync(
  path.join(mod, "addons", "arma_mcp_dump.pbo"),
  buildPbo("arma_mcp_dump", {
    "config.cpp": `
class CfgPatches { class arma_mcp_dump { units[] = {}; weapons[] = {}; requiredVersion = 0.1; requiredAddons[] = {}; }; };
class CfgFunctions { class arma_mcp_dump { class dump { class run { file = "\\arma_mcp_dump\\dump.sqf"; preStart = 1; }; }; }; };
`,
    "dump.sqf": fs.readFileSync(path.resolve("scripts/dump_classnames.sqf"), "utf8"),
  }),
);
const config = path.join(work, "server.cfg");
fs.writeFileSync(config, `hostname = "arma-mcp dump"; password = "${path.basename(work)}"; maxPlayers = 1; BattlEye = 0;\n`);

const readLog = () => {
  const log = fs.readdirSync(profile).find((f) => f.toLowerCase().endsWith(".rpt"));
  return log ? fs.readFileSync(path.join(profile, log), "utf8") : "";
};

console.error(`loading ${dlc.join(", ")} in the Arma 3 server...`);
const child = spawn(
  server,
  ["-ip=127.0.0.1", "-port=23902", `-config=${config}`, `-profiles=${profile}`, "-name=dump", "-world=empty", `-mod=${[...dlc, mod].join(";")}`],
  { cwd: gameDir, stdio: "ignore" },
);
const exited = new Promise<void>((resolve, reject) => {
  child.once("exit", () => resolve());
  child.once("error", reject);
});
let running = true;
void exited.then(() => (running = false), () => (running = false));

let log = "";
try {
  const deadline = Date.now() + TIMEOUT_MS;
  while (running && Date.now() < deadline && !log.includes("##ARMAMCP##DONE")) {
    await new Promise((r) => setTimeout(r, 1000));
    log = readLog();
  }
} finally {
  if (running) child.kill();
  await exited;
}

let classes;
try {
  classes = parseDump(log).filter((c) => c.mod !== path.basename(mod));
} catch (error) {
  console.error(`${(error as Error).message}; server files kept in ${work}`);
  process.exit(1);
}
fs.writeFileSync(OUT, JSON.stringify({ schema: 1, generatedAt: new Date().toISOString(), classes }));
fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });

const perMod = new Map<string, number>();
for (const c of classes) perMod.set(c.mod, (perMod.get(c.mod) ?? 0) + 1);
for (const [name, n] of [...perMod].sort((a, b) => b[1] - a[1])) console.error(`  ${name}: ${n}`);
console.error(`written: ${OUT}\nnow run: npm run index`);
