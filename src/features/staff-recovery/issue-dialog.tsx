import { useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import type { RecoveryReview } from "../staff-accounts/client";
import { roles } from "../staff-accounts/labels";
import { Dialog } from "../staff-invitations/common";
import styles from "../staff-invitations/invitations.module.css";
import { reason, type Issued, type Reason } from "./contract";

export function IssueDialog({ review, issued, lang, busy, close, submit }: {
  review: RecoveryReview; issued?: Issued; lang: Language; busy: boolean;
  close: () => void; submit: (reason: Reason, identityChecked: boolean) => void;
}) {
  const th = lang === "th";
  const [selected, choose] = useState<Reason>();
  const [checked, confirm] = useState(false);
  const [visible, show] = useState(false);
  const { row, actor } = review;
  return (
    <Dialog title={issued ? (th ? "รหัสกู้บัญชีพร้อมแล้ว" : "Recovery code ready")
      : (th ? "ออกรหัสกู้บัญชี" : "Issue recovery code")} lang={lang} close={close} busy={busy}>
      <div className={styles.identity}>
        <div><bdi>{row.name}</bdi><span>{roles[row.role][lang]}</span></div>
        <p>{th ? "ผู้ออกรหัส " : "Issued by "}<bdi>{actor.name}</bdi></p>
      </div>
      {issued ? <>
        <p role="status">{th ? "อย่าเพิ่งออกจากระบบ ให้พนักงานเปิด /staff/recover ในโปรไฟล์ที่ยังไม่ได้เข้าสู่ระบบบนอุปกรณ์ตัวเอง ส่งรหัสให้เจ้าตัวเท่านั้นก่อน "
          : "Stay signed in. Have the recipient open /staff/recover in a signed-out profile on their own device. Share privately before "}
          <LocalTime lang={lang} value={issued.expiresAt} detailed />
        </p>
        {visible && <div className={styles.qr}>
          <QRCodeCanvas value={issued.code} size={220} marginSize={4}
            title={th ? "คิวอาร์โค้ดกู้บัญชี" : "Recovery QR code"} />
        </div>}
        <label className={styles.field}>
          {th ? "รหัสใช้ครั้งเดียว" : "Single-use code"}
          <input name="recoveryCode" type={visible ? "text" : "password"} autoComplete="off" readOnly
            value={issued.code} onFocus={event => event.currentTarget.select()} />
        </label>
        <p className={styles.hint}>{th ? "เมื่อปิดแล้วจะดูรหัสนี้อีกไม่ได้" : "You won’t see this code again after closing."}</p>
        <div className={styles.actions}>
          <button aria-pressed={visible} onClick={() => show(!visible)}>
            {visible ? (th ? "ซ่อนรหัส" : "Hide code") : (th ? "ดูรหัสและ QR" : "Show code and QR")}
          </button>
          <button data-action="hide" onClick={close}>{th ? "ส่งรหัสแล้ว" : "Done"}</button>
        </div>
      </> : <>
        <p>{th ? "รหัสใหม่ใช้ได้ 10 นาทีและแทนรหัสเดิม เมื่อพนักงานบันทึก Passkey ใหม่ กุญแจเดิมจะใช้ไม่ได้และบัญชีนี้จะออกจากระบบทุกเครื่อง"
          : "A new code replaces any previous code and lasts 10 minutes. Saving a new passkey retires the old keys and signs this person out everywhere."}</p>
        <label className={styles.field}>
          {th ? "เหตุผลที่กู้บัญชี" : "Reason for recovery"}
          <select name="reason" required disabled={busy} value={selected ?? ""}
            onChange={event => choose(reason.safeParse(event.target.value).data)}>
            <option value="" disabled>{th ? "เลือกเหตุผล" : "Choose a reason"}</option>
            <option value="lost_device">{th ? "อุปกรณ์สูญหาย" : "Lost device"}</option>
            <option value="replaced_device">{th ? "เปลี่ยนอุปกรณ์" : "Replaced device"}</option>
          </select>
        </label>
        <div className={styles.identity}>
          <label className={styles.confirm}>
            <input type="checkbox" name="identityChecked" disabled={busy} checked={checked}
              onChange={event => confirm(event.target.checked)} />
            {th ? "ตรวจตัวจริงและชื่อบัญชีของพนักงานตรงกันแล้ว" : "I verified this person’s identity and account in person."}
          </label>
        </div>
        <button data-action="issue-recovery" className={styles.primary} disabled={busy || !selected || !checked}
          onClick={() => selected && submit(selected, checked)}>
          <Icon name="key" />{th ? "ยืนยันด้วย Passkey" : "Confirm with passkey"}
        </button>
      </>}
    </Dialog>
  );
}
