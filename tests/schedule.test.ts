import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSchedule } from "../convex/parseSchedule";
import { featuredSession, timeRange } from "../lib/event";

const fixture = {
  event_name: "Innovate IT: The Future Summit 2026",
  date: "December 4th, 2026",
  exported_at: "2026-11-17T21:14:07.430Z",
  sessions: ["10:25 AM - 11:00 AM", "11:05 AM - 11:40 AM", "11:45 AM - 12:20 PM", "12:25 PM - 1:00 PM"]
    .map((time, i) => ({ id: i + 1, name: "Session " + (i + 1), time })),
  topics: [{ id: "build", name: "Build together", type: "student", session_length: 2 }],
  volunteers: [
    { id: "first", name: "First Presenter", email: "same@example.test", available_sessions: [1, 2] },
    { id: "second", name: "Second Presenter", email: "same@example.test", available_sessions: [2] },
    { id: "third", name: "Third Presenter", email: "bad@email", available_sessions: [] },
  ],
  assignments: [1, 2].map(session => ({
    volunteer_id: "first", session_id: session, topic_id: "build", topic_name: "Build together", topic_type: "student",
    is_manual: false, source: "auto", session_part: session, session_length: 2, block_id: "block",
  })),
};

test("source identities are preserved, contact warnings are reported, and double slots become one offering", () => {
  const parsed = parseSchedule(fixture);
  assert.ok(parsed.ok);
  assert.equal(parsed.data.volunteers.length, 3);
  assert.equal(parsed.offerings.length, 1);
  assert.deepEqual(parsed.offerings[0].sessions, [1, 2]);
  assert.deepEqual(parsed.warnings.find(item => item.kind === "duplicate_email")?.sourceIds, ["first", "second"]);
  assert.ok(parsed.warnings.some(item => item.kind === "invalid_email"));
});

test("an incomplete block and conflicting presenter rows are rejected", () => {
  assert.equal(parseSchedule({ ...fixture, assignments: [fixture.assignments[0]] }).ok, false);
  assert.equal(parseSchedule({ ...fixture, assignments: [...fixture.assignments, fixture.assignments[0]] }).ok, false);
});

test("the Eastern event clock distinguishes first, now, breaks, and completion", () => {
  const parsed = parseSchedule(fixture);
  assert.ok(parsed.ok);
  const slots = new Set([1, 2]);
  const { sessions } = parsed;
  assert.equal(sessions[0].start, Date.parse("2026-12-04T15:25:00Z"));
  assert.equal(timeRange(sessions[0].start, sessions[0].end), "10:25 – 11:00 AM");
  assert.equal(featuredSession(sessions, slots, Date.parse("2026-12-04T04:59:00Z"))?.label, "First up");
  assert.equal(featuredSession(sessions, slots, sessions[0].start)?.label, "Happening now");
  assert.equal(featuredSession(sessions, slots, sessions[0].end)?.label, "Up next");
  assert.equal(featuredSession(sessions, slots, sessions[1].end)?.label, "All sessions complete");
  assert.equal(featuredSession(sessions, new Set(), sessions[0].start), null);
});

test("the supplied export normalizes all 151 assignments", { skip: !process.env.PORTAL_TEST_SCHEDULE }, () => {
  const result = parseSchedule(JSON.parse(readFileSync(process.env.PORTAL_TEST_SCHEDULE!, "utf8")));
  assert.ok(result.ok);
  assert.equal(result.data.volunteers.length, 58);
  assert.equal(result.data.topics.length, 23);
  assert.equal(result.data.assignments.length, 151);
  assert.equal(result.offerings.length, 134);
  assert.equal(result.offerings.filter(item => item.sessions.length === 2).length, 17);
  assert.deepEqual(result.warnings.find(item => item.kind === "duplicate_email")?.sourceIds, ["vol_054", "vol_055"]);
});
