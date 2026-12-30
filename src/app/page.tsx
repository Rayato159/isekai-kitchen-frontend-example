import { cookies } from "next/headers";
import { loadMenu } from "../features/menu/load-menu";
import { MenuBrowser } from "../features/menu/menu-browser";

export default async function MenuPage() {
  const [preferences, menu] = await Promise.all([cookies(), loadMenu()]);
  const language = preferences.get("language")?.value === "en" ? "en" : "th";
  return <MenuBrowser menu={menu} initialLanguage={language} />;
}
