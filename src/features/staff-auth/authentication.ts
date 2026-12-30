import type { z } from "zod";
import {
  challenge, contextHeader, failure, profile, requests, sessionContext, signedOut, type Failure, type Operation,
} from "./contract";

export type Notice = Failure | "unsupported" | "interrupted" | "device" | "logout_failed";

class AuthError extends Error {
  constructor(readonly code: Notice) {
    super(code);
  }
}

export function notice(error: unknown): Notice {
  return error instanceof AuthError ? error.code : "unavailable";
}

async function post<T>(action: Operation, body: unknown, schema: z.ZodType<T>, signal: AbortSignal,
  headers: Record<string, string> = {}) {
  const response = await fetch("/api/staff-auth/" + action, {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body), cache: "no-store", redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  const data: unknown = await response.json();
  if (!response.ok) throw new AuthError(failure.parse(data).code);
  return { value: schema.parse(data), headers: response.headers };
}

export function requireAssertion() {
  if (!window.isSecureContext || !window.PublicKeyCredential ||
      typeof PublicKeyCredential.parseRequestOptionsFromJSON !== "function" ||
      typeof PublicKeyCredential.prototype.toJSON !== "function" || !navigator.credentials?.get) {
    throw new AuthError("unsupported");
  }
}

export async function requestAssertion(options: z.output<typeof challenge>["publicKey"], signal: AbortSignal,
  hints?: string[]) {
  const parsed = PublicKeyCredential.parseRequestOptionsFromJSON(options);
  const publicKey = hints ? { ...parsed, hints } : parsed;
  let proof: z.output<typeof requests.finish> | undefined;
  try {
    const assertion = await navigator.credentials.get({ publicKey, signal });
    if (assertion instanceof PublicKeyCredential) {
      proof = requests.finish.safeParse({ credential: assertion.toJSON() }).data;
    }
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === "NotAllowedError" || error.name === "AbortError") throw new AuthError("interrupted");
      if (error.name === "TimeoutError") throw new AuthError("expired");
      if (error.name === "NotSupportedError") throw new AuthError("unsupported");
    }
    throw new AuthError("device");
  }
  if (!proof) throw new AuthError("device");
  return proof;
}

export async function login(signal: AbortSignal) {
  requireAssertion();
  const { value: options } = await post("start", {}, challenge, signal);
  const proof = await requestAssertion(options.publicKey, signal);
  return (await post("finish", proof, profile, signal)).value;
}

export async function checkSession(signal: AbortSignal) {
  return (await post("session", {}, profile, signal)).value;
}

export async function checkBoundSession(signal: AbortSignal) {
  const { value: actor, headers } = await post("session", {}, profile, signal, { [contextHeader]: "read" });
  return { actor, context: sessionContext.parse(headers.get(contextHeader)) };
}

export async function logout(signal: AbortSignal) {
  return (await post("logout", {}, signedOut, signal)).value;
}
