import { v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { denied, principal, requireAdmin } from "./access";
import { validEmail } from "./parseSchedule";

export function accountDetails(presenter: Doc<"presenters">) {
  const email = presenter.emailOverride ?? presenter.email;
  return { name: presenter.name, company: presenter.company, code: presenter.code, email: validEmail(email) ? email : null };
}

function roomDetails(room: Doc<"rooms"> | null) {
  return room?.active ? { label: room.label, building: room.building, floor: room.floor, directions: room.directions } : null;
}

async function scheduleFor(ctx: QueryCtx, presenter: Doc<"presenters">) {
  const linked = await ctx.db.query("presenters").withIndex("by_link", q => q.eq("linkedTo", presenter._id)).collect();
  const records = (await Promise.all([presenter, ...linked].map(person =>
    ctx.db.query("assignments").withIndex("by_presenter", q => q.eq("presenterId", person._id)).collect()))).flat();
  const sessions = await ctx.db.query("sessions").withIndex("by_order").collect();
  const entries = await Promise.all(records.filter(row => row.active).map(async row => {
    const offering = await ctx.db.get(row.offeringId);
    if (!offering?.active) return null;
    const canonical = offering.groupedInto ? await ctx.db.get(offering.groupedInto) : offering;
    if (!canonical?.active) return null;
    const topic = await ctx.db.get(canonical.topicId);
    if (!topic) return null;
    const published = canonical.publishedRoomId ? await ctx.db.get(canonical.publishedRoomId) : null;
    return {
      session: row.session, part: row.part, offeringId: canonical._id, topic: topic.name, audience: topic.audience,
      sessions: canonical.sessions,
      room: roomDetails(published),
    };
  }));
  const bySlot = new Map(entries.flatMap(entry => entry ? [[entry.session, entry] as const] : []));
  return {
    presenter: accountDetails(presenter),
    sessions: sessions.map(({ order, start, end }) => ({ order, start, end, assignment: bySlot.get(order) ?? null })),
  };
}

export const mine = query({
  args: {},
  handler: async ctx => {
    const account = await principal(ctx);
    if (account?.role !== "presenter" || account.presenter.mustChange) return denied();
    return scheduleFor(ctx, account.presenter);
  },
});

export const directory = query({
  args: {},
  handler: async ctx => {
    const [presenters, assignments] = await Promise.all([ctx.db.query("presenters").collect(), ctx.db.query("assignments").collect()]);
    const byId = new Map(presenters.map(person => [person._id, person]));
    const scheduled = new Set(assignments.filter(row => row.active).map(row => byId.get(row.presenterId)?.linkedTo ?? row.presenterId));
    return presenters.filter(person => !person.disabled && !person.linkedTo && scheduled.has(person._id))
      .map(({ _id: id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  },
});

export const publicPresenter = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const normalized = ctx.db.normalizeId("presenters", id);
    const source = normalized ? await ctx.db.get(normalized) : null;
    const presenter = source?.linkedTo ? await ctx.db.get(source.linkedTo) : source;
    if (!presenter || presenter.disabled) return null;
    const { sessions } = await scheduleFor(ctx, presenter);
    return sessions.some(slot => slot.assignment) ? { presenter: { name: presenter.name }, sessions } : null;
  },
});

export const publicSessions = query({
  args: {},
  handler: async ctx => {
    const [sessions, offerings, assignments, topics, presenters, rooms] = await Promise.all([
      ctx.db.query("sessions").withIndex("by_order").collect(), ctx.db.query("offerings").collect(),
      ctx.db.query("assignments").collect(), ctx.db.query("topics").collect(),
      ctx.db.query("presenters").collect(), ctx.db.query("rooms").collect(),
    ]);
    const offeringsById = new Map(offerings.filter(offering => offering.active).map(offering => [offering._id, offering]));
    const topicsById = new Map(topics.map(topic => [topic._id, topic]));
    const peopleById = new Map(presenters.map(person => [person._id, person]));
    const roomsById = new Map(rooms.map(room => [room._id, room]));
    const bySlot = new Map<number, Map<string, { id: string; topic: string; audience: Doc<"topics">["audience"];
      sessions: number[]; room: ReturnType<typeof roomDetails>; people: Map<string, string> }>>();
    for (const assignment of assignments) {
      if (!assignment.active) continue;
      const source = offeringsById.get(assignment.offeringId);
      const offering = source?.groupedInto ? offeringsById.get(source.groupedInto) : source;
      const topic = offering && topicsById.get(offering.topicId);
      if (!offering || !topic) continue;
      const slot = bySlot.get(assignment.session) ?? new Map();
      const workshop = slot.get(offering._id) ?? { id: offering._id, topic: topic.name, audience: topic.audience,
        sessions: offering.sessions, room: roomDetails(offering.publishedRoomId ? roomsById.get(offering.publishedRoomId) ?? null : null),
        people: new Map<string, string>() };
      const sourcePerson = peopleById.get(assignment.presenterId);
      const person = sourcePerson?.linkedTo ? peopleById.get(sourcePerson.linkedTo) : sourcePerson;
      if (person && !person.disabled) workshop.people.set(person._id, person.name);
      slot.set(workshop.id, workshop);
      bySlot.set(assignment.session, slot);
    }
    return sessions.map(({ order, start, end }) => ({ order, start, end,
      workshops: [...(bySlot.get(order)?.values() ?? [])].map(({ people, ...workshop }) => ({ ...workshop,
        presenters: [...people.values()].sort((a, b) => a.localeCompare(b)),
      })).sort((a, b) => a.topic.localeCompare(b.topic)),
    }));
  },
});

export const account = query({
  args: {},
  handler: async ctx => {
    const account = await principal(ctx);
    if (account?.role !== "presenter" || account.presenter.mustChange) return denied();
    return accountDetails(account.presenter);
  },
});

export const preview = query({
  args: { presenterId: v.id("presenters") },
  handler: async (ctx, { presenterId }) => {
    await requireAdmin(ctx);
    const source = await ctx.db.get(presenterId);
    const presenter = source?.linkedTo ? await ctx.db.get(source.linkedTo) : source;
    return presenter ? scheduleFor(ctx, presenter) : null;
  },
});
