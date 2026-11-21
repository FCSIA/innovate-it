import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export function denied(): never {
  throw new ConvexError("Sign in with an authorized account to continue.");
}

export async function lookupPrincipal(ctx: QueryCtx, userId: Id<"users">) {
  const admin = await ctx.db.query("admins").withIndex("by_user", q => q.eq("userId", userId)).unique();
  if (admin) return { role: "admin" as const, admin };
  const presenter = await ctx.db.query("presenters").withIndex("by_user", q => q.eq("userId", userId)).unique();
  if (presenter && !presenter.disabled && !presenter.linkedTo) return { role: "presenter" as const, presenter };
  return null;
}

export async function principal(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx, components.auth);
  return userId ? lookupPrincipal(ctx, userId) : null;
}

export async function requireAdmin(ctx: QueryCtx) {
  const actor = await principal(ctx);
  if (actor?.role !== "admin") return denied();
  return actor.admin.userId;
}

export async function revokeSessions(ctx: MutationCtx, userId: Id<"users">) {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  if (sessions.length) {
    await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds: sessions.map(session => session.sessionId) });
  }
}

export function audit(ctx: MutationCtx, actor: Id<"users"> | undefined, action: string, target: string, detail: string) {
  return ctx.db.insert("audit", { actor, action, target, detail });
}
