import type { z } from "zod";
import { checkBoundSession, notice as authNotice, requestAssertion, requireAssertion } from "../staff-auth/authentication";
import { contextHeader, type SessionContext } from "../staff-auth/contract";
import {
  deviceContext, deviceHeader, errorStatus, failure, managerOperation, receipts, requests,
  type DeviceContext, type Failure, type Management, type Operation,
} from "./contract";

export type Notice = Failure | "session_changed" | "device" | "unsupported" | "interrupted" | "camera" | "revoked";
class DisplayError extends Error {
  constructor(readonly code: Notice) { super(code); }
}

export function notice(error: unknown): Notice {
  if (error instanceof DisplayError) return error.code;
  const code = authNotice(error);
  return code === "logout_failed" || code === "rate_limited" ? "unavailable" : code;
}

async function post<K extends Operation>(
  op: K, input: z.input<(typeof requests)[K]>, signal: AbortSignal, context?: SessionContext | DeviceContext,
) {
  const headers = new Headers({ "content-type": "application/json" });
  if (context) headers.set(managerOperation(op) ? contextHeader : deviceHeader, context);
  const response = await fetch("/api/kitchen-devices/" + op, {
    method: "POST", headers, body: JSON.stringify(requests[op].parse(input)),
    cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(op === "pair" ? 20_000 : 12_000)]),
  });
  const value: unknown = await response.json();
  signal.throwIfAborted();
  if (!response.ok) {
    if (response.status === 409 && value && typeof value === "object" &&
        "code" in value && value.code === "session_changed") throw new DisplayError("session_changed");
    const { code } = failure.parse(value);
    throw new DisplayError(response.status === errorStatus[code] ? code : "unavailable");
  }
  return { body: receipts[op].parse(value) as z.output<(typeof receipts)[K]>, headers: response.headers };
}

export async function readDevice<K extends "pair" | "status">(
  op: K, input: z.input<(typeof requests)[K]>, signal: AbortSignal,
) {
  const { body, headers } = await post(op, input, signal);
  return { ...body, context: deviceContext.parse(headers.get(deviceHeader)) };
}

export async function send<K extends Exclude<Operation, "pair" | "status">>(
  op: K, input: z.input<(typeof requests)[K]>, signal: AbortSignal,
  context: K extends "list" | "manage-start" | "manage-finish" ? SessionContext : DeviceContext,
) {
  return (await post(op, input, signal, context)).body;
}

export async function listDevices(signal: AbortSignal) {
  const session = await checkBoundSession(signal);
  signal.throwIfAborted();
  const { items } = await send("list", {}, signal, session.context);
  return { ...session, items };
}

export async function manage(command: Management, context: SessionContext, signal: AbortSignal) {
  requireAssertion();
  const { attemptId, publicKey } = await send("manage-start", command, signal, context);
  const { credential } = await requestAssertion(publicKey, signal);
  signal.throwIfAborted();
  const result = await send("manage-finish", { attemptId, credential }, signal, context);
  if (command.action === "issue"
    ? !result.code || result.device.label !== command.label
    : result.code !== null || result.device.id !== command.deviceId) throw new DisplayError("unavailable");
  return result;
}

export async function identifyOperator(signal: AbortSignal, context: DeviceContext) {
  requireAssertion();
  const { attemptId, publicKey } = await send("start", {}, signal, context);
  const { credential } = await requestAssertion(publicKey, signal, ["hybrid", "security-key"]);
  signal.throwIfAborted();
  if (credential.authenticatorAttachment !== "cross-platform") throw new DisplayError("invalid_credential");
  return send("finish", { attemptId, credential }, signal, context);
}
