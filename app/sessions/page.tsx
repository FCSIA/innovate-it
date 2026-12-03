import type { Metadata } from "next";
import { SessionBrowser } from "@/components/public-schedule";

export const metadata: Metadata = { title: "Browse sessions" };

export default function Page() {
  return <SessionBrowser />;
}
