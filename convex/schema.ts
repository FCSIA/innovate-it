import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const audience = v.union(v.literal("student"), v.literal("teacher"));
export const draft = v.union(
  v.object({ action: v.literal("none") }),
  v.object({ action: v.literal("set"), roomId: v.id("rooms") }),
  v.object({ action: v.literal("clear") }),
);
export const roomFields = {
  label: v.string(),
  building: v.string(),
  floor: v.string(),
  directions: v.string(),
  capacity: v.optional(v.number()),
  active: v.boolean(),
};
export const warning = v.object({
  key: v.string(),
  kind: v.union(v.literal("duplicate_email"), v.literal("invalid_email"), v.literal("availability"), v.literal("source_mismatch")),
  sourceIds: v.array(v.string()),
  message: v.string(),
});

export default defineSchema({
  users: defineTable({}),
  enrollment: defineTable({}),
  admins: defineTable({ userId: v.id("users"), username: v.string() }).index("by_user", ["userId"]),
  events: defineTable({ name: v.string(), date: v.string(), timezone: v.string() }),
  sessions: defineTable({ order: v.number(), start: v.number(), end: v.number() }).index("by_order", ["order"]),
  presenters: defineTable({
    sourceId: v.string(),
    code: v.string(),
    name: v.string(),
    company: v.string(),
    email: v.string(),
    emailOverride: v.optional(v.string()),
    userId: v.optional(v.id("users")),
    linkedTo: v.optional(v.id("presenters")),
    disabled: v.boolean(),
    mustChange: v.boolean(),
  }).index("by_source", ["sourceId"]).index("by_code", ["code"])
    .index("by_user", ["userId"]).index("by_link", ["linkedTo"]),
  topics: defineTable({ sourceId: v.string(), name: v.string(), audience, length: v.number() })
    .index("by_source", ["sourceId"]),
  offerings: defineTable({
    sourceKey: v.string(),
    topicId: v.id("topics"),
    sessions: v.array(v.number()),
    publishedRoomId: v.union(v.id("rooms"), v.null()),
    draft,
    revision: v.number(),
    publishedAt: v.optional(v.number()),
    publishedBy: v.optional(v.id("users")),
    active: v.boolean(),
    groupedInto: v.optional(v.id("offerings")),
  }).index("by_source", ["sourceKey"]).index("by_published", ["publishedRoomId"]),
  assignments: defineTable({
    sourceKey: v.string(),
    presenterId: v.id("presenters"),
    offeringId: v.id("offerings"),
    session: v.number(),
    part: v.number(),
    blockId: v.optional(v.string()),
    source: v.string(),
    manual: v.boolean(),
    active: v.boolean(),
  }).index("by_source", ["sourceKey"]).index("by_presenter", ["presenterId"]),
  rooms: defineTable({ ...roomFields, normalized: v.string() }).index("by_label", ["normalized"]),
  imports: defineTable({
    exportedAt: v.string(),
    applied: v.boolean(),
    presenters: v.number(),
    assignments: v.number(),
    offerings: v.number(),
    topics: v.number(),
    warnings: v.array(warning),
    errors: v.array(v.string()),
  }),
  stagedScheduleImports: defineTable({ key: v.string(), json: v.string() }).index("by_key", ["key"]),
  resolutions: defineTable({ key: v.string(), note: v.string() }).index("by_key", ["key"]),
  audit: defineTable({
    actor: v.optional(v.id("users")),
    action: v.string(),
    target: v.string(),
    detail: v.string(),
    oldRoomId: v.optional(v.union(v.id("rooms"), v.null())),
    newRoomId: v.optional(v.union(v.id("rooms"), v.null())),
  }).index("by_target", ["target"]),
});
