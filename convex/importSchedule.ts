import { v } from "convex/values";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { uniquePresenterCode } from "./auth";
import { audit, requireAdmin } from "./access";
import type { Id } from "./_generated/dataModel";
import { parseSchedule } from "./parseSchedule";
import { EVENT_DATE, EVENT_NAME, EVENT_ZONE } from "../lib/event";

async function importSchedule(ctx: MutationCtx, json: string, dryRun: boolean, actor?: Id<"users">) {
    if (json.length > 900_000) throw new Error("Schedule exceeds import size limit.");
    let raw: unknown;
    try { raw = JSON.parse(json); } catch { raw = null; }
    const parsed = parseSchedule(raw);
    const report = {
      exportedAt: parsed.ok ? parsed.data.exported_at : "",
      applied: parsed.ok && !dryRun,
      presenters: parsed.ok ? parsed.data.volunteers.length : 0,
      assignments: parsed.ok ? parsed.data.assignments.length : 0,
      offerings: parsed.ok ? parsed.offerings.length : 0,
      topics: parsed.ok ? parsed.data.topics.length : 0,
      warnings: parsed.ok ? parsed.warnings : [],
      errors: parsed.ok ? [] : parsed.errors,
    };
    if (!parsed.ok || dryRun) {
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
      const fields = { sourceId: person.id, name: person.name, company: person.company?.trim() ?? "", email: person.email?.trim() ?? "" };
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
    for (const offering of parsed.offerings) {
      const existing = existingOfferings.get(offering.key);
      const fields = { sourceKey: offering.key, topicId: topics.get(offering.topicId)!, sessions: offering.sessions, active: true };
      seenOfferings.add(offering.key);
      if (existing && (existing.topicId !== fields.topicId || existing.sessions.join() !== fields.sessions.join()) &&
          (existing.publishedRoomId || existing.draft.action !== "none" || existing.groupedInto ||
           currentOfferings.some(candidate => candidate.groupedInto === existing._id))) {
        report.errors.push("Resolve the room or co-presenter link before changing this existing block: " + offering.key);
      }
    }
    if (report.errors.length) {
      // Existing administrative decisions cannot safely follow a changed block.
      throw new Error(report.errors.join("\n"));
    }
    for (const offering of parsed.offerings) {
      const existing = existingOfferings.get(offering.key);
      const fields = { sourceKey: offering.key, topicId: topics.get(offering.topicId)!, sessions: offering.sessions, active: true };
      if (existing) await ctx.db.patch(existing._id, fields);
      const offeringId = existing?._id ?? await ctx.db.insert("offerings", {
        ...fields, draft: { action: "none" }, publishedRoomId: null, revision: 0,
      });
      for (const row of offering.parts) {
        const sourceKey = JSON.stringify([offering.key, row.session_id]);
        const existingRow = existingAssignments.get(sourceKey);
        seenAssignments.add(sourceKey);
        const assignment = {
          sourceKey, offeringId, presenterId: people.get(row.volunteer_id)!, session: row.session_id,
          part: row.session_part, source: row.source, blockId: row.block_id ?? undefined, manual: row.is_manual, active: true,
        };
        if (existingRow) await ctx.db.patch(existingRow._id, assignment);
        else await ctx.db.insert("assignments", assignment);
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
