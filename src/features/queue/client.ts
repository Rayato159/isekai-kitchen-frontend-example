import { deviceHeader, type DeviceContext } from "../kitchen-devices/contract";
import { checkBoundSession } from "../staff-auth/authentication";
import { boundPost, displayPost } from "../staff-auth/bound-client";
import { history, queue, type Command } from "./contract";

export type Display = { kind: "tablet"; context: DeviceContext; operatorId?: string };
export type Identity = Display | ({ kind: "personal" } & Awaited<ReturnType<typeof checkBoundSession>>);

export async function identify(signal: AbortSignal): Promise<Identity> {
  const session = await checkBoundSession(signal);
  signal.throwIfAborted();
  return { kind: "personal", ...session };
}

export function readQueue(identity: Identity, signal: AbortSignal) {
  return identity.kind === "personal"
    ? boundPost("/api/queue/state", {}, queue, identity.context, signal)
    : displayPost("/api/queue/device-state", {}, queue, deviceHeader, identity.context, signal);
}

export function changeLine(identity: Identity, input: Command, signal: AbortSignal) {
  if (identity.kind === "personal") return boundPost("/api/queue/command", input, queue, identity.context, signal);
  if (!identity.operatorId) throw new Error("Locked display");
  return displayPost("/api/queue/device-command", { ...input, operatorId: identity.operatorId },
    queue, deviceHeader, identity.context, signal);
}

export function readHistory(identity: Identity, before: number | undefined, signal: AbortSignal) {
  if (identity.kind === "personal") return boundPost("/api/queue/history", { before }, history, identity.context, signal);
  if (!identity.operatorId) throw new Error("Locked display");
  return displayPost("/api/queue/device-history", { before, operatorId: identity.operatorId },
    history, deviceHeader, identity.context, signal);
}
