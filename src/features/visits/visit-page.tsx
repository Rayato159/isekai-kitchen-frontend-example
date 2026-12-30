"use client";

import { useState } from "react";
import { Icon } from "../../shared/icon";
import { SiteHeader } from "../../shared/site-header";
import type { Language, Menu } from "../menu/menu";
import { VisitMenu } from "../cart/visit-menu";
import type { Scope } from "./contract";
import { useVisit } from "./use-visit";
import styles from "./visits.module.css";

export function VisitPage({ tableId, sessionId, initialLanguage, menu }:
  Scope & { initialLanguage: Language; menu: Menu | null }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, issue, busy, run, expire } = useVisit({ tableId, sessionId });
  const expired = issue === "expired";
  const stage = expired ? "expired" : issue ? "error" : view ? "active" : "loading";

  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className="wrap" data-stage={stage}>
      {expired ? <section className={styles.end} role="status">
        <Icon name="qr" />
        <h1>{th ? "รอบโต๊ะนี้สิ้นสุดแล้ว" : "This table session has ended"}</h1>
        <p>{th ? "หากเริ่มรอบใหม่ ให้สแกน QR ของรอบนั้นจากพนักงาน" : "For a new visit, scan the current QR from staff."}</p>
      </section> : <>
        {issue && <p role="alert" className={styles.alert}>{th ? "เชื่อมต่อไม่ได้ ตรวจสถานะอีกครั้งก่อนเรียกพนักงาน"
          : "Could not connect. Check the status before requesting service again."}</p>}
        <section className={styles.bar} aria-label={th ? "บริการที่โต๊ะ" : "Table service"}>
          <strong><Icon name="tables" />{view ? (th ? "โต๊ะ " : "Table ") + view.number : th ? "กำลังตรวจสอบโต๊ะ" : "Checking table"}</strong>
          {view && (["staff", "bill"] as const).map(kind => {
            const pending = view.calls.some(c => c.kind === kind);
            const staff = kind === "staff";
            const label = staff ? (th ? "เรียกพนักงาน" : "Call staff") : (th ? "ขอเช็กบิล" : "Request bill");
            const sent = staff ? (th ? "เรียกแล้ว" : "Staff called") : (th ? "ขอบิลแล้ว" : "Bill requested");
            return <button key={kind} data-action={kind} disabled={busy || !!issue || pending} data-pending={pending}
              aria-live="polite" onClick={() => void run({ kind, context: view.context })}>
              <Icon name={pending ? "check" : staff ? "team" : "audit"} />{pending ? sent : label}
            </button>;
          })}
          <button disabled={busy} data-action="refreshVisit" aria-label={th ? "ตรวจสถานะโต๊ะ" : "Refresh table"}
            onClick={() => void run("refresh")}><Icon name="refresh" /></button>
        </section>
        {view && <VisitMenu key={[view.tableId, view.sessionId, view.context].join("/")}
          menu={menu} lang={lang} visit={view} expire={expire} connected={!issue} checkVisit={() => run("poll")} />}
      </>}
    </main>
  </>;
}
