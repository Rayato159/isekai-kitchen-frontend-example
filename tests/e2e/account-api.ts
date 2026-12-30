import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Account, Action } from "../../src/features/staff-accounts/contract.ts";

// Simulates one staff session. Rust integration tests own policy, signatures and transactions.
type Row = Omit<Account, "actions">;
type Attempt = {
  id: string; challenge: string; session: string; actor: string;
  targetId: string; revision: number; action: Action;
};
let pending: Attempt | undefined;
let rows: Row[] = [];

export function resetAccounts() {
  pending = undefined;
  rows = (["Chef", "Admin"] as const).map(role => ({
    id: randomUUID(), name: "Fixture-" + role, role, status: "Active", kitchenAccess: role === "Chef", revision: 0,
  }));
}

function project(row: Row): Account {
  const actions: Action[] = [];
  if (row.status !== "Deactivated") {
    actions.push(row.status === "Active" ? "suspend" : "restore", "deactivate");
    if (row.status === "Active") actions.push(row.role === "Chef" ? "promote" : "demote");
    if (row.role === "Admin" && row.status === "Active") {
      actions.push(row.kitchenAccess ? "revokeKitchen" : "grantKitchen");
    }
  }
  return { ...row, actions, canRecover: row.status === "Active" };
}

function apply(row: Row, action: Action) {
  switch (action) {
    case "suspend": row.status = "Suspended"; break;
    case "restore": row.status = "Active"; break;
    case "deactivate": row.status = "Deactivated"; row.kitchenAccess = row.role === "Chef"; break;
    case "promote": row.role = "Admin"; row.kitchenAccess = false; break;
    case "demote": row.role = "Chef"; row.kitchenAccess = true; break;
    case "grantKitchen": row.kitchenAccess = true; break;
    case "revokeKitchen": row.kitchenAccess = false; break;
  }
  row.revision++;
}

const cursor = "9007199254740993"; // Larger than Number.MAX_SAFE_INTEGER.
const active = { role: "Chef", status: "Active", kitchenAccess: true };
const event = { actor: "Fixture-Admin", target: "Fixture-Chef", occurredAt: "2030-01-01T21:05:00Z" };

function matchesChallenge(encoded: string, challenge: string) {
  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString());
    return data.type === "webauthn.get" && data.challenge === challenge && data.origin === "http://localhost:13130";
  } catch {
    return false;
  }
}

export async function accounts(
  request: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, actor: string, session?: string, staffCredential?: string,
) {
  const op = request.url?.split("/").at(-1);
  const fail = (status: number, code: string) => send({ code }, status);
  if (!session || request.headers.authorization !== "Bearer " + session || mode === "revoked") {
    return fail(401, "invalid_session");
  }
  if (request.headers["x-login-client"] || actor !== "Owner") return fail(403, "forbidden");
  let body = "";
  for await (const chunk of request) body += chunk;
  const { targetId, revision, action, confirmed, attemptId, credential, before } = JSON.parse(body);
  if (op === "audit") {
    if (mode === "audit-malformed") return send({ items: [], nextBefore: "not-a-cursor" });
    if (before === undefined || mode === "audit-loop") return send({
      items: [{ ...event, id: cursor, action: "staff.suspended", from: active, to: { ...active, status: "Suspended" } }],
      nextBefore: cursor,
    });
    if (before !== cursor) return fail(400, "invalid");
    return send({
      items: [
        { ...event, id: "8", actor: "system", action: "staff.approved", occurredAt: "2030-01-01T10:00:00Z", from: null, to: null },
        { ...event, id: "7", actor: null, action: "staff.expired", occurredAt: "2030-01-01T09:30:00Z", from: null, to: null },
      ],
      nextBefore: null,
    });
  }
  if (op === "list") {
    const items = rows.map(project);
    if (mode === "accounts-malformed") return send({ items, token: "do not forward" });
    return send({ items });
  }
  if (op === "start") {
    const target = rows.find(row => row.id === targetId);
    if (!target || !project(target).actions.includes(action)) return fail(403, "forbidden");
    if (!confirmed || target.revision !== revision) return fail(409, "conflict");
    const challenge = randomBytes(32).toString("base64url");
    pending = { id: randomUUID(), session, actor, targetId, action, revision, challenge };
    return send({ attemptId: pending.id, publicKey: {
      challenge, rpId: "localhost", timeout: 120000, allowCredentials: [], userVerification: "required",
    } });
  }
  if (op !== "finish") return fail(400, "invalid");
  if (!pending || pending.id !== attemptId || session !== pending.session) return fail(422, "invalid_credential");
  const proof = pending;
  pending = undefined;
  const target = rows.find(row => row.id === proof.targetId);
  if (!target || actor !== proof.actor) return fail(403, "forbidden");
  if (mode === "accounts-expired") return fail(410, "expired");
  if (mode === "accounts-stale") target.revision++;
  if (target.revision !== proof.revision) return fail(409, "conflict");
  if (!staffCredential || credential.id !== staffCredential || !credential.response.signature ||
      !matchesChallenge(credential.response.clientDataJSON, proof.challenge)) return fail(422, "invalid_credential");
  if (mode === "accounts-mismatch") return send({ ...project(target), id: randomUUID(), revision: target.revision + 1 });
  apply(target, proof.action);
  return send(project(target));
}
