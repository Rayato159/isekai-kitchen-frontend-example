import { QRCodeCanvas } from "qrcode.react";
import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { Dialog } from "../staff-invitations/common";
import type { TableQr } from "../visits/contract";
import shared from "../staff-invitations/invitations.module.css";
import { tableNumber, type Command, type Table } from "./contract";
import type { Prompt } from "./use-floor";
import styles from "./floor.module.css";

type Props = {
  prompt: Prompt; tables: Table[]; lang: Language; busy: boolean; ready: boolean;
  close: () => void; submit: (command: Command) => void;
  issued?: TableQr;
};

export function tableLabel(number: number, lang: Language) {
  return (lang === "th" ? "โต๊ะ " : "Table ") + String(number).padStart(2, "0");
}

function AddTable({ tables, lang, busy, ready, submit }: Props) {
  const th = lang === "th";
  const [value, change] = useState(() => {
    const next = Math.max(0, ...tables.map(t => t.number)) + 1;
    return next <= 9999 ? String(next) : "";
  });
  const number = tableNumber.safeParse(Number(value)).data;
  const duplicate = tables.some(t => t.number === number);
  return <form onSubmit={event => {
    event.preventDefault();
    if (ready && !busy && number && !duplicate) submit({ action: "addTable", number });
  }}>
    <label className={shared.field}>
      {th ? "หมายเลขโต๊ะ" : "Table number"}
      <input type="number" name="number" inputMode="numeric" min={1} max={9999} step={1} required
        value={value} onChange={event => change(event.target.value)} disabled={busy} aria-describedby="number-help" />
    </label>
    <p id="number-help" role={duplicate ? "alert" : undefined}>
      {duplicate ? (th ? "เลขนี้ใช้แล้ว เลือกเลขอื่น" : "That number is taken. Choose another.")
        : (th ? "ใช้เลข 1–9999 ที่ยังไม่มีในผัง" : "Choose an unused number from 1 to 9999.")}
    </p>
    <button data-action="confirm" className={shared.primary} disabled={busy || !ready || !number || duplicate}>
      <Icon name="tables" />{th ? "เพิ่มโต๊ะ" : "Add table"}
    </button>
  </form>;
}

function TableSign({ table, lang, issued }: { table: Table; lang: Language; issued: TableQr }) {
  const th = lang === "th";
  // Never prefetch a join URL. The fragment is consumed only by the guest browser.
  const url = window.location.origin + "/t/" + table.id + "#join=" + issued.token;
  return <>
    <section className={styles.poster}>
      <strong>Isekai Kitchen</strong>
      <b>{tableLabel(table.number, lang)}</b>
      <QRCodeCanvas value={url} size={384} level="M" marginSize={4} title={tableLabel(table.number, lang)} />
      <span>{th ? "สแกนเพื่อสั่งอาหาร" : "Scan to order"}</span>
      <small>{th ? "ใช้ได้จนปิดโต๊ะรอบนี้" : "Valid until this party checks out"}</small>
    </section>
    <p>{th ? "ให้เฉพาะลูกค้ารอบนี้สแกนจากมือถือของแต่ละคน เมื่อปิดโต๊ะแล้วให้ทิ้งป้ายนี้"
      : "Share only with this party. Each guest can scan with their own phone. Discard the sign after checkout."}</p>
    <button data-action="print" className={shared.primary} onClick={() => window.print()}>
      {th ? "พิมพ์ QR รอบนี้" : "Print this QR"}
    </button>
    <a className={styles.visitLink} data-action="open-visit" href={url} target="_blank"
      rel="noopener noreferrer" referrerPolicy="no-referrer" draggable={false}>
      {th ? "เปิดเมนูของโต๊ะนี้ในแท็บใหม่" : "Open this table’s menu in a new tab"}
    </a>
  </>;
}

const descriptions = {
  openShift: { th: "เริ่มกะใหม่เพื่อเปิดโต๊ะรับลูกค้า เวลาเริ่มกะจะบันทึกเมื่อยืนยัน", en: "Start a new shift to seat guests. Opening time is recorded when you confirm." },
  closeShift: { th: "ทุกโต๊ะว่างแล้ว เมื่อจบกะต้องเปิดร้านใหม่ก่อนรับลูกค้าอีกครั้ง", en: "All tables are free. You’ll need to open a new shift to seat guests again." },
  openTable: { th: "เริ่มรอบใหม่สำหรับลูกค้ากลุ่มนี้", en: "Start a new session for this party." },
  closeEmpty: { th: "ยังไม่มีออเดอร์ ปิดรอบนี้โดยไม่ออกบิล ลูกค้ากลุ่มเดิมจะใช้รอบนี้ต่อไม่ได้", en: "No orders yet. End this session without a receipt. This party will lose access." },
  archiveTable: { th: "นำโต๊ะนี้ออกจากผัง ป้าย QR เดิมจะใช้ไม่ได้ แม้เพิ่มโต๊ะเลขนี้อีกครั้ง", en: "Remove this table from the floor. The old QR will stop working even if you reuse its number." },
};

export function FloorDialog(props: Props) {
  const { prompt, tables, lang, close, busy, ready, submit } = props;
  const th = lang === "th";
  const row = "tableId" in prompt ? tables.find(t => t.id === prompt.tableId) : undefined;
  const label = row ? tableLabel(row.number, lang) : "";
  const titles = {
    qr: "QR · " + label,
    addTable: th ? "เพิ่มโต๊ะ" : "Add a table",
    openShift: th ? "เปิดร้าน" : "Open store",
    closeShift: th ? "ปิดร้าน" : "Close store",
    openTable: (th ? "เปิด" : "Open ") + label,
    closeEmpty: (th ? "ปิด" : "Close ") + label,
    archiveTable: (th ? "ลบ" : "Remove ") + label,
  };
  return <Dialog title={titles[prompt.action]} lang={lang} busy={busy} close={close}>
    {!ready && <p role="status">{th ? "รอตรวจผังโต๊ะล่าสุดก่อนยืนยัน" : "Waiting for the latest floor plan before confirmation."}</p>}
    {prompt.action === "addTable" ? <AddTable {...props} />
      : prompt.action === "qr" ? ready && row && props.issued && <TableSign table={row} lang={lang} issued={props.issued} />
        : <>
          <p>{descriptions[prompt.action][lang]}</p>
          <button data-action="confirm" disabled={busy || !ready} className={shared.primary} onClick={() => submit(prompt)}>
            <Icon name="check" />{th ? "ยืนยัน" : "Confirm"}
          </button>
          <button data-action="cancel" disabled={busy} className={shared.secondary} onClick={close}>
            {th ? "ยกเลิก" : "Cancel"}
          </button>
        </>}
  </Dialog>;
}
