"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Icon } from "../../shared/icon";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { categories, filterMenu, labels, type Dish, type Filter, type Language, type Menu } from "./menu";
import { DishCard, DishDetails, HeroArtwork } from "./menu-view";

const filters: Filter[] = ["all", ...categories];

export function MenuBrowser({ menu, initialLanguage }: { menu: Menu | null; initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className="wrap"><MenuContent menu={menu} lang={lang} /></main>
  </>;
}

type MenuProps = {
  menu: Menu | null;
  lang: Language;
  dishActions?: (dish: Dish, close: () => void) => ReactNode;
};

export function MenuContent({ menu, lang, dishActions }: MenuProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [opened, select] = useState<Dish | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A retired dish must not discard an in-progress note or dismiss its dialog.
  const selected = opened && (menu?.items.find(item => item.id === opened.id) ?? { ...opened, available: false });
  const live = !!dishActions;
  const visible = filterMenu(menu?.items ?? [], filter, query);
  const th = lang === "th";
  const search = th ? "ค้นหาเมนูที่อยากกิน..." : "Search for a dish...";

  useEffect(() => {
    if (live) return;
    const reconnect = () => router.refresh();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [router, live]);

  function reset() {
    setQuery("");
    setFilter("all");
    input.current?.focus();
  }

  return (
    <>
        <section className="hero">
          <HeroArtwork />
          <div className="hero-copy">
            <p>{th ? "ยินดีต้อนรับสู่ครัวต่างโลก" : "Welcome to Isekai Kitchen"}</p>
            <h1>{th ? "วันนี้กินอะไร" : "What to eat"}<em>{th ? "ดี?" : "?"}</em></h1>
            <div className="search">
              <Icon name="search" />
              <input aria-label={search} type="search" value={query} ref={input} placeholder={search}
                disabled={!live && !menu?.items.length} onChange={event => setQuery(event.currentTarget.value)} />
              {query && <button aria-label={th ? "ล้าง" : "Clear"}
                onClick={() => { setQuery(""); input.current?.focus(); }}><Icon name="close" /></button>}
            </div>
          </div>
        </section>
        {!live && <p data-scan-hint="" className="scan-hint">
          <Icon name="qr" />
          {th ? "หากต้องการสั่งอาหาร ให้สแกน QR สำหรับรอบโต๊ะของคุณจากพนักงาน"
            : "To order, scan the QR from staff for your current table session."}
        </p>}
        {!!menu?.items.length && (
          <div role="group" className="categories" aria-label={th ? "หมวดอาหาร" : "Categories"}>
            {filters.map(category => (
              <button key={category} aria-pressed={filter === category} onClick={() => setFilter(category)}>
                <Image alt="" src={"/menu/" + category + ".svg"} width={24} height={24} unoptimized />
                {labels[lang][category]}
              </button>
            ))}
          </div>
        )}
        <p className="visually-hidden" role="status">
          {visible.length} {th ? "รายการ" : "dishes"}
        </p>
        {visible.length ? (
          <div className="grid">
            {visible.map(dish => <DishCard key={dish.id} dish={dish} lang={lang} onOpen={() => select(dish)} />)}
          </div>
        ) : (
          <section className="message">
            <Image alt="" src="/menu/crab.webp" width={146} height={146} unoptimized />
            {menu?.items.length ? (
              <>
                <h2>{th ? "ไม่พบเมนูที่ค้นหา" : "No matches"}</h2>
                <button onClick={reset}>{th ? "ดูเมนูทั้งหมด" : "See all dishes"}</button>
              </>
            ) : (
              <>
                <h2 role="alert">{menu ? (th ? "ยังไม่มีเมนู" : "No dishes yet") : (th ? "โหลดเมนูไม่สำเร็จ" : "Menu unavailable")}</h2>
                <button disabled={pending} onClick={() => startTransition(() => router.refresh())}>
                  {pending ? (th ? "กำลังโหลด…" : "Loading…") : (th ? "ลองอีกครั้ง" : "Try again")}
                </button>
              </>
            )}
          </section>
        )}
        {menu && (
          <footer>
            <span>{th ? "ราคารวม VAT 7% แล้ว" : "Prices include 7% VAT"}</span>
            <span>{th ? "โหลดข้อมูลเมื่อ " : "Fetched "}<LocalTime value={menu.asOf} lang={lang} /></span>
            {!!menu.items.length && <button data-action="refresh-menu" disabled={pending}
              onClick={() => startTransition(() => router.refresh())}>
              <Icon name="refresh" />{th ? "อัปเดตเมนู" : "Refresh menu"}
            </button>}
          </footer>
        )}
      {selected && <DishDetails dish={selected} lang={lang} onClose={() => select(null)}>
        {dishActions?.(selected, () => select(null))}
      </DishDetails>}
    </>
  );
}
