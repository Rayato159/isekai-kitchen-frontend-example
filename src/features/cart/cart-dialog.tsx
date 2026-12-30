import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import { formatPrice, type Language } from "../menu/menu";
import { Photo } from "../menu/menu-view";
import type { Checkout } from "../orders/use-orders";
import { LineForm } from "./line-form";
import type { Cart } from "./use-cart";
import styles from "./cart.module.css";

type Props = { cart: Cart; lang: Language; table: number; connected: boolean; close: () => void; checkout: Checkout };

function CartRow({ cart, index, lang, edit, checkout }: Pick<Props, "cart" | "lang" | "checkout"> &
  { index: number; edit: () => void }) {
  const line = cart.lines[index];
  const th = lang === "th";
  const status = cart.changes[index];
  const current = cart.menu?.items.find(item => item.id === line.itemId);
  const alternate = th ? "nameEn" : "nameTh";
  const sold = status === "sold" || status === "removed";
  return <li data-line={index} className={styles.line}>
    <Photo dish={current ?? {}} lang={lang} />
    <div>
      <bdi>{th ? line.nameTh : line.nameEn}</bdi>
      {line.note && <p className={styles.note} dir="auto">{line.note}</p>}
      <p className={styles.amount}>
        <span>{line.quantity} × {formatPrice(line.priceSatang)}</span>
        <strong>{formatPrice(line.quantity * line.priceSatang)}</strong>
      </p>
      {!checkout.locked && status === "changed" && current && <p className={styles.change}>
        {th ? "เปลี่ยนเป็น " : "Now "}<bdi>{th ? current.nameTh : current.nameEn}</bdi>
        {" · "}{formatPrice(current.priceSatang)} {th ? "ต่อหน่วย" : "each"}
        {line[alternate] !== current[alternate] && <span className={styles.rename} lang={th ? "en" : "th"}>
          <bdi>{line[alternate]}</bdi> → <bdi>{current[alternate]}</bdi>
        </span>}
      </p>}
      {!checkout.locked && sold && <p className={styles.change}>
        {status === "sold" ? (th ? "หมดแล้ว" : "Sold out") : (th ? "ถอดจากเมนูแล้ว" : "No longer on the menu")}
      </p>}
      {!checkout.locked && cart.state !== "ready" && <div className={styles.actions}>
        {!sold && <button data-action="edit-line" disabled={cart.busy} onClick={edit}>{th ? "แก้ไข" : "Edit"}</button>}
        <button data-action="remove-line" disabled={cart.busy} onClick={() => cart.remove(index)}>
          {th ? "นำออก" : "Remove"}
        </button>
      </div>}
    </div>
  </li>;
}

