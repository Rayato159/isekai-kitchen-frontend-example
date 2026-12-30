import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { LocalTime } from "../../shared/local-time";
import type { ServiceRequest } from "./contract";
import styles from "./visits.module.css";

type Controls = { lang: Language; busy: boolean };

export function ServiceCalls({ lang, calls, busy, ack }: Controls & {
  calls: ServiceRequest[]; ack: (row: ServiceRequest) => void;
}) {
  const th = lang === "th";
  if (!calls.length) return null;
  return <section data-requests="" className={styles.requests} aria-live="polite">
    <h2><Icon name="team" />{th ? "รอพนักงาน" : "Service requests"} · {calls.length}</h2>
    {calls.map(call => <article key={call.id} data-kind={call.kind}>
      <strong>{th ? "โต๊ะ " : "Table "}{call.number}</strong>
      <span>{call.kind === "staff" ? (th ? "เรียกพนักงาน" : "Call staff") : (th ? "ขอเช็กบิล" : "Request bill")}</span>
      <LocalTime value={call.requestedAt} lang={lang} />
      <button data-action="ack" disabled={busy} onClick={() => ack(call)}>
        <Icon name="check" />{th ? "รับเรื่อง" : "Acknowledge"}
      </button>
    </article>)}
  </section>;
}
