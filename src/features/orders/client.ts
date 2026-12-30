import { guestHeader, sameVisit, type GuestContext, type Scope } from "../visits/contract";
import { placement, reflects, state, type Command, type Placement, type Snapshot } from "./contract";

type Failure = "expired" | "conflict" | "invalid" | "uncertain";
type Result<T> = { ok: true; data: T } | { ok: false; reason: Failure };

export async function requestOrders(data: Command, context: GuestContext, signal: AbortSignal): Promise<Result<Placement>>;
export async function requestOrders(data: Scope, context: GuestContext, signal: AbortSignal): Promise<Result<Snapshot>>;
export async function requestOrders(data: Command | Scope, context: GuestContext, signal: AbortSignal): Promise<Result<Snapshot>> {
  const placing = "requestId" in data;
  try {
    const response = await fetch("/api/orders/" + (placing ? "place" : "state"), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { "content-type": "application/json", [guestHeader]: context },
      body: JSON.stringify(data), signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    const body = await response.json();
    if (response.status === 200) {
      if (placing) {
        const result = placement.parse(body);
        if (reflects(data, result)) return { ok: true, data: result };
      } else {
        const result = state.parse(body);
        if (sameVisit(data, result)) return { ok: true, data: result };
      }
    }
    if ([401, 403, 410].includes(response.status) ||
      (response.status === 409 && body?.code === "session_changed")) return { ok: false, reason: "expired" };
    if (response.status === 409 && body?.code === "conflict") return { ok: false, reason: "conflict" };
    if (response.status === 400 && body?.code === "invalid") return { ok: false, reason: "invalid" };
  } catch {
    // Network loss, timeout and an unverified response can all follow a successful commit.
  }
  return { ok: false, reason: "uncertain" };
}
