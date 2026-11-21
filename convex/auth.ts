import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupUsernamePassword, type SignUpResult, type ChangePasswordResult } from "@convex-dev/auth/methods/username-password/server";
import { ConvexError, v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { audit, denied, lookupPrincipal, principal, requireAdmin, revokeSessions } from "./access";
import { randomCode, temporaryPassphrase } from "./random";

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;
const recipe = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ createUser: internal.auth.createUser, onSignIn: internal.auth.checkSignIn });

// The recipe cannot call createUser successfully outside the transaction
// created by enroll. A public caller can never see this transient row.
export const guardedEnrollment = recipe.signUpWithUsernamePassword;
export const signInWithUsernamePassword = recipe.signInWithUsernamePassword;
export const verifyAndChangePassword = recipe.changePassword;
const signup = makeFunctionReference<"mutation", { username: string; password: string }, SignUpResult>("auth:guardedEnrollment");
const change = makeFunctionReference<"mutation", {
  currentPassword: string; newPassword: string; signOutOtherSessions: boolean;
}, ChangePasswordResult>("auth:verifyAndChangePassword");

export const createUser = internalMutation({
  args: { method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }) },
  returns: v.id("users"),
  handler: async ctx => {
    if (!await ctx.db.query("enrollment").first()) return denied();
    return ctx.db.insert("users", {});
  },
});

export const checkSignIn = internalMutation({
  args: { userId: v.id("users"), method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }) },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    if (!await lookupPrincipal(ctx, userId) && !await ctx.db.query("enrollment").first()) return denied();
    return null;
  },
});

async function enroll(ctx: MutationCtx, username: string, password: string) {
  const intent = await ctx.db.insert("enrollment", {});
  const result = await ctx.runMutation(signup, { username, password });
  if (result.status !== "complete") throw new ConvexError("Could not create credentials. Check the username and password requirements.");
  const userId = ctx.db.normalizeId("users", result.tokens.userId);
  if (!userId) throw new Error("Enrollment did not return a user.");
  await revokeSessions(ctx, userId);
  await ctx.db.delete(intent);
  return userId;
}

export const bootstrap = internalMutation({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    if (await ctx.db.query("admins").first()) throw new ConvexError("An organizer account already exists.");
    const password = process.env.PORTAL_BOOTSTRAP_PASSWORD;
    if (!password || password.length < 16 || !/^ORG-[A-Z0-9-]{3,28}$/.test(username)) {
      throw new ConvexError("Set a strong bootstrap password and use an ORG- username.");
    }
    const userId = await enroll(ctx, username, password);
    await ctx.db.insert("admins", { userId, username });
    await audit(ctx, userId, "admin_bootstrapped", username, "Initial organizer created.");
    return { username };
  },
});

export const issue = mutation({
  args: { presenterId: v.id("presenters"), reset: v.boolean() },
  handler: async (ctx, { presenterId, reset }) => {
    const actor = await requireAdmin(ctx);
    const presenter = await ctx.db.get(presenterId);
    if (!presenter || presenter.disabled || presenter.linkedTo) throw new ConvexError("Select an active primary presenter.");
    if (Boolean(presenter.userId) !== reset) throw new ConvexError(reset ? "Issue their initial credential first." : "This presenter already has credentials.");
    if (presenter.userId) {
      await revokeSessions(ctx, presenter.userId);
      await ctx.runMutation(components.authUsername.public.deleteUsername, { userId: presenter.userId });
    }
    const password = temporaryPassphrase();
    const userId = await enroll(ctx, presenter.code, password);
    await ctx.db.patch(presenterId, { userId, mustChange: true });
    await audit(ctx, actor, reset ? "credential_reset" : "credential_issued", presenterId,
      reset ? "Temporary credential replaced and prior sessions revoked." : "Initial temporary credential issued.");
    return { username: presenter.code, password };
  },
});

export const changePassword = mutation({
  args: { currentPassword: v.string(), newPassword: v.string() },
  handler: async (ctx, { currentPassword, newPassword }): Promise<ChangePasswordResult | { success: false; userError: { error: "SAME_PASSWORD" } }> => {
    const account = await principal(ctx);
    if (!account) return denied();
    if (currentPassword.normalize("NFC") === newPassword.normalize("NFC")) {
      return { success: false, userError: { error: "SAME_PASSWORD" } };
    }
    const result = await ctx.runMutation(change, { currentPassword, newPassword, signOutOtherSessions: true });
    if (result.success && account.role === "presenter") {
      await ctx.db.patch(account.presenter._id, { mustChange: false });
    }
    return result;
  },
});

export const viewer = query({
  args: {},
  handler: async ctx => {
    const account = await principal(ctx);
    if (account?.role === "admin") return { role: account.role, username: account.admin.username, mustChange: false };
    if (account?.role === "presenter") return { role: account.role, username: account.presenter.code, mustChange: account.presenter.mustChange };
    return null;
  },
});

export const setDisabled = mutation({
  args: { presenterId: v.id("presenters"), disabled: v.boolean() },
  handler: async (ctx, { presenterId, disabled }) => {
    const actor = await requireAdmin(ctx);
    const presenter = await ctx.db.get(presenterId);
    if (!presenter || presenter.linkedTo) throw new ConvexError("Select a primary presenter.");
    if (presenter.disabled === disabled) return;
    if (disabled && presenter.userId) await revokeSessions(ctx, presenter.userId);
    await ctx.db.patch(presenterId, { disabled });
    await audit(ctx, actor, disabled ? "presenter_disabled" : "presenter_reactivated", presenterId, presenter.code);
  },
});

export async function uniquePresenterCode(ctx: MutationCtx) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode();
    if (!await ctx.db.query("presenters").withIndex("by_code", q => q.eq("code", code)).unique()) return code;
  }
  throw new Error("Could not allocate a unique presenter ID.");
}

export const shortenUnissuedCodes = internalMutation({
  args: { dryRun: v.boolean() },
  handler: async (ctx, { dryRun }) => {
    const presenters = await ctx.db.query("presenters").collect();
    const eligible = presenters.filter(person =>
      !person.userId && !person.linkedTo && /^IIT26-[A-Z0-9]{6}$/.test(person.code));
    if (!dryRun) {
      for (const person of eligible) {
        const code = await uniquePresenterCode(ctx);
        await ctx.db.patch(person._id, { code });
        await audit(ctx, undefined, "presenter_id_shortened", person._id, person.code + " → " + code);
      }
    }
    return { eligible: eligible.length, updated: dryRun ? 0 : eligible.length, issued: presenters.filter(person => person.userId).length };
  },
});
