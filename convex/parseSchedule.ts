import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { EVENT_DATE, EVENT_NAME, EVENT_ZONE } from "../lib/event";

const slot = z.number().int().min(1).max(4);
const id = z.string().trim().min(1).max(100);
const text = z.string().max(500);
const type = z.enum(["student", "teacher"]);
const length = z.union([z.literal(1), z.literal(2)]);
const source = z.object({
  event_name: z.literal(EVENT_NAME),
  date: z.enum(["December 4th, 2026", EVENT_DATE]),
  exported_at: z.string().min(1),
  sessions: z.array(z.object({ id: slot, name: text, time: text })).length(4),
  rooms: z.array(z.object({ id, name: z.string().trim().max(100).nullish(), room_number: z.string().trim().max(100).nullish(),
    floor_name: z.string().trim().max(60).nullish(), capacity: z.number().int().min(0).max(100_000).nullish() })).max(500).optional(),
  topics: z.array(z.object({ id, name: text.min(1), type, session_length: length.nullish() })).max(200),
  volunteers: z.array(z.object({
    id,
    name: text.min(1),
    company: text.nullish(),
    email: text.nullish(),
    available_sessions: z.array(slot),
  })).max(500),
  assignments: z.array(z.object({
    volunteer_id: id,
    volunteer_name: text.optional(),
    session_id: slot,
    topic_id: id,
    topic_name: text,
    topic_type: type,
    is_manual: z.boolean(),
    source: id,
    session_part: length,
    session_length: length,
    block_id: id.nullish(),
    room_id: id.nullish(),
    co_volunteers: z.array(z.object({ volunteer_id: id, volunteer_name: text, company: text.nullish() })).nullish(),
  })).max(2000),
});

export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

function timestamp(value: string) {
  const match = /^(\d{1,2}):(\d{2})\s+(AM|PM)$/.exec(value);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12 || Number(match[2]) > 59) {
    throw new Error("Invalid session time.");
  }
  const hour = Number(match[1]) % 12 + (match[3] === "PM" ? 12 : 0);
  const time = new Temporal.PlainTime(hour, Number(match[2]));
  return Temporal.PlainDate.from(EVENT_DATE).toZonedDateTime({ timeZone: EVENT_ZONE, plainTime: time }).epochMilliseconds;
}

type Warning = {
  key: string;
  kind: "duplicate_email" | "invalid_email" | "availability" | "source_mismatch";
  sourceIds: string[];
  message: string;
};

