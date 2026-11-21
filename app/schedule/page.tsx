import { Gate } from "@/components/portal";
import { MySchedule } from "@/components/schedule";
export const metadata = { title: "Your schedule" };
export default function Page() { return <Gate page="schedule"><MySchedule /></Gate>; }
