"use client";

import { useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { SiteHeader } from "../../shared/site-header";
import { Back, Dialog, Feedback, Identity, Username } from "./common";
import { username, type Item, type Permission, type Role } from "./contract";
import { roles, statuses } from "./messages";
import { Ticket } from "./ticket";
import { useWorkspace } from "./use-workspace";
import styles from "./invitations.module.css";

type Props = { lang: Language; busy: boolean; run: ReturnType<typeof useWorkspace>["run"] };
type Decision = { id: string; status: Item["status"]; approve: boolean };

function allowed(permissions: Permission[], role: Role, task: "invite" | "approve") {
  return permissions.includes(`${role === "Chef" ? "chef" : "admin"}.${task}`);
}

function Compose({ lang, busy, run, permissions }: Props & { permissions: Permission[] }) {
  const th = lang === "th";
  const options = (["Chef", "Admin"] as const).filter(role => allowed(permissions, role, "invite"));
  const [role, setRole] = useState<Role>(options[0] ?? "Chef");
  const [invalid, setInvalid] = useState(false);
  const nominate = role === "Chef" && permissions.includes("chef.nominate");
  if (!options.length) return null;
  return (
    <form className={styles.compose} method="post" autoComplete="off" noValidate onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const field = form.elements.namedItem("username") as HTMLInputElement;
      const name = username.safeParse(field.value);
      setInvalid(!name.success);
      if (!name.success) { field.focus(); return; }
      const button = (event.nativeEvent as SubmitEvent).submitter;
      const proposal = nominate && button?.getAttribute("data-action") === "nominate";
      const action = proposal
        ? run({ action: "nominate", username: name.data })
        : run({ action: "issue", username: name.data, role });
      void action.then(success => { if (success) field.value = ""; });
    }}>
      <div className={styles.ribbon}>
        <Icon name="team" />
        <h2>{th ? "เชิญพนักงานใหม่" : "Invite a teammate"}</h2>
      </div>
      <div className={styles.body}>
        <p>{th ? "นัดผู้รับให้พร้อมก่อนออกคำเชิญ ต้องลงทะเบียนและอนุมัติภายใน 10 นาที"
          : "Invite someone when they’re ready. Registration and approval must finish within 10 minutes."}</p>
        <Username lang={lang} disabled={busy} />
        {invalid && <Feedback code="username" lang={lang} />}
        <label className={styles.field}>
          {th ? "บทบาท" : "Role"}
          <select name="role" value={role} disabled={busy} onChange={e => setRole(e.target.value as Role)}>
            {options.map(key => <option key={key} value={key}>{roles[key][lang]}</option>)}
          </select>
        </label>
        <button className={styles.primary} data-action="issue" disabled={busy}>
          <Icon name="qr" />{th ? "ออกคำเชิญ" : "Issue invitation"}
        </button>
        {nominate && <button data-action="nominate" disabled={busy} className={styles.secondary}>
          {th ? "เก็บชื่อทีมครัวไว้เชิญภายหลัง" : "Save chef for later"}
        </button>}
      </div>
    </form>
  );
}

function Confirmation({ lang, busy, row, approve, run, close }: Props & {
  row: Item; approve: boolean; close: () => void;
}) {
  const th = lang === "th";
  const [confirmed, setConfirmed] = useState(false);
  const decline = row.status === "PendingApproval";
  const title = approve ? (th ? "ตรวจสอบก่อนอนุมัติ" : "Verify before approval")
    : decline ? (th ? "ปฏิเสธคำเชิญ" : "Decline invitation")
      : row.status === "Nominated" ? (th ? "ยกเลิกการเสนอชื่อ" : "Dismiss nomination")
        : (th ? "ยกเลิกคำเชิญ" : "Revoke invitation");
  return (
    <Dialog lang={lang} title={title} close={close} busy={busy}>
      <Identity row={row} lang={lang} />
      {approve ? (
        <label className={styles.confirm}>
          <input name="confirmed" type="checkbox" checked={confirmed} disabled={busy}
            onChange={event => setConfirmed(event.target.checked)} />
          {th ? "ตรวจตัวจริงแล้ว ชื่อผู้ใช้ บทบาท และเลขอ้างอิงตรงกับหน้าจอของผู้รับ"
            : "I met this person and verified the username, role and reference on their screen."}
        </label>
      ) : (
        <p>{th ? "รายการนี้จะปิดทันที หากต้องการเพิ่มพนักงานอีกครั้งต้องออกคำเชิญใหม่"
          : "This request will close immediately. You’ll need a new invitation to add this person."}</p>
      )}
      <button data-action={approve ? "confirm-approve" : "confirm-revoke"}
        className={styles.primary} disabled={busy || (approve && !confirmed)} onClick={() => {
          const action = approve ? run({ action: "approve", id: row.id, confirmed }) : run({ action: "revoke", id: row.id });
          void action.then(close);
        }}>
        {approve ? <><Icon name="key" />{th ? "ยืนยันด้วย Passkey" : "Confirm with your passkey"}</>
          : (th ? "ยืนยัน" : "Confirm")}
      </button>
    </Dialog>
  );
}

