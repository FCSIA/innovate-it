import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api.js";

const url = process.env.PORTAL_TEST_CONVEX ?? "http://127.0.0.1:3210";
const web = process.env.PORTAL_TEST_WEB ?? "http://127.0.0.1:3097";
for (const address of [url, web]) {
  if (new URL(address).hostname !== "127.0.0.1") throw new Error("Use an isolated loopback deployment for destructive fixture tests.");
}
const organizerId = process.env.PORTAL_TEST_ADMIN_ID ?? "ORG-LOCALTEST";
const organizerPassword = process.env.PORTAL_TEST_ADMIN_PASSWORD ?? randomBytes(24).toString("base64url");
function cli(args: string[], input?: string) {
  const result = spawnSync(process.execPath, ["node_modules/convex/bin/main.js", ...args], {
    input, encoding: "utf8", env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
  });
  if (result.status !== 0) throw new Error("Convex CLI command failed: " + args[0] + " " + args[1] + "\n" + result.stderr);
}

if (!process.env.PORTAL_TEST_ADMIN_PASSWORD) {
  cli(["env", "set", "PORTAL_BOOTSTRAP_PASSWORD"], organizerPassword + "\n");
  try { cli(["run", "auth:bootstrap", JSON.stringify({ username: organizerId })]); }
  finally { cli(["env", "remove", "PORTAL_BOOTSTRAP_PASSWORD"]); }
}

const anonymous = () => new ConvexHttpClient(url, { logger: false });
async function signIn(username: string, password: string) {
  const client = anonymous();
  const result = await client.mutation(api.auth.signInWithUsernamePassword, { username, password });
  assert.equal(result.status, "complete", result.status === "error" ? result.userError.error : undefined);
  if (result.status !== "complete") throw new Error("Sign-in failed.");
  client.setAuth(result.tokens.accessToken);
  return client;
}

const admin = await signIn(organizerId, organizerPassword);
const guest = anonymous();
assert.equal(await guest.query(api.auth.viewer), null);
await assert.rejects(() => guest.query(api.schedule.mine), /authorized account/);
await assert.rejects(() => guest.query(api.organizer.overview), /authorized account/);
await assert.rejects(() => guest.mutation(api.auth.guardedEnrollment, {
  username: "IIT26-NEW999", password: randomBytes(24).toString("base64url"),
}), /authorized account/);
await assert.rejects(() => admin.mutation(api.auth.guardedEnrollment, {
  username: "IIT26-NEW999", password: randomBytes(24).toString("base64url"),
}), /authorized account/);
console.log("PASS operator bootstrap, real Convex sign-in, and direct enrollment rejection");

