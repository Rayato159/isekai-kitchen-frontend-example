import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deviceCookie } from "../../../shared/auth-gateway";
import { sessionCookie } from "../../../features/owner-bootstrap/gateway";
import { OwnerSetup } from "../../../features/owner-bootstrap/owner-setup";

export const metadata: Metadata = {
  title: "ตั้งค่าบัญชีเจ้าของร้าน · Owner setup · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function OwnerBootstrapPage() {
  const jar = await cookies();
  if (jar.has(deviceCookie)) redirect("/kitchen");
  const language = jar.get("language")?.value === "en" ? "en" : "th";
  return <OwnerSetup initialLanguage={language} resume={jar.has(sessionCookie)} />;
}
