import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Floor } from "../../../features/floor/floor";

export const metadata: Metadata = {
  title: "จัดการโต๊ะ · Table service · Isekai Kitchen",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TablesPage() {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <Floor initialLanguage={lang} />;
}
