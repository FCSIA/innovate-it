import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api.js";

const [file, username, mode] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!file || !username || !url || (mode && mode !== "--dry-run")) {
  console.error("Usage: pipe the organizer password to npm exec tsx scripts/import-schedule.mts <path> <ORG-ID> [--dry-run]. Provide NEXT_PUBLIC_CONVEX_URL.");
  process.exit(2);
}

const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
const client = new ConvexHttpClient(url, { logger: false });
const signIn = await client.mutation(api.auth.signInWithUsernamePassword, { username, password }).catch(() => null);
if (!signIn || signIn.status !== "complete") {
  console.error("Could not sign in with that organizer account.");
  process.exit(1);
}

try {
  client.setAuth(signIn.tokens.accessToken);
  const json = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const report = await client.mutation(api.importSchedule.upload, { json, dryRun: mode === "--dry-run" });
  console.log(JSON.stringify(report, null, 2));
  if (report.errors.length) process.exitCode = 1;
} finally {
  await client.mutation(api.auth.signOut, { refreshToken: signIn.tokens.refreshToken });
}
