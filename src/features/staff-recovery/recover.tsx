"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { Back, Username } from "../staff-invitations/common";
import styles from "../staff-invitations/invitations.module.css";
import { recover, RecoveryError } from "./client";

function feedback(code: RecoveryError["code"], registering: boolean, th: boolean) {
  if (code === "unsupported") return th ? "ใช้เบราว์เซอร์ที่รองรับ Passkey บนอุปกรณ์ส่วนตัว"
    : "Use a browser that supports passkeys on your personal device.";
  if (code === "unavailable") return th
    ? "ตรวจผลไม่ได้ หากบันทึก Passkey แล้ว ให้ลองเข้าสู่ระบบก่อนขอรหัสใหม่"
    : "Could not check the outcome. If you saved a passkey, try signing in before requesting a new code.";
  if (code === "changed") return th ? "บัญชีหรือคำขอเปลี่ยนไป ใช้แท็บล่าสุดในโปรไฟล์ส่วนตัวที่ยังไม่ได้เข้าสู่ระบบ"
    : "The session or request changed. Use the latest tab in a signed-out personal profile.";
  if (code === "expired") return th ? "หมดเวลาแล้ว กรุณาขอรหัสกู้บัญชีใหม่"
    : "Recovery expired. Request a new code.";
  if (registering) return th ? "ยังไม่ได้ยืนยัน Passkey ใหม่ ขอรหัสใหม่แล้วลองอีกครั้งบนอุปกรณ์ส่วนตัว"
    : "The new passkey was not confirmed. Request a new code and try again on your personal device.";
  return th ? "ตรวจชื่อผู้ใช้ รหัสกู้บัญชี และรหัสผ่านสำหรับเจ้าของร้าน หากใช้รหัสไปแล้วให้ขอใหม่"
    : "Check your username, recovery code and owner password if applicable. Request another code if already used.";
}

export function Recover({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deadline, setDeadline] = useState<string>();
  const [failure, setFailure] = useState<{ code: RecoveryError["code"]; registering: boolean }>();
  const task = useRef<AbortController | undefined>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const hide = () => {
      task.current?.abort();
      task.current = undefined;
      form.current?.reset();
      setBusy(false);
      setDeadline(undefined);
      setFailure(undefined);
    };
    window.addEventListener("pagehide", hide);
    return () => { task.current?.abort(); window.removeEventListener("pagehide", hide); };
  }, []);

  useEffect(() => { if (completed || failure) heading.current?.focus(); }, [completed, failure]);

  async function submit(element: HTMLFormElement) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setFailure(undefined);
    let registering = false;
    try {
      await recover(element, controller.signal, value => { registering = true; setDeadline(value); });
      if (!controller.signal.aborted) setCompleted(true);
    } catch (error) {
      if (!controller.signal.aborted) setFailure({
        code: error instanceof RecoveryError ? error.code : "unavailable", registering,
      });
    } finally {
      if (!controller.signal.aborted) {
        task.current = undefined;
        setDeadline(undefined);
        setBusy(false);
      }
    }
  }

  const steps = th ? ["ตรวจบัญชี", "สร้าง Passkey", "เข้าสู่ระบบ"] : ["Verify account", "New passkey", "Sign in"];
  const active = completed ? 2 : deadline ? 1 : 0;
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={styles.join} data-stage={completed ? "completed" : "recover"}>
      <Back lang={lang} />
      <div className={styles.welcome}>
        <ol>{steps.map((text, i) => <li key={i} aria-current={active === i ? "step" : undefined}>
          <span>{i < active ? <Icon name="check" /> : i + 1}</span>{text}
        </li>)}</ol>
        <section className={styles.body} aria-busy={busy}>
          <h1 tabIndex={-1} ref={heading}>
            {completed ? (th ? "เปลี่ยน Passkey แล้ว" : "Passkey replaced") : (th ? "กู้บัญชีพนักงาน" : "Recover account")}
          </h1>
          {completed ? <>
            <p role="status">{th ? "Passkey เดิมใช้ไม่ได้แล้ว ระบบออกจากบัญชีนี้ทุกเครื่องแล้ว ให้เข้าสู่ระบบด้วยกุญแจใหม่"
              : "Your old passkeys no longer work. You’ve been signed out everywhere. Sign in with your new passkey."}</p>
            <Link href="/staff/login" prefetch={false} className={styles.back}>
              <Icon name="key" />{th ? "เข้าสู่ระบบด้วย Passkey" : "Sign in with a passkey"}
            </Link>
          </> : <form ref={form} method="post" autoComplete="off" onSubmit={event => {
            event.preventDefault();
            void submit(event.currentTarget);
          }}>
            <p>{th ? "รับรหัสใช้ครั้งเดียวจากเจ้าของร้าน หากเป็นเจ้าของร้านให้ติดต่อผู้ติดตั้ง ใช้รหัสภายใน 10 นาทีบนอุปกรณ์ส่วนตัว"
              : "Ask the owner for a single-use code. Owners should contact the installer. Use the code on your own device within 10 minutes."}</p>
            {failure && <p role="alert" className={styles.feedback}>{feedback(failure.code, failure.registering, th)}</p>}
            <Username lang={lang} disabled={busy} />
            <label className={styles.field}>
              {th ? "รหัสกู้บัญชี" : "Recovery code"}
              <input name="code" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
                required disabled={busy} minLength={64} maxLength={64} pattern="[a-f0-9]{64}" />
            </label>
            <label className={styles.field}>
              {th ? "รหัสผ่านกู้บัญชี (เฉพาะเจ้าของร้าน)" : "Recovery password (owner only)"}
              <input name="password" type="password" autoComplete="off" disabled={busy} />
            </label>
            <p>{th ? "แอดมินและทีมครัวเว้นช่องรหัสผ่านไว้ การยืนยันครั้งนี้จะยกเลิก Passkey เดิมและออกจากระบบทุกเครื่อง"
              : "Admins and chefs leave the password empty. Confirmation replaces your old passkeys and signs you out everywhere."}</p>
            {deadline && <p role="status">{th ? "ยืนยันบนอุปกรณ์ก่อน " : "Confirm on your device by "}
              <LocalTime lang={lang} value={deadline} detailed /></p>}
            <button type="submit" className={styles.primary} disabled={busy} data-action="recover">
              <Icon name="key" />{busy ? (th ? "กำลังยืนยัน…" : "Verifying…") : (th ? "สร้าง Passkey ใหม่" : "Create new passkey")}
            </button>
          </form>}
        </section>
      </div>
    </main>
  </>;
}
