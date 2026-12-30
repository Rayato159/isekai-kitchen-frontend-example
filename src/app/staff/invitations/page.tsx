import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Workspace } from "../../../features/staff-invitations/workspace";

export const metadata: Metadata = {
  title: "คำเชิญพนักงาน · Staff invitations · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function InvitationsPage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <Workspace initialLanguage={lang} />;
}
