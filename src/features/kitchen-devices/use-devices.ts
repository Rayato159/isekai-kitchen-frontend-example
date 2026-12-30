import { useCallback, useEffect, useRef, useState } from "react";
import { listDevices, manage, notice, type Notice } from "./client";
import type { Device, Management } from "./contract";

type View = Awaited<ReturnType<typeof listDevices>>;
type Review = { device: Device; code: string | null };
type Command = "refresh" | "poll" | { view: View; action: Management };

export function useDevices() {
  const [view, setView] = useState<View>();
  const [review, setReview] = useState<Review>();
  const [message, setMessage] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const last = useRef<View | undefined>(undefined);
  const task = useRef<{ controller: AbortController; poll: boolean } | undefined>(undefined);

  const reset = useCallback((code?: Notice) => {
    task.current?.controller.abort();
    task.current = last.current = undefined;
    setView(undefined);
    setReview(undefined);
    setBusy(false);
    setMessage(code);
  }, []);

  const run = useCallback(async (command: Command = "refresh") => {
    const poll = command === "poll";
    if (task.current && (!task.current.poll || poll)) return;
    task.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    task.current = { controller, poll };
    if (!poll) {
      setBusy(true);
      setMessage(undefined);
    }
    try {
      const previous = last.current;
      let next: View;
      if (typeof command === "string") {
        next = await listDevices(signal);
        if (signal.aborted) return;
        if (previous && previous.context !== next.context) {
          setReview(undefined);
          setMessage("session_changed");
        } else {
          setReview(old => old && next.items.some(row =>
            row.id === old.device.id && row.status === old.device.status) ? old : undefined);
        }
      } else {
        if (!previous || previous.context !== command.view.context) return reset("session_changed");
        const result = await manage(command.action, previous.context, signal);
        if (signal.aborted) return;
        setReview(result.code ? result : undefined);
        if (!result.code) setMessage("revoked");
        const items = previous.items.filter(row => row.id !== result.device.id);
        next = { ...previous, items: [result.device, ...items] };
      }
      setView(next);
      last.current = next;
    } catch (error) {
      if (signal.aborted) return;
      const code = notice(error);
      if (typeof command === "string" || ["forbidden", "invalid_session", "session_changed", "unavailable", "conflict"].includes(code)) {
        return reset(code);
      }
      setReview(undefined);
      setMessage(code);
    } finally {
      if (!signal.aborted) {
        task.current = undefined;
        setBusy(false);
      }
    }
  }, [reset]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run(); };
    const poll = () => { if (!document.hidden && last.current) void run("poll"); };
    const hide = () => reset();
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("kitchen-staff-session") : undefined;
    if (channel) channel.onmessage = () => { reset("session_changed"); refresh(); };
    const timer = setTimeout(refresh, 0);
    const interval = setInterval(poll, 15_000);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", poll);
    return () => {
      task.current?.controller.abort();
      task.current = undefined;
      clearTimeout(timer);
      clearInterval(interval);
      channel?.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [reset, run]);

  useEffect(() => {
    if (!review?.code) return;
    const timer = setTimeout(() => setReview(undefined), Math.min(600_000, Math.max(0, Date.parse(review.device.pairBy) - Date.now())));
    return () => clearTimeout(timer);
  }, [review]);

  useEffect(() => {
    if (!view) return;
    const timer = setTimeout(() => reset("invalid_session"), Math.min(14_400_000, Math.max(0, Date.parse(view.actor.expiresAt) - Date.now())));
    return () => clearTimeout(timer);
  }, [view, reset]);

  return { view, review, setReview, run, busy, message, setMessage };
}
