import { ConvexError, v } from "convex/values";
import { mutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit, requireAdmin } from "./access";
import { draft, roomFields } from "./schema";

type Proposal = Doc<"offerings">["draft"];
type Offering = Doc<"offerings">;

export function draftProblem(offering: Offering, proposal: Proposal, rooms: Doc<"rooms">[], offerings: Offering[]) {
  if (proposal.action !== "set") return null;
  const room = rooms.find(item => item._id === proposal.roomId);
  if (!room?.active) return "Choose a room that exists and is active.";
  const conflict = offerings.find(other =>
    other.active && !other.groupedInto && other._id !== offering._id && other.publishedRoomId === room._id &&
    other.sessions.some(slot => offering.sessions.includes(slot)));
  if (!conflict) return null;
  const overlap = conflict.sessions.filter(slot => offering.sessions.includes(slot));
  return room.label + " is already published for another offering in " +
    (overlap.length > 1 ? "sessions " : "session ") + overlap.join(" and ") + ".";
}

async function editable(ctx: MutationCtx, id: Id<"offerings">, revision: number) {
  const offering = await ctx.db.get(id);
  if (!offering?.active || offering.groupedInto) throw new ConvexError("Select an active offering.");
  if (offering.revision !== revision) throw new ConvexError("This offering changed. Review the latest version and try again.");
  return offering;
}

export const save = mutation({
  args: { id: v.optional(v.id("rooms")), ...roomFields },
  handler: async (ctx, { id, ...room }) => {
    const actor = await requireAdmin(ctx);
    const label = room.label.trim();
    const normalized = label.toLowerCase();
    if (!label || label.length > 100 || room.building.length > 120 || room.floor.length > 60 || room.directions.length > 500) {
      throw new ConvexError("Provide a room label and keep details within the form limits.");
    }
    if (room.capacity !== undefined && (!Number.isInteger(room.capacity) || room.capacity < 1 || room.capacity > 100_000)) {
      throw new ConvexError("Capacity must be a positive whole number.");
    }
    const duplicate = await ctx.db.query("rooms").withIndex("by_label", q => q.eq("normalized", normalized)).unique();
    if (duplicate && duplicate._id !== id) throw new ConvexError("A room with that label already exists.");
    if (id && !await ctx.db.get(id)) throw new ConvexError("Room no longer exists.");
    if (id && !room.active && await ctx.db.query("offerings").withIndex("by_published", q => q.eq("publishedRoomId", id))
      .filter(q => q.eq(q.field("active"), true)).first()) {
      throw new ConvexError("Clear or move every published offering in this room before deactivating it.");
    }
    const fields = { ...room, label, normalized, building: room.building.trim(), floor: room.floor.trim(), directions: room.directions.trim() };
    if (id) await ctx.db.patch(id, fields);
    const roomId = id ?? await ctx.db.insert("rooms", fields);
    await audit(ctx, actor, id ? "room_edited" : "room_created", roomId, label);
    return roomId;
  },
});

export const saveDraft = mutation({
  args: { id: v.id("offerings"), revision: v.number(), proposal: draft },
  handler: async (ctx, { id, revision, proposal }) => {
    const actor = await requireAdmin(ctx);
    const offering = await editable(ctx, id, revision);
    const redundant = (proposal.action === "clear" && !offering.publishedRoomId) ||
      (proposal.action === "set" && proposal.roomId === offering.publishedRoomId);
    if (redundant) throw new ConvexError("This matches the published room. Discard the draft to keep it.");
    await ctx.db.patch(id, { draft: proposal, revision: revision + 1 });
    await audit(ctx, actor, proposal.action === "none" ? "draft_discarded" : "draft_saved", id,
      proposal.action === "set" ? "Proposed room " + proposal.roomId : proposal.action === "clear" ? "Proposed room removal." : "Draft discarded.");
  },
});

export const publish = mutation({
  args: { id: v.id("offerings"), revision: v.number() },
  handler: async (ctx, { id, revision }) => {
    const actor = await requireAdmin(ctx);
    const offering = await editable(ctx, id, revision);
    if (offering.draft.action === "none") throw new ConvexError("Save a draft before publishing.");
    const desired = offering.draft.action === "set" ? offering.draft.roomId : null;
    if (desired) {
      const room = await ctx.db.get(desired);
      const overlapping = await ctx.db.query("offerings").withIndex("by_published", q => q.eq("publishedRoomId", desired)).collect();
      const problem = draftProblem(offering, offering.draft, room ? [room] : [], overlapping);
      if (problem) throw new ConvexError(problem);
    }
    await ctx.db.patch(id, {
      draft: { action: "none" }, publishedRoomId: desired, revision: revision + 1,
      publishedAt: Date.now(), publishedBy: actor,
    });
    await ctx.db.insert("audit", {
      actor, action: "room_published", target: id, detail: "Room publication",
      oldRoomId: offering.publishedRoomId, newRoomId: desired,
    });
  },
});

// Deliberate co-presenting is limited to identical topic and slot sequences.
export const group = mutation({
  args: { secondaryId: v.id("offerings"), primaryId: v.id("offerings"), revision: v.number() },
  handler: async (ctx, { secondaryId, primaryId, revision }) => {
    const actor = await requireAdmin(ctx);
    const secondary = await editable(ctx, secondaryId, revision);
    const primary = await ctx.db.get(primaryId);
    if (!primary?.active || primary.groupedInto || primaryId === secondaryId ||
        primary.topicId !== secondary.topicId || primary.sessions.join() !== secondary.sessions.join()) {
      throw new ConvexError("Select another independent offering of the same workshop in the same sessions.");
    }
    if (secondary.publishedRoomId || secondary.draft.action !== "none" ||
        (await ctx.db.query("offerings").collect()).some(row => row.groupedInto === secondaryId)) {
      throw new ConvexError("Clear and publish this offering’s room, discard any draft, and use an offering without linked groups.");
    }
    await ctx.db.patch(secondaryId, { groupedInto: primaryId, revision: revision + 1 });
    await ctx.db.patch(primaryId, { revision: primary.revision + 1 });
    await audit(ctx, actor, "offerings_grouped", primaryId, "Linked co-presenter offering " + secondaryId);
  },
});

export const ungroup = mutation({
  args: { secondaryId: v.id("offerings") },
  handler: async (ctx, { secondaryId }) => {
    const actor = await requireAdmin(ctx);
    const secondary = await ctx.db.get(secondaryId);
    if (!secondary?.groupedInto) throw new ConvexError("This offering is independent.");
    await ctx.db.patch(secondaryId, { groupedInto: undefined, revision: secondary.revision + 1 });
    await audit(ctx, actor, "offerings_ungrouped", secondary.groupedInto, "Restored independent offering " + secondaryId);
  },
});
