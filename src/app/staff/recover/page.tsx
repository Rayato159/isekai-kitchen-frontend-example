import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Recover } from "../../../features/staff-recovery/recover";
import { sessionCookie } from "../../../features/staff-auth/gateway";
import { deviceCookie } from "../../../shared/auth-gateway";

export const metadata: Metadata = {
  title: "กู้บัญชีพนักงาน · Account recovery · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RecoverPage() {
  const jar = await cookies();
  if (jar.has(deviceCookie)) redirect("/kitchen");
  if (jar.has(sessionCookie)) redirect("/staff/login");
  return <Recover initialLanguage={jar.get("language")?.value === "en" ? "en" : "th"} />;
}
