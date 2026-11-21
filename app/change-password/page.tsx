import { ChangePassword } from "@/components/credentials";
import { Gate } from "@/components/portal";
export const metadata = { title: "Change password" };
export default function Page() { return <Gate page="password"><ChangePassword /></Gate>; }
