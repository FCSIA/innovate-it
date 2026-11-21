"use client";
import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useMutation } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { DATE_LABEL } from "@/lib/event";
import { AuthFrame, destination, SignOut, useViewer } from "./portal";
import { Button, Feedback, Field, Input, PasswordInput } from "./ui";

export function SignIn() {
  const router = useRouter();
  const { viewer, isAuthenticated } = useViewer();
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const [error, setError] = useState("");
  const [continuing, setContinuing] = useState(false);

  useEffect(() => { if (viewer) router.replace(destination(viewer)); }, [viewer, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    try {
      const result = await signIn({
        username: String(data.get("username")).trim().toUpperCase(),
        password: String(data.get("password")),
      });
      if (result.status === "complete") setContinuing(true);
      else setError(result.userError.error === "RATE_LIMITED"
        ? "Too many attempts. Wait a few minutes before trying again."
        : "Couldn’t sign in. Check your ID and password.");
    } catch {
      setError(navigator.onLine ? "Couldn’t sign in. Check your ID and password, then try again." : "You’re offline. Reconnect and try again.");
    }
  }

  return <AuthFrame title="Your presenter schedule" showConnection
    meta={<span><CalendarDays size={16} aria-hidden /> {DATE_LABEL}, 2026</span>}
    footer={<p>Need your ID or a password reset? <strong>Contact the event organizers.</strong></p>}>
    {isAuthenticated && viewer === null ? <div className="form-stack">
      <Feedback tone="error">This account doesn’t have access. Contact the event organizers for help.</Feedback>
      <SignOut />
    </div> : <form className="form-stack" onSubmit={submit}>
      <Field id="username" label="Presenter ID" hint="Organizers can use their organizer ID here.">
        <Input id="username" name="username" placeholder="P1234" autoComplete="username" autoCapitalize="characters"
          spellCheck={false} required maxLength={32} aria-describedby="username-hint" />
      </Field>
      <PasswordInput id="password" label="Password" autoComplete="current-password" />
      {error && <Feedback tone="error">{error}</Feedback>}
      <Button type="submit" className="full-width" variant="primary" disabled={pending || continuing || Boolean(viewer)}>
        {pending || continuing || viewer ? "Signing in…" : "Sign in"}
      </Button>
    </form>}
  </AuthFrame>;
}

export function ChangePassword() {
  const { viewer } = useViewer();
  const router = useRouter();
  const change = useMutation(api.auth.changePassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get("current"));
    const newPassword = String(data.get("new"));
    if (newPassword !== data.get("confirm")) { setError("The new passwords don’t match."); return; }
    setError("");
    setBusy(true);
    try {
      const result = await change({ currentPassword, newPassword });
      if (result.success) {
        router.replace(viewer?.role === "admin" ? "/admin" : viewer?.mustChange ? "/schedule" : "/account");
        return;
      }
      const errors: Record<string, string> = {
        INVALID_CREDENTIALS: "Check your current password and try again.",
        RATE_LIMITED: "Too many attempts. Wait a few minutes before trying again.",
        SAME_PASSWORD: "Choose a password different from your current one.",
        PASSWORD_TOO_COMMON: "Choose a less common password.",
        PASSWORD_TOO_SHORT: "Use at least 15 characters.",
        PASSWORD_TOO_LONG: "Choose a shorter password.",
        PASSWORD_HAS_SURROUNDING_WHITESPACE: "Remove any spaces at the start or end.",
      };
      setError(errors[result.userError.error] ?? "Couldn’t change your password. Sign in again and retry.");
    } catch {
      setError("Couldn’t change your password. Check your connection and try again.");
    }
    setBusy(false);
  }

  return <AuthFrame title={viewer?.mustChange ? "Set your own password" : "Change password"} showConnection
    description={viewer?.mustChange ? "Replace your temporary password to open your schedule." : undefined}
    footer={viewer?.mustChange ? <SignOut /> : <Button asChild variant="quiet">
      <Link href={viewer?.role === "admin" ? "/admin" : "/account"}><ArrowLeft size={16} aria-hidden /> {viewer?.role === "admin" ? "Organizer workspace" : "Account"}</Link>
    </Button>}>
    <form className="form-stack" onSubmit={submit}>
      <input type="text" name="username" autoComplete="username" value={viewer?.username ?? ""} readOnly className="sr-only" tabIndex={-1} aria-label="Username" />
      <PasswordInput id="current" label={viewer?.mustChange ? "Current temporary password" : "Current password"} autoComplete="current-password" />
      <PasswordInput id="new" label="New password" autoComplete="new-password" minimum={15} hint="Use at least 15 characters." />
      <PasswordInput id="confirm" label="Confirm new password" autoComplete="new-password" minimum={15} />
      {error && <Feedback tone="error">{error}</Feedback>}
      <Button type="submit" className="full-width" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
    </form>
  </AuthFrame>;
}
