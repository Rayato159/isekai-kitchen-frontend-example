import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { id } from "../../../features/visits/contract";
import { JoinTable } from "../../../features/visits/join-table";

export const metadata = {
  title: "เข้าโต๊ะ · Isekai Kitchen", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default async function TablePage({ params }: PageProps<"/t/[tableId]">) {
  const table = id.safeParse((await params).tableId);
  if (!table.success) notFound();
  const lang = (await cookies()).get("language")?.value === "en" ? "en" : "th";
  return <JoinTable key={table.data} tableId={table.data} initialLanguage={lang} />;
}
