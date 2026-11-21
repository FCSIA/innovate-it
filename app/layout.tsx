import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { ConvexAuthNextjsServerProvider } from "@/lib/next-auth";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Innovate IT Presenter Portal", template: "%s · Innovate IT" },
  description: "Presenter schedules for Innovate IT: The Future Summit 2026.",
  robots: { index: false, follow: false },
  icons: { icon: "/brand/ia-orbit.png", apple: "/brand/ia-orbit.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f8f7f4" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <ConvexAuthNextjsServerProvider>{children}</ConvexAuthNextjsServerProvider>
      </body>
    </html>
  );
}
