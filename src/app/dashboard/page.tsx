import { cookies } from "next/headers";
import { Dashboard } from "@/components/Dashboard";
import { demoUser, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dashboard",
  description: "Read-only Roblox analytics, AI diagnosis, tracking and thumbnail concepts.",
};

type Tab = "dashboard" | "chat" | "analytics" | "tracking" | "thumbnail";

function parseTab(value?: string): Tab {
  return value === "dashboard" || value === "chat" || value === "analytics" || value === "tracking" || value === "thumbnail" ? value : "dashboard";
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; auth?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const user = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value) ?? demoUser();

  return (
    <Dashboard
      user={user}
      initialTab={parseTab(params.tab)}
      auth={params.auth}
      reason={params.reason}
    />
  );
}
