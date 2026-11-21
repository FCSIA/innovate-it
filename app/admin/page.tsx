import { Gate } from "@/components/portal";
import { Organizer } from "@/components/organizer";
export const metadata = { title: "Organizer workspace" };
export default function Page() { return <Gate page="admin"><Organizer /></Gate>; }