function Inbox({ lang, busy, run, items, permissions }: Props & { items: Item[]; permissions: Permission[] }) {
  const th = lang === "th";
  const [decision, setDecision] = useState<Decision>();
  const selected = items.find(row => row.id === decision?.id && row.status === decision.status);
  return (
    <section className={styles.inbox} aria-labelledby="open-requests">
      <div className={styles.toolbar}>
        <h2 id="open-requests">{th ? "รายการที่รอดำเนินการ" : "Open requests"}</h2>
        <button data-action="refresh" onClick={() => void run()} disabled={busy}>
          <Icon name="refresh" />{th ? "รีเฟรช" : "Refresh"}
        </button>
      </div>
      {items.length === 0 && <div className={styles.empty}>
        <Icon name="check" />
        <p>{th ? "ไม่มีรายการค้าง" : "No open requests"}</p>
      </div>}
      {items.map(row => {
        const { id, status } = row;
        const pending = status === "PendingApproval";
        const canAct = allowed(permissions, row.role, pending ? "approve" : "invite");
        return (
          <article key={id} data-status={status} aria-label={row.username}>
            <span className={styles.status}>{statuses[status][lang]}</span>
            <Identity lang={lang} row={row} />
            {canAct && <div className={styles.actions}>
              {pending && <button data-action="approve" disabled={busy} onClick={() => setDecision({ id, status, approve: true })}>
                {th ? "อนุมัติ" : "Approve"}
              </button>}
              {status === "Nominated" && <button data-action="issue-nomination" disabled={busy}
                onClick={() => void run({ action: "issue", username: row.username, role: row.role })}>
                {th ? "ออกคำเชิญให้คนนี้" : "Invite nominee"}
              </button>}
              <button data-action="revoke" disabled={busy} onClick={() => setDecision({ id, status, approve: false })}>
                {pending ? (th ? "ปฏิเสธ" : "Decline") : status === "Nominated" ? (th ? "ยกเลิก" : "Dismiss")
                  : (th ? "ยกเลิกคำเชิญ" : "Revoke invitation")}
              </button>
            </div>}
          </article>
        );
      })}
      {decision && selected && <Confirmation lang={lang} run={run} row={selected}
        approve={decision.approve} busy={busy} close={() => setDecision(undefined)} />}
    </section>
  );
}

export function Workspace({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const th = lang === "th";
  const { view, message, ticket, hide, busy, run } = useWorkspace();
  const inbox = view?.permissions.some(key => key !== "chef.nominate");
  return (
    <>
      <SiteHeader lang={lang} setLang={setLang} />
      <main className={styles.workspace} data-stage="workspace">
        <Back lang={lang} />
        <div className={styles.top}>
          <h1>{th ? "คำเชิญพนักงาน" : "Staff invitations"}</h1>
          {view && <p><Icon name="accounts" /><bdi>{view.account.name}</bdi></p>}
        </div>
        <Feedback code={message} lang={lang} />
        {!view ? (
          message ? <button className={styles.retry} onClick={() => void run()}>{th ? "ลองอีกครั้ง" : "Try again"}</button>
            : <p role="status">{th ? "กำลังตรวจสิทธิ์…" : "Checking access…"}</p>
        ) : (
          <div className={inbox ? styles.columns : styles.single} aria-busy={busy}
            key={[view.context, ...view.permissions].join("/")}>
            <Compose lang={lang} run={run} busy={busy} permissions={view.permissions} />
            {inbox && <Inbox lang={lang} run={run} busy={busy} items={view.items} permissions={view.permissions} />}
          </div>
        )}
        {ticket && <Ticket lang={lang} row={ticket.row} token={ticket.token} close={hide} />}
      </main>
    </>
  );
}
