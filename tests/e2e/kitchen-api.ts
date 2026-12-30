import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

// One active display and a pending replacement. Rust tests verify signatures and locking.
type Device = {
  id: string; label: string; status: "Pending" | "Active" | "Revoked"; expiresAt: string; pairBy: string;
};
type Attempt = { id: string; challenge: string; session: string };
type Command = { action: "issue"; label: string } | { action: "revoke"; deviceId: string };
type Operator = { id: string; name: string; idleUntil: string };
let device: Device | undefined;
let pendingDevice: Device | undefined;
let pairing: string | undefined;
let token: string | undefined;
let ownerProof: (Attempt & Command) | undefined;
let operatorProof: Attempt | undefined;
let operator: Operator | undefined;
const operators = new Map<string, string>();

export function deviceAccess(header: string | undefined, id: unknown, readOnly: boolean) {
  if (!device || !token || header !== "Bearer " + token || device.status !== "Active") return false;
  if (readOnly) return true;
  return !!operator && id === operator.id && Date.parse(operator.idleUntil) > Date.now();
}

export function resetKitchen() {
  device = pendingDevice = pairing = token = ownerProof = operatorProof = operator = undefined;
  operators.clear();
}

const proof = (session: string) => ({
  session, id: randomUUID(), challenge: randomBytes(32).toString("base64url"),
});
const options = (attempt: Attempt) => ({
  attemptId: attempt.id,
  publicKey: {
    challenge: attempt.challenge, rpId: "localhost", timeout: 120_000,
    userVerification: "required", allowCredentials: [],
  },
});

function matchesChallenge(encoded: string, expected: string) {
  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString());
    return data.type === "webauthn.get" && data.origin === "http://localhost:13130" && data.challenge === expected;
  } catch {
    return false;
  }
}

export async function kitchen(
  request: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string, ownerKey?: string,
) {
  const op = request.url?.split("/").at(-1);
  const fail = (status: number, code: string) => send({ code }, status);
  const auth = request.headers.authorization;
  if (request.headers["x-login-client"] || request.headers["x-kitchen-context"]) return fail(403, "forbidden");
  let body = "";
  for await (const chunk of request) body += chunk;
  const command = JSON.parse(body);
  const { credential, attemptId, operatorId } = command;
  const valid = (attempt: Attempt, bearer: string) => attempt.session === bearer && attempt.id === attemptId &&
    credential?.response?.signature && matchesChallenge(credential.response.clientDataJSON, attempt.challenge);
  const now = Date.now() + (mode === "kitchen-later" ? 30_000 : 0);
  const after = (seconds: number) => new Date(now + seconds * 1000).toISOString();
  if (op === "list" || op === "manage-start" || op === "manage-finish") {
    if (!session || auth !== "Bearer " + session || mode === "revoked") return fail(401, "invalid_session");
    if (role !== "Owner") return fail(403, "forbidden");
    if (op === "list") {
      if (mode === "kitchen-malformed") return send({ items: [], code: "unexpected field" });
      return send({ items: [pendingDevice, device].filter(Boolean) });
    }
    if (op === "manage-start") {
      const pending: Attempt & Command = { ...command, ...proof(session) };
      ownerProof = pending;
      return send(options(pending));
    }
    const pending = ownerProof;
    ownerProof = undefined;
    if (!pending || !valid(pending, session) || !ownerKey || ownerKey !== credential.id) {
      return fail(422, "invalid_credential");
    }
    if (pending.action === "issue") {
      pendingDevice = { id: randomUUID(), label: pending.label, status: "Pending", expiresAt: after(43_200), pairBy: after(600) };
      pairing = randomBytes(32).toString("hex");
      return send({ device: pendingDevice, code: pairing });
    }
    if (pendingDevice && pending.deviceId === pendingDevice.id) {
      pendingDevice.status = "Revoked";
      pairing = undefined;
      return send({ device: pendingDevice, code: null });
    }
    if (!device || pending.deviceId !== device.id) return fail(409, "conflict");
    device.status = "Revoked";
    token = operatorProof = operator = undefined;
    return send({ device, code: null });
  }
  if (op === "pair") {
    if (auth) return fail(403, "forbidden");
    if (!pendingDevice || !pairing || command.code !== pairing) return fail(409, "conflict");
    if (now >= Date.parse(pendingDevice.pairBy) || mode === "kitchen-pair-expired") return fail(410, "expired");
    device = pendingDevice;
    pendingDevice = pairing = operatorProof = operator = undefined;
    device.status = "Active";
    token = randomBytes(32).toString("hex");
    return send({ token, device });
  }
  if (!device || !token || auth !== "Bearer " + token) return fail(401, "invalid_session");
  if (now >= Date.parse(device.expiresAt) || mode === "kitchen-expired") return fail(410, "expired");
  const station = (actor?: Operator) => ({
    device, operator: actor ? { name: actor.name, role: "Chef", idleUntil: actor.idleUntil } : null,
  });
  if (operator && (now >= Date.parse(operator.idleUntil) || mode === "kitchen-idle")) operator = undefined;
  if (op === "status") return send(station(operator?.id === operatorId ? operator : undefined));
  if (op === "leave") {
    device.status = "Revoked";
    token = operator = operatorProof = undefined;
    return send({ left: true });
  }
  if (op === "start") {
    operator = undefined;
    operatorProof = proof(token);
    return send(options(operatorProof));
  }
  if (op === "finish") {
    const pending = operatorProof;
    operatorProof = undefined;
    if (!pending || !valid(pending, token) || credential.authenticatorAttachment !== "cross-platform") {
      return fail(422, "invalid_credential");
    }
    if (mode === "kitchen-denied") return fail(403, "forbidden");
    const name = operators.get(credential.id) ?? "Fixture cook " + (operators.size + 1);
    operators.set(credential.id, name);
    operator = { id: randomUUID(), name, idleUntil: after(120) };
    return send({ operatorId: operator.id, station: station(operator) });
  }
  if (!operator || operator.id !== operatorId) return fail(409, "conflict");
  if (op === "activity") operator.idleUntil = after(120);
  else if (op === "lock") operator = undefined;
  else return fail(400, "invalid");
  return send(station(operator));
}
