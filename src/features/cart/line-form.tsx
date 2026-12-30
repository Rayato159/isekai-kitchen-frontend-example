import { useState, type FormEvent } from "react";
import { formatPrice, type Language } from "../menu/menu";
import { noteSize, validQuantity, type Line } from "./cart";
import styles from "./cart.module.css";

type Props = {
  lang: Language;
  price: number;
  line?: Line;
  unavailable?: boolean;
  save: (quantity: number, note: string) => boolean;
};

export function LineForm({ lang, price, line, unavailable, save }: Props) {
  const th = lang === "th";
  const [amount, setAmount] = useState(String(line?.quantity ?? 1));
  const [note, write] = useState(line?.note ?? "");
  const [failed, fail] = useState(false);
  const size = noteSize(note);
  const quantity = /^\d+$/.test(amount) ? Number(amount) : 0;
  const valid = validQuantity(quantity) && Number.isSafeInteger(price * quantity);
  const label = line ? (th ? "บันทึก" : "Save") : (th ? "เพิ่มลงตะกร้า" : "Add to basket");

  function changeAmount(input: string) {
    setAmount(input);
    fail(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!unavailable && size.valid && valid && !save(quantity, note)) fail(true);
  }
  return <form onSubmit={submit} className={styles.form} autoComplete="off">
    <label htmlFor="note">{th ? "หมายเหตุถึงครัว" : "Kitchen note"} <small>{th ? "(ไม่บังคับ)" : "(optional)"}</small></label>
    <textarea name="note" id="note" rows={2} value={note} aria-invalid={!size.valid}
      aria-describedby="note-count" placeholder={th ? "เช่น ไม่ใส่ถั่ว" : "e.g. No peanuts"}
      onChange={event => { write(event.target.value); fail(false); }} />
    <p id="note-count" data-note-length={size.count} className={styles.counter} role="status">
      {size.count}/200 · {size.bytes}/1600 {th ? "ไบต์" : "bytes"}
      {!size.valid && <strong>{th ? "กรุณาย่อหมายเหตุให้อยู่ในกำหนด" : "Shorten your note to fit both limits"}</strong>}
    </p>
    <div className={styles.quantity}>
      <label htmlFor="quantity">{th ? "จำนวน" : "Quantity"}</label>
      <div>
        <button type="button" data-action="decrement" disabled={!valid || quantity <= 1}
          aria-label={th ? "ลดจำนวน" : "Decrease quantity"} onClick={() => changeAmount(String(quantity - 1))}>−</button>
        <input id="quantity" name="quantity" inputMode="numeric" value={amount} aria-invalid={!valid}
          onChange={event => changeAmount(event.target.value)} />
        <button type="button" data-action="increment" aria-label={th ? "เพิ่มจำนวน" : "Increase quantity"}
          disabled={valid && (!validQuantity(quantity + 1) || !Number.isSafeInteger(price * (quantity + 1)))}
          onClick={() => changeAmount(String(valid ? quantity + 1 : 1))}>+</button>
      </div>
    </div>
    {!valid && <p role="alert">{th ? "กรอกจำนวนเต็มตั้งแต่ 1 ถึงจำนวนที่ระบบรองรับ" : "Enter a valid whole quantity of at least 1."}</p>}
    {failed && <p role="alert">{th ? "บันทึกไม่ได้ ตรวจจำนวนและเมนูล่าสุดอีกครั้ง" : "Check the quantity and latest menu before saving."}</p>}
    <button type="submit" className={styles.primary} data-action={line ? "save-line" : "add-line"}
      disabled={unavailable || !size.valid || !valid}>
      {label}{valid && " · " + formatPrice(price * quantity)}
    </button>
  </form>;
}
