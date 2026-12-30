import { useCallback, useEffect, useRef, useState } from "react";
import { guestRequest, readContext, warning, type GuestError } from "./client";
import { sameVisit, type GuestContext, type Kind, type Scope, type Visit } from "./contract";

export type GuestView = Visit & { context: GuestContext };

export function useVisit({ tableId, sessionId }: Scope) {
  const [view, setView] = useState<GuestView>();
  const [issue, warn] = useState<GuestError>();
  const [busy, wait] = useState(false);
  const active = useRef<{ controller: AbortController; poll: boolean } | undefined>(undefined);
  const latest = useRef<GuestView | undefined>(undefined);
  const ended = useRef(false);
  const run = useCallback(async (operation: "refresh" | "poll" | { kind: Kind; context: GuestContext }) => {
    const poll = operation === "poll";
    if (ended.current || (active.current && (!active.current.poll || poll))) return;
    const current = latest.current;
    if (poll && !current) return;
    if (typeof operation !== "string" && operation.context !== current?.context) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    active.current = { controller, poll };
    const { signal } = controller;
    if (!poll) wait(true);
    try {
      const scope = { tableId, sessionId };
      const { value, marker } = typeof operation === "string"
        ? await guestRequest("state", scope, signal, current?.context)
        : await guestRequest("call", { ...scope, kind: operation.kind }, signal, operation.context);
      if (signal.aborted) return;
      if (!sameVisit(scope, value) || (current && marker !== current.context)) throw new Error("expired");
      const next = { ...value, context: readContext(marker) };
      latest.current = next;
      setView(next);
      warn(undefined);
      return true;
    } catch (error) {
      if (signal.aborted) return;
      const code = warning(error);
      if (code === "expired") {
        ended.current = true;
        latest.current = undefined;
        setView(undefined);
      }
      warn(code);
      return false;
    } finally {
      if (!signal.aborted) { active.current = undefined; wait(false); }
    }
  }, [tableId, sessionId]);

  useEffect(() => {
    const cancel = () => {
      active.current?.controller.abort();
      active.current = undefined;
      latest.current = undefined;
    };
    const hide = () => { cancel(); setView(undefined); wait(false); };
    // Once admitted, the live subscription refreshes the bound visit.
    const resume = () => { if (!document.hidden && !latest.current) void run("refresh"); };
    const timer = setTimeout(resume, 0);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancel();
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [run]);
  function expire() {
    ended.current = true;
    active.current?.controller.abort();
    active.current = undefined;
    latest.current = undefined;
    setView(undefined);
    warn("expired");
    wait(false);
  }
  return { view, run, busy, issue, expire };
}
