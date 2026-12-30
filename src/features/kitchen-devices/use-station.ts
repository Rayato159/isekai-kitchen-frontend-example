import { useCallback, useEffect, useRef, useState } from "react";
import { identifyOperator, notice, readDevice, send, type Notice } from "./client";
import type { Device, DeviceContext, Station } from "./contract";

type View = { context: DeviceContext; device: Device } & (
  { operator: null; operatorId?: never } | { operator: NonNullable<Station["operator"]>; operatorId: string }
);
type Action = "status" | "poll" | { code: string } |
  { name: "unlock" | "activity" | "lock" | "leave"; view: View };

export function useStation(resume: boolean) {
  const [checking, setChecking] = useState(resume);
  const [view, setView] = useState<View>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Notice>();
  const [leaving, setLeaving] = useState<DeviceContext>();
  const task = useRef<{ controller: AbortController; poll: boolean } | undefined>(undefined);
  const last = useRef<View | undefined>(undefined);

  const display = useCallback((station?: Station & { context: DeviceContext }, operatorId?: string) => {
    let next: View | undefined;
    if (station && Date.parse(station.device.expiresAt) > Date.now()) {
      const { device, operator, context } = station;
      next = operator && operatorId && Date.parse(operator.idleUntil) > Date.now()
        ? { device, operator, operatorId, context } : { device, operator: null, context };
    }
    if (!next || next.context !== last.current?.context) setLeaving(undefined);
    last.current = next;
    setView(next);
    setChecking(false);
  }, []);

  const run = useCallback(async (action: Action) => {
    const poll = action === "poll";
    if (task.current && (!task.current.poll || poll)) return;
    const current = last.current;
    const operatorId = current?.operatorId;
    if (typeof action === "object" && "name" in action &&
        (current?.context !== action.view.context || current.operatorId !== action.view.operatorId)) {
      setLeaving(undefined);
      setMessage("session_changed");
      return;
    }
    task.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    task.current = { controller, poll };
    if (!poll) {
      setBusy(true);
      setMessage(undefined);
    }
    try {
      if (typeof action === "string") {
        const result = await readDevice("status", operatorId ? { operatorId } : {}, signal);
        if (signal.aborted) return;
        const switched = current && (current.context !== result.context || current.device.id !== result.device.id);
        display(result, switched ? undefined : operatorId);
        if (switched) setMessage("session_changed");
        else if (poll) setMessage(old => old === "unavailable" ? undefined : old);
      } else if ("code" in action) {
        const paired = await readDevice("pair", action, signal);
        if (!signal.aborted) display({ ...paired, operator: null });
      } else if (action.name === "unlock") {
        // Starting a switch retires the previous operator even if WebAuthn is cancelled.
        display(current);
        const { context } = action.view;
        const result = await identifyOperator(signal, context);
        if (!signal.aborted) display({ ...result.station, context }, result.operatorId);
      } else if (action.name === "leave") {
        await send("leave", {}, signal, action.view.context);
        if (!signal.aborted) display();
      } else if (operatorId) {
        const { context } = action.view;
        const result = await send(action.name, { operatorId }, signal, context);
        if (!signal.aborted) display({ ...result, context }, operatorId);
      }
    } catch (error) {
      if (signal.aborted) return;
      const code = notice(error);
      // A missed background check blocks queue commands without discarding
      // a draft. Keep the existing local lock timer and never renew it here.
      if (poll && code === "unavailable") {
        setMessage(code);
        return;
      }
      const lost = code === "invalid_session" || ((poll || action === "status") && code === "expired");
      // Fail closed. A network error never restores an operator from an earlier response.
      if (code === "session_changed") {
        display();
        setChecking(true);
      } else if (lost || current) display(lost ? undefined : current);
      setLeaving(undefined);
      setMessage(code);
    } finally {
      if (!signal.aborted) {
        task.current = undefined;
        setBusy(false);
      }
    }
  }, [display]);

  useEffect(() => {
    const cancel = () => {
      task.current?.controller.abort();
      task.current = undefined;
    };
    const hide = () => {
      cancel();
      setBusy(false);
      setLeaving(undefined);
      display(last.current);
    };
    const poll = () => { if (last.current && !document.hidden) void run("poll"); };
    const first = resume ? setTimeout(() => void run("status"), 0) : undefined;
    const interval = setInterval(poll, 15_000);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", poll);
    window.addEventListener("online", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      cancel();
      clearTimeout(first);
      clearInterval(interval);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", poll);
      window.removeEventListener("online", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [display, resume, run]);

  useEffect(() => {
    if (!view) return;
    const expiry = Date.parse(view.device.expiresAt);
    const deadline = view.operator ? Math.min(expiry, Date.parse(view.operator.idleUntil)) : expiry;
    const timer = setTimeout(() => {
      if (last.current !== view) return;
      task.current?.controller.abort();
      task.current = undefined;
      setBusy(false);
      display(view);
      if (deadline === expiry) void run("status");
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [view, display, run]);

  return { checking, view, busy, message, setMessage, leaving, setLeaving, run };
}
