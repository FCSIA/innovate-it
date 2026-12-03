import { v } from "convex/values";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { uniquePresenterCode } from "./auth";
import { audit, requireAdmin } from "./access";
import type { Doc, Id } from "./_generated/dataModel";
import { parseSchedule } from "./parseSchedule";
import { EVENT_DATE, EVENT_NAME, EVENT_ZONE } from "../lib/event";

type Plan = Extract<ReturnType<typeof parseSchedule>, { ok: true }>;

function sourceRoom(offering: Plan["offerings"][number], prior?: Doc<"offerings">) {
  if (prior?.publishedAt !== undefined || prior?.groupedInto || (prior && prior.draft.action !== "none")) return undefined;
  return offering.room;
}

async function validateReimport(ctx: MutationCtx, parsed: Plan) {
  const [existing, topics, presenters, rooms] = await Promise.all([
    ctx.db.query("offerings").collect(), ctx.db.query("topics").collect(),
    ctx.db.query("presenters").collect(), ctx.db.query("rooms").collect(),
  ]);
  const errors: string[] = [];
  const byKey = new Map(existing.map(offering => [offering.sourceKey, offering]));
  const byId = new Map(existing.map(offering => [offering._id, offering]));
  const incoming = new Map(parsed.offerings.map(offering => [offering.key, offering]));
  const topicIds = new Map(topics.map(topic => [topic._id, topic.sourceId]));
  const groupedParents = new Set(existing.flatMap(row => row.groupedInto ? [row.groupedInto] : []));
  const aliases = new Map(presenters.map(person => [person.sourceId, person.linkedTo ?? person._id]));
  const roomsById = new Map(rooms.map(room => [room._id, room]));
  const roomsByLabel = new Map(rooms.map(room => [room.normalized, room]));
  const roomSlots = new Map<string, string>();
  const presenterSlots = new Map<string, string>();
  for (const offering of parsed.offerings) {
    const prior = byKey.get(offering.key);
    const primary = prior?.groupedInto ? byId.get(prior.groupedInto) : undefined;
    const effectiveKey = primary?.sourceKey ?? offering.key;
    if (primary && !incoming.has(primary.sourceKey)) {
      errors.push("Unlink the co-presenters before removing their primary offering: " + primary.sourceKey);
    }
    if (prior && (topicIds.get(prior.topicId) !== offering.topicId || prior.sessions.join() !== offering.sessions.join()) &&
        (prior.publishedRoomId || prior.draft.action !== "none" || primary || groupedParents.has(prior._id))) {
      errors.push("Resolve the room or co-presenter link before changing this block: " + offering.key);
    }
    const importedRoom = sourceRoom(offering, prior);
    const published = prior?.publishedRoomId ? roomsById.get(prior.publishedRoomId) : undefined;
    const normalized = importedRoom === undefined ? published?.normalized : importedRoom?.label.toLowerCase();
    if (normalized && !primary) {
      if (roomsByLabel.get(normalized)?.active === false) errors.push("The schedule references an inactive room: " + normalized + ".");
      for (const session of offering.sessions) {
        const key = JSON.stringify([normalized, session]);
        if (roomSlots.has(key)) errors.push("Room " + normalized + " would be booked twice in session " + session + ".");
        roomSlots.set(key, offering.key);
      }
    }
    for (const row of offering.parts) {
      for (const presenterId of row.presenterIds) {
        const key = JSON.stringify([aliases.get(presenterId) ?? presenterId, row.session_id]);
        const previous = presenterSlots.get(key);
        if (previous && previous !== effectiveKey) errors.push("A linked identity would have conflicting offerings in session " + row.session_id + ".");
        presenterSlots.set(key, effectiveKey);
      }
    }
  }
  return { errors: errors.slice(0, 50), roomsByLabel };
}

