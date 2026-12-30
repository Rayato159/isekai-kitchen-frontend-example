import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deviceCookie } from "../../../shared/auth-gateway";
import { Join } from "../../../features/staff-invitations/join";
import { enrollmentCookie } from "../../../features/staff-invitations/gateway";

export const metadata: Metadata = {
  title: "รับคำเชิญพนักงาน · Join the team · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function JoinPage() {
  const jar = await cookies();
  if (jar.has(deviceCookie)) redirect("/kitchen");
  return <Join initialLanguage={jar.get("language")?.value === "en" ? "en" : "th"} resume={jar.has(enrollmentCookie)} />;
}
