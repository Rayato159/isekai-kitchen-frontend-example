import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Isekai Kitchen · ครัวต่างโลก",
  icons: { icon: "/logo.svg" },
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <html lang={lang}><body>{children}</body></html>;
}
