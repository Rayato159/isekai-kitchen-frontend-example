import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "../../shared/live";
import { checkBoundSession } from "./authentication";
import { staffIssue, type StaffIssue } from "./bound-client";

export type BoundSession = Awaited<ReturnType<typeof checkBoundSession>>;
type Snapshot<T> = (session: BoundSession, signal: AbortSignal) => Promise<T>;
type Command<T> = (previous: T, signal: AbortSignal) => Promise<T | undefined>;

// Staff snapshots share one request slot. Explicit actions can supersede a poll,
// but no poll, reconnect or manual refresh can interrupt or replay a command.
export function useLiveWorkspace<T extends BoundSession>(
  read: Snapshot<T>, clearReview: () => void, reconcile?: (next: T) => void,
) {
  const [view, display] = useState<T>();
  const [notice, notify] = useState<StaffIssue | "saved">();
  const [busy, wait] = useState(false);
  const loaded = useRef<T | undefined>(undefined);
  const active = useRef<{ controller: AbortController; poll: boolean } | undefined>(undefined);

  const stop = useCallback(() => {
    active.current?.controller.abort();
    active.current = undefined;
    loaded.current = undefined;
  }, []);
  const reset = useCallback((issue?: StaffIssue) => {
    stop();
    display(undefined);
    clearReview();
    notify(issue);
    wait(false);
  }, [stop, clearReview]);

  const run = useCallback(async (task: "poll" | "refresh" | Command<T>) => {
    const poll = task === "poll";
    if (active.current && (!active.current.poll || poll)) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    active.current = { controller, poll };
    const previous = loaded.current;
    if (!poll) { wait(true); notify(undefined); }
    try {
      let next: T | undefined;
      if (typeof task === "function") {
        if (!previous || Date.parse(previous.actor.expiresAt) <= Date.now()) {
          reset("signin");
          return false;
        }
        next = await task(previous, signal);
      } else {
        const session = await checkBoundSession(signal);
        if (signal.aborted) return;
        if (previous && previous.context !== session.context) {
          reset("changed");
          return false;
        }
        next = await read(session, signal);
      }
      if (signal.aborted || !next) return;
      if (Date.parse(next.actor.expiresAt) <= Date.now()) {
        reset("signin");
        return false;
      }
      if (poll) notify(old => old === "unavailable" || old === "signin" || old === "forbidden" ? undefined : old);
      loaded.current = next;
      reconcile?.(next);
      display(next);
      return true;
    } catch (error) {
      if (signal.aborted) return;
      const issue = staffIssue(error);
      // A missed read can retain the current draft. Uncertain writes and lost
      // privileges must discard the previous confirmation before any retry.
      if (issue === "unavailable" && previous && typeof task === "string") notify(issue);
      else reset(issue);
      return false;
    } finally {
      if (!signal.aborted) {
        active.current = undefined;
        if (!poll) wait(false);
      }
    }
  }, [read, reconcile, reset]);

  const live = useLive(() => run("poll"));
  useEffect(() => {
    const hide = () => reset();
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("kitchen-staff-session") : undefined;
    if (channel) channel.onmessage = () => {
      reset();
      if (!document.hidden && navigator.onLine) void run("refresh");
    };
    window.addEventListener("pagehide", hide);
    return () => {
      stop();
      channel?.close();
      window.removeEventListener("pagehide", hide);
    };
  }, [reset, run, stop]);

  const expiresAt = view?.actor.expiresAt;
  useEffect(() => {
    if (!expiresAt) return;
    const remaining = Date.parse(expiresAt) - Date.now();
    const timer = setTimeout(() => reset("signin"), Math.max(0, Math.min(remaining, 4 * 3600_000)));
    return () => clearTimeout(timer);
  }, [expiresAt, reset]);

  const ready = live.ready && !!view && notice !== "unavailable";
  return {
    view, live, busy, ready, notice, notify, reset,
    refresh: () => void run("refresh"),
    execute: (task: Command<T>) => { if (ready && navigator.onLine) void run(task); },
  };
}
