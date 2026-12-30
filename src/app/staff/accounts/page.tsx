import type { Metadata } from "next";
import { cookies } from "next/headers";
import { StaffDirectory } from "../../../features/staff-accounts/directory";

export const metadata: Metadata = {
  title: "จัดการบัญชี · Staff accounts · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function AccountsPage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <StaffDirectory initialLanguage={lang} page="accounts" />;
}
