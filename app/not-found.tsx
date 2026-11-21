import Link from "next/link";
import { AuthFrame } from "@/components/portal";
import { Button } from "@/components/ui";

export default function NotFound() {
  return <AuthFrame title="Page not found" description="This address doesn’t match a portal page.">
    <Button asChild variant="primary"><Link href="/">Back to the portal</Link></Button>
  </AuthFrame>;
}
