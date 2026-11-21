"use client";
import { Masthead } from "@/components/portal";
import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <><Masthead /><main id="main" className="shell auth-shell">
    <h1>Couldn’t load this page</h1>
    <p className="muted">Check your connection and try again. You may need to sign in again if your session ended.</p>
    <Button variant="primary" onClick={reset}>Try again</Button>
  </main></>;
}
