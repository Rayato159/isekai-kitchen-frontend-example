import type { z } from "zod";
import { guestContext, guestHeader, receipts, requests, type GuestContext } from "./contract";

export type GuestError = "invalid" | "expired" | "unavailable";
type Operation = "join" | "lookup" | "state" | "call";

export async function guestRequest<K extends Operation>(op: K, data: z.input<(typeof requests)[K]>,
  signal: AbortSignal, context?: GuestContext) {
  const headers = new Headers({ "content-type": "application/json" });
  if (context) headers.set(guestHeader, context);
  const response = await fetch("/api/visits/" + op, {
    method: "POST", headers, cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    body: JSON.stringify(requests[op].parse(data)),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  const body: unknown = await response.json();
  signal.throwIfAborted();
  if (!response.ok) {
    if (op === "join" && (response.status === 422 || response.status === 409)) throw new Error("invalid");
    if ([401, 403, 409, 410].includes(response.status)) throw new Error("expired");
    throw new Error("unavailable");
  }
  const value = receipts[op].parse(body) as z.output<(typeof receipts)[K]>;
  return { value, marker: response.headers.get(guestHeader) };
}

export function readContext(value: string | null) {
  return guestContext.parse(value);
}

export function warning(error: unknown): GuestError {
  if (error instanceof Error && (error.message === "invalid" || error.message === "expired")) return error.message;
  return "unavailable";
}
