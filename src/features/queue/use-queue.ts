import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "../../shared/live";
import { contextHeader } from "../staff-auth/contract";
import { deviceHeader } from "../kitchen-devices/contract";
import { staffIssue, type StaffIssue } from "../staff-auth/bound-client";
import { changeLine, identify, readHistory, readQueue, type Display, type Identity } from "./client";
import type { Command, History, Line, Queue } from "./contract";

type View = Queue & { identity: Identity };
type Task = { type: "read" } | { type: "change"; view: View; input: Command } |
  { type: "history"; view: View; before?: number };
type Review = { row: Line; identity: Identity };

function current(review: Review, view: View) {
  return review.identity.context === view.identity.context &&
    view.items.some(item => item.id === review.row.id && item.status === review.row.status);
}

// Tablet controls are scoped to one device and one operator. The station
// remounts this hook on a lock or switch, aborting any in-flight requests.
export function useQueue(display?: Display, verifyStation?: () => void, stationReady = true) {
  const [view, show] = useState<View>();
  const [notice, warn] = useState<StaffIssue>();
  const [busy, wait] = useState(false);
  const [review, select] = useState<Review>();
  const [events, list] = useState<History>();
  const latest = useRef<View | undefined>(undefined);
  const active = useRef<{ controller: AbortController; reading: boolean } | undefined>(undefined);

  const clear = useCallback(() => {
    latest.current = undefined;
    show(undefined);
    select(undefined);
    list(undefined);
  }, []);

  const reset = useCallback(() => {
    active.current?.controller.abort();
    active.current = undefined;
    wait(false);
    clear();
  }, [clear]);

  const run = useCallback(async (task: Task) => {
    const reading = task.type === "read";
    if (active.current && (reading || !active.current.reading)) return;
    if (!reading) {
      const snapshot = latest.current;
      if (!snapshot || snapshot.identity.context !== task.view.identity.context) return;
      if (task.type === "change" && !snapshot.items.some(item =>
        item.id === task.input.lineId && item.status === task.input.expected)) {
        warn("conflict");
        return;
      }
      // An in-flight snapshot must never swallow a click or overwrite its receipt.
      active.current?.controller.abort();
      wait(true);
      warn(undefined);
    }
    const controller = new AbortController();
    active.current = { controller, reading };
    const { signal } = controller;
    try {
      if (task.type === "history") {
        const page = await readHistory(task.view.identity, task.before, signal);
        if (!signal.aborted) list(old => !task.before || !old ? page : {
          next: page.next, items: [...old.items, ...page.items],
        });
        return;
      }

      // Each read is bound to the same session as the visible queue. A changed
      // binding clears the old session before a fresh identity may be loaded.
      const identity = reading ? display ?? latest.current?.identity ?? await identify(signal) : task.view.identity;
      if (signal.aborted) return;

      let data: Queue;
      if (task.type === "change") {
        try {
          data = await changeLine(identity, task.input, signal);
        } catch (error) {
          if (signal.aborted || staffIssue(error) !== "conflict") throw error;
          // Only re-read the queue. Never replay a write on a different state.
          data = await readQueue(identity, signal);
          if (signal.aborted) return;
          warn("conflict");
        }
        if (signal.aborted) return;
        select(undefined);
        verifyStation?.();
      } else {
        data = await readQueue(identity, signal);
        if (signal.aborted) return;
        warn(old => old === "conflict" ? old : undefined);
      }
      const next = { ...data, identity };
      latest.current = next;
      show(next);
      return true;
    } catch (error) {
      if (signal.aborted) return;
      const issue = staffIssue(error);
      if (issue !== "unavailable") {
        clear();
        verifyStation?.();
      }
      warn(issue);
      return false;
    } finally {
      if (!signal.aborted) {
        active.current = undefined;
        if (!reading) wait(false);
      }
    }
  }, [clear, display, verifyStation]);

  const identity = display ?? view?.identity;
  const tablet = identity?.kind === "tablet";
  const live = useLive(() => run({ type: "read" }), true, 3000, identity && {
    route: tablet ? "/api/queue/device-events" : "/api/queue/events",
    header: tablet ? deviceHeader : contextHeader, context: identity.context, body: "{}",
  });

  useEffect(() => {
    const channel = !display && "BroadcastChannel" in window ? new BroadcastChannel("kitchen-staff-session") : undefined;
    if (channel) channel.onmessage = () => {
      reset();
      if (!document.hidden && navigator.onLine) void run({ type: "read" });
    };
    window.addEventListener("pagehide", reset);
    return () => {
      active.current?.controller.abort();
      active.current = undefined;
      channel?.close();
      window.removeEventListener("pagehide", reset);
    };
  }, [display, reset, run]);

  const expiry = view?.identity.kind === "personal" ? view.identity.actor.expiresAt : undefined;
  useEffect(() => {
    if (!expiry) return;
    const timer = setTimeout(() => { reset(); warn("signin"); }, Math.max(0, Date.parse(expiry) - Date.now()));
    return () => clearTimeout(timer);
  }, [expiry, reset]);

  const stale = !!review && (!view || !current(review, view));
  const readOnly = !!display && !display.operatorId;
  const ready = live.ready && stationReady && !!view && notice !== "unavailable";
  return {
    view, events, busy, readOnly, review: review?.row, stale, notice, live: { ...live, ready },
    refresh: () => { warn(old => old === "conflict" ? undefined : old); void run({ type: "read" }); },
    history: (before?: number) => { if (view && ready && !readOnly) void run({ type: "history", view, before }); },
    cancel: (row: Line) => { if (view && !readOnly) select({ row, identity: view.identity }); },
    close: () => { list(undefined); select(undefined); },
    change: (input: Command) => {
      if (!view || readOnly || busy || !ready || !navigator.onLine) return;
      if (input.action === "cancel" && (!review || stale || review.row.id !== input.lineId)) return;
      void run({ type: "change", view, input });
    },
  };
}

export type Board = ReturnType<typeof useQueue>;
