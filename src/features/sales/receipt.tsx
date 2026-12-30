import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { labels } from "../billing/labels";
import { formatPrice } from "../menu/menu";
import { boundPost, staffIssue, type StaffIssue } from "../staff-auth/bound-client";
import type { SessionContext } from "../staff-auth/contract";
import { Dialog } from "../staff-invitations/common";
import common from "../staff-invitations/invitations.module.css";
import { matches, receipt, type Bill, type Receipt } from "./contract";
import styles from "./receipt.module.css";

function Paper({ row, lang, copy }: { row: Receipt; lang: Language; copy?: "customer" | "shop" }) {
  const th = lang === "th";
  return <article className={styles.paper} data-receipt-id={row.billId} data-print-copy={copy}
    data-copy={copy ? undefined : "customer"}>
    <header>
      <strong>Isekai Kitchen</strong>
      <div>{th ? "ใบเสร็จรับเงิน" : "Receipt"} · {copy === "shop"
        ? (th ? "ฉบับร้าน" : "Store copy") : (th ? "ฉบับลูกค้า" : "Customer copy")}</div>
      <b>#{String(row.billId).padStart(4, "0")} · {th ? "โต๊ะ" : "Table"} {row.number}</b>
      <LocalTime lang={lang} value={row.closedAt} detailed />
    </header>
    <ul>{row.lines.map(line => <li key={line.lineId}>
      <bdi>{th ? line.nameTh : line.nameEn}</bdi>
      <div><span>{line.quantity} × {formatPrice(line.priceSatang)}</span>
        <b>{formatPrice(line.quantity * line.priceSatang)}</b></div>
    </li>)}</ul>
    <footer>
      <div><span>{th ? "ก่อน VAT" : "Before VAT"}</span>{formatPrice(row.totalSatang - row.vatSatang)}</div>
      <div><span>{th ? "รวม VAT 7%" : "VAT 7% included"}</span>{formatPrice(row.vatSatang)}</div>
      <div><b>{th ? "ยอดสุทธิ" : "Total"}</b><b>{formatPrice(row.totalSatang)}</b></div>
      <div><span>{th ? "วิธีจ่าย" : "Payment"}</span>{labels[row.method][lang]}</div>
      <div><span>{th ? "ผู้รับเงิน" : "Cashier"}</span><bdi>{row.cashier}</bdi></div>
      <strong>{th ? "ขอบคุณที่มาอุดหนุน" : "Thank you for visiting!"}</strong>
    </footer>
  </article>;
}

type Props = {
  bill: Bill; context: SessionContext; lang: Language; ready: boolean;
  lostAccess: (issue: StaffIssue) => void; close: () => void;
};

export function ReceiptDialog({ bill, context, lang, ready, lostAccess, close }: Props) {
  const th = lang === "th";
  const [data, show] = useState<Receipt>();
  const [copies, print] = useState<1 | 2>(1);
  const [status, set] = useState<"loading" | "ready" | "failed">("loading");
  const active = useRef<AbortController | undefined>(undefined);

  // Verify that the original staff session can still read the same bill before
  // each print. Never submit a settlement or pass any data to a URL.
  const read = useCallback(async (quantity?: 1 | 2) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    try {
      set("loading");
      const row = await boundPost("/api/sales/receipt", { billId: bill.billId }, receipt, context, signal);
      if (signal.aborted) return;
      if (!matches(bill, row)) throw new Error("Receipt mismatch");
      if (quantity && !document.hidden) {
        flushSync(() => { show(row); print(quantity); });
        window.print();
      } else show(row);
      set("ready");
    } catch (error) {
      if (signal.aborted) return;
      const issue = staffIssue(error);
      show(undefined);
      if (issue === "unavailable" || issue === "conflict") set("failed");
      else lostAccess(issue);
    } finally {
      if (!signal.aborted) active.current = undefined;
    }
  }, [bill, context, lostAccess]);

  useEffect(() => {
    const timer = setTimeout(() => void read(), 0);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
      active.current = undefined;
    };
  }, [read]);

  const disabled = !ready || status !== "ready";
  return <Dialog lang={lang} title={th ? "ใบเสร็จรับเงิน" : "Receipt"} close={close}>
    {status === "loading" && <p role="status">{th ? "กำลังตรวจบิล…" : "Checking receipt…"}</p>}
    {status === "failed" && <>
      <p role="alert" className={common.feedback}>{th ? "เปิดใบเสร็จไม่ได้" : "Cannot load this receipt."}</p>
      <button className={common.secondary} disabled={!ready} onClick={() => void read()}>
        {th ? "ลองใหม่" : "Try again"}
      </button>
    </>}
    {data && <>
      <Paper row={data} lang={lang} />
      <button className={common.primary} data-action="print-two" disabled={disabled} onClick={() => void read(2)}>
        {th ? "พิมพ์ 2 ฉบับ · ลูกค้าและร้าน" : "Print two copies · Customer and store"}
      </button>
      <button className={common.secondary} data-action="print-one" disabled={disabled} onClick={() => void read(1)}>
        {th ? "พิมพ์ฉบับลูกค้า" : "Print customer copy"}
      </button>
      {ready && createPortal(<div className={styles.printer} aria-hidden="true">
        <Paper row={data} lang={lang} copy="customer" />
        {copies === 2 && <Paper row={data} lang={lang} copy="shop" />}
      </div>, document.body)}
    </>}
    <button className={common.secondary} data-action="close-receipt" onClick={close}>
      {th ? "กลับ" : "Back"}
    </button>
  </Dialog>;
}
