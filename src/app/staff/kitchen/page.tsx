import type { Metadata } from "next";
import { cookies } from "next/headers";
import { StaffKitchen } from "../../../features/queue/staff-kitchen";

export const metadata: Metadata = {
  title: "คิวครัว · Kitchen queue · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function QueuePage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <StaffKitchen initialLanguage={lang} />;
}