function Summary({ cart, lang, connected, checkout }: Pick<Props, "cart" | "lang" | "connected" | "checkout">) {
  const th = lang === "th";
  const [failed, fail] = useState(false);
  const ready = cart.state === "ready";
  const blocked = !checkout.locked && cart.state === "blocked";
  const changed = !checkout.locked && cart.state === "changed";
  return <div className={styles.summary}>
    <div className={styles.amount}>
      {blocked || changed ? (th ? "ยอดเดิม" : "Previous total") : (th ? "ยอดรวม" : "Total")}
      <strong>{formatPrice(cart.total)}</strong>
    </div>
    <small>{th ? "รวม VAT 7% แล้ว" : "Includes 7% VAT"}</small>
    {!connected && <p className={styles.change} role="alert">
      {th ? "รอตรวจสอบรอบโต๊ะอีกครั้งก่อนทบทวน" : "Reconnect to the table before review."}
    </p>}
    {cart.state === "error" && <p className={styles.change} role="alert">
      {th ? "ตรวจเมนูล่าสุดไม่ได้ ลองอีกครั้ง" : "Could not check the latest menu. Try again."}
    </p>}
    {blocked && <p className={styles.change} role="alert">
      {th ? "นำรายการที่ไม่มีขายออกก่อนทบทวนอีกครั้ง" : "Remove unavailable items before reviewing again."}
    </p>}
    {changed && <p className={styles.change} role="alert">
      {th ? "ชื่อหรือราคามีการเปลี่ยนแปลง ตรวจรายการก่อนอัปเดต" : "Review the new names or prices before updating."}
    </p>}
    {failed && <p className={styles.change} role="alert">
      {th ? "ยอดใหม่เกินกำหนด กรุณาลดจำนวน" : "The new total is too large. Reduce the quantity."}
    </p>}
    {checkout.submission === "conflict" && <p role="alert" className={styles.change}>
      {th ? "รายการเปลี่ยนไป ตรวจเมนูแล้วทบทวนอีกครั้ง" : "Order details changed. Check the menu and review again."}
    </p>}
    {checkout.submission === "invalid" && <p role="alert" className={styles.change}>
      {th ? "ส่งไม่ได้ ตรวจรายการหรือลดขนาดออเดอร์แล้วลองอีกครั้ง" : "Check the details or split this order into smaller orders."}
    </p>}
    {checkout.submission === "sending" ? <p role="status" className={styles.ready}>
      {th ? "กำลังส่งออเดอร์…" : "Placing order…"}
    </p> : checkout.submission === "uncertain" ? <>
      <p role="alert" className={styles.change}>{th
        ? "ยังไม่ทราบผล อย่าโหลดหน้าใหม่ ลองส่งคำขอเดิมซ้ำเพื่อตรวจผลโดยไม่เพิ่มใบสั่ง"
        : "Result unknown. Keep this page open and retry the same request to avoid duplicates."}</p>
      <button className={styles.primary} data-action="retry-order" onClick={checkout.submit} disabled={!connected}>
        <Icon name="refresh" />{th ? "ลองส่งคำขอเดิมอีกครั้ง" : "Retry same order"}
      </button>
    </> : ready ? <>
      <p className={styles.ready} role="status">
        <Icon name="check" />{th ? "ตรวจรายการแล้ว ยังไม่ได้ส่งเข้าครัว" : "Menu checked. Order not yet sent."}
      </p>
      <button className={styles.primary} data-action="place" onClick={checkout.submit} disabled={!connected}>
        <Icon name="kitchen" />{th ? "ยืนยันสั่งอาหาร" : "Place order"}
      </button>
      <button className={styles.secondary} data-action="back-cart" onClick={cart.back}>
        {th ? "กลับไปแก้ไขตะกร้า" : "Back to basket"}
      </button>
    </> : changed ? (
      <button className={styles.primary} data-action="accept-changes" disabled={!connected}
        onClick={() => fail(!cart.accept())}>{th ? "ยอมรับและอัปเดตตะกร้า" : "Accept changes"}</button>
    ) : (
      <button className={styles.primary} data-action="review" disabled={!connected || cart.busy}
        onClick={checkout.review}>
        {cart.busy ? (th ? "กำลังตรวจเมนู…" : "Checking menu…") : (th ? "ตรวจสอบออเดอร์" : "Review order")}
        <Icon name="arrow" />
      </button>
    )}
  </div>;
}

export function CartDialog({ cart, lang, table, connected, close, checkout }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [edit, select] = useState<number>();
  const line = edit === undefined ? undefined : cart.lines[edit];
  const th = lang === "th";
  const stage = cart.state === "ready" ? "review" : cart.state === "blocked" ? "unavailable" : cart.state;
  const title = line ? (th ? "แก้ไขรายการ" : "Edit dish") : stage === "review" ? (th ? "ตรวจสอบออเดอร์" : "Review order")
    : (th ? "ตะกร้าของฉัน" : "My basket");
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog className={styles.dialog} ref={ref} data-cart-stage={stage} aria-labelledby="cart-title"
    onClose={event => { if (!event.currentTarget.open) close(); }}
    onCancel={event => {
      if (checkout.submission === "sending") event.preventDefault();
      if (line) { event.preventDefault(); select(undefined); }
    }}>
    <button className="close" disabled={checkout.submission === "sending"}
      aria-label={th ? "ปิด" : "Close"} onClick={() => ref.current?.close()}>
      <Icon name="close" />
    </button>
    <h2 id="cart-title">{title}</h2>
    <span className={styles.table}>{th ? "โต๊ะ " : "Table "}{table}</span>
    {line && edit !== undefined ? <>
      <h3><bdi>{th ? line.nameTh : line.nameEn}</bdi></h3>
      <LineForm lang={lang} line={line} price={line.priceSatang} save={(quantity, note) => {
        if (!cart.edit(edit, quantity, note)) return false;
        select(undefined);
        return true;
      }} />
      <button className={styles.secondary} onClick={() => select(undefined)}>{th ? "ยกเลิก" : "Cancel"}</button>
    </> : cart.lines.length ? <>
      <ul className={styles.list}>
        {cart.lines.map((_, index) => <CartRow key={index} {...{ index, cart, lang, checkout }} edit={() => select(index)} />)}
      </ul>
      <Summary key={checkout.locked ? "locked" : stage} {...{ cart, lang, connected, checkout }} />
    </> : <>
      <p role="status">{th ? "ยังไม่มีรายการในตะกร้า" : "Your basket is empty."}</p>
      <button className={styles.primary} onClick={() => ref.current?.close()}>{th ? "เลือกอาหาร" : "Browse menu"}</button>
    </>}
  </dialog>;
}
