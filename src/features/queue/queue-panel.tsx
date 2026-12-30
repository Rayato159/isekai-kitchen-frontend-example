"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LiveStatus } from "../../shared/live";
import { LocalTime } from "../../shared/local-time";
import { Dialog } from "../staff-invitations/common";
import shared from "../staff-invitations/invitations.module.css";
import type { DeviceContext } from "../kitchen-devices/contract";
import { reason, type History, type Line } from "./contract";
import { useQueue, type Board } from "./use-queue";
import styles from "./queue.module.css";

const messages = {
  changed: { th: "ผู้ใช้หรือจอเปลี่ยนไป ตรวจคิวอีกครั้ง", en: "The login or display changed. Review the queue again." },
  conflict: { th: "รายการเปลี่ยนไปแล้ว ตรวจคิวล่าสุดก่อนทำต่อ", en: "That item changed. Check the latest queue." },
  forbidden: { th: "ไม่มีสิทธิ์ทำรายการนี้ ตรวจสิทธิ์ครัวอีกครั้ง", en: "This action is restricted. Check your kitchen access." },
  signin: { th: "สิทธิ์หมดอายุแล้ว กรุณายืนยันตัวตนอีกครั้ง", en: "Access expired. Sign in again." },
  unavailable: { th: "ตรวจคิวไม่สำเร็จ รีเฟรชเพื่อตรวจผลก่อนลองอีกครั้ง", en: "Queue unavailable. Refresh to check the result before retrying." },
};
const status = {
  pending: { th: "รอรับ", en: "Pending" }, cooking: { th: "กำลังทำ", en: "Cooking" },
  done: { th: "ทำเสร็จ", en: "Done" }, cancelled: { th: "ยกเลิก", en: "Cancelled" },
};

type Props = { lang: Language; board: Board };
type Dish = { orderId: number; number: number; nameTh: string; nameEn: string; quantity: number };

function DishLabel({ dish, lang }: { dish: Dish; lang: Language }) {
  return <>
    <span>{lang === "th" ? "โต๊ะ " : "Table "}{dish.number} · #{dish.orderId}</span>
    <strong><bdi>{lang === "th" ? dish.nameTh : dish.nameEn}</bdi> × {dish.quantity}</strong>
  </>;
}

function Ticket({ row, lang, board, busy }: Props & { row: Line; busy: boolean }) {
  const th = lang === "th";
  const pending = row.status === "pending";
  return <article className={styles.ticket} data-queue-line={row.id} data-status={row.status}>
    <div className={styles.bar}>
      <span className={styles.badge}>{status[row.status][lang]}</span>
      <LocalTime lang={lang} value={row.orderedAt} />
    </div>
    <h3><DishLabel dish={row} lang={lang} /></h3>
    {row.note && <p className={styles.note} dir="auto">{row.note}</p>}
    {!board.readOnly && <div className={styles.actions}>
      <button disabled={busy} data-action={pending ? "accept" : "complete"} onClick={() => board.change(pending
        ? { lineId: row.id, action: "accept", expected: "pending" }
        : { lineId: row.id, action: "complete", expected: "cooking" })}>
        <Icon name={pending ? "kitchen" : "check"} />
        {pending ? (th ? "รับทำ" : "Accept") : (th ? "ทำเสร็จ" : "Complete")}
      </button>
      <button data-action="cancel" disabled={busy} aria-haspopup="dialog" onClick={() => board.cancel(row)}>
        {th ? "ยกเลิก" : "Cancel"}
      </button>
    </div>}
  </article>;
}

function CancelLine({ board, lang, row, busy }: Props & { row: Line; busy: boolean }) {
  const [text, edit] = useState("");
  const valid = reason.safeParse(text).data;
  const blocked = busy || board.stale;
  const th = lang === "th";
  return <Dialog lang={lang} title={th ? "ยกเลิกทั้งบรรทัด" : "Cancel entire line"} close={board.close} busy={board.busy}>
    <LiveStatus live={board.live} lang={lang} />
    <h3 className={styles.target}><DishLabel dish={row} lang={lang} /></h3>
    {row.note && <p className={styles.note} dir="auto">{row.note}</p>}
    <p>{th ? "ยกเลิกครบทุกจานในรายการนี้และหักออกจากยอดโต๊ะ ลูกค้าจะเห็นเหตุผลนี้"
      : "All units of this item will be removed from the bill. Guests will see the reason."}</p>
    <form autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (valid && !blocked) board.change({ lineId: row.id, expected: row.status, action: "cancel", reason: valid });
    }}>
      <label className={shared.field}>{th ? "เหตุผลที่ยกเลิก" : "Reason for cancellation"}
        <textarea required className={styles.reason} name="reason" rows={3} value={text} readOnly={board.busy}
          aria-describedby="reason-hint" aria-invalid={!!text && !valid} onChange={event => edit(event.target.value)} />
      </label>
      <p id="reason-hint" className={shared.hint}>{th ? "ระบุเหตุผลไม่เกิน 1,600 ไบต์" : "Enter a reason up to 1,600 bytes"}</p>
      {board.stale && <p role="alert" className={shared.feedback}>{messages.conflict[lang]}</p>}
      <button type="submit" className={shared.primary} data-action="confirm-cancel" disabled={!valid || blocked}>
        {th ? "ยืนยันยกเลิกทั้งบรรทัด" : "Confirm cancellation"}
      </button>
    </form>
  </Dialog>;
}

