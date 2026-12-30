import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import type { Notice } from "./client";
import type { Item } from "./contract";
import { messages, roles } from "./messages";
import styles from "./invitations.module.css";

export function Feedback({ code, lang }: { code?: Notice; lang: Language }) {
  if (!code) return null;
  const success = ["copied", "scanned", "nominated", "approved", "revoked", "rejected"].includes(code);
  return <p className={styles.feedback} role={success ? "status" : "alert"}>{messages[code][lang]}</p>;
}

export function Back({ lang }: { lang: Language }) {
  return <Link className={styles.back} href="/staff/login" prefetch={false}>
    <Icon name="arrow" />{lang === "th" ? "กลับหน้าพนักงาน" : "Back to staff sign-in"}
  </Link>;
}

export function Username({ lang, disabled }: { lang: Language; disabled: boolean }) {
  return <label className={styles.field}>
    {lang === "th" ? "ชื่อผู้ใช้" : "Username"}
    <input name="username" autoComplete="off" autoCapitalize="none" spellCheck={false}
      required minLength={3} maxLength={64} disabled={disabled} />
  </label>;
}

export function Identity({ row, lang }: { row: Item; lang: Language }) {
  const th = lang === "th";
  return <div className={styles.identity}>
    <div><bdi>{row.username}</bdi><span>{roles[row.role][lang]}</span></div>
    <p>{th ? "เลขอ้างอิง " : "Reference "}<strong>{row.id.slice(0, 8)}</strong></p>
    {row.expiresAt && <p>{th ? "หมดอายุ " : "Expires "}<LocalTime lang={lang} value={row.expiresAt} /></p>}
  </div>;
}

export function Dialog({ lang, title, children, close, busy = false, history }: {
  lang: Language; title: string; children: ReactNode; close: () => void; busy?: boolean; history?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog className={styles.dialog} ref={ref} aria-labelledby="dialog-title" data-history={history}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={event => { if (!event.currentTarget.open) close(); }}>
      <button className="close" type="button" disabled={busy}
        aria-label={lang === "th" ? "ปิด" : "Close"} onClick={() => ref.current?.close()}>
        <Icon name="close" />
      </button>
      <h2 id="dialog-title">{title}</h2>
      {children}
    </dialog>
  );
}
