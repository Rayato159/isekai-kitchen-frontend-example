import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LiveStatus } from "../../shared/live";
import { LocalTime } from "../../shared/local-time";
import { tableLabel } from "../floor/floor-dialog";
import { formatPrice } from "../menu/menu";
import type { StaffIssue } from "../staff-auth/bound-client";
import { Dialog } from "../staff-invitations/common";
import common from "../staff-invitations/invitations.module.css";
import { methods, type Quote, type Receipt } from "./contract";
import { useBilling, type Target } from "./use-billing";
import styles from "./billing.module.css";

import { labels } from "./labels";
import { ReceiptDialog } from "../sales/receipt";
import type { Bill } from "../sales/contract";

const status = {
  pending: { th: "รอรับ", en: "Pending" },
  cooking: { th: "กำลังทำ", en: "Cooking" },
  done: { th: "เสร็จแล้ว", en: "Done" },
  cancelled: { th: "ยกเลิก", en: "Cancelled" },
};

type Checkout = ReturnType<typeof useBilling>;

function Breakdown({ value, lang }: { value: Quote; lang: Language }) {
  const th = lang === "th";
  return <>
    <ul className={styles.lines}>
      {value.lines.map(line => <li key={line.id} data-billing-line={line.id} data-status={line.status}>
        <div>
          <bdi>{th ? line.nameTh : line.nameEn}</bdi>
          <span>#{line.orderId} · {line.quantity} × {formatPrice(line.priceSatang)}</span>
        </div>
        <div>
          <strong>{formatPrice(line.status === "cancelled" ? 0 : line.priceSatang * line.quantity)}</strong>
          <span>{status[line.status][lang]}</span>
        </div>
        {line.reason && <p><bdi>{line.reason}</bdi></p>}
      </li>)}
    </ul>
    <dl className={styles.amounts}>
      <dt>{th ? "มูลค่าก่อน VAT" : "Before VAT"}</dt>
      <dd data-billing-base="">{formatPrice(value.totalSatang - value.vatSatang)}</dd>
      <dt>{th ? "VAT 7% รวมในราคา" : "VAT 7% included"}</dt>
      <dd data-billing-vat="">{formatPrice(value.vatSatang)}</dd>
      <dt>{th ? "ยอดสุทธิ" : "Total"}</dt>
      <dd data-billing-total="">{formatPrice(value.totalSatang)}</dd>
    </dl>
  </>;
}

function Review({ state, lang }: { state: Checkout; lang: Language }) {
  const th = lang === "th";
  const { snapshot, live, changed, failed, fresh, choose, method, review, canSettle, submit } = state;
  return <>
    <LiveStatus live={live} lang={lang} />
    {failed && <p role="alert" className={common.feedback}>
      {th ? "โหลดบิลไม่ได้ รอตรวจยอดล่าสุดก่อนรับเงิน" : "Cannot load this bill. Wait for the latest total before taking payment."}
    </p>}
    {snapshot && <>
      <Breakdown value={snapshot} lang={lang} />
      {!snapshot.ready && <p role="status" className={styles.wait}>
        {th ? "รอครัวจัดการทุกรายการก่อนรับเงิน" : "Wait for the kitchen to finish all items before collecting payment."}
      </p>}
      {changed ? <>
        <p role="alert" data-billing-changed="" className={common.feedback}>
          {th ? "ออเดอร์เปลี่ยนไป ตรวจรายการและยอดล่าสุดอีกครั้ง หากรับเงินแล้ว อย่าเรียกเก็บซ้ำ"
            : "The order changed. Review the new items and total. Do not collect payment twice."}
        </p>
        <button data-action="review-bill" disabled={!fresh} className={common.secondary} onClick={review}>
          {th ? "ตรวจรายการล่าสุดแล้ว" : "I reviewed the latest items"}
        </button>
      </> : <>
        {snapshot.totalSatang > 0 ? <>
          <fieldset className={styles.methods} disabled={!fresh || !snapshot.ready}>
            <legend>{th ? "วิธีจ่ายของลูกค้า" : "Payment method"}</legend>
            {methods.map(value => <label key={value}>
              <input type="radio" value={value} name="method" checked={method === value} onChange={() => choose(value)} />
              {labels[value][lang]}
            </label>)}
          </fieldset>
          <p>{th ? "รับเงินจริงนอกระบบและตรวจยอดให้ครบก่อนยืนยัน ระบบจะบันทึกวิธีจ่ายและปิดโต๊ะ"
            : "Collect payment outside the app and verify the amount before confirming. This records the method and closes the table."}</p>
        </> : <p>{th ? "ไม่มีเงินต้องรับ ระบบจะเก็บประวัติรอบนี้โดยไม่ออกบิล"
          : "Nothing to collect. We’ll keep the table history without issuing a bill."}</p>}
        <button className={common.primary} data-action="settle" disabled={!canSettle} onClick={submit}>
          <Icon name="check" />
          {snapshot.totalSatang > 0 ? (th ? "รับเงินแล้วและปิดโต๊ะ" : "Record payment and close")
            : (th ? "ปิดโต๊ะโดยไม่ออกบิล" : "Close without a bill")}
        </button>
      </>}
    </>}
  </>;
}