function HistoryDialog({ lang, board, events, busy, close }: Props & { events: History; busy: boolean; close: () => void }) {
  const th = lang === "th";
  const { items, next } = events;
  return <Dialog lang={lang} title={th ? "ประวัติครัวกะนี้" : "This shift’s kitchen history"} close={close}
    busy={board.busy} history>
    {!board.live.ready && <LiveStatus live={board.live} lang={lang} />}
    {!items.length && <p role="status">{th ? "ยังไม่มีประวัติในกะนี้" : "No kitchen activity this shift."}</p>}
    {items.map(event => <article className={styles.event} key={event.id} data-event-id={event.id} data-status={event.status}>
      <div className={styles.bar}>
        <span className={styles.badge}>{status[event.status][lang]}</span>
        <LocalTime lang={lang} value={event.at} detailed />
      </div>
      <h3><DishLabel dish={event} lang={lang} /></h3>
      <p>{th ? "ผู้ทำรายการ " : "Staff "}<bdi>{event.actor}</bdi></p>
      {event.reason && <p dir="auto" className={styles.note}>{event.reason}</p>}
    </article>)}
    {next !== null && <button className={shared.secondary} data-action="older" disabled={busy} onClick={() => board.history(next)}>
      {th ? "ดูรายการก่อนหน้า" : "Show older activity"}
    </button>}
  </Dialog>;
}

type PanelProps = {
  lang: Language;
  context?: DeviceContext;
  operatorId?: string;
  verifyStation?: () => void;
  disabled?: boolean;
  stationReady?: boolean;
};

export function QueuePanel({ lang, context, operatorId, verifyStation, disabled = false, stationReady = true }: PanelProps) {
  const th = lang === "th";
  const display = useMemo(() => context ? { kind: "tablet" as const, context, operatorId } : undefined, [context, operatorId]);
  const board = useQueue(display, verifyStation, stationReady);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (context || !board.live.ready || board.readOnly || board.busy || location.hash !== "#history") return;
    window.history.replaceState(window.history.state, "", location.pathname + location.search);
    board.history();
  }, [board, context]);
  function closeHistory() {
    board.close();
    // Loading history temporarily disables its button, losing native focus restoration.
    historyTrigger.current?.focus();
  }
  const { view, notice, readOnly, review, events } = board;
  const busy = disabled || board.busy || !board.live.ready;
  const Title = context ? "h2" : "h1";
  return <section className={styles.panel} data-queue-stage={view ? "ready" : notice ? "error" : "loading"}
    data-readonly={readOnly} aria-labelledby="queue-title">
    <div className={styles.bar}>
      <Title id="queue-title">{th ? "คิวครัว" : "Kitchen queue"}{view && " · " + view.items.length}</Title>
      <div className={styles.actions}>
        {view && !readOnly && <button ref={historyTrigger} data-action="history" disabled={busy} aria-haspopup="dialog" onClick={() => board.history()}>
          <Icon name="history" />{th ? "ประวัติ" : "History"}
        </button>}
        <button data-action="refresh-queue" disabled={disabled || board.busy} onClick={board.refresh}>
          <Icon name="refresh" />{th ? "อัปเดตคิว" : "Refresh queue"}
        </button>
      </div>
    </div>
    <LiveStatus live={board.live} lang={lang} />
    {view?.identity.kind === "personal" && <p className={styles.actor}>
      <Icon name="kitchen" /><bdi>{view.identity.actor.name}</bdi>
    </p>}
    {notice && <p role="alert" className={shared.feedback}>{messages[notice][lang]}</p>}
    {!view && !notice && <p role="status">{th ? "กำลังตรวจคิว…" : "Loading queue…"}</p>}
    {view && (view.items.length ? <div className={styles.grid}>
      {view.items.map(row => <Ticket key={row.id} {...{ row, lang, board, busy }} />)}
    </div> : <div className={shared.empty} role="status">
      <Icon name="kitchen" />{th ? "ไม่มีรายการค้างในครัว" : "No open kitchen items"}
    </div>)}
    {review && <CancelLine row={review} {...{ board, lang, busy }} />}
    {events && <HistoryDialog {...{ board, lang, events, busy }} close={closeHistory} />}
  </section>;
}
