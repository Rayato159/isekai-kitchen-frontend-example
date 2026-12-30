import { useCallback, useEffect, useRef, useState } from "react";
import { readMenu } from "../staff-access/access";
import type { Menu } from "../staff-access/contract";
import { checkSession, login, logout, notice, type Notice } from "./authentication";
import type { Profile } from "./contract";

type View =
  | { stage: "checking" }
  | { stage: "signed-out"; message?: Notice | "signed_out" }
  | { stage: "signed-in"; account: Profile; access: Menu | "loading" | "unavailable" | "forbidden" }
  | { stage: "unavailable"; message: "unavailable" | "logout_failed" };

type Action = "login" | "logout" | "session";
const signedOut = { stage: "signed-out" } as const;

export function useStaffSession(resume: boolean) {
  const [view, setView] = useState<View>(resume ? { stage: "checking" } : signedOut);
  const [busy, setBusy] = useState<"login" | "logout" | null>(null);
  const current = useRef<{ action: Action; controller: AbortController } | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const run = useCallback(async (action: Action) => {
    // A slow session read must never restore an account after logout.
    const previous = current.current;
    if (previous && previous.action !== "session") return;
    previous?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    current.current = { action, controller };
    if (action !== "session") setBusy(action);
    try {
      if (action === "logout") {
        await logout(signal);
        if (signal.aborted) return;
        setView({ ...signedOut, message: "signed_out" });
        channel.current?.postMessage("changed");
        return;
      }
      const account = await (action === "login" ? login(signal) : checkSession(signal));
      if (signal.aborted) return;
      if (action === "login") {
        // The menu request can be interrupted by logout just like a background session check.
        current.current = { action: "session", controller };
        setBusy(null);
        channel.current?.postMessage("changed");
      }
      setView(previous => previous.stage === "signed-in" &&
          previous.account.expiresAt === account.expiresAt && previous.account.name === account.name &&
          previous.account.role === account.role ? previous : { stage: "signed-in", account, access: "loading" });
      const result = await readMenu(signal);
      if (signal.aborted) return;
      if (result.ok) {
        setView({ stage: "signed-in", account: result.data, access: result.data });
      } else if (result.reason === "invalid_session") {
        setView({ ...signedOut, message: "invalid_session" });
      } else {
        setView({ stage: "signed-in", account, access: result.reason });
      }
    } catch (error) {
      if (signal.aborted) return;
      const code = notice(error);
      if (action !== "login" && (code === "invalid_session" || code === "expired")) {
        setView({ ...signedOut, message: action === "logout" ? "signed_out" : "invalid_session" });
      } else if (action === "logout") {
        setView({ stage: "unavailable", message: "logout_failed" });
      } else if (action === "session") {
        setView({ stage: "unavailable", message: "unavailable" });
      } else {
        setView({ ...signedOut, message: code });
      }
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setBusy(null);
      }
    }
  }, []);

  useEffect(() => {
    const refresh = () => void run("session");
    const timer = resume ? setTimeout(refresh, 0) : undefined;
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("kitchen-staff-session");
      channel.current.onmessage = refresh;
    }
    return () => {
      clearTimeout(timer);
      current.current?.controller.abort();
      current.current = null;
      channel.current?.close();
      channel.current = null;
    };
  }, [resume, run]);

  const needsCheck = view.stage === "signed-in" || view.stage === "unavailable";
  useEffect(() => {
    if (!needsCheck) return;
    const refresh = () => void run("session");
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener("online", refresh);
    };
  }, [needsCheck, run]);

  useEffect(() => {
    if (view.stage !== "signed-in") return;
    // The device clock only schedules a read. The API decides if this session is valid.
    const remaining = Date.parse(view.account.expiresAt) - Date.now();
    const timer = setTimeout(() => void run("session"), remaining > 0 ? Math.min(remaining + 100, 60_000) : 60_000);
    return () => clearTimeout(timer);
  }, [view, run]);

  return { view, busy, run };
}
