import { useCallback, useEffect, useState } from "react";
import { checkBoundSession } from "../staff-auth/authentication";
import { boundPost, staffIssue } from "../staff-auth/bound-client";
import { useLiveWorkspace, type BoundSession as Session } from "../staff-auth/use-live-workspace";
import { command, state, type Command, type FloorState } from "./contract";
import { receipts, type ServiceRequest, type TableQr } from "../visits/contract";
import type { Target } from "../billing/use-billing";

export type View = Session & FloorState & { calls: ServiceRequest[] };
export type Prompt = Exclude<Command, { action: "addTable" }> | { action: "addTable" } |
  { action: "qr"; tableId: string; sessionId: string };
export type Review = { prompt: Prompt; context: Session["context"]; issued?: TableQr };

function valid(view: View, prompt: Prompt) {
  const { shift, tables } = view;
  if (prompt.action === "addTable") return true;
  if (prompt.action === "openShift") return !shift;
  if (prompt.action === "closeShift") return shift?.id === prompt.shiftId && !tables.some(t => t.session);
  const table = tables.find(t => t.id === prompt.tableId);
  if (!table) return false;
  switch (prompt.action) {
    case "qr": return table.session?.id === prompt.sessionId;
    case "archiveTable": return !table.session;
    case "openTable": return !table.session && shift?.id === prompt.shiftId;
    case "closeEmpty": return table.session?.id === prompt.sessionId && table.session.orderCount === 0;
  }
}

async function withCalls(floor: FloorState, session: Session, signal: AbortSignal): Promise<View> {
  const { actor, context } = session;
  const active = new Map(floor.tables.filter(t => t.session).map(t => [t.id, t.session?.id]));
  const calls = active.size
    ? (await boundPost("/api/visits/requests", {}, receipts.requests, context, signal))
      .items.filter(c => active.get(c.tableId) === c.sessionId)
    : [];
  return { actor, context, ...floor, calls };
}

async function read(session: Session, signal: AbortSignal): Promise<View> {
  const floor = await boundPost("/api/floor/state", {}, state, session.context, signal);
  signal.throwIfAborted();
  return withCalls(floor, session, signal);
}

type Task = { review: Review; command: Command } | { review: Review; qr: true }
  | { ack: ServiceRequest; context: Session["context"] };

export function useFloor() {
  const [bill, setBill] = useState<Target>();
  const [review, select] = useState<Review | "conflict">();
  const issued = review && review !== "conflict" ? review.issued : undefined;
  const clear = useCallback(() => {
    select(undefined);
    setBill(undefined);
  }, []);
  const reconcile = useCallback((next: View) => {
    // A subsequent poll must never resurrect a stale confirmation.
    select(current => current && current !== "conflict" && !valid(next, current.prompt) ? "conflict" : current);
  }, []);
  const { view, busy, ready, live, refresh, execute, notice, notify, reset } = useLiveWorkspace(read, clear, reconcile);

  function run(task: Task) {
    execute(async (previous, signal) => {
      const { context } = previous;
      try {
        if ("ack" in task) {
          const { id, sessionId } = task.ack;
          if (context !== task.context || !previous.calls.some(c => c.id === id && c.sessionId === sessionId)) {
            notify("conflict");
            return;
          }
          await boundPost("/api/visits/ack", { id, sessionId }, receipts.ack, context, signal);
          signal.throwIfAborted();
          return read(previous, signal);
        }
        const { prompt } = task.review;
        if (context !== task.review.context || !valid(previous, prompt)) {
          select(undefined);
          notify("conflict");
          return;
        }
        if ("qr" in task) {
          if (prompt.action !== "qr") return;
          const { tableId, sessionId } = prompt;
          const grant = await boundPost("/api/visits/qr", { tableId, sessionId }, receipts.qr, context, signal);
          signal.throwIfAborted();
          const session = await checkBoundSession(signal);
          if (signal.aborted) return;
          if (session.context !== context) reset("changed");
          else if (!document.hidden) select({ prompt, context, issued: grant });
          return;
        }
        const input = command.parse(task.command);
        if (input.action === "addTable" && previous.tables.some(t => t.number === input.number)) return;
        const result = await boundPost("/api/floor/command", input, state, context, signal);
        signal.throwIfAborted();
        const next = await withCalls(result, previous, signal);
        if (signal.aborted) return;
        select(undefined);
        return next;
      } catch (error) {
        if (signal.aborted || staffIssue(error) !== "conflict") throw error;
        // Re-read in the original session. Never retry a mutation.
        if (!("command" in task && task.command.action === "addTable")) select(undefined);
        notify("conflict");
        return read(previous, signal);
      }
    });
  }

  useEffect(() => {
    if (!issued) return;
    const hide = () => { if (document.hidden) select(undefined); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
    };
  }, [issued]);

  return {
    bill, setBill, reset,
    view, busy, ready, live, run, refresh, select, issued, review: review === "conflict" ? undefined : review,
    issue: review === "conflict" ? "conflict" as const : notice === "saved" ? undefined : notice,
  };
}
