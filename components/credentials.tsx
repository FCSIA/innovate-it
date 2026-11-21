"use client";
import { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { DATE_LABEL } from "@/lib/event";
import { destination, Masthead, OfflineNotice, SignOut, useViewer } from "./portal";
import { Button, Input, PasswordInput } from "./ui";

function AuthFrame({ title, children, date = false }: { title: string; children: React.ReactNode; date?: boolean }) {
  return <>
    <Masthead />
    <main id="main" className="auth-shell shell">
      <div className="auth-heading">
        <div className="section-rule" />
        <p className="eyebrow">{date ? "Presenter sign-in" : "Account security"}</p>
        <h1>{title}</h1>
        {date && <p className="date-line"><CalendarDays size={17} aria-hidden /> {DATE_LABEL}, 2026</p>}
      </div>
      <OfflineNotice />
      {children}
    </main>
  </>;
}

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

  return <AuthFrame title="Your presenter schedule" date>
    {isAuthenticated && viewer === null ? <div className="form-card">
      <p role="alert">This account doesn’t have access. Contact the event organizers for help.</p><SignOut />
    </div> : <form className="form-card" onSubmit={submit}>
      <div className="field">
        <label htmlFor="username">Presenter ID</label>
        <Input id="username" name="username" placeholder="IIT26-XXXXXX" autoComplete="username" autoCapitalize="characters"
          spellCheck={false} required maxLength={32} aria-describedby="login-hint" />
      </div>
      <PasswordInput id="password" label="Password" autoComplete="current-password" />
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" className="full-width" variant="primary" disabled={pending || continuing || Boolean(viewer)}>
        {pending || continuing || viewer ? "Signing in…" : "Sign in"}
      </Button>
      <p className="form-hint" id="login-hint">Organizers sign in here with their organizer ID.</p>
    </form>}
    <aside className="help"><strong>Lost your credentials?</strong><p>Contact the event organizers for your ID or a password reset.</p></aside>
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

  return <AuthFrame title={viewer?.mustChange ? "Set your own password" : "Change password"}>
    <p className="auth-intro">{viewer?.mustChange ? "Replace your temporary password to open your schedule." : "Enter your current password to choose a new one."}</p>
    <form className="form-card" onSubmit={submit}>
      <input type="text" name="username" autoComplete="username" value={viewer?.username ?? ""} readOnly className="sr-only" tabIndex={-1} aria-label="Username" />
      <PasswordInput id="current" label={viewer?.mustChange ? "Current temporary password" : "Current password"} autoComplete="current-password" />
      <PasswordInput id="new" label="New password" autoComplete="new-password" minimum={15} />
      <p className="form-hint">Use at least 15 characters.</p>
      <PasswordInput id="confirm" label="Confirm new password" autoComplete="new-password" minimum={15} />
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" className="full-width" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
    </form>
    <div className="help"><SignOut /></div>
  </AuthFrame>;
}
