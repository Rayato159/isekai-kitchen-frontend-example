import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DeviceManager } from "../../../features/kitchen-devices/device-manager";
import { deviceCookie } from "../../../shared/auth-gateway";

export const metadata: Metadata = {
  title: "จัดการจอครัว · Kitchen displays · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function DevicesPage() {
  const jar = await cookies();
  if (jar.has(deviceCookie)) redirect("/kitchen");
  return <DeviceManager initialLanguage={jar.get("language")?.value === "en" ? "en" : "th"} />;
}
