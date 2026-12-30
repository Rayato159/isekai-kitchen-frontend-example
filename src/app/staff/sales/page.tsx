import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Sales } from "../../../features/sales/sales";

export const metadata: Metadata = {
  title: "ยอดขายและใบเสร็จ · Sales and receipts · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function SalesPage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <Sales initialLanguage={lang} />;
}
