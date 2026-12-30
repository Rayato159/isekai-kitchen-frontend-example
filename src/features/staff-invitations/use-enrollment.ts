import { useCallback, useEffect, useRef, useState } from "react";
import { notice, register, requirePasskey, send, type Notice } from "./client";
import { requests, type Item } from "./contract";

type View =
  | { stage: "checking" | "enter" | "Expired" }
  | { stage: Item["status"]; row: Item };

export function useEnrollment(resume: boolean) {
  const [view, setView] = useState<View>({ stage: resume ? "checking" : "enter" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Notice>();
  const current = useRef<AbortController | null>(null);

  const run = useCallback(async (action: "exchange" | "register" | "status", form?: HTMLFormElement) => {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setMessage(undefined);
    const { signal } = controller;
    try {
      let row: Item;
      if (action === "exchange" && form) {
        const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
        const input = requests.exchange.safeParse({ username: field("username").value, token: field("token").value.trim() });
        if (!input.success) {
          const badName = input.error.issues[0]?.path[0] === "username";
          setMessage(badName ? "username" : "invalid");
          field(badName ? "username" : "token").focus();
          return;
        }
        requirePasskey("register");
        row = await send("exchange", input.data, signal);
        form.reset();
      } else if (action === "register") {
        row = await register(signal);
      } else {
        row = await send("status", {}, signal);
      }
      if (!signal.aborted) setView({ stage: row.status, row });
    } catch (error) {
      if (signal.aborted) return;
      const code = notice(error);
      if (code === "expired") {
        form?.reset();
        setView({ stage: "Expired" });
      } else {
        if (code === "invalid_session" || code === "forbidden") {
          form?.reset();
          setView({ stage: "enter" });
        }
        setMessage(code);
      }
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = resume ? setTimeout(() => void run("status"), 0) : undefined;
    return () => {
      clearTimeout(timer);
      current.current?.abort();
      current.current = null;
    };
  }, [resume, run]);

  useEffect(() => {
    if (!("row" in view) || !view.row.expiresAt || !["Enrolling", "PendingApproval"].includes(view.stage)) return;
    const refresh = () => { if (!document.hidden) void run("status"); };
    const remaining = Date.parse(view.row.expiresAt) - Date.now();
    const timer = setTimeout(refresh, remaining > 0 ? remaining + 100 : 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [view, run]);

  return {
    view, busy, message, setMessage, run,
    reset: () => { setMessage(undefined); setView({ stage: "enter" }); },
  };
}
