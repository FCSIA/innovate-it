import type { Metadata } from "next";
import { PresenterSchedule } from "@/components/public-schedule";

export const metadata: Metadata = { title: "Presenter schedule" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PresenterSchedule id={id} />;
}
