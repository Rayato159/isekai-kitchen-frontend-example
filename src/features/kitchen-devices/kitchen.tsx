"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { useHydrated } from "../../shared/use-hydrated";
import { QueuePanel } from "../queue/queue-panel";
import { roles } from "../staff-accounts/labels";
import { Back, Dialog } from "../staff-invitations/common";
import styles from "../staff-invitations/invitations.module.css";
import { Scanner } from "../staff-invitations/scanner";
import { messages } from "./labels";
import { useStation } from "./use-station";
import display from "./devices.module.css";

type State = ReturnType<typeof useStation>;

function Pair({ lang, personal, state }: { lang: Language; personal: boolean; state: State }) {
  const th = lang === "th";
  const { run, busy, setMessage } = state;
  const hydrated = useHydrated();
  const blocked = !hydrated || busy;
  const [scanning, setScanning] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setScanning(false), []);
  const scanned = useCallback((token?: string) => {
    close();
    if (!token || !input.current) return setMessage("camera");
    input.current.value = token;
    input.current.focus();
    setMessage(undefined);
  }, [close, setMessage]);

  useEffect(() => {
    const clear = () => {
      close();
      if (input.current) input.current.value = "";
    };
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, [close]);

  return <section className={styles.compose}>
    <div className={styles.ribbon}><Icon name="qr" /><h2>{th ? "จับคู่จอครัว" : "Pair this display"}</h2></div>
    {personal ? <div className={styles.body}>
      <p>{th ? "มีบัญชีส่วนตัวอยู่บนเบราว์เซอร์นี้ กรุณาใช้โปรไฟล์ใหม่สำหรับจอครัวโดยเฉพาะ"
        : "A personal account is signed in here. Use a separate browser profile for this display."}</p>
      <Back lang={lang} />
    </div> : <form className={styles.body} method="post" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      if (blocked || !input.current) return;
      const code = input.current.value;
      input.current.value = "";
      void run({ code });
    }}>
      <p>{th ? "ให้เจ้าของร้านเปิดเมนูจัดการจอครัวบนเครื่องส่วนตัว แล้วใช้แท็บเล็ตสแกน QR ภายใน 10 นาที"
        : "Ask the owner to open Manage kitchen displays on their own device. Scan the QR here within 10 minutes."}</p>
      <p>{th ? "ใช้โปรไฟล์เบราว์เซอร์แยกสำหรับจอนี้ ห้ามบันทึก Passkey ส่วนตัวบนแท็บเล็ต"
        : "Use a dedicated browser profile. Never save personal passkeys on a shared tablet."}</p>
      <noscript>{th ? "เปิด JavaScript เพื่อจับคู่จอครัว" : "Enable JavaScript to pair this display."}</noscript>
      <button type="button" data-action="scan" className={styles.secondary} disabled={blocked} onClick={() => setScanning(true)}>
        <Icon name="qr" />{th ? "สแกน QR" : "Scan QR"}
      </button>
      <label className={styles.field}>{th ? "รหัสจับคู่" : "Pairing code"}
        <input name="code" ref={input} type="password" required autoComplete="off" autoCapitalize="none"
          spellCheck={false} minLength={64} maxLength={64} pattern="[a-f0-9]{64}" disabled={blocked} />
      </label>
      <button type="submit" data-action="pair" className={styles.primary} disabled={blocked}>
        {th ? "จับคู่เพื่อดูคิว" : "Pair to view queue"}<Icon name="arrow" />
      </button>
      {scanning && <Scanner lang={lang} close={close} onResult={scanned}
        instruction={th ? "ให้ QR จับคู่จอครัวอยู่กลางภาพ เมื่ออ่านได้ให้กดจับคู่เพื่อดูคิว"
          : "Center the display QR in the frame. After scanning, choose Pair to view queue."} />}
    </form>}
  </section>;
}

