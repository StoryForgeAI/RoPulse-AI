import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Ambient } from "@/components/Ambient";
import { ScrollReveal } from "@/components/ScrollReveal";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { ToastHost } from "@/components/ToastHost";
import { APP_DESCRIPTION } from "@/lib/site";
import "./globals.css";
import "./pages.css";
import "./dashboard.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: {
    default: "RoPulse AI — Read-only Roblox analytics that shows the fix",
    template: "%s | RoPulse AI",
  },
  description: APP_DESCRIPTION,
  applicationName: "RoPulse AI",
  openGraph: {
    title: "RoPulse AI",
    description: APP_DESCRIPTION,
    type: "website",
    siteName: "RoPulse AI",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#090A0F",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${mono.variable}`}>
      <body>
        <Ambient />
        <SiteHeader />
        {children}
        <SiteFooter />
        <ToastHost />
        <ScrollReveal />
      </body>
    </html>
  );
}
