import { Gate } from "@/components/portal";
import { Account } from "@/components/schedule";
export const metadata = { title: "Your account" };
export default function Page() { return <Gate page="account"><Account /></Gate>; }
