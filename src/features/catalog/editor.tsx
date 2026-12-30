import { useState, type FormEvent } from "react";
import type { Language } from "../../shared/language";
import { Icon } from "../../shared/icon";
import { priceInput } from "../../shared/money";
import { categories, labels } from "../menu/menu";
import { PhotoField, usePhotoDraft } from "../photos/photo-field";
import { Dialog } from "../staff-invitations/common";
import shared from "../staff-invitations/invitations.module.css";
import { item, parsePrice, type Command, type Row } from "./contract";
import type { PhotoEdit, Prompt } from "./use-catalog";
import styles from "./catalog.module.css";

type Props = {
  lang: Language; busy: boolean; ready: boolean; conflict: boolean;
  close: () => void; submit: (command: Command, photo?: PhotoEdit) => void;
};
const fields = {
  nameTh: { th: "ชื่ออาหารภาษาไทย", en: "Thai name" },
  nameEn: { th: "ชื่ออาหารภาษาอังกฤษ", en: "English name" },
  descriptionTh: { th: "คำอธิบายภาษาไทย", en: "Thai description" },
  descriptionEn: { th: "คำอธิบายภาษาอังกฤษ", en: "English description" },
};
type Field = keyof typeof fields;

function DishForm({ lang, busy, ready, conflict, row, close, submit, detailsSaved }: Props & {
  row?: Row; detailsSaved?: boolean;
}) {
  const th = lang === "th";
  const [invalid, flag] = useState<Field | "price">();
  const draft = usePhotoDraft();
  const blocked = busy || !ready || conflict || draft.reading || draft.error === "invalid";

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    const data = new FormData(event.currentTarget);
    const parsed = item.safeParse({
      nameTh: data.get("nameTh"), nameEn: data.get("nameEn"),
      descriptionTh: data.get("descriptionTh"), descriptionEn: data.get("descriptionEn"),
      category: data.get("category"), available: data.has("available"),
      priceSatang: parsePrice(String(data.get("price"))),
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0].path[0];
      const field = first === "priceSatang" ? "price" : first as Field;
      flag(field);
      event.currentTarget.querySelector<HTMLElement>('[name="' + field + '"]')?.focus();
      return;
    }
    flag(undefined);
    submit(row ? { action: "update", id: row.id, revision: row.revision, item: parsed.data }
      : { action: "create", item: parsed.data }, draft.edit);
  }

  return <form onSubmit={save} className={styles.form}>
    <div className={styles.details}>
      {(Object.keys(fields) as Field[]).map(key => {
        const description = key.startsWith("description");
        const attrs = {
          name: key, defaultValue: row?.[key], required: true, disabled: busy,
          lang: key.endsWith("Th") ? "th" : "en",
          "aria-invalid": invalid === key, "aria-describedby": invalid === key ? "dish-issue" : undefined,
        };
        return <label key={key} className={shared.field}>
          {fields[key][lang]} · {description ? 500 : 100} {th ? "ตัวอักษร" : "characters"}
          {description ? <textarea rows={2} {...attrs} /> : <input {...attrs} />}
          {invalid === key && <span role="alert" id="dish-issue">
            {th ? "กรอกข้อความบรรทัดเดียว ไม่เกินจำนวนที่ระบุ" : "Use one non-empty line within the character limit."}
          </span>}
        </label>;
      })}
    </div>
    <div className={styles.pair}>
      <label className={shared.field}>{th ? "หมวดหมู่" : "Category"}
        <select name="category" defaultValue={row?.category} disabled={busy}>
          {categories.map(c => <option key={c} value={c}>{labels[lang][c]}</option>)}
        </select>
      </label>
      <label className={shared.field}>{th ? "ราคา (บาท)" : "Price (THB)"}
        <input name="price" defaultValue={row && priceInput(row.priceSatang)} placeholder="120.00"
          inputMode="decimal" required disabled={busy} aria-invalid={invalid === "price"}
          aria-describedby={invalid === "price" ? "dish-issue" : "price-info"} />
      </label>
    </div>
    {invalid === "price" && <p role="alert" id="dish-issue">
      {th ? "ใช้ราคา 0.01–21,474,836.47 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง ไม่ใส่จุลภาค" :
        "Enter 0.01–21,474,836.47 THB with up to two decimals and no commas."}
    </p>}
    <p className={shared.hint} id="price-info">{th ? "ราคารวม VAT 7% แล้ว" : "Price includes 7% VAT"}</p>
    <PhotoField {...{ lang, draft, conflict }} photoKey={row?.photoKey} disabled={busy || conflict} />
    <label className={shared.confirm}>
      <input type="checkbox" name="available" defaultChecked={row?.available ?? true} disabled={busy} />
      {th ? "เปิดขาย" : "Available"}
    </label>
    {detailsSaved && <p role="status" data-details-saved="" className={shared.feedback}>
      {th ? "บันทึกข้อมูลเมนูแล้ว" : "Dish details saved."}
    </p>}
    <button data-action="save" type="submit" disabled={blocked} className={shared.primary}>
      <Icon name="check" />{busy ? (th ? "กำลังบันทึก…" : "Saving…") : (th ? "บันทึกเมนู" : "Save dish")}
    </button>
    <button data-action="cancel" type="button" disabled={busy} className={shared.secondary}
      onClick={close}>{detailsSaved ? (th ? "ปิด" : "Close") : (th ? "ยกเลิก" : "Cancel")}</button>
  </form>;
}

