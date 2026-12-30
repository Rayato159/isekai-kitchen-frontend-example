"use client";

import { QRCodeCanvas } from "qrcode.react";
import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { Back, Dialog } from "../staff-invitations/common";
import styles from "../staff-invitations/invitations.module.css";
import { label, type Device } from "./contract";
import { messages, statuses } from "./labels";
import { useDevices } from "./use-devices";
import display from "./devices.module.css";

function Details({ device, lang }: { device: Device; lang: Language }) {
  const th = lang === "th";
  return <div className={styles.identity}>
    <div><bdi>{device.label}</bdi><span>{statuses[device.status][lang]}</span></div>
    <p>{th ? "เลขอ้างอิง " : "Reference "}<strong>{device.id.slice(0, 8)}</strong></p>
    {device.status === "Pending" && <p>{th ? "จับคู่ก่อน " : "Pair by "}
      <LocalTime lang={lang} value={device.pairBy} detailed /></p>}
    {device.status !== "Revoked" && <p>{th ? "สิทธิ์ดูคิวสิ้นสุด " : "Display access ends "}
      <LocalTime lang={lang} value={device.expiresAt} /></p>}
  </div>;
}

function PairingCode({ device, code, close, lang }: {
  device: Device; code: string; close: () => void; lang: Language;
}) {
  const [visible, setVisible] = useState(false);
  const th = lang === "th";
  return <Dialog lang={lang} title={th ? "จับคู่จอครัว" : "Pair kitchen display"} close={close}>
    <Details device={device} lang={lang} />
    <div className={styles.qr}><QRCodeCanvas value={code} size={220} marginSize={4}
      title={th ? "คิวอาร์โค้ดจับคู่จอครัว" : "Kitchen display pairing QR"} /></div>
    <p>{th ? "เปิด /kitchen บนแท็บเล็ตแล้วสแกน รหัสใช้ได้ครั้งเดียวและจะไม่แสดงอีกเมื่อปิดหน้านี้"
      : "Open /kitchen on the tablet and scan. This single-use code cannot be viewed again."}</p>
    <label className={styles.field}>{th ? "รหัสจับคู่" : "Pairing code"}
      <input type={visible ? "text" : "password"} name="pairingCode" readOnly autoComplete="off"
        value={code} onFocus={event => event.currentTarget.select()} />
    </label>
    <div className={styles.actions}>
      <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? (th ? "ซ่อนรหัส" : "Hide code") : (th ? "ดูรหัส" : "Show code")}
      </button>
      <button type="button" data-action="hide" onClick={close}>{th ? "เสร็จแล้ว" : "Done"}</button>
    </div>
  </Dialog>;
}

export function DeviceManager({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, review, setReview, run, busy, message, setMessage } = useDevices();
  const close = () => setReview(undefined);

  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={styles.workspace} data-stage="devices">
      <div className={styles.top}>
        <Back lang={lang} />
        {view && <p><Icon name="accounts" /><bdi>{view.actor.name}</bdi></p>}
      </div>
      <div className={styles.toolbar}>
        <h1>{th ? "จัดการจอครัว" : "Kitchen displays"}</h1>
        <button data-action="refresh" type="button" disabled={busy} onClick={() => void run()}>
          <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
        </button>
      </div>
      {message && <p className={styles.feedback} role={message === "revoked" ? "status" : "alert"}>{messages[message][lang]}</p>}
      {!view && !message && <p role="status">{th ? "กำลังตรวจสิทธิ์…" : "Checking access…"}</p>}
      {view && <div className={styles.columns}>
        <section className={styles.compose}>
          <div className={styles.ribbon}><Icon name="kitchen" /><h2>{th ? "เพิ่มจอครัว" : "Add display"}</h2></div>
          <form className={styles.body} key={view.context} autoComplete="off" onSubmit={event => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("label") ?? "").trim();
            if (!label.safeParse(name).success) return setMessage("invalid");
            void run({ view, action: { action: "issue", label: name } });
          }}>
            <p>{th ? "ยืนยันด้วย Passkey เพื่อออก QR ให้แท็บเล็ตดูคิวได้ 12 ชั่วโมงนับจากออกรหัส"
              : "Confirm with your passkey to give the tablet 12 hours of queue access from issue."}</p>
            <p>{th ? "จับคู่ภายใน 10 นาที ใช้โปรไฟล์เบราว์เซอร์แยกสำหรับจอครัวเท่านั้น"
              : "Pair within 10 minutes using a dedicated browser profile on the tablet."}</p>
            <label className={styles.field}>{th ? "ชื่อจอครัว" : "Display name"}
              <input name="label" maxLength={48} required disabled={busy} placeholder={th ? "เช่น ครัวร้อน" : "e.g. Hot kitchen"} />
            </label>
            <button className={styles.primary} type="submit" data-action="issue" disabled={busy}>
              <Icon name="qr" />{th ? "ออกรหัสจับคู่" : "Create pairing code"}
            </button>
          </form>
        </section>
        <section className={styles.inbox}>
          <div className={styles.toolbar}><h2>{th ? "จอของร้าน" : "Your displays"}</h2></div>
          {!view.items.length && <div className={styles.empty}><Icon name="kitchen" />
            {th ? "ยังไม่มีจอครัว" : "No kitchen displays yet"}</div>}
          {view.items.map(device => <article key={device.id} data-status={device.status} className={display.row}>
            <Details device={device} lang={lang} />
            {(device.status === "Active" || device.status === "Pending") && <div className={styles.actions}>
              <button type="button" data-action="revoke" disabled={busy} onClick={() => setReview({ device, code: null })}>
                <Icon name="exit" />{th ? "ถอนสิทธิ์" : "Revoke"}
              </button>
            </div>}
          </article>)}
        </section>
      </div>}
      {view && review && (review.code
        ? <PairingCode device={review.device} lang={lang} code={review.code} close={close} />
        : <Dialog lang={lang} title={th ? "ถอนสิทธิ์จอครัว" : "Revoke display access"} close={close} busy={busy}>
          <Details device={review.device} lang={lang} />
          <p><bdi>{view.actor.name}</bdi> · {th ? "ยืนยันด้วย Passkey เพื่อยกเลิกรหัสและหยุดการใช้งานจอนี้ทันที"
            : "Confirm with your passkey to invalidate the code and end access immediately."}</p>
          <button type="button" className={styles.primary} data-action="confirm" disabled={busy}
            onClick={() => void run({ view, action: { action: "revoke", deviceId: review.device.id } })}>
            <Icon name="key" />{th ? "ยืนยันถอนสิทธิ์" : "Confirm revocation"}
          </button>
        </Dialog>)}
    </main>
  </>;
}
