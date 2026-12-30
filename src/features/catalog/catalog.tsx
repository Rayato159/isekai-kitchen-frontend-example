"use client";

import { useState } from "react";
import { Icon } from "../../shared/icon";
import { LiveStatus } from "../../shared/live";
import { SiteHeader } from "../../shared/site-header";
import { categories, filterMenu, formatPrice, labels, type Filter, type Language } from "../menu/menu";
import { Photo } from "../menu/menu-view";
import { Back } from "../staff-invitations/common";
import shared from "../staff-invitations/invitations.module.css";
import { Editor } from "./editor";
import { canToggle } from "./contract";
import { useCatalog } from "./use-catalog";
import styles from "./catalog.module.css";

const messages = {
  saved: { th: "บันทึกเมนูแล้ว", en: "Menu saved." },
  signin: { th: "เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง", en: "Your session ended. Sign in again." },
  changed: { th: "บัญชีที่เข้าสู่ระบบเปลี่ยนไป ตรวจข้อมูลอีกครั้งก่อนแก้ไข", en: "Account changed. Review the menu before editing." },
  conflict: { th: "รายการนี้เปลี่ยนไปแล้ว ตรวจเมนูล่าสุดก่อนแก้ไขอีกครั้ง", en: "This dish changed. Review the latest menu before editing again." },
  forbidden: { th: "บัญชีนี้ไม่มีสิทธิ์จัดการเมนู", en: "This account cannot manage the menu." },
  unavailable: { th: "ตรวจเมนูไม่ได้ รีเฟรชเพื่อตรวจผลก่อนลองอีกครั้ง", en: "Could not verify the menu. Refresh to check before trying again." },
};
const filters: Filter[] = ["all", ...categories];

export function Catalog({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const [filter, choose] = useState<Filter>("all");
  const [query, search] = useState("");
  const th = lang === "th";
  const { view, open, toggle, busy, review, submit, close, notice, refresh, conflict, live, ready } = useCatalog();
  const blocked = busy || !ready;
  const visible = filterMenu(view?.items ?? [], filter, query);
  const searchHint = th ? "ค้นหาชื่อไทยหรืออังกฤษ" : "Search Thai or English names";
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={shared.workspace + " " + styles.catalog} data-stage={view ? "ready" : notice ? "error" : "loading"}>
      <Back lang={lang} />
      <div className={shared.top}>
        <h1>{th ? "จัดการเมนู" : "Manage dishes"}</h1>
        {view && <p><Icon name="accounts" /><bdi>{view.actor.name}</bdi></p>}
        <button data-action="refresh" disabled={busy || !live.online} onClick={refresh}>
          <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
        </button>
      </div>
      <LiveStatus live={live} lang={lang} />
      {notice && !review && <p role={notice === "saved" ? "status" : "alert"} className={shared.feedback}>{messages[notice][lang]}</p>}
      {!view && !notice && <p role="status">{th ? "กำลังโหลดเมนู…" : "Loading dishes…"}</p>}
      {view && <>
        <div className={styles.tools}>
          <div className="search">
            <Icon name="search" />
            <input name="search" type="search" aria-label={searchHint} placeholder={searchHint}
              value={query} onChange={event => search(event.target.value)} />
            {query && <button aria-label={th ? "ล้าง" : "Clear"} onClick={() => search("")}><Icon name="close" /></button>}
          </div>
          <button data-action="add" disabled={blocked} onClick={() => {
            search(""); choose("all"); open({ action: "create" });
          }}><span aria-hidden="true">＋</span>{th ? "เพิ่มเมนู" : "Add dish"}</button>
        </div>
        <div className={styles.filters} role="group" aria-label={th ? "หมวดหมู่" : "Categories"}>
          {filters.map(key => <button key={key} data-filter={key} aria-pressed={filter === key}
            onClick={() => choose(key)}>{labels[lang][key]}</button>)}
          <span role="status">{visible.length} {th ? "รายการ" : "dishes"}</span>
        </div>
        {visible.length ? <section className={styles.grid} aria-label={th ? "รายการอาหาร" : "Dishes"}>
          {visible.map(row => {
            const name = th ? row.nameTh : row.nameEn;
            const actionLabel = row.available ? (th ? "ตั้งว่าหมด" : "Mark sold out") : (th ? "เปิดขาย" : "Restock");
            return <article key={row.id} data-item-id={row.id} aria-label={name} data-available={row.available}>
              <div className={styles.summary}>
                <Photo dish={row} lang={lang} />
                <div>
                  <h2><bdi>{name}</bdi></h2>
                  <p lang={th ? "en" : "th"}><bdi>{th ? row.nameEn : row.nameTh}</bdi></p>
                  <strong>{formatPrice(row.priceSatang)}</strong>
                </div>
              </div>
              <div className={styles.stock}>
                <span>{row.available ? (th ? "พร้อมขาย" : "Available") : (th ? "หมดแล้ว" : "Sold out")}</span>
                {canToggle(row)
                  ? <button data-action="toggle" disabled={blocked} onClick={() => toggle(row)}>{actionLabel}</button>
                  : <span>{th ? "แก้ข้อมูลให้ครบก่อนเปลี่ยนสถานะ" : "Complete dish details before changing availability"}</span>}
              </div>
              <div className={styles.actions}>
                <button data-action="edit" disabled={blocked} onClick={() => open({ action: "update", row })}>
                  {th ? "แก้ไข" : "Edit"}
                </button>
                <button data-action="retire" disabled={blocked} onClick={() => open({ action: "retire", row })}>
                  {th ? "ถอดเมนู" : "Remove"}
                </button>
              </div>
            </article>;
          })}
        </section> : <div className={shared.empty} role="status">
          <Icon name="catalog" />
          {view.items.length ? (th ? "ไม่พบเมนูที่ค้นหา" : "No matches") : (th ? "เพิ่มเมนูแรกของร้าน" : "Add your first dish")}
        </div>}
        {review && <Editor prompt={review} {...{ lang, close, busy, submit, ready, conflict }} />}
      </>}
    </main>
  </>;
}
