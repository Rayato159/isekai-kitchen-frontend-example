import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { readSection } from "./access";
import type { Menu, Section } from "./contract";
import { groups, headings } from "./labels";
import styles from "./menu.module.css";

type Props = { lang: Language; refresh: () => void };

const destination: Record<Section, string> = {
  team: "invitations", accounts: "accounts", audit: "audit", kitchen: "kitchen", history: "kitchen#history",
  store: "tables", tables: "tables", catalog: "menu", sales: "sales",
};

function Sections({ menu, lang, refresh }: Props & { menu: Menu }) {
  const th = lang === "th";
  const router = useRouter();
  const task = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<Section>();
  const [failed, setFailed] = useState<Section>();
  const [changed, setChanged] = useState(false);
  useEffect(() => () => task.current?.abort(), []);

  async function open(section: Section) {
    if (task.current && !task.current.signal.aborted) return;
    setChanged(false);
    setFailed(undefined);
    setPending(section);
    const controller = new AbortController();
    task.current = controller;
    const result = await readSection(menu, section, controller.signal);
    if (controller.signal.aborted) return;
    task.current = null;
    setPending(undefined);
    if (result.ok) router.push("/staff/" + destination[section]);
    else if (result.reason === "unavailable") setFailed(section);
    else {
      setChanged(true);
      refresh();
    }
  }

  return (
    <>
      {failed && <div className={styles.warning} role="alert">
        {th ? "ตรวจสิทธิ์ไม่ได้ ลองอีกครั้ง" : "Couldn’t check your access. Try again."}
        <button className={styles.retry} onClick={() => void open(failed)}>{th ? "ลองอีกครั้ง" : "Try again"}</button>
      </div>}
      {changed && (
        <p role="alert" className={styles.warning}>
          {th ? "สิทธิ์เปลี่ยนไปหรือเปิดเมนูนี้ไม่ได้ โปรดเลือกเมนูอีกครั้ง"
            : "Your access changed or this section is restricted. Choose a section again."}
        </p>
      )}
      {!menu.sections.length && <p role="status">{th ? "บัญชีนี้ยังไม่มีเมนูให้ใช้งาน" : "No sections are available for this account."}</p>}
      {groups.map(group => {
        const sections = group.sections.filter(key => menu.sections.includes(key));
        if (!sections.length) return null;
        return (
          <section key={group.title.en} aria-label={group.title[lang]} className={styles.group}>
            <h3>{group.title[lang]}</h3>
            <div className={styles.links}>
              {sections.map(key => (
                <button key={key} data-section={key} disabled={!!pending} aria-busy={pending === key}
                  onClick={() => void open(key)}>
                  <span><Icon name={key} /></span>
                  {headings[key][lang]}
                  <Icon name="arrow" />
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function StaffMenu({ access, lang, refresh }: Props & { access: Menu | "loading" | "unavailable" | "forbidden" }) {
  const th = lang === "th";
  return (
    <section className={styles.menu} aria-labelledby="staff-menu">
      <h2 id="staff-menu">{th ? "เมนูพนักงาน" : "Staff menu"}</h2>
      {typeof access !== "string" ? (
        <>
          <Sections key={[access.role, access.expiresAt, ...access.sections].join("/")} menu={access} lang={lang} refresh={refresh} />
          {access.role === "Owner" && access.sections.includes("audit") && (
            <Link className={styles.devices} href="/staff/devices" prefetch={false}>
              <Icon name="kitchen" />{th ? "จัดการจอครัว" : "Manage kitchen displays"} <Icon name="arrow" />
            </Link>
          )}
        </>
      ) : access === "loading" ? (
        <p role="status">{th ? "กำลังโหลดเมนู…" : "Loading menu…"}</p>
      ) : (
        <>
          <p role="alert" className={styles.warning}>
            {access === "forbidden"
              ? (th ? "บัญชีนี้ไม่มีสิทธิ์เปิดเมนูพนักงาน" : "This account can’t open the staff menu.")
              : (th ? "โหลดเมนูไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" : "Can’t load the menu. Check your connection and try again.")}
          </p>
          <button className={styles.retry} onClick={refresh}>{th ? "ลองอีกครั้ง" : "Try again"}</button>
        </>
      )}
    </section>
  );
}
