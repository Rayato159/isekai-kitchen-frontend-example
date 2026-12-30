import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import { AccountState } from "./account-list";
import type { Audit } from "./contract";
import { events } from "./labels";
import styles from "./directory.module.css";

export function AuditList({ items, nextBefore, lang, busy, more }: Audit & {
  lang: Language; busy: boolean; more: () => void;
}) {
  const th = lang === "th";
  if (!items.length) return <p className={styles.empty}>{th ? "ยังไม่มีประวัติ" : "No activity yet."}</p>;
  return (
    <div className={styles.history}>
      {items.map(row => (
        <article key={row.id} data-event={row.action}>
          <div className={styles.event}>
            <h2><Icon name={row.from ? "accounts" : "team"} />{events[row.action][lang]}</h2>
            <LocalTime lang={lang} value={row.occurredAt} detailed />
          </div>
          <dl className={styles.names}>
            <div><dt>{th ? "ผู้ดำเนินการ" : "By"}</dt>
              <dd><bdi>{row.actor ?? (th ? "ระบบ" : "System")}</bdi></dd>
            </div>
            <div><dt>{th ? "ผู้รับผล" : "For"}</dt><dd><bdi>{row.target}</bdi></dd></div>
          </dl>
          {(row.from || row.to) && (
            <div className={styles.changes}>
              {row.from && <div>{th ? "ก่อนเปลี่ยน" : "Before"}<AccountState value={row.from} lang={lang} /></div>}
              {row.to && <div>{th ? "หลังเปลี่ยน" : "After"}<AccountState value={row.to} lang={lang} /></div>}
            </div>
          )}
        </article>
      ))}
      {nextBefore && <button className={styles.more} data-action="more" disabled={busy} onClick={more}>
        {th ? "ดูเพิ่มเติม" : "Load more"}
      </button>}
    </div>
  );
}
