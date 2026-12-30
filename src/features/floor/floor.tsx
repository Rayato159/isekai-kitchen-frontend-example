"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "../../shared/icon";
import { LiveStatus } from "../../shared/live";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { Back } from "../staff-invitations/common";
import { Billing } from "../billing/billing";
import shared from "../staff-invitations/invitations.module.css";
import type { FloorState, Table } from "./contract";
import { FloorDialog, tableLabel } from "./floor-dialog";
import { useFloor, type Prompt } from "./use-floor";
import { ServiceCalls } from "../visits/service-calls";
import styles from "./floor.module.css";

const issues = {
  signin: { th: "เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง", en: "Your session ended. Sign in again." },
  changed: { th: "บัญชีที่เข้าสู่ระบบเปลี่ยนไป ตรวจข้อมูลอีกครั้งก่อนทำรายการ", en: "The signed-in account changed. Review the floor before continuing." },
  conflict: { th: "ข้อมูลเปลี่ยนไปหรือเลขโต๊ะซ้ำ ตรวจผังล่าสุดอีกครั้ง", en: "The floor changed or the number is taken. Review the latest tables." },
  forbidden: { th: "บัญชีนี้ไม่มีสิทธิ์จัดการร้านและโต๊ะ", en: "This account cannot manage shifts and tables." },
  unavailable: { th: "ตรวจสถานะไม่ได้ โปรดรีเฟรชเพื่อดูผลก่อนทำรายการอีกครั้ง", en: "Could not verify the floor. Refresh to check the result before trying again." },
};
const filters = {
  all: { th: "ทั้งหมด", en: "All" },
  available: { th: "ว่าง", en: "Available" },
  occupied: { th: "กำลังใช้งาน", en: "Occupied" },
};
type Filter = keyof typeof filters;
type Controls = { lang: Language; busy: boolean; open: (prompt: Prompt) => void; charge?: (table: Table) => void };
const status = (table: Table) => table.session ? "occupied" : "available";

function TableCard({ table, shift, open, busy, lang, charge }: Controls & { table: Table; shift: FloorState["shift"] }) {
  const { session, id: tableId } = table;
  const th = lang === "th";
  const title = tableLabel(table.number, lang);
  return <article data-number={table.number} data-status={status(table)} aria-label={title} className={styles.table}>
    <div className={styles.top}>
      <h2><Icon name="tables" />{title}</h2>
    </div>
    <div className={styles.content}>
      <b>{filters[status(table)][lang]}</b>
      {session ? <>
        <p><LocalTime value={session.openedAt} lang={lang} /> · {session.orderCount} {th ? "ออเดอร์" : "orders"}</p>
        <button disabled={busy} data-action="qr" className={styles.qr} aria-haspopup="dialog"
          onClick={() => open({ action: "qr", tableId, sessionId: session.id })}>
          <Icon name="qr" />{th ? "แสดง QR เข้าโต๊ะ" : "Show table QR"}
        </button>
        {session.orderCount > 0 ?
          <button disabled={busy || !charge} className={styles.charge} data-action="billing" onClick={() => charge?.(table)}>
            <Icon name="audit" />{th ? "เช็กบิล" : "Check bill"}
          </button> :
          <button disabled={busy} data-action="closeEmpty"
            onClick={() => open({ action: "closeEmpty", tableId, sessionId: session.id })}>
            {th ? "ปิดโต๊ะว่าง" : "Close empty table"}
          </button>}
      </> : <>
        <p>{shift ? (th ? "พร้อมรับลูกค้า" : "Ready to seat") : (th ? "เปิดร้านก่อนรับลูกค้า" : "Open the store to seat guests")}</p>
        <button disabled={busy || !shift} data-action="openTable"
          onClick={() => shift && open({ action: "openTable", tableId, shiftId: shift.id })}>
          {th ? "เปิดโต๊ะ" : "Open table"} <Icon name="arrow" />
        </button>
      </>}
      <button className={styles.archive} data-action="archiveTable" disabled={busy || !!session}
        onClick={() => open({ action: "archiveTable", tableId })}>{th ? "ลบโต๊ะ" : "Remove"}</button>
    </div>
  </article>;
}