export function Editor({ prompt, ...props }: Props & { prompt: Prompt }) {
  const { lang, close, busy, submit, ready, conflict } = props;
  const th = lang === "th";
  const warning = conflict ? <p data-conflict="" role="alert" className={shared.feedback}>
    {th ? "รายการนี้เปลี่ยนไปแล้ว คัดลอกข้อความที่ต้องการเก็บแล้วปิดหน้าต่างเพื่อตรวจเมนูล่าสุด" :
      "This dish has changed. Copy any edits you want to keep, then close this window to review the latest menu."}
  </p> : !ready && <p role="status">{th ? "รอตรวจเมนูล่าสุดก่อนยืนยัน" : "Waiting for the latest menu before confirmation."}</p>;
  if (prompt.action !== "retire") {
    const row = prompt.action === "update" ? prompt.row : undefined;
    const title = row ? (th ? "แก้ไขเมนู" : "Edit dish") : (th ? "เพิ่มเมนู" : "Add dish");
    return <Dialog title={title} {...{ lang, busy, close }}>
      {warning}
      <DishForm {...props} row={row} detailsSaved={prompt.action === "update" && prompt.detailsSaved} />
    </Dialog>;
  }
  const { id, revision, nameTh, nameEn } = prompt.row;
  return <Dialog title={th ? "ถอดเมนูนี้ออก?" : "Remove this dish?"} {...{ lang, busy, close }}>
    {warning}
    <p className={styles.retiring}><strong><bdi>{th ? nameTh : nameEn}</bdi></strong></p>
    <p>{th ? "เมนูนี้จะหายจากหน้าร้านและหน้าจัดการ หากหมดชั่วคราวให้ยกเลิกแล้วเลือก “ตั้งว่าหมด” แทน" :
      "This removes the dish from the menu and this list. If it’s temporarily unavailable, cancel and mark it sold out."}</p>
    <button data-action="confirm" disabled={busy || !ready || conflict} className={shared.primary}
      onClick={() => submit({ action: "retire", id, revision })}>{th ? "ยืนยันถอดเมนู" : "Remove dish"}</button>
    <button data-action="cancel" disabled={busy} className={shared.secondary}
      onClick={close}>{th ? "ยกเลิก" : "Cancel"}</button>
  </Dialog>;
}
