import Image from "next/image";
import { Icon } from "./icon";
import type { Language } from "./language";

export function SiteHeader({ lang, setLang }: { lang: Language; setLang: (lang: Language) => void }) {
  const th = lang === "th";
  function switchLanguage() {
    const next = th ? "en" : "th";
    setLang(next);
    document.documentElement.lang = next;
    document.cookie = "language=" + next + "; Path=/; Max-Age=31536000; SameSite=Lax";
  }

  return (
    <header>
      <div className="wrap bar">
        <div className="brand">
          <Image alt="" src="/logo.svg" width={57} height={50} unoptimized />
          <span>Isekai <b>Kitchen</b></span>
        </div>
        <button className="language" onClick={switchLanguage}
          aria-label={th ? "เปลี่ยนเป็นภาษาอังกฤษ" : "Switch to Thai"}>
          <Icon name="globe" /><span lang={th ? "en" : "th"}>{th ? "EN" : "ไทย"}</span>
        </button>
      </div>
    </header>
  );
}
