"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LiveStatus } from "../../shared/live";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { labels } from "../billing/labels";
import { formatPrice } from "../menu/menu";
import { Back } from "../staff-invitations/common";
import common from "../staff-invitations/invitations.module.css";
import { dayWindow, type Report } from "./contract";
import { ReceiptDialog } from "./receipt";
import { useSales, type SalesState } from "./use-sales";
import styles from "./sales.module.css";

const issues = {
  signin: { th: "เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบอีกครั้ง", en: "Your session ended. Please sign in again." },
  changed: { th: "บัญชีเปลี่ยนไป ตรวจผู้ใช้งานปัจจุบันก่อนดูยอด", en: "Account changed. Check the current user." },
  conflict: { th: "ไม่พบรอบร้านที่เลือก โปรดตรวจอีกครั้ง", en: "The selected shift could not be found." },
  forbidden: { th: "บัญชีนี้ไม่มีสิทธิ์ดูยอดขาย", en: "This account cannot view sales." },
  unavailable: { th: "โหลดข้อมูลไม่ได้ กรุณารีเฟรชก่อนดูยอด", en: "Unable to load sales. Please refresh." },
};

function Period({ state, lang }: { state: SalesState; lang: Language }) {
  const { view, ready, busy, filter, olderShifts } = state;
  if (!view) return null;
  const { periods, filter: current, timezone } = view;
  const th = lang === "th";
  const locked = !ready || busy;
  const byShift = current.by === "shift";
  const stamp = new Intl.DateTimeFormat(th ? "th-TH" : "en-GB",
    { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
  return <section className={styles.filters} aria-label={th ? "ช่วงรายงาน" : "Report period"}>
    <div className={styles.tabs}>
      <button data-action="by-shift" disabled={locked} aria-pressed={byShift}
        onClick={() => filter({ ...current, by: "shift", before: undefined })}>{th ? "ตามรอบร้าน" : "By shift"}</button>
      <button data-action="by-day" disabled={locked} aria-pressed={!byShift}
        onClick={() => filter({ ...current, by: "day", before: undefined })}>{th ? "ตามวันรับเงิน" : "By payment date"}</button>
    </div>
    {byShift ? <>
      {periods.items.length > 0 && <label className={styles.period}>
        {th ? "รอบร้าน" : "Shift"}
        <select name="shift" disabled={locked} value={current.shiftId}
          onChange={e => filter({ ...current, shiftId: e.target.value, before: undefined })}>
          {periods.items.map(row => <option key={row.id} value={row.id}>
            {stamp.format(new Date(row.openedAt))} – {row.closedAt ? stamp.format(new Date(row.closedAt))
              : th ? "กำลังเปิด" : "Open"}
          </option>)}
        </select>
      </label>}
      {periods.next && <button disabled={locked} data-action="more-shifts" onClick={olderShifts}>
        {th ? "โหลดรอบก่อนหน้า" : "Load older shifts"}
      </button>}
    </> : <label className={styles.period}>
      {th ? "วันที่รับเงิน" : "Payment date"}
      <input type="date" name="day" required value={current.day} disabled={locked}
        onChange={e => { if (dayWindow(e.target.value)) filter({ ...current, day: e.target.value, before: undefined }); }} />
    </label>}
    <small data-timezone="">{th ? "เวลาเครื่อง" : "Device time"} · {timezone}</small>
  </section>;
}

function Totals({ value, lang }: { value: Report; lang: Language }) {
  const th = lang === "th";
  return <section className={styles.summary}>
    <div className={styles.headline}>
      <div><h2>{th ? "ยอดรับรวม" : "Payments received"}</h2>
        <span><b data-sales-count="">{value.count}</b> {th ? "บิล" : "bills"}</span></div>
      <strong data-sales-total="">{formatPrice(value.totalSatang)}</strong>
      <div>{th ? "ก่อน VAT" : "Before VAT"} <b>{formatPrice(value.totalSatang - value.vatSatang)}</b></div>
      <div>{th ? "รวม VAT 7%" : "VAT 7% included"} <b data-sales-vat="">{formatPrice(value.vatSatang)}</b></div>
    </div>
    <ul>{value.methods.map(row => <li key={row.method} data-method={row.method}>
      <span>{labels[row.method][lang]} · {row.count}</span>
      <strong>{formatPrice(row.totalSatang)}</strong>
    </li>)}</ul>
  </section>;
}

function History({ state, lang }: { state: SalesState; lang: Language }) {
  const th = lang === "th";
  const view = state.view;
  const value = view?.summary;
  if (!view || !value) return null;
  const disabled = !state.ready || state.busy;
  return <section className={styles.history}>
    <h2>{th ? "ประวัติใบเสร็จ" : "Receipts"}</h2>
    {value.items.length ? <ul>{value.items.map(row => <li key={row.billId}>
      <button disabled={disabled} data-action="receipt" data-id={row.billId} onClick={() => state.select(row)}>
        <strong>#{String(row.billId).padStart(4, "0")}</strong>
        <span>{th ? "โต๊ะ" : "Table"} {row.number}</span>
        <LocalTime value={row.closedAt} lang={lang} detailed />
        <span>{labels[row.method][lang]}</span>
        <b>{formatPrice(row.totalSatang)}</b>
        <Icon name="arrow" />
      </button>
    </li>)}</ul> : <p className={common.empty}>
      {th ? "ยังไม่มีบิลในช่วงนี้" : "No receipts for this period."}
    </p>}
    <div className={styles.pages}>
      {view.filter.before && <button data-action="latest-bills" disabled={disabled}
        onClick={() => state.filter({ ...view.filter, before: undefined })}>{th ? "กลับบิลล่าสุด" : "Latest bills"}</button>}
      {value.next && <button data-action="more-bills" disabled={disabled}
        onClick={() => state.filter({ ...view.filter, before: value.next ?? undefined })}>
        {th ? "บิลก่อนหน้า" : "Older bills"}
      </button>}
    </div>
  </section>;
}

export function Sales({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const state = useSales();
  const th = lang === "th";
  const { view, live, busy, notice, ready, refresh, preview, reset, select } = state;
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={common.workspace} data-stage={view ? "ready" : notice ? "error" : "loading"}>
      <div className={styles.links}>
        <Back lang={lang} />
        {view && <Link href="/staff/tables" className={common.back} prefetch={false}>{th ? "ผังโต๊ะ" : "Tables"}</Link>}
      </div>
      <div className={common.top}>
        <h1>{th ? "ยอดขาย" : "Sales"}</h1>
        {view && <p><Icon name="accounts" /><bdi>{view.actor.name}</bdi></p>}
        <button data-action="refresh" disabled={busy || !live.online} onClick={refresh}>
          <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
        </button>
      </div>
      <LiveStatus live={live} lang={lang} />
      {notice && notice !== "saved" && <p role="alert" className={common.feedback}>{issues[notice][lang]}</p>}
      {!view && !notice && <p role="status">{th ? "กำลังโหลดรายงาน…" : "Loading report…"}</p>}
      {view && <>
        <Period state={state} lang={lang} />
        {view.summary ? <div className={styles.columns}>
          <Totals lang={lang} value={view.summary} />
          <History state={state} lang={lang} />
        </div> : <p className={common.empty}>{th ? "ยังไม่มีรอบร้าน" : "No shifts yet."}</p>}
        {preview && <ReceiptDialog bill={preview} context={view.context} lang={lang}
          close={() => select(undefined)} ready={ready} lostAccess={reset} />}
      </>}
    </main>
  </>;
}
