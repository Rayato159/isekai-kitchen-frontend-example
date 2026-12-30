"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { SiteHeader } from "../../shared/site-header";
import { Back, Feedback, Identity, Username } from "./common";
import { statuses } from "./messages";
import { Scanner } from "./scanner";
import { useEnrollment } from "./use-enrollment";
import styles from "./invitations.module.css";

export function Join({ initialLanguage, resume }: { initialLanguage: Language; resume: boolean }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, busy, run, message, setMessage, reset } = useEnrollment(resume);
  const [scanning, setScanning] = useState(false);
  const code = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { stage } = view;
  const title = stage === "enter" ? (th ? "รับคำเชิญพนักงาน" : "Join the team")
    : stage === "checking" ? (th ? "ตรวจคำเชิญ" : "Check invitation") : statuses[stage][lang];
  const close = useCallback(() => setScanning(false), []);
  const onScan = useCallback((token?: string) => {
    close();
    if (code.current && token) code.current.value = token;
    setMessage(token ? "scanned" : "camera");
  }, [close, setMessage]);

  useEffect(() => { heading.current?.focus(); }, [stage]);

  const steps = th ? ["รับคำเชิญ", "สร้าง Passkey", "รออนุมัติ"] : ["Accept invitation", "Create passkey", "Get approval"];
  const active = stage === "Enrolling" ? 1 : stage === "PendingApproval" ? 2 : stage === "Active" ? 3 : 0;
  return (
    <>
      <SiteHeader lang={lang} setLang={setLang} />
      <main className={styles.join} data-stage={stage}>
        <Back lang={lang} />
        <div className={styles.welcome}>
          <ol>
            {steps.map((step, i) => <li key={i} aria-current={active === i ? "step" : undefined}>
              <span>{i < active ? <Icon name="check" /> : i + 1}</span>{step}
            </li>)}
          </ol>
          <section className={styles.body} aria-busy={busy}>
            <h1 tabIndex={-1} ref={heading}>{title}</h1>
            <Feedback code={message} lang={lang} />
            {stage === "enter" && (
              <form method="post" autoComplete="off" noValidate onSubmit={event => {
                event.preventDefault();
                void run("exchange", event.currentTarget);
              }}>
                <p>{th ? "ใช้ชื่อผู้ใช้และรหัสที่ได้รับจากร้าน ทำให้ครบทั้ง 3 ขั้นใน 10 นาทีนับจากออกคำเชิญ"
                  : "Use the username and code from your restaurant. Finish all three steps within 10 minutes of issue."}</p>
                <Username lang={lang} disabled={busy} />
                <label className={styles.field}>
                  {th ? "รหัสเชิญ" : "Invitation code"}
                  <input ref={code} name="token" type="password" required autoComplete="off"
                    autoCapitalize="none" spellCheck={false} disabled={busy} />
                </label>
                <button type="button" className={styles.secondary} disabled={busy} data-action="scan"
                  onClick={() => setScanning(true)}>
                  <Icon name="qr" />{th ? "สแกน QR" : "Scan QR"}
                </button>
                <button type="submit" className={styles.primary} disabled={busy} data-action="exchange">
                  {th ? "รับคำเชิญ" : "Accept invitation"} <Icon name="arrow" />
                </button>
              </form>
            )}
            {"row" in view && (stage === "Enrolling" || stage === "PendingApproval") &&
              <Identity lang={lang} row={view.row} />}
            {stage === "Enrolling" && (
              <>
                <p>{th ? "ตรวจชื่อและบทบาทให้ตรง แล้วสร้าง Passkey ส่วนตัวบนอุปกรณ์ของคุณ"
                  : "Check your username and role, then save a passkey on your own device."}</p>
                <button className={styles.primary} disabled={busy} data-action="register" onClick={() => void run("register")}>
                  <Icon name="key" />{th ? "สร้าง Passkey" : "Create passkey"}
                </button>
              </>
            )}
            {stage === "PendingApproval" && <p>
              {th ? "ให้เจ้าของร้านตรวจตัวจริงและเทียบเลขอ้างอิงกับหน้าจอนี้ จากนั้นกดรีเฟรชเพื่อตรวจผล"
                : "Meet the owner in person and compare the reference above. Refresh to check their decision."}
            </p>}
            {(stage === "checking" || stage === "PendingApproval" || (stage === "Enrolling" && message)) && (
              <button className={styles.secondary} disabled={busy} data-action="refresh" onClick={() => void run("status")}>
                <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
              </button>
            )}
            {stage === "Active" && <p>
              {th ? "บัญชีพร้อมใช้งานแล้ว กลับหน้าพนักงานเพื่อเข้าสู่ระบบด้วย Passkey ของคุณ"
                : "Your account is ready. Return to staff sign-in and use your passkey."}
            </p>}
            {["Expired", "Revoked", "Rejected"].includes(stage) && (
              <>
                <p>{th ? "ติดต่อเจ้าของร้านเพื่อขอคำเชิญใหม่" : "Ask the owner for a new invitation."}</p>
                <button className={styles.primary} onClick={reset}>{th ? "รับคำเชิญใหม่" : "Use a new invitation"}</button>
              </>
            )}
          </section>
        </div>
        {scanning && <Scanner lang={lang} close={close} onResult={onScan} />}
      </main>
    </>
  );
}
