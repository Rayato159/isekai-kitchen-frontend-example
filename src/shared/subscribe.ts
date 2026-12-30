import { orderSignals } from "./order-events";

export type Subscription = {
  route: "/api/orders/events" | "/api/queue/events" | "/api/queue/device-events";
  header: "x-staff-context" | "x-kitchen-context" | "x-guest-context";
  context: string;
  body: string;
};

// POST permits the same bound headers as a snapshot, even for tablets.
// Disconnects leave the existing visibility-aware read loop running.
export function subscribe(scope: Subscription, invalidate: () => void) {
  let stopped = false;
  let active: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 1000;

  async function connect() {
    if (stopped || document.hidden || !navigator.onLine) return;
    const controller = new AbortController();
    active = controller;
    const watchdog = () => setTimeout(() => controller.abort(), 25_000);
    let deadline = watchdog();
    let ready = false;
    try {
      const response = await fetch(scope.route, {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "content-type": "application/json", accept: "text/event-stream", [scope.header]: scope.context },
        body: scope.body, signal: controller.signal,
      });
      if (response.status !== 200 || !response.body ||
        response.headers.get("content-type")?.split(";")[0].trim() !== "text/event-stream") {
        await response.body?.cancel();
        if ([401, 403, 409, 410].includes(response.status) && !stopped) invalidate();
        return;
      }
      const reader = response.body.pipeThrough(orderSignals()).getReader();
      while (!controller.signal.aborted && !stopped) {
        const { value, done } = await reader.read();
        if (done || stopped || controller.signal.aborted) break;
        clearTimeout(deadline);
        deadline = watchdog();
        if (value === "ready") ready = true;
        if (value !== "ping") invalidate();
      }
    } catch {
      // A malformed event, lost connection or stale stream cannot authorize any work.
    } finally {
      clearTimeout(deadline);
      controller.abort();
      if (!stopped) {
        if (ready) invalidate();
        if (ready) delay = 1000;
        retry = setTimeout(connect, delay + Math.random() * 400);
        delay = Math.min(delay * 2, 30_000);
      }
    }
  }
  void connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    active?.abort();
  };
}
