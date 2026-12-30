import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import type { Review, Selection } from "./client";
import type { Account, Action, Snapshot } from "./contract";
import { actions, effects, roles, statuses } from "./labels";
import styles from "./directory.module.css";

function permanentLast(a: Action, b: Action) {
  return Number(a === "deactivate") - Number(b === "deactivate");
}

export function AccountState({ value, lang }: { value: Snapshot; lang: Language }) {
  const kitchen = value.kitchenAccess
    ? (lang === "th" ? "มีสิทธิ์ครัว" : "Kitchen access")
    : (lang === "th" ? "ไม่มีสิทธิ์ครัว" : "No kitchen access");
  return (
    <div className={styles.state}>
      <span>{roles[value.role][lang]}</span>
      <span data-state={value.status}>{statuses[value.status][lang]}</span>
      {value.status === "Active" && <span><Icon name="kitchen" />{kitchen}</span>}
    </div>
  );
}

export function AccountList({ items, lang, busy, review, owner }: {
  items: Account[]; lang: Language; busy: boolean; review: (value: Pick<Selection, "row" | "action">) => void;
  owner: boolean;
}) {
  const th = lang === "th";
  const [search, setSearch] = useState("");
  const filter = search.trim().toLowerCase();
  const results = items.filter(row => row.name.toLowerCase().includes(filter));
  const label = th ? "ค้นหาชื่อพนักงาน" : "Search staff by name";
  return (
    <>
      {items.length > 0 && (
        <div className={styles.filter}>
          <div className="search">
            <Icon name="search" />
            <input type="search" autoComplete="off" placeholder={label} aria-label={label} value={search}
              onChange={event => setSearch(event.target.value)} />
          </div>
          <span>{th ? `${results.length} บัญชี` : `${results.length} ${results.length === 1 ? "account" : "accounts"}`}</span>
        </div>
      )}
      {!results.length && <p className={styles.empty}>
        {filter ? (th ? "ไม่พบชื่อนี้ ลองค้นด้วยชื่ออื่น" : "No matches. Try a different name.")
          : (th ? "ยังไม่มีบัญชีอื่นให้จัดการ" : "No other accounts to manage yet.")}
      </p>}
      <div className={styles.list}>
        {results.map(row => (
          <article key={row.id} data-role={row.role} data-status={row.status} aria-label={row.name}>
            <div className={styles.person}>
              <span className={styles.avatar}><Icon name={row.role === "Chef" ? "kitchen" : "accounts"} /></span>
              <div>
                <h2><bdi>{row.name}</bdi></h2>
                <AccountState value={row} lang={lang} />
              </div>
            </div>
            {(row.actions.length > 0 || (owner && row.canRecover)) && (
              <div className={styles.controls}>
                {owner && row.canRecover && <button data-action="recover" aria-haspopup="dialog" disabled={busy}
                  onClick={() => review({ row, action: "recover" })}>
                  {th ? "ออกรหัสกู้บัญชี" : "Issue recovery code"}
                </button>}
                {row.actions.toSorted(permanentLast).map(action => (
                  <button key={action} data-action={action} aria-haspopup="dialog" disabled={busy}
                    onClick={() => review({ row, action })}>
                    {actions[action][lang]}
                  </button>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export function ReviewDialog({ review, lang, busy, close, submit }: {
  review: Review; lang: Language; busy: boolean; close: () => void; submit: (confirmed: boolean) => void;
}) {
  const th = lang === "th";
  const { row, action } = review;
  const permanent = action === "deactivate";
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const ready = confirmed && (!permanent || understood);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby="change-title" aria-describedby="change-effect"
      onClose={event => { if (!event.currentTarget.open) close(); }}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <button className="close" disabled={busy} aria-label={th ? "ปิด" : "Close"} onClick={() => dialog.current?.close()}>
        <Icon name="close" />
      </button>
      <h2 id="change-title">{actions[action][lang]}</h2>
      <p className={styles.actor}>{th ? "ผู้ดำเนินการ" : "Acting as"} <bdi>{review.actor.name}</bdi></p>
      <div className={styles.subject}>
        <bdi>{row.name}</bdi>
        <AccountState value={row} lang={lang} />
      </div>
      <p id="change-effect">{effects[action][lang]}</p>
      <p className={styles.warning}>{th
        ? "เมื่อบันทึก ระบบจะออกจากบัญชีนี้ทุกเครื่องและยกเลิกคำเชิญที่เกี่ยวข้องซึ่งยังค้างอยู่"
        : "Saving signs this person out on all devices and cancels their pending invitations."}</p>
      <label>
        <input type="checkbox" name="confirmed" checked={confirmed} disabled={busy}
          onChange={event => setConfirmed(event.target.checked)} />
        {th ? "ตรวจชื่อบัญชีและผลของการเปลี่ยนแปลงแล้ว" : "I checked the account name and reviewed the consequences."}
      </label>
      {permanent && (
        <label className={styles.critical}>
          <input type="checkbox" name="permanent" checked={understood} disabled={busy}
            onChange={event => setUnderstood(event.target.checked)} />
          {th ? "ยืนยันการปิดบัญชีถาวรและเข้าใจว่าจะกู้คืนไม่ได้" : "I understand this account will be closed permanently and cannot be restored."}
        </label>
      )}
      <button className={permanent ? styles.danger : styles.confirm} data-action="confirm" disabled={!ready || busy}
        onClick={() => submit(ready)}>
        <Icon name="key" />
        {busy ? (th ? "กำลังยืนยัน…" : "Confirming…")
          : permanent ? (th ? "ปิดถาวรด้วย Passkey" : "Deactivate with passkey")
            : (th ? "ยืนยันด้วย Passkey" : "Confirm with passkey")}
      </button>
    </dialog>
  );
}
