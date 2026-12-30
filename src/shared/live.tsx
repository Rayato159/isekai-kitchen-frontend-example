"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Language } from "./language";
import { LocalTime } from "./local-time";
import { subscribe, type Subscription } from "./subscribe";
import styles from "./live.module.css";

export type Live = { online: boolean; ready: boolean; last: number | null };
const initial: Live = { online: true, ready: false, last: null };

// A successful HTTP snapshot, not the browser's online flag, restores freshness.
// The subscriber owns cancellation of its requests, scope and write priority.
export function useLive(refresh: () => Promise<boolean | undefined>, active = true, interval = 5000,
  subscription?: Subscription): Live {
  const read = useEffectEvent(refresh);
  const [state, set] = useState<Live>(initial);
  const { route, header, context, body } = subscription ?? {};
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let generation = 0;
    let running = false;
    let pending = false;
    let timeout: ReturnType<typeof setTimeout>;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let stop: (() => void) | undefined;
    let burst: ReturnType<typeof setTimeout> | undefined;
    const stale = () => set(old => old.ready ? { ...old, ready: false } : old);

    async function poll() {
      if (disposed || document.hidden || !navigator.onLine) return;
      clearTimeout(timeout);
      if (running) { pending = true; return; }
      running = true;
      pending = false;
      const started = generation;
      let success;
      try {
        success = await read();
      } catch {
        success = false;
      }
      running = false;
      if (disposed || document.hidden || !navigator.onLine) return;
      if (started === generation) {
        if (success) {
          set({ online: true, ready: true, last: Date.now() });
          clearTimeout(expiry);
          expiry = setTimeout(stale, interval * 2 + 5000);
        } else if (success === false) stale();
      }
      timeout = setTimeout(poll, pending ? 0 : success === undefined ? 1000 : interval);
    }

    // A notification only requests a new authorized snapshot. Coalesce bursts,
    // including invalidations received while another read is in progress.
    function invalidate() {
      if (burst !== undefined || disposed) return;
      burst = setTimeout(() => {
        burst = undefined;
        void poll();
      }, 60);
    }

    function disconnect() {
      generation++;
      stop?.();
      stop = undefined;
      clearTimeout(burst);
      burst = undefined;
      clearTimeout(timeout);
      clearTimeout(expiry);
    }
    function reconnect() {
      disconnect();
      set(old => ({ online: navigator.onLine, ready: false, last: old.last }));
      if (document.hidden || !navigator.onLine) return;
      if (route && header && context && body) stop = subscribe({ route, header, context, body }, invalidate);
      void poll();
    }
    timeout = setTimeout(reconnect, 0);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", reconnect);
    window.addEventListener("pageshow", reconnect);
    window.addEventListener("pagehide", disconnect);
    document.addEventListener("visibilitychange", reconnect);
    return () => {
      disposed = true;
      disconnect();
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", reconnect);
      window.removeEventListener("pageshow", reconnect);
      window.removeEventListener("pagehide", disconnect);
      document.removeEventListener("visibilitychange", reconnect);
    };
  }, [active, interval, route, header, context, body]);
  return active ? state : initial;
}

export function LiveStatus({ live, lang }: { live: Live; lang: Language }) {
  const stage = !live.online ? "offline" : live.ready ? "online" : live.last ? "stale" : "syncing";
  const labels = {
    offline: { th: "ออฟไลน์ ข้อมูลอาจเก่า", en: "Offline · data may be outdated" },
    online: { th: "อัปเดตอัตโนมัติ", en: "Live updates" },
    stale: { th: "กำลังเชื่อมต่อ ข้อมูลอาจเก่า", en: "Reconnecting · data may be outdated" },
    syncing: { th: "กำลังตรวจข้อมูลล่าสุด", en: "Checking for updates" },
  };
  return <div className={styles.indicator} data-live-stage={stage}>
    <span role="status">{labels[stage][lang]}</span>
    {live.last !== null && <span>{lang === "th" ? "อัปเดตล่าสุด " : "Last checked "}
      <LocalTime value={new Date(live.last).toISOString()} lang={lang} detailed />
    </span>}
  </div>;
}
