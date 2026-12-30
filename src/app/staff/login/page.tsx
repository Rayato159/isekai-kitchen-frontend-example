import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deviceCookie } from "../../../shared/auth-gateway";
import { sessionCookie } from "../../../features/staff-auth/gateway";
import { StaffLogin } from "../../../features/staff-auth/staff-login";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบพนักงาน · Staff sign-in · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function StaffLoginPage() {
  const jar = await cookies();
  if (jar.has(deviceCookie)) redirect("/kitchen");
  const language = jar.get("language")?.value === "en" ? "en" : "th";
  return <StaffLogin initialLanguage={language} resume={jar.has(sessionCookie)} />;
}
