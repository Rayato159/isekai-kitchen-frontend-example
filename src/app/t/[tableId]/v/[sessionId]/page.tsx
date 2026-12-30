import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { loadMenu } from "../../../../../features/menu/load-menu";
import { scope } from "../../../../../features/visits/contract";
import { VisitPage } from "../../../../../features/visits/visit-page";

export const metadata = { title: "โต๊ะของคุณ · Isekai Kitchen", robots: { index: false, follow: false } };

export default async function GuestPage({ params }: PageProps<"/t/[tableId]/v/[sessionId]">) {
  const visit = scope.safeParse(await params);
  if (!visit.success) notFound();
  const [jar, menu] = await Promise.all([cookies(), loadMenu()]);
  const lang = jar.get("language")?.value === "en" ? "en" : "th";
  return <VisitPage key={visit.data.sessionId} {...visit.data} initialLanguage={lang} menu={menu} />;
}
