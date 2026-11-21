"use client";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useConvexConnectionState, useQuery } from "convex/react";
import { CalendarDays, CircleUserRound, LogOut, WifiOff } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { Button } from "./ui";

export function Brand() {
  return <div className="brand">
    <Image className="brand-mark" src="/brand/ia-orbit.png" width={42} height={42} alt="Innovation Academy" unoptimized />
    <span><strong>Innovate IT</strong><small>Presenter Portal</small></span>
  </div>;
}

export function OfflineNotice() {
  const connection = useConvexConnectionState();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    sync();
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (online && (connection.isWebSocketConnected || !connection.hasEverConnected)) return null;
  return <p className="notice offline" role="status"><WifiOff size={16} aria-hidden /> Connection interrupted. Schedule updates may be delayed.</p>;
}

export function Masthead({ mode = "public" }: { mode?: "public" | "presenter" | "admin" }) {
  const route = usePathname();
  return <header className="masthead">
    <div className={"masthead-inner" + (mode === "admin" ? " masthead-wide" : "")}>
      <Brand />
      {mode === "public" && <span className="header-edition">The Future Summit <span>2026</span></span>}
      {mode === "presenter" && <nav aria-label="Presenter">
        {route !== "/schedule" && <Link className="nav-link" href="/schedule"><CalendarDays size={17} aria-hidden /> Schedule</Link>}
        {route !== "/account" && <Link className="nav-link" href="/account"><CircleUserRound size={17} aria-hidden /> Account</Link>}
      </nav>}
      {mode === "admin" && <nav aria-label="Organizer account">
        <Link className="nav-link" href="/change-password">Password</Link>
        <SignOut />
      </nav>}
    </div>
  </header>;
}

export function SignOut() {
  const { signOut } = useAuthActions();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return <div>
    <Button variant="quiet" disabled={busy} onClick={async () => {
      setError(false);
      setBusy(true);
      try { await signOut(); router.replace("/login"); }
      catch { setError(true); setBusy(false); }
    }}><LogOut aria-hidden size={17} /> {busy ? "Signing out…" : "Sign out"}</Button>
    {error && <p role="alert" className="error">Couldn’t sign out. Try again.</p>}
  </div>;
}

export function useViewer() {
  const auth = useConvexAuth();
  const viewer = useQuery(api.auth.viewer, auth.isAuthenticated ? {} : "skip");
  return { ...auth, viewer };
}

export function destination(viewer: NonNullable<ReturnType<typeof useViewer>["viewer"]>) {
  return viewer.role === "admin" ? "/admin" : viewer.mustChange ? "/change-password" : "/schedule";
}

export function Loading({ label = "Checking your session…" }: { label?: string }) {
  return <div className="loading" role="status">
    <p>{label}</p>
    <i /><i /><i />
  </div>;
}

export function Gate({ children, page }: { children: ReactNode; page: "schedule" | "account" | "password" | "admin" }) {
  const { viewer, isAuthenticated, isLoading } = useViewer();
  const router = useRouter();
  const redirect = viewer && (
    (page === "admin" && viewer.role !== "admin") ||
    ((page === "schedule" || page === "account") && (viewer.role !== "presenter" || viewer.mustChange))
  ) ? destination(viewer) : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);
  if (isLoading || (isAuthenticated && viewer === undefined) || redirect) {
    return <><Masthead /><main id="main" className="shell"><OfflineNotice /><Loading /></main></>;
  }
  if (!isAuthenticated || !viewer) return <>
    <Masthead /><main id="main" className="shell auth-shell">
      <p className="eyebrow">Presenter Portal</p>
      <h1>Sign in to continue</h1>
      <p className="muted">Your session ended or this account no longer has access.</p>
      {isAuthenticated ? <SignOut /> : <Button asChild variant="primary"><Link href="/login">Go to sign in</Link></Button>}
    </main>
  </>;
  return children;
}
