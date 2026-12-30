import { useEffect, useRef } from "react";
import { Icon } from "../../shared/icon";
import { LiveStatus, type Live } from "../../shared/live";
import { LocalTime } from "../../shared/local-time";
import { formatPrice, type Language } from "../menu/menu";
import type { OrderLine, Snapshot } from "./contract";
import styles from "./orders.module.css";

type Props = {
  lang: Language;
  table: number;
  live: Live;
  snapshot?: Snapshot;
  placed?: number;
  busy: boolean;
  failed: boolean;
  refresh: () => void;
  close: () => void;
};

const labels = {
  pending: { th: "รอรับ", en: "Waiting" },
  cooking: { th: "กำลังทำ", en: "Cooking" },
  done: { th: "ทำเสร็จแล้ว", en: "Ready" },
  cancelled: { th: "ยกเลิกแล้ว", en: "Cancelled" },
};

function TicketLine({ line, lang }: { line: OrderLine; lang: Language }) {
  const th = lang === "th";
  const amount = formatPrice(line.priceSatang * line.quantity);
  return <li data-order-line-id={line.id} className={styles.line}>
    <div className={styles.row}>
      <strong><bdi>{th ? line.nameTh : line.nameEn}</bdi></strong>
      <span className={styles.status} data-status={line.status}>{labels[line.status][lang]}</span>
    </div>
    {line.note && <p className={styles.note} dir="auto">{line.note}</p>}
    <div className={styles.row}>
      <span>{line.quantity} × {formatPrice(line.priceSatang)}</span>
      {line.status === "cancelled" ? <del>{amount}</del> : <strong>{amount}</strong>}
    </div>
    {line.reason && <p className={styles.warning}>{th ? "เหตุผลที่ยกเลิก " : "Reason for cancellation "}
      <bdi>{line.reason}</bdi></p>}
  </li>;
}

export function OrdersDialog({ snapshot, table, lang, live, placed, busy, failed, refresh, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const th = lang === "th";
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog data-orders="" className={styles.dialog} ref={ref} aria-labelledby="orders-title"
    onClose={event => { if (!event.currentTarget.open) close(); }}>
    <button className="close" aria-label={th ? "ปิด" : "Close"} onClick={() => ref.current?.close()}>
      <Icon name="close" />
    </button>
    <h2 id="orders-title">{th ? "ออเดอร์ของโต๊ะ " : "Table orders · "}{table}</h2>
    <LiveStatus live={live} lang={lang} />
    {placed && <p className={styles.success} data-placed-id={placed} role="status">
      <Icon name="check" />{th ? "ส่งออเดอร์แล้ว" : "Order placed"} #{placed}
    </p>}
    <div className={styles.row}>
      <span>{th ? "รวมทุกคนในรอบนี้" : "Everyone at this table"}</span>
      <button className={styles.refresh} data-action="refresh-orders" onClick={refresh} disabled={busy}>
        <Icon name="refresh" />{th ? "อัปเดต" : "Refresh"}
      </button>
    </div>
    {busy && <p role="status">{th ? "กำลังโหลดออเดอร์…" : "Loading orders…"}</p>}
    {failed && <p role="alert" className={styles.warning}>{th
      ? "โหลดออเดอร์ไม่ได้ ลองกดอัปเดตอีกครั้ง" : "Could not load orders. Try refreshing again."}</p>}
    {snapshot && <>
      <div className={styles.total}>
        <div className={styles.row}>
          <span>{th ? "ยอดรวมของโต๊ะ" : "Table total"}</span>
          <strong data-order-total="">{formatPrice(snapshot.totalSatang)}</strong>
        </div>
        <small>{th ? "รวม VAT 7% แล้ว" : "Includes 7% VAT"}</small>
      </div>
      {!snapshot.orders.length && <p role="status">{th ? "ยังไม่มีออเดอร์ในรอบนี้" : "No orders for this visit yet."}</p>}
      {snapshot.orders.map(ticket => <article key={ticket.id} data-order-id={ticket.id} className={styles.ticket}>
        <div className={styles.row}>
          <h3>{th ? "ใบสั่ง" : "Order"} #{ticket.id}</h3>
          <LocalTime value={ticket.orderedAt} lang={lang} />
        </div>
        <ul>{ticket.lines.map(line => <TicketLine key={line.id} {...{ line, lang }} />)}</ul>
      </article>)}
    </>}
    <button className={styles.more} onClick={() => ref.current?.close()}>
      <Icon name="basket" />{th ? "กลับไปเลือกอาหาร" : "Back to menu"}
    </button>
  </dialog>;
}