function Plan({ shift, tables, lang, busy, open, charge }: FloorState & Controls) {
  const th = lang === "th";
  const [filter, choose] = useState<Filter>("all");
  const occupied = tables.filter(t => t.session).length;
  const counts = { all: tables.length, available: tables.length - occupied, occupied };
  const visible = tables.filter(t => filter === "all" || status(t) === filter).sort((a, b) => a.number - b.number);
  return <>
    <section className={styles.shift} data-shift={shift ? "open" : "closed"}>
      <div>
        <h2><Icon name="store" />{shift ? (th ? "ร้านเปิดอยู่" : "Open") : (th ? "ร้านปิดอยู่" : "Closed")}</h2>
        {shift ? <>
          <p>{th ? "เริ่มกะ " : "Shift started "}<LocalTime value={shift.openedAt} lang={lang} /></p>
          {!!occupied && <p>{th ? "ปิดทุกโต๊ะก่อนจบกะ" : "Close all tables before ending the shift."}</p>}
        </> : <p>{th ? "จัดผังโต๊ะได้ก่อนเปิดร้าน" : "Set up tables before opening."}</p>}
      </div>
      {shift ? <button disabled={busy || !!occupied} data-action="closeShift"
        onClick={() => open({ action: "closeShift", shiftId: shift.id })}>{th ? "ปิดร้าน" : "Close store"}</button>
        : <button disabled={busy} data-action="openShift" onClick={() => open({ action: "openShift" })}>
          {th ? "เปิดร้าน" : "Open store"} <Icon name="arrow" />
        </button>}
    </section>
    <div className={styles.tools}>
      <div className={styles.filters} role="group" aria-label={th ? "สถานะโต๊ะ" : "Table status"}>
        {(Object.keys(filters) as Filter[]).map(key =>
          <button key={key} data-filter={key} aria-pressed={key === filter} onClick={() => choose(key)}>
            {filters[key][lang]} <span>{counts[key]}</span>
          </button>)}
      </div>
      <button data-action="addTable" className={styles.add} disabled={busy || tables.length >= 9999}
        onClick={() => { choose("all"); open({ action: "addTable" }); }}>
        <span aria-hidden="true">＋</span>{th ? "เพิ่มโต๊ะ" : "Add table"}
      </button>
    </div>
    {visible.length ? <section className={styles.grid} aria-label={th ? "ผังโต๊ะ" : "Table plan"}>
      {visible.map(table => <TableCard key={table.id} {...{ shift, table, lang, busy, open, charge }} />)}
    </section> : <div className={shared.empty} role="status">
      <Icon name="tables" />
      {tables.length ? (th ? "ไม่มีโต๊ะในรายการนี้" : "No tables in this view")
        : (th ? "เพิ่มโต๊ะแรกเพื่อเริ่มรับลูกค้า" : "Add your first table to seat guests.")}
    </div>}
  </>;
}

export function Floor({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, review, busy, ready, live, refresh, issue, select, run, issued, bill, setBill, reset } = useFloor();
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={shared.workspace + " " + styles.floor} data-stage={view ? "ready" : issue ? "error" : "loading"}>
      <Back lang={lang} />
      <div className={shared.top}>
        <h1>{th ? "จัดการโต๊ะ" : "Table service"}</h1>
        {view && <p><Icon name="accounts" /><bdi>{view.actor.name}</bdi></p>}
        {view && !bill && <Link href="/staff/sales" prefetch={false} className={shared.back}>
          {th ? "ยอดขายและใบเสร็จ" : "Sales and receipts"}
        </Link>}
        <button data-action="refresh" disabled={busy || !live.online} onClick={refresh}>
          <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
        </button>
      </div>
      <LiveStatus live={live} lang={lang} />
      {issue && <p className={shared.feedback} role="alert">{issues[issue][lang]}</p>}
      {!view && !issue && <p role="status">{th ? "กำลังตรวจสถานะร้าน…" : "Checking the floor…"}</p>}
      {view && bill && bill.context === view.context && <Billing lang={lang} target={bill} ready={ready}
        current={view.tables.some(table => table.id === bill.tableId && table.session?.id === bill.sessionId)}
        close={() => { setBill(undefined); refresh(); }} lostAccess={reset} />}
      {view && <ServiceCalls lang={lang} calls={view.calls} busy={busy || !ready} ack={ack => run({ ack, context: view.context })} />}
      {view && <Plan shift={view.shift} tables={view.tables} lang={lang} busy={busy || !ready}
        charge={bill ? undefined : table => table.session && setBill({
          number: table.number, tableId: table.id, sessionId: table.session.id, context: view.context,
        })}
        open={prompt => {
          const review = { prompt, context: view.context };
          if (prompt.action === "qr") run({ review, qr: true });
          else select(review);
        }} />}
      {view && review && <FloorDialog key={review.prompt.action} lang={lang} busy={busy} ready={ready} tables={view.tables}
        issued={issued}
        prompt={review.prompt} close={() => select(undefined)} submit={command => run({ review, command })} />}
    </main>
  </>;
}