export function parseSchedule(raw: unknown) {
  const parsed = source.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, errors: parsed.error.issues.map(issue => issue.path.join(".") + " — " + issue.message).slice(0, 50) };
  }
  const data = parsed.data;
  const errors: string[] = [];
  const warnings: Warning[] = [];
  const topics = new Map(data.topics.map(topic => [topic.id, topic]));
  const people = new Map(data.volunteers.map(person => [person.id, person]));
  if (topics.size !== data.topics.length) errors.push("Duplicate source topic IDs.");
  if (people.size !== data.volunteers.length) errors.push("Duplicate source volunteer IDs.");
  const rooms = new Map(data.rooms?.map(room => [room.id, { label: room.name || room.room_number || "",
    floor: room.floor_name ?? "", capacity: room.capacity || undefined }]));
  if (data.rooms && rooms.size !== data.rooms.length) errors.push("Duplicate source room IDs.");
  const derived = new Map<string, (typeof data.volunteers)[number]>();
  for (const row of data.assignments) {
    for (const person of [{ volunteer_id: row.volunteer_id, volunteer_name: row.volunteer_name, company: undefined }, ...(row.co_volunteers ?? [])]) {
      const name = person.volunteer_name?.trim();
      if (people.has(person.volunteer_id) || !name) continue;
      const existing = derived.get(person.volunteer_id);
      if (existing && existing.name !== name) errors.push("Inconsistent assignment names for " + person.volunteer_id + ".");
      const entry = existing ?? { id: person.volunteer_id, name, company: person.company, available_sessions: [] };
      if (!entry.available_sessions.includes(row.session_id)) entry.available_sessions.push(row.session_id);
      derived.set(entry.id, entry);
    }
  }
  for (const [key, person] of derived) people.set(key, person);
  data.volunteers = [...people.values()];
  const sessions: { order: number; start: number; end: number }[] = [];
  for (const session of data.sessions.toSorted((a, b) => a.id - b.id)) {
    try {
      const parts = session.time.split(/\s+-\s+/);
      if (parts.length !== 2) throw new Error("Expected a start and end time.");
      const start = timestamp(parts[0]);
      const end = timestamp(parts[1]);
      if (session.id !== sessions.length + 1 || end <= start || (sessions.at(-1)?.end ?? 0) > start) {
        throw new Error("Session ID, time range or order is invalid.");
      }
      sessions.push({ order: session.id, start, end });
    } catch (error) {
      errors.push("Session " + session.id + " — " + (error as Error).message);
    }
  }
  const emails = new Map<string, string[]>();
  for (const person of people.values()) {
    const email = person.email?.trim().toLowerCase();
    if (!email) continue;
    if (!validEmail(email)) {
      warnings.push({ key: "email:" + person.id, kind: "invalid_email", sourceIds: [person.id], message: "Malformed contact email." });
      continue;
    }
    emails.set(email, [...(emails.get(email) ?? []), person.id]);
  }
  for (const ids of emails.values()) {
    if (ids.length > 1) warnings.push({
      key: "duplicate:" + ids.toSorted().join(","), kind: "duplicate_email", sourceIds: ids,
      message: "These source records share a contact email. Review their identities before linking access.",
    });
  }
  const assignmentKeys = new Set<string>();
  const groups = new Map<string, typeof data.assignments>();
  for (const assignment of data.assignments) {
    const person = people.get(assignment.volunteer_id);
    const topic = topics.get(assignment.topic_id);
    const key = assignment.volunteer_id + ":" + assignment.session_id;
    if (!person || !topic) {
      errors.push(key + " references an unknown presenter or topic.");
      continue;
    }
    for (const presenterId of new Set([person.id, ...(assignment.co_volunteers ?? []).map(co => co.volunteer_id)])) {
      const personSlot = presenterId + ":" + assignment.session_id;
      if (!people.has(presenterId)) errors.push(personSlot + " references an unknown co-presenter.");
      if (assignmentKeys.has(personSlot)) errors.push(personSlot + " has conflicting assignments.");
      assignmentKeys.add(personSlot);
    }
    if (assignment.room_id && !rooms.get(assignment.room_id)?.label) errors.push(key + " references an unknown room.");
    if (!person.available_sessions.includes(assignment.session_id)) warnings.push({
      key: "availability:" + key, kind: "availability", sourceIds: [person.id],
      message: "Assigned in session " + assignment.session_id + " outside recorded availability.",
    });
    if (topic.name !== assignment.topic_name || topic.type !== assignment.topic_type ||
        (topic.session_length != null && topic.session_length !== assignment.session_length)) warnings.push({
      key: "topic:" + key, kind: "source_mismatch", sourceIds: [person.id],
      message: "Topic definition differs from the assignment in session " + assignment.session_id + ".",
    });
    if (assignment.session_length === 2 && !assignment.block_id) errors.push(key + " has no block ID.");
    if (assignment.session_length === 1 && (assignment.session_part !== 1 || assignment.block_id)) errors.push(key + " has unexpected block metadata.");
    const group = assignment.block_id
      ? JSON.stringify(["block", person.id, assignment.block_id])
      : JSON.stringify(["slot", person.id, assignment.session_id, topic.id]);
    groups.set(group, [...(groups.get(group) ?? []), assignment]);
  }
  const offerings = [];
  for (const [key, parts] of groups) {
    const ordered = parts.toSorted((a, b) => a.session_id - b.session_id);
    const first = ordered[0];
    if (ordered.length !== first.session_length || ordered.some((item, index) =>
      item.session_id !== first.session_id + index || item.session_part !== index + 1 ||
      item.session_length !== first.session_length || item.topic_id !== first.topic_id)) {
      errors.push("Invalid or incomplete multi-session block for " + first.volunteer_id + " in session " + first.session_id + ".");
      continue;
    }
    const assignedRooms = new Set(ordered.flatMap(row => row.room_id ? [row.room_id] : []));
    if (assignedRooms.size > 1) errors.push("Conflicting rooms for a multi-session block: " + key + ".");
    const roomId = [...assignedRooms][0];
    const room = roomId ? rooms.get(roomId) : null;
    offerings.push({ key, topicId: first.topic_id, sessions: ordered.map(row => row.session_id),
      room: data.rooms ? room ?? null : undefined, parts: ordered.map(row => ({ ...row,
        presenterIds: [...new Set([row.volunteer_id, ...(row.co_volunteers ?? []).map(co => co.volunteer_id)])],
      })) });
  }
  return errors.length ? { ok: false as const, errors: errors.slice(0, 50) } :
    { ok: true as const, data, warnings, sessions, offerings };
}
