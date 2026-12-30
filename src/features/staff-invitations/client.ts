import type { z } from "zod";
import { sessionChanged } from "../staff-accounts/contract";
import { contextHeader, type SessionContext } from "../staff-auth/contract";
import { errorStatus, failure, receipts, requests, type Failure, type Operation } from "./contract";

export type Notice = Failure | "unsupported" | "interrupted" | "device" | "camera" | "username" | "copied" |
  "clipboard" | "nominated" | "revoked" | "rejected" | "approved" | "changed" | "scanned";

export class Problem extends Error {
  constructor(readonly code: Notice) {
    super(code);
  }
}

export function notice(error: unknown): Notice {
  if (error instanceof Problem) return error.code;
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") return "interrupted";
    if (error.name === "NotSupportedError") return "unsupported";
    return "device";
  }
  return "unavailable";
}

type Receipt<K extends Operation> = z.output<(typeof receipts)[K]>;

export async function send<K extends Operation>(action: K, input: unknown, signal: AbortSignal,
  context?: SessionContext): Promise<Receipt<K>> {
  const body = requests[action].safeParse(input);
  if (!body.success) throw new Problem("invalid");
  const response = await fetch("/api/staff-invitations/" + action, {
    method: "POST", headers: { "content-type": "application/json", ...(context && { [contextHeader]: context }) },
    body: JSON.stringify(body.data),
    cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    if (response.status === 409 && sessionChanged.safeParse(value).success) throw new Problem("changed");
    const { code } = failure.parse(value);
    throw new Problem(response.status === errorStatus[code] ? code : "unavailable");
  }
  return receipts[action].parse(value) as Receipt<K>;
}

export function requirePasskey(mode: "register" | "approve") {
  if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials ||
      typeof PublicKeyCredential.prototype.toJSON !== "function" ||
      typeof (mode === "register" ? PublicKeyCredential.parseCreationOptionsFromJSON
        : PublicKeyCredential.parseRequestOptionsFromJSON) !== "function") {
    throw new Problem("unsupported");
  }
}

export async function register(signal: AbortSignal) {
  requirePasskey("register");
  const options = await send("start", {}, signal);
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options.publicKey);
  const credential = await navigator.credentials.create({ publicKey, signal });
  if (!(credential instanceof PublicKeyCredential)) throw new Problem("interrupted");
  return send("finish", { credential: credential.toJSON() }, signal);
}

export async function approve(id: string, confirmed: boolean, signal: AbortSignal, context: SessionContext) {
  requirePasskey("approve");
  const options = await send("approval-start", { id, confirmed }, signal, context);
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options.publicKey);
  const credential = await navigator.credentials.get({ publicKey, signal });
  if (!(credential instanceof PublicKeyCredential)) throw new Problem("interrupted");
  return send("approval-finish", { id, credential: credential.toJSON() }, signal, context);
}
