import { useCallback, useEffect, useRef, useState } from "react";
import { checkBoundSession } from "../staff-auth/authentication";
import { issue } from "../staff-recovery/client";
import type { Issued } from "../staff-recovery/contract";
import { change, load, notice, sameSession, type Change, type Issue, type Notice, type Page, type Selection, type View } from "./client";

type Task = "refresh" | "poll" | "more" | Change | Issue;

function stillCurrent(review: Selection, view: View) {
  return sameSession(review, view) && view.page === "accounts" && view.items.some(row =>
    row.id === review.row.id && row.revision === review.row.revision &&
    (review.action === "recover" ? row.canRecover && view.actor.role === "Owner" : row.actions.includes(review.action)));
}

export function useDirectory(page: Page) {
  const [view, setView] = useState<View>();
  const [review, select] = useState<Selection>();
  const [issued, setIssued] = useState<Issued>();
  const setReview = useCallback((value?: Selection) => {
    setIssued(undefined);
    select(value);
  }, []);
  const [message, setMessage] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const current = useRef<{ task: Task; controller: AbortController } | null>(null);
  const loaded = useRef<View | undefined>(undefined);

  const run = useCallback(async (task: Task = "refresh") => {
    if (current.current && (current.current.task !== "poll" || task === "poll")) return;
    current.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    current.current = { controller, task };
    const previous = loaded.current;
    if (task !== "poll") {
      setBusy(true);
      setMessage(undefined);
    }
    try {
      if (task === "poll" && previous?.page === "audit") {
        // Keep the current audit page in place while verifying the session.
        const session = await checkBoundSession(signal);
        if (signal.aborted || sameSession(previous, session)) return;
        loaded.current = undefined;
        setView(undefined);
        setMessage("changed");
        return;
      }
      let result: Notice | undefined;
      if (typeof task !== "string") {
        if (!previous || !stillCurrent(task, previous)) {
          setReview(undefined);
          setMessage(previous && sameSession(previous, task) ? "conflict" : "changed");
          return;
        }
        try {
          if (task.action === "recover") {
            const code = await issue(task.row, task.reason, task.identityChecked, task.context, signal);
            if (!signal.aborted) setIssued(code);
            return;
          }
          await change(task, signal);
          result = "saved";
        } catch (error) {
          if (notice(error) !== "conflict") throw error;
          // Refresh stale data, but never repeat the action or its Passkey challenge.
          result = "conflict";
        }
      }
      if (signal.aborted) return;
      const older = task === "more" && previous?.page === "audit" ? previous : undefined;
      const next = await load(page, signal, older);
      if (signal.aborted) return;
      const switched = previous && !sameSession(previous, next);
      loaded.current = next;
      setView(next);
      if (switched || typeof task !== "string") setReview();
      if (switched) setMessage("changed");
      else if (task !== "poll" || !previous) setMessage(result);
    } catch (error) {
      if (signal.aborted) return;
      const code = notice(error);
      setMessage(code);
      setReview(undefined);
      if (typeof task === "string" || ["changed", "invalid_session", "forbidden", "unavailable"].includes(code)) {
        loaded.current = undefined;
        setView(undefined);
      }
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    }
  }, [page, setReview]);

  useEffect(() => {
    const cancel = () => {
      current.current?.controller.abort();
      current.current = null;
      loaded.current = undefined;
    };
    const reset = () => {
      cancel();
      setView(undefined);
      setReview(undefined);
      setBusy(false);
      setMessage(undefined);
    };
    const refresh = () => { if (!document.hidden) void run(); };
    const poll = () => { if (!document.hidden && loaded.current) void run("poll"); };
    const changed = () => { reset(); refresh(); };
    const first = setTimeout(refresh, 0);
    const interval = setInterval(poll, 15_000);
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("kitchen-staff-session") : undefined;
    if (channel) channel.onmessage = changed;
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", refresh);
    return () => {
      cancel();
      channel?.close();
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", refresh);
    };
  }, [run, setReview]);

  useEffect(() => {
    if (!view) return;
    const remaining = Date.parse(view.actor.expiresAt) - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => void run(), Math.min(remaining + 100, 4 * 3600_000));
    return () => clearTimeout(timer);
  }, [view, run]);

  useEffect(() => {
    if (!issued) return;
    const timer = setTimeout(() => setReview(), Math.max(0, Date.parse(issued.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [issued, setReview]);

  const stale = review && (!view || !stillCurrent(review, view));
  return { view, busy, run, setReview, issued, review: stale ? undefined : review, message: stale ? "conflict" as const : message };
}