function Queue({ lang, state }: { lang: Language; state: State }) {
  const th = lang === "th";
  const { view, busy, run, leaving, setLeaving } = state;
  const verifyStation = useCallback(() => { void run("status"); }, [run]);
  if (!view) return null;
  const { device, operator } = view;
  return <>
    <div className={styles.columns}>
      <section className={styles.compose}>
        <div className={styles.ribbon}><Icon name="kitchen" /><h2><bdi>{device.label}</bdi></h2></div>
        <div className={styles.body}>
          <p>{th ? "ดูคิวได้ถึง " : "Display access until "}<LocalTime lang={lang} value={device.expiresAt} /></p>
          <div className={styles.identity} aria-live="polite">
            {operator ? <>
              <div><bdi>{operator.name}</bdi><span>{roles[operator.role][lang]}</span></div>
              <p>{th ? "ล็อกเวลา " : "Locks at "}<LocalTime lang={lang} value={operator.idleUntil} detailed /></p>
            </> : <span>{th ? "ล็อกแล้ว · ดูคิวเท่านั้น" : "Locked · View only"}</span>}
          </div>
          <p>{th ? "ยืนยันด้วย Passkey บนมือถือส่วนตัวหรือกุญแจ USB ระบบจะล็อกเมื่อไม่ใช้งาน 2 นาที"
            : "Use a personal phone or security key. Controls lock after 2 minutes of inactivity."}</p>
          {operator && <>
            <button className={styles.primary} data-action="activity" disabled={busy} onClick={() => void run({ name: "activity", view })}>
              <Icon name="check" />{th ? "ยังใช้งานอยู่" : "Keep active"}
            </button>
            <button className={styles.secondary} data-action="lock" disabled={busy} onClick={() => void run({ name: "lock", view })}>
              <Icon name="exit" />{th ? "ล็อกทันที" : "Lock now"}
            </button>
          </>}
          <button className={operator ? styles.secondary : styles.primary} data-action={operator ? "switch" : "unlock"}
            disabled={busy} onClick={() => void run({ name: "unlock", view })}>
            <Icon name="key" />{operator ? (th ? "สลับพนักงาน" : "Switch staff") : (th ? "ปลดล็อกด้วย Passkey" : "Unlock with passkey")}
          </button>
        </div>
      </section>
      <div>
        <QueuePanel key={view.context + "/" + (view.operatorId ?? "")} lang={lang} context={view.context}
          operatorId={view.operatorId} verifyStation={verifyStation} disabled={busy}
          stationReady={state.message !== "unavailable"} />
        <p className={display.hint}>{th ? "การรีเฟรชคิวไม่ต่อเวลาพนักงาน" : "Refreshing the queue does not extend staff access."}</p>
      </div>
    </div>
    <button className={display.leave} data-action="leave" disabled={busy} onClick={() => setLeaving(view.context)}>
      <Icon name="exit" />{th ? "เลิกจับคู่จอนี้" : "Unpair this display"}
    </button>
    {leaving === view.context && <Dialog lang={lang} title={th ? "เลิกจับคู่จอครัว" : "Unpair display"} close={() => setLeaving(undefined)} busy={busy}>
      <p><bdi>{device.label}</bdi> · {th ? "จอนี้จะดูคิวไม่ได้จนกว่าเจ้าของร้านจะออกรหัสใหม่"
        : "The queue will be unavailable until the owner issues a new code."}</p>
      <button className={styles.primary} data-action="confirm" disabled={busy} onClick={() => void run({ name: "leave", view })}>
        {th ? "ยืนยันเลิกจับคู่" : "Confirm unpairing"}
      </button>
    </Dialog>}
  </>;
}

export function Kitchen({ initialLanguage, resume, personal }: { initialLanguage: Language; resume: boolean; personal: boolean }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const state = useStation(resume);
  const { checking, view, message, busy, run } = state;
  const stage = checking ? "checking" : !view ? "pair" : view.operator ? "active" : "locked";

  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={styles.workspace + " " + display.station} data-stage={stage}>
      <div className={styles.top}>
        <h1>{th ? "จอครัว" : "Kitchen display"}</h1>
        {view && <button data-action="refresh" disabled={busy} onClick={() => void run("status")}>
          <Icon name="refresh" />{th ? "ตรวจสิทธิ์จอ" : "Check display access"}
        </button>}
      </div>
      {message && <p className={styles.feedback} role="alert">{messages[message][lang]}</p>}
      {checking ? <div role="status">
        {busy && <p>{th ? "กำลังตรวจสิทธิ์จอครัว…" : "Checking display access…"}</p>}
        {message && <button className={styles.retry} data-action="refresh" disabled={busy} onClick={() => void run("status")}>
          <Icon name="refresh" />{th ? "ลองอีกครั้ง" : "Try again"}
        </button>}
      </div> : view ? <Queue state={state} lang={lang} /> : <Pair state={state} lang={lang} personal={personal} />}
    </main>
  </>;
}
