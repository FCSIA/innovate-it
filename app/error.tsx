"use client";
import { AuthFrame } from "@/components/portal";
import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <AuthFrame title="Couldn’t load this page" description="Check your connection and try again.">
    <Button variant="primary" onClick={reset}>Try again</Button>
  </AuthFrame>;
}
