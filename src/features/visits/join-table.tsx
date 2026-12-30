"use client";

import Image from "next/image";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../../shared/icon";
import type { Language } from "../../shared/language";
import { SiteHeader } from "../../shared/site-header";
import { guestRequest, warning, type GuestError } from "./client";
import type { Lookup } from "./contract";
import styles from "./visits.module.css";

const labels = {
  loading: ["กำลังตรวจสอบโต๊ะ…", "Checking your table…"],
  closed: ["ร้านปิดอยู่", "The restaurant is closed"],
  vacant: ["โต๊ะนี้ยังไม่เปิด", "This table isn’t open yet"],
  open: ["ยินดีต้อนรับ", "Welcome"],
  retired: ["ป้ายนี้เลิกใช้แล้ว", "This sign has been retired"],
  error: ["ตรวจสอบโต๊ะไม่ได้", "Could not check your table"],
};
const warnings = {
  invalid: ["กรุณาสแกน QR รอบปัจจุบันจากพนักงาน ถ้าสแกนผิดหลายครั้ง ให้รอ 1 นาทีแล้วลองอีกครั้ง",
    "Scan the current QR from staff. After several failed scans, wait a minute and try again."],
  expired: ["โต๊ะนี้ปิดรอบแล้ว กรุณาขอ QR รอบปัจจุบันจากพนักงาน", "This visit has ended. Ask staff for the current QR."],
  unavailable: ["เชื่อมต่อไม่ได้ กรุณาสแกน QR อีกครั้งเมื่อมีสัญญาณ", "Could not connect. Scan the QR again when online."],
};

export function JoinTable({ tableId, initialLanguage }: { tableId: string; initialLanguage: Language }) {
  const [lang, setLang] = useState(initialLanguage);
  const [table, setTable] = useState<Lookup>();
  const [issue, warn] = useState<GuestError>();
  const [busy, wait] = useState(false);
  const task = useRef<AbortController | undefined>(undefined);
  const pending = useRef<string | undefined>(undefined);
  const run = useCallback(async (fragment?: string) => {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    wait(true);
    warn(undefined);
    try {
      if (fragment !== undefined) {
        const token = /^#join=([a-f0-9]{64})$/.exec(fragment)?.[1];
        if (!token) throw new Error("invalid");
        const { value } = await guestRequest("join", { tableId, token }, signal);
        if (!signal.aborted) window.location.replace("/t/" + tableId + "/v/" + value.visit.sessionId);
        return;
      }
      const { value } = await guestRequest("lookup", { tableId }, signal);
      if (!signal.aborted) setTable(value);
    } catch (error) {
      if (signal.aborted) return;
      setTable(undefined);
      warn(warning(error));
    } finally {
      if (!signal.aborted) { task.current = undefined; wait(false); }
    }
  }, [tableId]);

  useLayoutEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      task.current?.abort();
      task.current = undefined;
    };
    const start = () => {
      reset();
      // Remove the bearer from history before any API call. A Strict Mode
      // remount cancels the timer and reuses the ref, never a second POST.
      if (window.location.hash) {
        pending.current = window.location.hash;
        window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      timer = setTimeout(() => {
        const fragment = pending.current;
        pending.current = undefined;
        void run(fragment);
      }, 0);
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) start(); };
    const hide = () => { pending.current = undefined; reset(); };
    start();
    window.addEventListener("hashchange", start);
    window.addEventListener("pageshow", restored);
    window.addEventListener("pagehide", hide);
    return () => {
      reset();
      window.removeEventListener("hashchange", start);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("pagehide", hide);
    };
  }, [run]);

  const th = lang === "th";
  const stage = table?.status ?? (issue ? "error" : "loading");
  return <>
    <SiteHeader lang={lang} setLang={setLang} />
    <main data-stage={stage} className={styles.join} aria-busy={busy}>
      <div className={styles.banner}>
        {table?.number && <strong><Icon name="tables" />{th ? "โต๊ะ " : "Table "}{table.number}</strong>}
        <Image alt="" src="/menu/crab.webp" width={110} height={110} unoptimized />
      </div>
      <section>
        <h1>{labels[stage][th ? 0 : 1]}</h1>
        {issue && <p role="alert">{warnings[issue][th ? 0 : 1]}</p>}
        {stage !== "loading" && <>
          {stage === "open" && <p>{th ? "กรุณาสแกน QR สำหรับรอบโต๊ะนี้จากพนักงานเพื่อสั่งอาหาร"
            : "To order, scan the current QR for this table from staff."}</p>}
          {stage === "vacant" && <p>{th ? "ให้พนักงานเปิดโต๊ะแล้วลองอีกครั้ง" : "Ask staff to open your table, then try again."}</p>}
          {stage === "retired" && <p>{th ? "กรุณาขอ QR ใหม่จากพนักงาน" : "Ask staff for a new QR."}</p>}
          <button disabled={busy} onClick={() => void run()}><Icon name="refresh" />{th ? "ตรวจสถานะโต๊ะ" : "Check table status"}</button>
        </>}
      </section>
    </main>
  </>;
}
