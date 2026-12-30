"use client";

import { useState } from "react";
import type { Language } from "../../shared/language";
import { SiteHeader } from "../../shared/site-header";
import { Back } from "../staff-invitations/common";
import shared from "../staff-invitations/invitations.module.css";
import { QueuePanel } from "./queue-panel";

export function StaffKitchen({ initialLanguage }: { initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main className={shared.workspace}>
      <Back lang={lang} />
      <QueuePanel lang={lang} />
    </main>
  </>;
}
