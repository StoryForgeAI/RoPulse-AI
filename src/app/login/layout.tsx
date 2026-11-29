import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Roblox Login",
  description: "Connect a personal Roblox account or Roblox Group to RoPulse AI with read-only access.",
};

export default function LoginLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
