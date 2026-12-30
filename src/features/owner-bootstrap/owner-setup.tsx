"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { exchange, registerPasskey } from "./enrollment";
import { messages } from "./messages";
import { useEnrollment } from "./use-enrollment";
import styles from "./owner.module.css";

const steps = [
  { stage: "invitation", th: "ตั้งค่าบัญชี", en: "Account" },
  { stage: "primary", th: "Passkey", en: "Passkey" },
] as const;

function AccountFields({ th }: { th: boolean }) {
  return (
    <>
      <label htmlFor="token">{th ? "รหัสตั้งค่าแบบใช้ครั้งเดียว" : "One-time setup code"}</label>
      <input id="token" type="password" required minLength={64} maxLength={64} pattern="[0-9a-f]{64}"
        spellCheck={false} autoComplete="off" placeholder={th ? "วางรหัส 64 ตัวอักษร" : "Paste the 64-character code"} />
      <label htmlFor="username">{th ? "ชื่อผู้ใช้" : "Username"}</label>
      <input id="username" required autoComplete="username" autoCapitalize="none" spellCheck={false}
        aria-describedby="username-hint" placeholder={th ? "ใช้เป็นชื่อที่แสดงในร้าน" : "Also your display name"} />
      <small id="username-hint">
        {th ? "ใช้ A–Z, a–z, 0–9 หรือ . _ - รวม 3–64 ตัว" : "Use 3–64 characters from A–Z, a–z, 0–9 or . _ -"}
      </small>
      <label htmlFor="password">{th ? "รหัสผ่านสำหรับกู้บัญชี" : "Recovery password"}</label>
      <input id="password" type="password" required autoComplete="new-password" aria-describedby="password-hint" />
      <small id="password-hint">
        {th ? "ตั้งไว้ 15–128 ตัวอักษร ใช้ร่วมกับหลักฐานอื่นเมื่อกู้บัญชี การเข้าสู่ระบบใช้ Passkey เท่านั้น"
          : "Use 15–128 characters. Recovery also requires proof of identity. Sign-in uses a passkey only."}
      </small>
      <label htmlFor="confirmPassword">{th ? "ยืนยันรหัสผ่าน" : "Confirm password"}</label>
      <input id="confirmPassword" type="password" required autoComplete="new-password" />
    </>
  );
}

export function OwnerSetup({ initialLanguage, resume }: { initialLanguage: Language; resume: boolean }) {
  const [lang, setLang] = useState(initialLanguage);
  const { stage, state, message, busy, submit } = useEnrollment(resume);
  const th = lang === "th";
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(stage);
  const step = stage === "completed" ? steps.length : steps.findIndex(item => item.stage === stage);
  const title = {
    invitation: th ? "ตั้งค่าบัญชี" : "Set up your account",
    primary: th ? "สร้าง Passkey" : "Create your passkey",
    completed: th ? "เปิดบัญชีสำเร็จ" : "Account activated",
    restoring: th ? "กำลังตรวจสอบสถานะ…" : "Checking your progress…",
  };
  const description = {
    invitation: th
      ? "กรอกข้อมูลและสร้าง Passkey ให้เสร็จภายใน 10 นาที นับจากเวลาที่ผู้ติดตั้งออกรหัส"
      : "Complete both steps within 10 minutes of your setup code being issued.",
    primary: th
      ? "เลือกอุปกรณ์ส่วนตัวหรือกุญแจความปลอดภัย แล้วยืนยันภายใน 2 นาที ระบบจะเปิดบัญชีทันทีเมื่อตรวจสอบ Passkey สำเร็จ"
      : "Use your personal device or security key and confirm within 2 minutes. Your account activates as soon as the passkey is verified.",
    completed: th
      ? "บันทึก Passkey และเปิดบัญชีเจ้าของร้านแล้ว เก็บรหัสผ่านสำหรับกู้บัญชีไว้ในที่ปลอดภัย"
      : "Your passkey is saved and your owner account is active. Keep your recovery password safe.",
    restoring: "",
  };

  useEffect(() => {
    if (previous.current !== stage) heading.current?.focus();
    previous.current = stage;
  }, [stage]);

  return (
    <>
      <SiteHeader lang={lang} setLang={setLang} />
      <main className={styles.sheet} data-stage={stage}>
        <section className={styles.guide}>
          <h1>{th ? "บัญชีเจ้าของร้าน" : "Owner setup"}</h1>
          <ol className={styles.steps} aria-label={th ? "ขั้นตอนตั้งค่าบัญชี" : "Setup steps"}>
            {steps.map((item, index) => (
              <li key={item.stage} aria-current={index === step ? "step" : undefined} data-done={index < step}>
                <b aria-hidden="true">{index < step ? "✓" : index + 1}</b>
                <span>{item[lang]}</span>
              </li>
            ))}
          </ol>
          <Image src="/menu/chef.webp" alt="" className={styles.chef} width={1610} height={977} unoptimized />
        </section>
        <section className={styles.panel}>
          <h2 ref={heading} tabIndex={-1}>{title[stage]}</h2>
          <p>{description[stage]}</p>
          {stage === "completed" && (
            <Link href="/staff/login" className={styles.signIn}>
              {th ? "เข้าสู่ระบบพนักงาน" : "Staff sign-in"} <Icon name="arrow" />
            </Link>
          )}
          {state && stage !== "completed" && (
            <p className={styles.deadline}>
              {th ? "ตั้งค่าให้เสร็จก่อน " : "Finish setup before "}
              <LocalTime lang={lang} value={state.expiresAt} />
            </p>
          )}
          {message && <p className={styles.error} role="alert">{messages[lang][message]}</p>}
          {stage === "invitation" && (
            <form autoComplete="off" method="post" onSubmit={event => {
              event.preventDefault();
              const form = event.currentTarget;
              void submit(() => exchange(form));
            }}>
              <AccountFields th={th} />
              <button disabled={busy} type="submit">
                {busy ? (th ? "กำลังตรวจสอบ…" : "Checking…") : (th ? "ถัดไป" : "Continue")}
                <Icon name="arrow" />
              </button>
            </form>
          )}
          {stage === "primary" && (
            <button disabled={busy} data-register={stage} onClick={() => void submit(registerPasskey)}>
              {busy ? (th ? "รออุปกรณ์…" : "Waiting for device…") : title[stage]}
              <Icon name="arrow" />
            </button>
          )}
        </section>
      </main>
    </>
  );
}
