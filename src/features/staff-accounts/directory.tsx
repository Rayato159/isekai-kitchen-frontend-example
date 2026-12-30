"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { SiteHeader } from "../../shared/site-header";
import { IssueDialog } from "../staff-recovery/issue-dialog";
import { AccountList, ReviewDialog } from "./account-list";
import { AuditList } from "./audit-list";
import type { Page } from "./client";
import { messages } from "./labels";
import { useDirectory } from "./use-directory";
import styles from "./directory.module.css";

export function StaffDirectory({ initialLanguage, page }: { initialLanguage: Language; page: Page }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, busy, message, run, review, setReview, issued } = useDirectory(page);
  const title = page === "accounts" ? (th ? "จัดการบัญชี" : "Staff accounts") : (th ? "ประวัติสิทธิ์" : "Access history");
  return (
    <>
      <SiteHeader lang={lang} setLang={setLang} />
      <main className={styles.page} data-stage={page}>
        <div className={styles.bar}>
          <Link href="/staff/login" prefetch={false}><Icon name="arrow" />{th ? "กลับหน้าพนักงาน" : "Back to staff"}</Link>
          {view && <bdi>{view.actor.name}</bdi>}
        </div>
        <div className={styles.banner}>
          <div>
            <h1><Icon name={page} />{title}</h1>
            <p>{page === "accounts"
              ? (th ? "ตรวจบัญชีก่อนยืนยันแต่ละรายการด้วย Passkey" : "Review each change, then confirm with your passkey.")
              : (th ? "คำเชิญและการเปลี่ยนสิทธิ์ล่าสุดของร้าน" : "Recent invitations and changes to staff access.")}</p>
          </div>
          <button data-action="refresh" disabled={busy} onClick={() => void run()}>
            <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
          </button>
        </div>
        {message && <p className={styles.message} role={message === "saved" ? "status" : "alert"}>
          {messages[message][lang]}
        </p>}
        {!view && !message && <p role="status">{th ? "กำลังตรวจสิทธิ์…" : "Checking access…"}</p>}
        {view?.page === "accounts" &&
          <AccountList key={view.context} items={view.items} lang={lang} busy={busy} owner={view.actor.role === "Owner"}
            review={choice => setReview({ ...choice, actor: view.actor, context: view.context })} />}
        {view?.page === "audit" &&
          <AuditList items={view.items} nextBefore={view.nextBefore} lang={lang} busy={busy} more={() => void run("more")} />}
        {review?.action === "recover"
          ? <IssueDialog review={review} issued={issued} lang={lang} busy={busy} close={() => setReview()}
            submit={(reason, identityChecked) => void run({ ...review, reason, identityChecked })} />
          : review && <ReviewDialog review={review} lang={lang} busy={busy} close={() => setReview(undefined)}
          submit={confirmed => void run({ ...review, confirmed })} />}
      </main>
    </>
  );
}
