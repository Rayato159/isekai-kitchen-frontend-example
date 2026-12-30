import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Catalog } from "../../../features/catalog/catalog";

export const metadata: Metadata = {
  title: "จัดการเมนู · Manage dishes · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function MenuPage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <Catalog initialLanguage={lang} />;
}
