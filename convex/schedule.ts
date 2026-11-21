import { v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { denied, principal, requireAdmin } from "./access";
import { validEmail } from "./parseSchedule";

export function accountDetails(presenter: Doc<"presenters">) {
  const email = presenter.emailOverride ?? presenter.email;
  return { name: presenter.name, company: presenter.company, code: presenter.code, email: validEmail(email) ? email : null };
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
      room: published ? { label: published.label, building: published.building, floor: published.floor, directions: published.directions } : null,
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
