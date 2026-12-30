import { useCallback, useEffect, useRef, useState } from "react";
import { checkBoundSession, notice as authNotice } from "../staff-auth/authentication";
import type { Profile, SessionContext } from "../staff-auth/contract";
import { approve, notice, Problem, send, type Notice } from "./client";
import type { InvitationList, Item, Role } from "./contract";

type Snapshot = InvitationList & { account: Profile; context: SessionContext };
type Work =
  | { action: "issue"; username: string; role: Role }
  | { action: "nominate"; username: string }
  | { action: "revoke"; id: string }
  | { action: "approve"; id: string; confirmed: boolean };
type Ticket = { row: Item; token: string };

async function snapshot(signal: AbortSignal): Promise<Snapshot> {
  const { actor: account, context } = await checkBoundSession(signal).catch(error => {
    throw new Problem(authNotice(error) === "invalid_session" ? "invalid_session" : "unavailable");
  });
  signal.throwIfAborted();
  if (account.role !== "Owner") throw new Problem("forbidden");
  const inbox = await send("list", {}, signal, context);
  return { account, context, ...inbox };
}

async function perform(work: Work, signal: AbortSignal, context?: SessionContext): Promise<{ message?: Notice; ticket?: Ticket }> {
  if (!context) throw new Problem("changed");
  switch (work.action) {
    case "issue": {
      const { token, ...row } = await send("issue", { username: work.username, role: work.role }, signal, context);
      return { ticket: { row, token } };
    }
    case "nominate":
      await send("nominate", { username: work.username }, signal, context);
      return { message: "nominated" };
    case "revoke": {
      const row = await send("revoke", { id: work.id }, signal, context);
      return { message: row.status === "Rejected" ? "rejected" : "revoked" };
    }
    case "approve":
      await approve(work.id, work.confirmed, signal, context);
      return { message: "approved" };
  }
}

function stillOpen(ticket: Ticket | undefined, view: Snapshot) {
  return view.items.some(row => row.id === ticket?.row.id && row.status === "Invited") ? ticket : undefined;
}

export function useWorkspace() {
  const [view, setView] = useState<Snapshot>();
  const [ticket, setTicket] = useState<Ticket>();
  const [message, setMessage] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const current = useRef<{ controller: AbortController; writing: boolean } | null>(null);
  const context = useRef<SessionContext | undefined>(undefined);
  const hide = useCallback(() => setTicket(undefined), []);

  const run = useCallback(async (work?: Work, reviewed?: SessionContext) => {
    // Never overlap a mutation. A background list request can be superseded.
    if (current.current?.writing || (current.current && !work)) return false;
    current.current?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    current.current = { controller, writing: !!work };
    if (work) {
      setBusy(true);
      setMessage(undefined);
      hide();
    }
    try {
      if (work && reviewed !== context.current) throw new Problem("changed");
      const result = work ? await perform(work, signal, reviewed) : null;
      const next = await snapshot(signal);
      if (signal.aborted) return false;
      const changed = context.current && context.current !== next.context;
      context.current = next.context;
      setView(next);
      if (changed || document.hidden) hide();
      else setTicket(previous => stillOpen(result?.ticket ?? previous, next));
      if (changed) setMessage("changed");
      else if (result) setMessage(result.message);
      else setMessage(old => old === "unavailable" || old === "invalid_session" || old === "forbidden" ? undefined : old);
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      const reason = notice(error);
      hide();
      setMessage(reason);
      if (!work || ["changed", "invalid_session", "forbidden", "unavailable"].includes(reason)) {
        context.current = undefined;
        setView(undefined);
      }
      return false;
    } finally {
      if (!signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    }
  }, [hide]);

  useEffect(() => {
    const clear = () => {
      current.current?.controller.abort();
      current.current = null;
      context.current = undefined;
    };
    const reset = () => {
      clear();
      hide();
      setView(undefined);
      setMessage(undefined);
      setBusy(false);
    };
    const refresh = () => { if (!document.hidden) void run(); };
    const visible = () => { if (document.hidden) hide(); else refresh(); };
    const changed = () => { reset(); refresh(); };
    const first = setTimeout(refresh, 0);
    const poll = setInterval(refresh, 15_000);
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("kitchen-staff-session") : undefined;
    if (channel) channel.onmessage = changed;
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", refresh);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", refresh);
    return () => {
      clear();
      channel?.close();
      clearInterval(poll);
      clearTimeout(first);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", refresh);
    };
  }, [run, hide]);

  return { view, ticket, hide, busy, message, setMessage, run: (work?: Work) => run(work, view?.context) };
}
