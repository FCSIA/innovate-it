import { convexAuthNextjsProxy } from "@/lib/next-auth";

export const proxy = convexAuthNextjsProxy();
export const config = { matcher: ["/", "/login", "/schedule", "/account", "/change-password", "/admin"] };