function Confirmation({ result, lang }: { result: Receipt; lang: Language }) {
  const th = lang === "th";
  return <div className={styles.result} data-billing-result={result.billId ? "paid" : "zero"} role="status">
    <Icon name="check" />
    <strong>{th ? "ปิดโต๊ะแล้ว" : "Table closed"}</strong>
    {result.billId && result.method ?
      <><b data-bill-id={result.billId}>#{String(result.billId).padStart(4, "0")}</b>
        <span>{labels[result.method][lang]} · {formatPrice(result.totalSatang)}</span></> :
      <span>{th ? "ยอดศูนย์ ไม่มีบิล" : "Zero total. No bill issued."}</span>}
    <LocalTime value={result.closedAt} lang={lang} detailed />
  </div>;
}

type Props = {
  lang: Language; target: Target; ready: boolean; current: boolean;
  close: () => void; lostAccess: (issue: StaffIssue) => void;
};

export function Billing({ lang, target, ready, current, close, lostAccess }: Props) {
  const state = useBilling(target, current, ready, lostAccess);
  const [hidden, hide] = useState(false);
  const [preview, select] = useState<Bill>();
  const { stage, result, submit, snapshot } = state;
  const th = lang === "th";
  const title = tableLabel(target.number, lang);
  const back = <button data-action="back-to-floor" className={common.secondary} onClick={close}>
    {th ? "กลับผังโต๊ะ" : "Back to tables"}
  </button>;
  if (preview) return <ReceiptDialog lang={lang} bill={preview} context={target.context}
    close={() => select(undefined)} ready={ready} lostAccess={lostAccess} />;
  if (hidden) return <div className={common.feedback} role="alert">
    {title} · {th ? "ยังไม่ทราบผลการปิดโต๊ะ อย่าเก็บเงินซ้ำ" : "Settlement unconfirmed. Do not collect again."}
    <button className={common.secondary} data-action="resume-settle" onClick={() => hide(false)}>
      {th ? "กลับไปตรวจผล" : "Resume settlement"}
    </button>
  </div>;
  return <Dialog title={(th ? "เช็กบิล · " : "Check bill · ") + title} lang={lang}
    busy={stage === "sending"} close={() => stage === "uncertain" ? hide(true) : close()}>
    {result ? <><Confirmation result={result} lang={lang} />
      {result.billId && result.method && <button className={common.primary} data-action="receipt"
        disabled={!ready} onClick={() => {
          if (result.billId && result.method) select({ ...result, billId: result.billId, method: result.method });
        }}>{th ? "เปิดและพิมพ์ใบเสร็จ" : "View and print receipt"}</button>}
      {back}</>
      : stage === "sending" ? <p role="status">{th ? "กำลังบันทึก…" : "Recording settlement…"}</p>
      : stage === "uncertain" ? <>
        <p role="alert" className={common.feedback}>
          {th ? "ยังไม่ทราบผล อย่าเก็บเงินซ้ำ เมื่อเชื่อมต่อแล้วให้ส่งรายการเดิมเพื่อตรวจผล"
            : "Outcome unknown. Do not collect again. Reconnect and retry the same settlement."}
        </p>
        {snapshot && <strong>{formatPrice(snapshot.totalSatang)} {state.method && labels[state.method][lang]}</strong>}
        <button onClick={submit} className={common.primary} data-action="retry-settle" disabled={!ready}>
          {th ? "ตรวจผลด้วยคำขอเดิม" : "Retry original settlement"}
        </button>
      </> : !current || stage === "closed" ? <>
        <p className={common.feedback} role="alert">{th ? "รอบโต๊ะนี้สิ้นสุดแล้ว ตรวจผังล่าสุดก่อนรับเงิน"
          : "This session ended. Check the floor before collecting payment."}</p>{back}
      </> : <Review state={state} lang={lang} />}
  </Dialog>;
}
