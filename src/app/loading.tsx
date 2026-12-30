import { cookies } from "next/headers";

export default async function Loading() {
  const english = (await cookies()).get("language")?.value === "en";
  return (
    <main className="message" role="status">
      <p>{english ? "Loading menu…" : "กำลังโหลดเมนู…"}</p>
    </main>
  );
}
