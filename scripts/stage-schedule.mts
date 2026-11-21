import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSchedule } from "../convex/parseSchedule.js";

const [source, deployment, flag] = process.argv.slice(2);
if (!source || !deployment || (flag && flag !== "--dry-run")) {
  console.error("Usage: npm exec tsx scripts/stage-schedule.mts <schedule.json> <team:project:deployment> [--dry-run]");
  process.exit(2);
}
const json = (await readFile(source, "utf8")).replace(/^\uFEFF/, "");
if (json.length > 900_000) throw new Error("Schedule exceeds the import size limit.");
let raw: unknown;
try { raw = JSON.parse(json); } catch { raw = null; }
const parsed = parseSchedule(raw);
if (!parsed.ok) {
  console.error(JSON.stringify(parsed.errors, null, 2));
  process.exit(1);
}
const key = randomUUID();
const stagingDir = await mkdtemp(join(tmpdir(), "innovate-it-import-"));
const file = join(stagingDir, "schedule.json");
function convex(args: string[]) {
  const result = spawnSync(process.execPath,
    ["node_modules/convex/bin/main.js", ...args, "--deployment", deployment], { stdio: "inherit" });
  if (result.status !== 0) throw new Error("Convex command failed. Schedule staging key: " + key);
}
try {
  await writeFile(file, JSON.stringify([{ key, json }]), { mode: 0o600 });
  convex(["import", "--table", "stagedScheduleImports", "--append", file]);
  convex(["run", "importSchedule:consumeStaged", JSON.stringify({ key, dryRun: flag === "--dry-run" })]);
} finally {
  await rm(file, { force: true });
  const { rmdir } = await import("node:fs/promises");
  await rmdir(stagingDir);
}
