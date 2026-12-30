import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Kitchen } from "../../features/kitchen-devices/kitchen";
import { deviceCookie } from "../../shared/auth-gateway";
import { sessionCookie } from "../../features/staff-auth/gateway";

export const metadata: Metadata = {
  title: "จอครัว · Kitchen display · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function KitchenPage() {
  const jar = await cookies();
  return <Kitchen initialLanguage={jar.get("language")?.value === "en" ? "en" : "th"}
    resume={jar.has(deviceCookie)} personal={jar.has(sessionCookie)} />;
}
