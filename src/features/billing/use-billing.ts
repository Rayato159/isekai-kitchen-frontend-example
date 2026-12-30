import { useEffect, useRef, useState } from "react";
import { useLive } from "../../shared/live";
import { boundPost, staffIssue, type StaffIssue } from "../staff-auth/bound-client";
import type { SessionContext } from "../staff-auth/contract";
import { sameVisit, type Scope } from "../visits/contract";
import { quote, receipt, reflects, type Method, type Quote, type Receipt, type Settlement } from "./contract";

export type Target = Scope & { context: SessionContext; number: number };
type Stage = "review" | "sending" | "uncertain" | "closed";
type AccessFailure = (issue: StaffIssue) => void;

// The floor can become vacant before the settlement response arrives. Only
// a matching receipt can resolve an outstanding command, never a floor poll.
export function useBilling(target: Target, current: boolean, ready: boolean, lostAccess: AccessFailure) {
  const { tableId, sessionId, number, context } = target;
  const [stage, transition] = useState<Stage>("review");
  const [snapshot, show] = useState<Quote>();
  const [changed, mark] = useState(false);
  const [method, choose] = useState<Method | null>(null);
  const [result, paid] = useState<Receipt>();
  const [failed, warn] = useState(false);
  const latest = useRef<Quote | undefined>(undefined);
  const pending = useRef<Settlement | undefined>(undefined);
  const reader = useRef<AbortController | undefined>(undefined);
  const writer = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    reader.current?.abort();
    writer.current?.abort();
  }, []);

  function invalidate() {
    choose(null);
    mark(true);
  }

  async function read() {
    if (reader.current || writer.current || pending.current) return;
    const controller = new AbortController();
    reader.current = controller;
    const { signal } = controller;
    try {
      const next = await boundPost("/api/billing/quote", { tableId, sessionId }, quote, context, signal);
      if (signal.aborted) return;
      if (next.number !== number || !sameVisit(target, next)) throw new Error("Wrong table");
      if (latest.current?.ready && latest.current.revision !== next.revision) invalidate();
      latest.current = next;
      show(next);
      warn(false);
      return true;
    } catch (error) {
      if (signal.aborted) return;
      const issue = staffIssue(error);
      if (issue === "conflict") transition("closed");
      else if (issue === "unavailable") warn(true);
      else lostAccess(issue);
      return false;
    } finally {
      if (reader.current === controller) reader.current = undefined;
    }
  }

  const live = useLive(read, current && stage === "review" && !result);
  const fresh = current && live.ready && ready && !failed;
  const canSettle = fresh && stage === "review" && !changed && !!snapshot?.ready &&
    (snapshot.totalSatang === 0 || !!method);

  async function submit() {
    if (writer.current || !navigator.onLine) return;
    if (!pending.current) {
      if (!snapshot || !canSettle || latest.current?.revision !== snapshot.revision) return;
      pending.current = {
        tableId, sessionId, revision: snapshot.revision, totalSatang: snapshot.totalSatang,
        method, requestId: crypto.randomUUID(),
      };
    } else if (stage !== "uncertain") return;
    reader.current?.abort();
    reader.current = undefined;
    const command = pending.current;
    const controller = new AbortController();
    writer.current = controller;
    const { signal } = controller;
    transition("sending");
    try {
      const data = await boundPost("/api/billing/settle", command, receipt, context, signal);
      if (signal.aborted) return;
      if (!reflects(command, data) || data.number !== number) throw new Error("Wrong bill");
      pending.current = undefined;
      latest.current = undefined;
      paid(data);
      transition("closed");
    } catch (error) {
      if (signal.aborted) return;
      const issue = staffIssue(error);
      if (issue === "unavailable") transition("uncertain");
      else if (issue === "conflict") {
        pending.current = undefined;
        latest.current = undefined;
        show(undefined);
        invalidate();
        transition("review");
      } else lostAccess(issue);
    } finally {
      writer.current = undefined;
    }
  }

  return {
    snapshot, method, choose, stage, result, canSettle, submit, live, fresh, failed, changed,
    review: () => { if (fresh && snapshot) mark(false); },
  };
}
