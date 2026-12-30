import type { z } from "zod";
import { sessionChanged, type Account } from "../staff-accounts/contract";
import { checkBoundSession, requestAssertion, requireAssertion } from "../staff-auth/authentication";
import { contextHeader, type SessionContext } from "../staff-auth/contract";
import {
  errorStatus, failure, receipts, recoveryContext, recoveryHeader, requests,
  type Failure, type Operation, type Reason,
} from "./contract";

export class RecoveryError extends Error {
  constructor(readonly code: Failure | "changed" | "interrupted" | "unsupported" | "device") {
    super(code);
  }
}

async function send<K extends Operation>(
  operation: K, input: unknown, signal: AbortSignal, extra: Record<string, string> = {},
) {
  const body = requests[operation].safeParse(input);
  if (!body.success) throw new RecoveryError("invalid");
  const response = await fetch("/api/staff-recovery/" + operation, {
    method: "POST", headers: { "content-type": "application/json", ...extra },
    body: JSON.stringify(body.data), cache: "no-store", redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  const value: unknown = await response.json();
  signal.throwIfAborted();
  if (!response.ok) {
    if (response.status === 409 && sessionChanged.safeParse(value).success) throw new RecoveryError("changed");
    const { code } = failure.parse(value);
    throw new RecoveryError(response.status === errorStatus[code] ? code : "unavailable");
  }
  const receipt = receipts[operation].parse(value) as z.output<(typeof receipts)[K]>;
  return { receipt, headers: response.headers };
}

export async function issue(row: Account, reason: Reason, identityChecked: boolean, context: SessionContext, signal: AbortSignal) {
  if (!row.canRecover || !identityChecked) throw new RecoveryError("forbidden");
  requireAssertion();
  const bound = { [contextHeader]: context };
  const { receipt: challenge } = await send("issue-start", {
    targetId: row.id, revision: row.revision, reason, identityChecked,
  }, signal, bound);
  const { credential } = await requestAssertion(challenge.publicKey, signal);
  signal.throwIfAborted();
  const { receipt } = await send("issue-finish", { attemptId: challenge.attemptId, credential }, signal, bound);
  // A response may arrive after another tab has signed in with a different account.
  const session = await checkBoundSession(signal);
  if (session.context !== context) throw new RecoveryError("changed");
  return receipt;
}

export async function recover(form: HTMLFormElement, signal: AbortSignal, registering: (deadline: string) => void) {
  const fields = new FormData(form);
  form.reset();
  if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials?.create ||
      typeof PublicKeyCredential.parseCreationOptionsFromJSON !== "function" ||
      typeof PublicKeyCredential.prototype.toJSON !== "function") throw new RecoveryError("unsupported");
  const { receipt, headers } = await send("start", {
    code: fields.get("code"), username: fields.get("username"), password: fields.get("password") || undefined,
  }, signal);
  const marker = recoveryContext.parse(headers.get(recoveryHeader));
  registering(receipt.expiresAt);
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(receipt.publicKey);
  publicKey.timeout = Math.min(publicKey.timeout ?? 120_000, 120_000, Date.parse(receipt.expiresAt) - Date.now());
  if (publicKey.timeout <= 0) throw new RecoveryError("expired");
  let credential;
  try {
    credential = await navigator.credentials.create({ publicKey, signal });
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === "NotAllowedError" || error.name === "AbortError") throw new RecoveryError("interrupted");
      if (error.name === "TimeoutError") throw new RecoveryError("expired");
    }
    throw new RecoveryError("device");
  }
  signal.throwIfAborted();
  if (!(credential instanceof PublicKeyCredential)) throw new RecoveryError("interrupted");
  await send("finish", { credential: credential.toJSON() }, signal, { [recoveryHeader]: marker });
}
