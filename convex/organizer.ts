import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { audit, requireAdmin, revokeSessions } from "./access";
import { validEmail } from "./parseSchedule";
import { draftProblem } from "./rooms";

export const overview = query({
  args: {},
  handler: async ctx => {
    await requireAdmin(ctx);
    const [rooms, offerings, topics, people, assignments, report, history, resolutions, admins] = await Promise.all([
      ctx.db.query("rooms").collect(), ctx.db.query("offerings").collect(), ctx.db.query("topics").collect(),
      ctx.db.query("presenters").collect(), ctx.db.query("assignments").collect(),
      ctx.db.query("imports").filter(q => q.eq(q.field("applied"), true)).order("desc").first(),
      ctx.db.query("audit").order("desc").take(80), ctx.db.query("resolutions").collect(), ctx.db.query("admins").collect(),
    ]);
    const roomNames = new Map(rooms.map(room => [room._id, room.label]));
    const topicById = new Map(topics.map(topic => [topic._id, topic]));
    const personById = new Map(people.map(person => [person._id, person]));
    const resolved = new Map(resolutions.map(row => [row.key, row.note]));
    const reportWarnings = (report?.warnings ?? []).map(item => ({ ...item, resolution: resolved.get(item.key) ?? null }));
    const active = offerings.filter(offering => offering.active);
    const activeAssignments = assignments.filter(row => row.active);
    const resultOfferings = active.map(offering => {
      const topic = topicById.get(offering.topicId);
      const ids = new Set([offering._id, ...active.filter(row => row.groupedInto === offering._id).map(row => row._id)]);
      const presenterIds = [...new Set(activeAssignments.filter(row => ids.has(row.offeringId)).map(row => row.presenterId))];
      const presenters = presenterIds.flatMap(id => {
        const person = personById.get(id);
        return person ? [{ id, name: person.name, code: person.code }] : [];
      });
      const { _id, sessions, revision, groupedInto, publishedRoomId, publishedAt, draft } = offering;
      return { id: _id, sessions, revision, groupedInto, publishedRoomId, publishedAt, draft, topic: topic?.name ?? "", topicId: offering.topicId,
        audience: topic?.audience, presenters, problem: draftProblem(offering, draft, rooms, active) };
    });
    return {
      rooms,
      offerings: resultOfferings,
      presenters: people.map(person => {
        const { _id: id, sourceId, name, company, code, disabled, mustChange, linkedTo } = person;
        const email = person.emailOverride ?? person.email;
        const warningKeys = reportWarnings.filter(current => current.sourceIds.includes(sourceId) && !current.resolution &&
          !(current.kind === "invalid_email" && validEmail(email))).map(current => current.key);
        const offeringCount = new Set(activeAssignments.filter(row => row.presenterId === id).map(row => row.offeringId)).size;
        return { id, sourceId, name, company, code, disabled, mustChange, linkedTo, email,
          emailValid: validEmail(email), provisioned: Boolean(person.userId), warningKeys, offeringCount };
      }),
      report: report ? { ...report, warnings: reportWarnings } : null,
      history: history.map(entry => ({
        id: entry._id, time: entry._creationTime, action: entry.action, detail: entry.detail, target: entry.target,
        author: admins.find(admin => admin.userId === entry.actor)?.username ?? "CLI operator",
        oldRoom: entry.oldRoomId ? roomNames.get(entry.oldRoomId) : "Room TBD",
        newRoom: entry.newRoomId ? roomNames.get(entry.newRoomId) : "Room TBD",
      })),
    };
  },
});

export const setEmail = mutation({
  args: { id: v.id("presenters"), email: v.string() },
  handler: async (ctx, { id, email }) => {
    const actor = await requireAdmin(ctx);
    if (email.length > 254 || (email.trim() && !validEmail(email.trim()))) throw new ConvexError("Enter a valid contact email or leave it blank.");
    await ctx.db.patch(id, { emailOverride: email.trim() });
    await audit(ctx, actor, "contact_updated", id, "Informational email updated.");
  },
});

export const resolve = mutation({
  args: { key: v.string(), note: v.string(), primaryId: v.optional(v.id("presenters")), secondaryId: v.optional(v.id("presenters")) },
  handler: async (ctx, { key, note, primaryId, secondaryId }) => {
    const actor = await requireAdmin(ctx);
    const report = await ctx.db.query("imports").filter(q => q.eq(q.field("applied"), true)).order("desc").first();
    const current = report?.warnings.find(item => item.key === key);
    if (!current || note.trim().length < 8 || note.length > 500) throw new ConvexError("Enter a brief resolution note.");
    if (await ctx.db.query("resolutions").withIndex("by_key", q => q.eq("key", key)).unique()) throw new ConvexError("This warning has already been resolved.");
    if (primaryId && secondaryId) {
      const [primary, secondary] = await Promise.all([ctx.db.get(primaryId), ctx.db.get(secondaryId)]);
      const child = await ctx.db.query("presenters").withIndex("by_link", q => q.eq("linkedTo", secondaryId)).first();
      if (current.kind !== "duplicate_email" || !primary || !secondary || primaryId === secondaryId ||
          !current.sourceIds.includes(primary.sourceId) || !current.sourceIds.includes(secondary.sourceId) ||
          primary.linkedTo || secondary.linkedTo || child) throw new ConvexError("Choose two independent source records in this duplicate warning.");
      const linked = await ctx.db.query("presenters").withIndex("by_link", q => q.eq("linkedTo", primaryId)).collect();
      const assignments = (await Promise.all([primary, ...linked, secondary].map(person => ctx.db.query("assignments")
        .withIndex("by_presenter", q => q.eq("presenterId", person._id)).collect()))).flat().filter(row => row.active);
      const bySlot = new Map<number, string>();
      for (const assignment of assignments) {
        const offering = await ctx.db.get(assignment.offeringId);
        const effective = offering?.groupedInto ?? assignment.offeringId;
        if (bySlot.has(assignment.session) && bySlot.get(assignment.session) !== effective) {
          throw new ConvexError("These identities have different workshops in session " + assignment.session + ". Reconcile the schedule before linking.");
        }
        bySlot.set(assignment.session, effective);
      }
      if (secondary.userId) await revokeSessions(ctx, secondary.userId);
      await ctx.db.patch(secondaryId, { userId: undefined, linkedTo: primaryId, disabled: true, mustChange: false });
      await audit(ctx, actor, "presenters_linked", primaryId, "Secondary source retained: " + secondary.sourceId);
    }
    await ctx.db.insert("resolutions", { key, note: note.trim() });
    await audit(ctx, actor, "warning_resolved", key, note.trim());
  },
});