const fixture = {
  event_name: "Innovate IT: The Future Summit 2026", date: "December 4th, 2026", exported_at: "2026-11-17T21:14:07.430Z",
  sessions: ["10:25 AM - 11:00 AM", "11:05 AM - 11:40 AM", "11:45 AM - 12:20 PM", "12:25 PM - 1:00 PM"]
    .map((time, index) => ({ id: index + 1, name: "Session " + (index + 1), time })),
  topics: [
    { id: "devices", name: "Building smart devices", type: "student", session_length: 2 },
    { id: "design", name: "Design for everyone", type: "teacher", session_length: 1 },
  ],
  volunteers: [
    { id: "local-alex", name: "Alex Rivera", company: "Northside Design", email: "duplicate@example.test", available_sessions: [1, 2] },
    { id: "local-morgan", name: "Morgan Lee", company: "Field Studio", email: "duplicate@example.test", available_sessions: [2] },
    { id: "local-sky", name: "Sky Quinn", company: "Maker Studio", email: "sky@example", available_sessions: [] },
  ],
  assignments: [
    ...[1, 2].map(session => ({
      volunteer_id: "local-alex", session_id: session, session_part: session, session_length: 2, block_id: "devices-1",
      topic_id: "devices", topic_name: "Building smart devices", topic_type: "student", is_manual: false, source: "auto",
    })),
    { volunteer_id: "local-morgan", session_id: 2, session_part: 1, session_length: 1, topic_id: "design",
      topic_name: "Design for everyone", topic_type: "teacher", is_manual: true, source: "manual" },
  ],
};
if (process.env.PORTAL_TEST_SCHEDULE) {
  const source = (await readFile(process.env.PORTAL_TEST_SCHEDULE, "utf8")).replace(/^\uFEFF/, "");
  const report = await admin.mutation(api.importSchedule.upload, {
    json: source, dryRun: true,
  });
  assert.deepEqual(report.errors, []);
  assert.ok(report.assignments >= JSON.parse(source).assignments.length);
}
const json = JSON.stringify(fixture);
const initial = await admin.mutation(api.importSchedule.upload, { json, dryRun: false });
assert.equal(initial.offerings, 2);
assert.equal(initial.warnings.length, 2);
const overview = () => admin.query(api.organizer.overview);
const data = await overview();
const alex = data.presenters.find(person => person.sourceId === "local-alex")!;
const morgan = data.presenters.find(person => person.sourceId === "local-morgan")!;
assert.notEqual(alex.code, morgan.code);
assert.equal(data.rooms.length, 0);
const alexCredential = await admin.mutation(api.auth.issue, { presenterId: alex.id, reset: false });
const morganCredential = await admin.mutation(api.auth.issue, { presenterId: morgan.id, reset: false });
assert.notEqual(alexCredential.password, morganCredential.password);
assert.equal(alexCredential.username, alex.code);
assert.match(alexCredential.username, /^P[1-9]\d{3}$/);
assert.match(alexCredential.password, /^(?:[a-z]+ ){4}\d{3}$/);
await assert.rejects(() => admin.mutation(api.auth.issue, { presenterId: alex.id, reset: false }), /already has/);
const wrong = await guest.mutation(api.auth.signInWithUsernamePassword, { username: morgan.code, password: "wrong-test-password" });
assert.equal(wrong.status, "error");
const signedIn = await signIn(alex.code, alexCredential.password);
assert.equal((await signedIn.query(api.auth.viewer))?.mustChange, true);
await assert.rejects(() => signedIn.query(api.schedule.mine), /authorized account/);
await assert.rejects(() => signedIn.query(api.schedule.preview, { presenterId: morgan.id }), /authorized account/);
await assert.rejects(() => signedIn.mutation(api.auth.issue, { presenterId: morgan.id, reset: true }), /authorized account/);
await assert.rejects(() => signedIn.mutation(api.importSchedule.upload, { json, dryRun: false }), /authorized account/);
const password = randomBytes(24).toString("base64url");
const otherSession = await signIn(morgan.code, morganCredential.password);
const wrongChange = await otherSession.mutation(api.auth.changePassword, { currentPassword: "wrong-test-password", newPassword: password });
assert.equal(wrongChange.success, false);

