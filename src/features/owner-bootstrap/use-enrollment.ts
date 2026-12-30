import { useEffect, useState } from "react";
import type { Progress } from "./contract";
import { checkStatus, notice, type Notice } from "./enrollment";

type Stage = "invitation" | "restoring" | Progress["status"];

export function useEnrollment(resume: boolean) {
  const [state, setState] = useState<Progress | null>(null);
  const [restoring, setRestoring] = useState(resume);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Notice | null>(null);
  const stage: Stage = state?.status ?? (restoring ? "restoring" : "invitation");
  const expiresAt = state?.expiresAt;

  useEffect(() => {
    if (busy || stage === "invitation" || stage === "completed") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const interval = 15000;
    const delay = () => {
      const remaining = expiresAt ? Date.parse(expiresAt) - Date.now() : 0;
      return remaining > 0 ? Math.min(remaining + 100, interval) : interval;
    };

    async function refresh() {
      try {
        const latest = await checkStatus(controller.signal);
        if (controller.signal.aborted) return;
        setState(latest);
        setRestoring(false);
        setMessage(current => latest.status !== stage || current === "unavailable" ? null : current);
      } catch (error) {
        if (controller.signal.aborted) return;
        const code = notice(error);
        setMessage(code);
        if (code !== "unavailable") {
          setState(null);
          setRestoring(false);
          return;
        }
      }
      timer = setTimeout(refresh, delay());
    }
    timer = setTimeout(refresh, restoring ? 0 : delay());
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [busy, stage, restoring, expiresAt]);

  async function submit(action: () => Promise<Progress>) {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      setState(await action());
    } catch (error) {
      const code = notice(error);
      if (code === "revoked" || code === "expired" || code === "invalid_session") {
        setState(null);
      } else if (state && (code === "conflict" || code === "unavailable")) {
        // A finish response may have been lost. Read the authoritative stage before retrying.
        setState(null);
        setRestoring(true);
      }
      setMessage(code);
    } finally {
      setBusy(false);
    }
  }
  return { state, stage, busy, message, submit };
}