async function importSchedule(ctx: MutationCtx, json: string, dryRun: boolean, actor?: Id<"users">) {
    if (json.length > 900_000) throw new Error("Schedule exceeds import size limit.");
    let raw: unknown;
    try { raw = JSON.parse(json); } catch { raw = null; }
    const parsed = parseSchedule(raw);
    const validation = parsed.ok ? await validateReimport(ctx, parsed) : { errors: parsed.errors, roomsByLabel: new Map<string, Doc<"rooms">>() };
    const { errors } = validation;
    const report = {
      exportedAt: parsed.ok ? parsed.data.exported_at : "",
      applied: parsed.ok && !dryRun && !errors.length,
      presenters: parsed.ok ? parsed.data.volunteers.length : 0,
      assignments: parsed.ok ? parsed.offerings.reduce((total, offering) => total +
        offering.parts.reduce((count, row) => count + row.presenterIds.length, 0), 0) : 0,
      offerings: parsed.ok ? parsed.offerings.length : 0,
      topics: parsed.ok ? parsed.data.topics.length : 0,
      warnings: parsed.ok ? parsed.warnings : [],
      errors,
    };
    if (!parsed.ok || !report.applied) {
      await ctx.db.insert("imports", report);
      return report;
    }
    const event = await ctx.db.query("events").unique();
    const eventFields = { name: EVENT_NAME, date: EVENT_DATE, timezone: EVENT_ZONE };
    if (event) await ctx.db.patch(event._id, eventFields);
    else await ctx.db.insert("events", eventFields);
    for (const session of parsed.sessions) {
      const existing = await ctx.db.query("sessions").withIndex("by_order", q => q.eq("order", session.order)).unique();
      if (existing) await ctx.db.patch(existing._id, session);
      else await ctx.db.insert("sessions", session);
    }
    const people = new Map<string, Id<"presenters">>();
    for (const person of parsed.data.volunteers) {
      const existing = await ctx.db.query("presenters").withIndex("by_source", q => q.eq("sourceId", person.id)).unique();
      const fields = { sourceId: person.id, name: person.name,
        company: person.company === undefined ? existing?.company ?? "" : person.company?.trim() ?? "",
        email: person.email === undefined ? existing?.email ?? "" : person.email?.trim() ?? "" };
      if (existing) {
        await ctx.db.patch(existing._id, fields);
        people.set(person.id, existing._id);
      } else {
        people.set(person.id, await ctx.db.insert("presenters", {
          ...fields, code: await uniquePresenterCode(ctx), disabled: false, mustChange: false,
        }));
      }
    }
    const topics = new Map<string, Id<"topics">>();
    for (const topic of parsed.data.topics) {
      const existing = await ctx.db.query("topics").withIndex("by_source", q => q.eq("sourceId", topic.id)).unique();
      const fields = { sourceId: topic.id, name: topic.name, audience: topic.type, length: topic.session_length ?? 1 };
      if (existing) await ctx.db.patch(existing._id, fields);
      topics.set(topic.id, existing?._id ?? await ctx.db.insert("topics", fields));
    }
    const currentOfferings = await ctx.db.query("offerings").collect();
    const currentAssignments = await ctx.db.query("assignments").collect();
    const existingOfferings = new Map(currentOfferings.map(item => [item.sourceKey, item]));
    const existingAssignments = new Map(currentAssignments.map(item => [item.sourceKey, item]));
    const seenOfferings = new Set<string>();
    const seenAssignments = new Set<string>();
    const roomIds = new Map([...validation.roomsByLabel].map(([label, room]) => [label, room._id]));
    for (const offering of parsed.offerings) {
      seenOfferings.add(offering.key);
      const existing = existingOfferings.get(offering.key);
      const fields = { sourceKey: offering.key, topicId: topics.get(offering.topicId)!, sessions: offering.sessions, active: true };
      const room = sourceRoom(offering, existing);
      let publishedRoomId = existing?.publishedRoomId ?? null;
      if (room === null) publishedRoomId = null;
      if (room) {
        const normalized = room.label.toLowerCase();
        publishedRoomId = roomIds.get(normalized) ?? await ctx.db.insert("rooms", {
          ...room, normalized, building: "", directions: "", active: true,
        });
        roomIds.set(normalized, publishedRoomId);
      }
      if (existing) await ctx.db.patch(existing._id, { ...fields, publishedRoomId,
        revision: existing.revision + Number(publishedRoomId !== existing.publishedRoomId) });
      const offeringId = existing?._id ?? await ctx.db.insert("offerings", {
        ...fields, draft: { action: "none" }, publishedRoomId, revision: 0,
      });
      for (const row of offering.parts) {
        for (const presenterId of row.presenterIds) {
          const sourceKey = JSON.stringify(presenterId === row.volunteer_id
            ? [offering.key, row.session_id] : [offering.key, row.session_id, presenterId]);
          const existingRow = existingAssignments.get(sourceKey);
          seenAssignments.add(sourceKey);
          const assignment = {
            sourceKey, offeringId, presenterId: people.get(presenterId)!, session: row.session_id,
            part: row.session_part, source: row.source, blockId: row.block_id ?? undefined, manual: row.is_manual, active: true,
          };
          if (existingRow) await ctx.db.patch(existingRow._id, assignment);
          else await ctx.db.insert("assignments", assignment);
        }
      }
    }
    for (const item of currentOfferings) {
      if (item.active && !seenOfferings.has(item.sourceKey)) await ctx.db.patch(item._id, { active: false });
    }
    for (const item of currentAssignments) {
      if (item.active && !seenAssignments.has(item.sourceKey)) await ctx.db.patch(item._id, { active: false });
    }
    await ctx.db.insert("imports", report);
    await audit(ctx, actor, "schedule_imported", EVENT_DATE, parsed.data.exported_at);
    return report;
}

const args = { json: v.string(), dryRun: v.boolean() };
export const run = internalMutation({
  args,
  handler: (ctx, { json, dryRun }) => importSchedule(ctx, json, dryRun),
});

export const upload = mutation({
  args,
  handler: async (ctx, { json, dryRun }) => importSchedule(ctx, json, dryRun, await requireAdmin(ctx)),
});

// This bridges the CLI's file import and internal functions on platforms with
// short command-line argument limits. No browser function can read staging.
export const consumeStaged = internalMutation({
  args: { key: v.string(), dryRun: v.boolean() },
  handler: async (ctx, { key, dryRun }) => {
    const staged = await ctx.db.query("stagedScheduleImports").withIndex("by_key", q => q.eq("key", key)).unique();
    if (!staged) throw new Error("The selected schedule upload was not found.");
    const report = await importSchedule(ctx, staged.json, dryRun);
    await ctx.db.delete(staged._id);
    return report;
  },
});