const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await mkdir("test-results/screens", { recursive: true });
  await page.goto(web + "/login");
  await expect(page.getByRole("heading", { name: "Organizer sign-in" })).toBeVisible();
  const brand = page.getByRole("img", { name: "Innovation Academy" });
  await expect(brand).toBeVisible();
  await expect.poll(() => brand.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(192);
  async function viewportChecks(current: typeof page, label: string, screenshots = false) {
    for (const [width, height] of [[320, 568], [360, 800], [375, 812], [390, 844], [414, 896], [430, 932], [768, 1024], [844, 390], [1440, 900]]) {
      await current.setViewportSize({ width, height });
      await expect.poll(() => current.evaluate(() => document.documentElement.scrollWidth), {
        message: label + " overflows at " + width,
      }).toBeLessThanOrEqual(width);
      if (screenshots && [390, 1440].includes(width)) await current.screenshot({ path: "test-results/screens/" + label + "-" + width + ".png", fullPage: true });
    }
    await current.setViewportSize({ width: 390, height: 844 });
    const enlarged = await current.addStyleTag({ content: "html { font-size: 200% }" });
    assert.equal(await current.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, label + " overflows at 200% text size");
    await enlarged.evaluate(style => style.remove());
  }
  await viewportChecks(page, "login", true);
  const publicPage = await context.newPage();
  await publicPage.goto(web);
  await expect(publicPage.getByRole("link", { name: "Alex Rivera" })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: "Morgan Lee" })).toBeVisible();
  await expect(publicPage.getByRole("link", { name: "Sky Quinn" })).toHaveCount(0);
  const list = await guest.query(api.schedule.directory);
  assert.deepEqual(Object.keys(list[0]).sort(), ["id", "name"]);
  const publicDetail = await guest.query(api.schedule.publicPresenter, { id: list[0].id });
  assert.deepEqual(Object.keys(publicDetail!.presenter), ["name"]);
  await viewportChecks(publicPage, "public-directory", true);
  await publicPage.getByRole("searchbox", { name: "Search by presenter name" }).fill("rivéra alex");
  await expect(publicPage.getByRole("link", { name: "Morgan Lee" })).toHaveCount(0);
  await publicPage.getByRole("link", { name: "Alex Rivera" }).click();
  await expect(publicPage.getByRole("heading", { name: "Alex Rivera" })).toBeVisible();
  await viewportChecks(publicPage, "public-schedule", true);
  await publicPage.getByRole("link", { name: "Sessions" }).click();
  await publicPage.getByRole("button", { name: /^Session 2/ }).click();
  await publicPage.getByLabel("Workshop audience").selectOption("teacher");
  await expect(publicPage.getByRole("heading", { name: "Design for everyone" })).toBeVisible();
  await expect(publicPage.getByRole("heading", { name: "Building smart devices" })).toHaveCount(0);
  await viewportChecks(publicPage, "public-sessions", true);
  await publicPage.close();
  async function formSignIn(current: typeof page, username: string, password: string) {
    await current.getByLabel("Organizer or presenter ID").fill(username);
    await current.getByLabel("Password", { exact: true }).fill(password);
    await current.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await formSignIn(page, alex.code, alexCredential.password);
  await expect(page).toHaveURL(/change-password$/);
  await page.getByLabel("Current temporary password", { exact: true }).fill(alexCredential.password);
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm new password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/schedule$/);
  await expect(page.getByText("Alex Rivera")).toBeVisible();
  await expect(page.getByText("Room TBD").first()).toBeVisible();
  await expect(page.getByText("No presentation scheduled")).toHaveCount(2);
  await expect(page.getByText("Part 2 of 2", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your schedule" })).toBeVisible();

  const newSession = await signIn(alex.code, password);
  await assert.rejects(() => signedIn.query(api.schedule.mine), /authorized account/);
  const noDraft = await newSession.query(api.schedule.mine);
  assert.equal(noDraft.sessions[0].assignment?.room, null);
  assert.equal(noDraft.sessions[2].assignment, null);
  assert.equal(noDraft.sessions[0].assignment?.offeringId, noDraft.sessions[1].assignment?.offeringId);
  assert.ok(!JSON.stringify(noDraft).includes("Morgan"));
  const slots = (await overview()).offerings;
  const block = slots.find(row => row.sessions.length === 2)!;
  const other = slots.find(row => row.sessions.length === 1)!;
  const roomFields = { building: "Main building", floor: "", directions: "Enter from the east corridor.", active: true };
  await assert.rejects(() => newSession.mutation(api.rooms.save, { ...roomFields, label: "Unauthorized" }), /authorized account/);

  const adminPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await adminPage.goto(web + "/login");
  await formSignIn(adminPage, organizerId, organizerPassword);
  await expect(adminPage.getByRole("heading", { name: "Organizer workspace" })).toBeVisible();
  const organizerNav = adminPage.getByRole("navigation", { name: "Organizer sections" });
  const hoverHighlight = organizerNav.locator('[data-slot="fluid-hover-highlight"]');
  await organizerNav.getByRole("button", { name: "Rooms", exact: true }).hover();
  await expect(hoverHighlight).toHaveCount(1);
  await organizerNav.getByRole("button", { name: "Presenters", exact: true }).hover();
  await expect(hoverHighlight).toHaveCount(1);
  await adminPage.getByRole("button", { name: "Rooms", exact: true }).click();
  await expect(organizerNav.getByRole("button", { name: "Rooms", exact: true })).toHaveAttribute("aria-pressed", "true");
  await adminPage.getByLabel("Room label").fill("Room A");
  await adminPage.getByLabel("Building").fill(roomFields.building);
  await adminPage.getByLabel("Directions").fill(roomFields.directions);
  await adminPage.getByRole("button", { name: "Add room" }).click();
  await expect(adminPage.getByText("Room added.")).toBeVisible();
  const roomA = (await overview()).rooms.find(room => room.label === "Room A")!._id;
  const roomB = await admin.mutation(api.rooms.save, { ...roomFields, label: "Room B" });
  const current = async (id: typeof block.id) => (await overview()).offerings.find(row => row.id === id)!;
  const draft = async (id: typeof block.id, proposal: typeof block.draft) =>
    admin.mutation(api.rooms.saveDraft, { id, revision: (await current(id)).revision, proposal });
  const publish = async (id: typeof block.id) => admin.mutation(api.rooms.publish, { id, revision: (await current(id)).revision });
  const verifyRoom = async (label: string | null) =>
    assert.deepEqual((await newSession.query(api.schedule.mine)).sessions.slice(0, 2).map(slot => slot.assignment?.room?.label ?? null), [label, label]);

  await adminPage.getByRole("button", { name: "Offerings", exact: true }).click();
  await adminPage.getByText("Building smart devices", { exact: true }).click();
  await adminPage.getByLabel("Proposed room").selectOption({ label: "Room A" });
  await adminPage.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(adminPage.getByText("Draft: Room A")).toBeVisible();
  await verifyRoom(null);
  await adminPage.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Room A", { exact: true }).first()).toBeVisible();
  await verifyRoom("Room A");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText("Room A", { exact: true }).last()).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await viewportChecks(page, "schedule", true);
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await viewportChecks(page, "account");
  await draft(other.id, { action: "set", roomId: roomA });
  assert.match((await current(other.id)).problem ?? "", /session 2/);
  await assert.rejects(() => publish(other.id), /already published/);
  await draft(other.id, { action: "none" });
  await draft(block.id, { action: "set", roomId: roomB });
  await verifyRoom("Room A");
  await draft(block.id, { action: "none" });
  await verifyRoom("Room A");
  await draft(block.id, { action: "set", roomId: roomB });
  await publish(block.id);
  await verifyRoom("Room B");
  await draft(block.id, { action: "clear" });
  await verifyRoom("Room B");
  await admin.mutation(api.importSchedule.upload, { json, dryRun: false });
  assert.equal((await overview()).presenters.length, 3);
  assert.equal((await current(block.id)).draft.action, "clear");
  await verifyRoom("Room B");
  await assert.rejects(() => admin.mutation(api.rooms.save, { id: roomB, ...roomFields, active: false, label: "Room B" }), /Clear or move/);
  await publish(block.id);
  await verifyRoom(null);
  await adminPage.close();

  // Use a separate session for the organizer visual checks.
  await context.close();
  const adminVisualContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const adminVisualPage = await adminVisualContext.newPage();
  await adminVisualPage.goto(web + "/login");
  await formSignIn(adminVisualPage, organizerId, organizerPassword);
  await expect(adminVisualPage.getByLabel("Find an offering")).toBeVisible();
  const filters = adminVisualPage.getByRole("button", { name: /^Filters/ });
  const sessionFilter = adminVisualPage.getByLabel("Session", { exact: true });
  await expect(sessionFilter).toBeHidden();
  await filters.click();
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await sessionFilter.selectOption("1");
  await expect(adminVisualPage.getByText("1 of 2 offerings")).toBeVisible();
  await filters.click();
  await expect(filters).toHaveText("Filters (1)");
  await expect(sessionFilter).toBeHidden();
  await adminVisualPage.setViewportSize({ width: 1024, height: 768 });
  await expect(filters).toBeHidden();
  await expect(sessionFilter).toHaveValue("1");
  await sessionFilter.selectOption("");
  await viewportChecks(adminVisualPage, "admin", true);
  for (const section of ["Rooms", "Presenters", "Imports & history"]) {
    await adminVisualPage.getByRole("button", { name: section, exact: true }).click();
    await expect(adminVisualPage.getByRole("heading", { name: section, exact: true })).toBeVisible();
    await viewportChecks(adminVisualPage, section);
  }

  const reset = await admin.mutation(api.auth.issue, { presenterId: alex.id, reset: true });
  assert.equal(reset.username, alex.code);
  assert.notEqual(reset.password, alexCredential.password);
  assert.match(reset.password, /^(?:[a-z]+ ){4}\d{3}$/);
  await assert.rejects(() => newSession.query(api.schedule.mine), /authorized account/);
  const resetSession = await signIn(alex.code, reset.password);
  assert.equal((await resetSession.query(api.auth.viewer))?.mustChange, true);
  await admin.mutation(api.auth.setDisabled, { presenterId: alex.id, disabled: true });
  assert.equal(await resetSession.query(api.auth.viewer), null);
  await assert.rejects(() => signIn(alex.code, reset.password), /authorized account/);

  let limited = false;
  for (let count = 0; count < 20 && !limited; count++) {
    const result = await guest.mutation(api.auth.signInWithUsernamePassword, { username: morgan.code, password: "wrong-test-password" });
    limited = result.status === "error" && result.userError.error === "RATE_LIMITED";
  }
  assert.equal(limited, true);
  console.log("PASS first-login change, scoped schedule, room draft/publish/replace/clear/discard, overlap prevention, reimport, reset, disable, rate limit, print and responsive browser checks");
} finally {
  await browser.close();
}
