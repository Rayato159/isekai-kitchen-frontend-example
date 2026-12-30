import type { z } from "zod";
import {
  checkBoundSession, notice as authenticationNotice, requestAssertion, requireAssertion,
} from "../staff-auth/authentication";
import { contextHeader, type Profile, type SessionContext } from "../staff-auth/contract";
import { RecoveryError } from "../staff-recovery/client";
import type { Reason } from "../staff-recovery/contract";
import { errorStatus, failure, receipts, requests, sessionChanged, type Account, type Action, type Audit,
  type Failure, type Operation } from "./contract";

export type Notice = Failure | "device" | "interrupted" | "unsupported" | "saved" | "changed";
export type Page = "accounts" | "audit";
type Session = { actor: Profile; context: SessionContext };
export type View = Session & (
  | { page: "accounts"; items: Account[] }
  | ({ page: "audit" } & Audit)
);
export type Review = Session & { row: Account; action: Action };
export type RecoveryReview = Session & { row: Account; action: "recover" };
export type Selection = Review | RecoveryReview;
export type Issue = RecoveryReview & { reason: Reason; identityChecked: boolean };
export type Change = Review & { confirmed: boolean };

class AccountError extends Error {
  constructor(readonly code: Failure | "changed") {
    super(code);
  }
}

export function notice(error: unknown): Notice {
  if (error instanceof AccountError || error instanceof RecoveryError) return error.code;
  const code = authenticationNotice(error);
  return code === "logout_failed" || code === "rate_limited" ? "unavailable" : code;
}

async function send<K extends Operation>(operation: K, input: unknown, context: SessionContext, signal: AbortSignal) {
  const response = await fetch("/api/staff-accounts/" + operation, {
    method: "POST", headers: { "content-type": "application/json", [contextHeader]: context },
    body: JSON.stringify(requests[operation].parse(input)),
    cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  const value: unknown = await response.json();
  if (!response.ok) {
    if (response.status === 409 && sessionChanged.safeParse(value).success) throw new AccountError("changed");
    const { code } = failure.parse(value);
    throw new AccountError(response.status === errorStatus[code] ? code : "unavailable");
  }
  return receipts[operation].parse(value) as z.output<(typeof receipts)[K]>;
}

export function sameSession(a: Session, b: Session) {
  return a.context === b.context && a.actor.name === b.actor.name &&
    a.actor.role === b.actor.role && a.actor.expiresAt === b.actor.expiresAt;
}

export async function load(page: Page, signal: AbortSignal, older?: Extract<View, { page: "audit" }>): Promise<View> {
  const session = await checkBoundSession(signal);
  signal.throwIfAborted();
  if (session.actor.role !== "Owner") throw new AccountError("forbidden");
  if (page === "accounts") {
    const { items } = await send("list", {}, session.context, signal);
    return { page, ...session, items };
  }
  if (older && !sameSession(older, session)) throw new AccountError("changed");
  const before = older?.nextBefore;
  const result = await send("audit", before ? { before } : {}, session.context, signal);
  const items = before && older ? [...older.items, ...result.items] : result.items;
  return { page, ...session, items, nextBefore: result.nextBefore };
}

export async function change({ row, action, context, confirmed }: Change, signal: AbortSignal) {
  requireAssertion();
  const { publicKey, attemptId } = await send("start", {
    targetId: row.id, revision: row.revision, action, confirmed,
  }, context, signal);
  signal.throwIfAborted();
  const { credential } = await requestAssertion(publicKey, signal);
  signal.throwIfAborted();
  const updated = await send("finish", { attemptId, credential }, context, signal);
  if (updated.id !== row.id || updated.revision <= row.revision) throw new AccountError("conflict");
}
