import { QRCodeCanvas } from "qrcode.react";
import { useEffect, useState } from "react";
import type { Language } from "../../shared/language";
import type { Item } from "./contract";
import { Dialog, Feedback, Identity } from "./common";
import styles from "./invitations.module.css";

export function Ticket({ lang, row, token, close }: {
  lang: Language; row: Item; token: string; close: () => void;
}) {
  const th = lang === "th";
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState<"copied" | "clipboard">();

  useEffect(() => {
    const remaining = Date.parse(row.expiresAt ?? "") - Date.now();
    const timer = setTimeout(close, Math.min(600_000, Math.max(0, remaining)));
    return () => clearTimeout(timer);
  }, [row.expiresAt, close]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setNotice("copied");
    } catch {
      setNotice("clipboard");
    }
  }

  return (
    <Dialog lang={lang} title={th ? "ส่งคำเชิญ" : "Share invitation"} close={close}>
      <Identity row={row} lang={lang} />
      <div className={styles.qr}>
        <QRCodeCanvas value={token} size={224} marginSize={4} level="M" role="img"
          aria-label={th ? "QR คำเชิญพนักงาน" : "Staff invitation QR"} />
      </div>
      <p>{th ? "ให้ผู้รับเปิด /staff/join แล้วสแกน QR หรือกรอกรหัสพร้อมชื่อผู้ใช้"
        : "Ask the recipient to open /staff/join, then scan this QR or enter the code with their username."}</p>
      <p className={styles.hint}>{th ? "บน localhost ให้ใช้เบราว์เซอร์อีกโปรไฟล์ในเครื่องเดียวกัน"
        : "On localhost, use a separate browser profile on this computer."}</p>
      <label className={styles.field}>{th ? "รหัสเชิญครั้งเดียว" : "Single-use invitation code"}
        <input type={show ? "text" : "password"} name="invitationCode" value={token}
          autoComplete="off" readOnly onFocus={event => event.currentTarget.select()} />
      </label>
      <div className={styles.actions}>
        <button data-action="copy" onClick={() => void copy()}>{th ? "คัดลอกรหัส" : "Copy code"}</button>
        <button data-action="reveal" aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? (th ? "ซ่อนรหัส" : "Hide code") : (th ? "แสดงรหัส" : "Show code")}
        </button>
      </div>
      <Feedback code={notice} lang={lang} />
      <p className={styles.hint}>{th ? "เก็บรหัสไว้เป็นความลับ เมื่อซ่อนหรือเปลี่ยนแท็บจะเปิดดูอีกไม่ได้"
        : "Keep this code private. You can’t reopen it after hiding it or switching tabs."}</p>
      <button className={styles.primary} data-action="hide" onClick={close}>{th ? "ซ่อนคำเชิญ" : "Hide invitation"}</button>
    </Dialog>
  );
}
