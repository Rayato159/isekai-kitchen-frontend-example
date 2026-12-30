import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Item } from "../../src/features/staff-invitations/contract.ts";

// One invitation per scenario. Rust integration tests verify signatures and database transitions.
let item: Item | undefined;
let token: string | undefined;
let enrollment: string | undefined;
let challenge: string | undefined;

export function resetInvitations() {
  item = token = enrollment = challenge = undefined;
}

function consumesChallenge(encoded: string, type: "webauthn.create" | "webauthn.get") {
  const expected = challenge;
  challenge = undefined;
  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString());
    return !!expected && data.challenge === expected && data.type === type && data.origin === "http://localhost:13130";
  } catch {
    return false;
  }
}

export async function invitations(
  request: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, permissions: string[], session?: string, staffCredential?: string,
) {
  const action = request.url?.split("/").at(-1);
  const bearer = request.headers.authorization;
  const fail = (status: number, code: string) => send({ code }, status);
  if (request.headers["x-login-client"]) return fail(403, "forbidden");
  let body = "";
  for await (const chunk of request) body += chunk;
  const { username, role, token: supplied, credential, id, confirmed } = JSON.parse(body);
  if (action === "exchange") {
    if (bearer || !item || item.status !== "Invited" || username !== item.username || !token || supplied !== token) {
      return fail(409, "conflict");
    }
    token = undefined;
    enrollment = randomBytes(32).toString("hex");
    item.status = "Enrolling";
    return send({ ...item, session: enrollment });
  }
  if (action === "status" || action === "start" || action === "finish") {
    if (!item || !enrollment || bearer !== "Bearer " + enrollment) return fail(401, "invalid_session");
    if (mode === "invite-expired") return fail(410, "expired");
    if (action === "status") return send(item);
    if (item.status !== "Enrolling") return fail(409, "conflict");
    if (action === "start") {
      challenge = randomBytes(32).toString("base64url");
      return send({ publicKey: {
        challenge, rp: { id: "localhost", name: "Kitchen fixture" },
        user: { id: randomBytes(16).toString("base64url"), name: item.username, displayName: item.username },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { userVerification: "required", residentKey: "required", requireResidentKey: true },
        extensions: { credProps: true },
      } });
    }
    if (!consumesChallenge(credential?.response?.clientDataJSON, "webauthn.create") ||
        !credential.response.attestationObject || !credential.id || credential.id === staffCredential) {
      return fail(422, "invalid_credential");
    }
    item.status = "PendingApproval";
    return send(item);
  }
  if (!session || bearer !== "Bearer " + session || mode === "revoked") return fail(401, "invalid_session");
  if (!permissions.length) return fail(403, "forbidden");
  const canInvite = (role: string) => permissions.includes(role.toLowerCase() + ".invite");
  if (action === "list") {
    if (mode === "invite-malformed") return send({ permissions, items: [], token: "do not forward" });
    const open = item && ["Nominated", "Invited", "Enrolling", "PendingApproval"].includes(item.status);
    return send({ permissions, items: item && open && canInvite(item.role) ? [item] : [] });
  }
  if (action === "nominate") {
    item = { id: randomUUID(), role: "Chef", username, status: "Nominated", expiresAt: null };
    return send(item);
  }
  if (action === "issue") {
    if (!canInvite(role)) return fail(403, "forbidden");
    const nomination = item?.status === "Nominated" && item.username === username && role === "Chef";
    item = {
      id: nomination && item ? item.id : randomUUID(), username, role, status: "Invited",
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    };
    token = randomBytes(32).toString("hex");
    return send({ ...item, token });
  }
  if (!item || id !== item.id || !canInvite(item.role)) return fail(403, "forbidden");
  if (action === "revoke") {
    item.status = item.status === "PendingApproval" ? "Rejected" : "Revoked";
    token = challenge = undefined;
    return send(item);
  }
  if (item.status !== "PendingApproval") return fail(409, "conflict");
  if (action === "approval-start" && confirmed === true) {
    challenge = randomBytes(32).toString("base64url");
    return send({ publicKey: {
      challenge, rpId: "localhost", timeout: 120000, allowCredentials: [], userVerification: "required",
    } });
  }
  if (action === "approval-finish") {
    if (!consumesChallenge(credential?.response?.clientDataJSON, "webauthn.get") ||
        !credential.response.signature || !staffCredential || credential.id !== staffCredential) {
      return fail(422, "invalid_credential");
    }
    item.status = "Active";
    return send(item);
  }
  return fail(400, "invalid");
}
