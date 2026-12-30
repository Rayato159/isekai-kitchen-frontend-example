"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { SiteHeader } from "../../shared/site-header";
import { StaffMenu } from "../staff-access/staff-menu";
import type { Profile } from "./contract";
import { messages } from "./messages";
import { useStaffSession } from "./use-staff-session";
import styles from "./staff.module.css";

function Account({ account, lang }: { account: Profile; lang: Language }) {
  const th = lang === "th";
  const role = th ? { Owner: "เจ้าของร้าน", Admin: "แอดมิน", Chef: "ทีมครัว" }[account.role] : account.role;
  return (
    <>
      <p className={styles.identity}>
        <bdi>{account.name}</bdi>
        <span>{role}</span>
      </p>
      <p className={styles.description}>
        {th ? "ใช้งานได้ถึง " : "Signed in until "}
        <LocalTime value={account.expiresAt} lang={lang} />
      </p>
    </>
  );
}

export function StaffLogin({ initialLanguage, resume }: { initialLanguage: Language; resume: boolean }) {
  const [lang, setLang] = useState(initialLanguage);
  const { view, busy, run } = useStaffSession(resume);
  const th = lang === "th";
  const signedIn = view.stage === "signed-in";
  const refresh = useCallback(() => void run("session"), [run]);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(view.stage);
  const message = "message" in view && !busy ? view.message : undefined;
  const title = {
    "signed-out": th ? "เข้าสู่ระบบพนักงาน" : "Staff sign-in",
    "signed-in": th ? "เข้าสู่ระบบแล้ว" : "Signed in",
    unavailable: th ? "ตรวจสอบบัญชีไม่ได้" : "Can’t check your account",
    checking: th ? "กำลังตรวจสอบบัญชี…" : "Checking your account…",
  };

  useEffect(() => {
    if (previous.current !== view.stage) heading.current?.focus();
    previous.current = view.stage;
  }, [view.stage]);

  return (
    <>
      <SiteHeader lang={lang} setLang={setLang} />
      <main className={signedIn ? styles.dashboard : styles.card} data-stage={view.stage}>
        <div className={signedIn ? styles.summary : styles.intro}>
          <div className={styles.art} aria-hidden="true">
            <span><Icon name="sparkle" />{th ? "ครัวต่างโลก" : "Isekai Kitchen"}<Icon name="sparkle" /></span>
            <Image src="/menu/chef.webp" alt="" width={1610} height={977} unoptimized />
          </div>
          <section className={styles.panel} aria-busy={busy !== null || view.stage === "checking"}>
            <div className={styles.stamp}><Icon name={signedIn ? "check" : "key"} /></div>
            <h1 ref={heading} tabIndex={-1}>{title[view.stage]}</h1>
            {view.stage === "signed-out" && (
              <p className={styles.description}>
                {th ? "เลือก Passkey ของคุณ แล้วยืนยันบนอุปกรณ์ที่ลงทะเบียนไว้กับร้าน"
                  : "Choose your passkey and confirm on the device you registered with the restaurant."}
              </p>
            )}
            {view.stage === "signed-in" && <Account account={view.account} lang={lang} />}
            {message && (
              <p className={styles.notice} role={message === "signed_out" ? "status" : "alert"}>
                {messages[lang][message]}
              </p>
            )}
            {view.stage === "signed-out" && (
              <>
                <button className={styles.primary} data-action="login" disabled={!!busy} onClick={() => void run("login")}>
                  {busy ? (th ? "รอยืนยันบนอุปกรณ์…" : "Waiting for your device…")
                    : (th ? "เข้าสู่ระบบด้วย Passkey" : "Sign in with a passkey")}
                  <Icon name="arrow" />
                </button>
                <Link className={styles.link} href="/staff/join" prefetch={false}>
                  {th ? "รับคำเชิญพนักงาน" : "Join with an invitation"}
                </Link>
                <Link className={styles.link} href="/staff/recover" prefetch={false}>
                  {th ? "ใช้ Passkey เดิมไม่ได้? กู้บัญชี" : "Lost access to your passkey? Recover account"}
                </Link>
                <Link className={styles.link} href="/">{th ? "ดูเมนูอาหาร" : "View menu"}</Link>
              </>
            )}
            {view.stage === "unavailable" && view.message !== "logout_failed" && (
              <button className={styles.primary} disabled={!!busy} onClick={() => void run("session")}>
                {th ? "ตรวจสอบอีกครั้ง" : "Try again"}
              </button>
            )}
            {(signedIn || view.stage === "unavailable") && (
              <button className={styles.logout} data-action="logout" disabled={!!busy} onClick={() => void run("logout")}>
                <Icon name="exit" />
                {busy ? (th ? "กำลังออกจากระบบ…" : "Signing out…") : (th ? "ออกจากระบบ" : "Sign out")}
              </button>
            )}
          </section>
        </div>
        {view.stage === "signed-in" && !busy && (
          <StaffMenu access={view.access} lang={lang} refresh={refresh} />
        )}
      </main>
    </>
  );
}
