import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { sales } from "./sales-api.ts";
import { billing, resetBilling } from "./billing-api.ts";
import { queue, resetQueue } from "./queue-api.ts";
import { catalog, photos, resetCatalog } from "./catalog-api.ts";
import { invitations, resetInvitations } from "./invitation-api.ts";
import { accounts, resetAccounts } from "./account-api.ts";
import { kitchen, resetKitchen } from "./kitchen-api.ts";
import { recovery, resetRecovery } from "./recovery-api.ts";
import { floor, resetFloor } from "./floor-api.ts";
import { visits, resetVisits } from "./visits-api.ts";
import { orders, resetOrders } from "./orders-api.ts";

// Checks the transport contract. Only the separate Rust integration verifies the signature.
let attempt: string | undefined;
let session: string | undefined;
let expiresAt: string;
let previousClient: string | undefined;
let credentialId: string | undefined;

export function resetStaff() {
  attempt = session = previousClient = credentialId = undefined;
  resetInvitations();
  resetAccounts();
  resetKitchen();
  resetRecovery();
  resetFloor();
  resetBilling();
  resetQueue();
  resetCatalog();
  resetVisits();
  resetOrders();
}

export async function staff(request: IncomingMessage, response: ServerResponse, mode: string) {
  const action = request.url?.split("/").at(-1);
  const send = (body: unknown, code = 200) => {
    response.writeHead(code, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const access = request.url?.startsWith("/api/v1/staff-access/");
  const reject = (code: string, status = 401) => send(access ? { code } : { code, internal: "do not forward" }, status);
  // The browser's display context must terminate at the BFF.
  if (request.method !== "POST" || request.headers.origin !== "http://localhost:13130" ||
      request.headers["x-staff-context"] !== undefined) {
    return reject("forbidden", 403);
  }

  const client = request.headers["x-login-client"];
  const bearer = request.headers.authorization;
  const role = mode === "chef" ? "Chef" : mode.startsWith("admin") ? "Admin" : "Owner";
  if (request.url?.startsWith("/api/v1/photos/")) {
    return photos(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/sales/")) {
    return sales(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/billing/")) {
    return billing(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/queue/")) {
    return queue(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/catalog/")) {
    return catalog(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/visits/")) {
    return visits(request, send, role, session);
  }
  if (request.url?.startsWith("/api/v1/orders/")) {
    return orders(request, send, mode);
  }
  if (request.url?.startsWith("/api/v1/floor/")) {
    return floor(request, send, mode, role, session);
  }
  if (request.url?.startsWith("/api/v1/staff-recovery/")) {
    return recovery(request, send, mode, role, session, credentialId);
  }
  if (request.url?.startsWith("/api/v1/kitchen-devices/")) {
    return kitchen(request, send, mode, role, session, credentialId);
  }
  const team = role === "Owner"
    ? ["chef.nominate", "chef.invite", "chef.approve", "admin.invite", "admin.approve"] : [];
  if (request.url?.startsWith("/api/v1/staff-invitations/")) {
    return invitations(request, send, mode, team, session, credentialId);
  }
  if (request.url?.startsWith("/api/v1/staff-accounts/")) {
    return accounts(request, send, mode, role, session, credentialId);
  }
  if (action === "start") {
    if (bearer || typeof client !== "string" || !/^[a-f0-9]{64}$/.test(client) || client === "0".repeat(64)) {
      return reject("forbidden", 403);
    }
    if (mode === "limited" && previousClient === client) return reject("rate_limited", 429);
    previousClient = client;
    attempt = randomBytes(32).toString("hex");
    return send({
      attempt, internal: "hidden", expiresAt: new Date(Date.now() + 120_000).toISOString(),
      publicKey: {
        challenge: randomBytes(32).toString("base64url"), rpId: "localhost", timeout: 120000,
        allowCredentials: [], userVerification: "required",
      },
    });
  }
  if (client) return reject("forbidden", 403);
  if (action === "finish") {
    if (!attempt || bearer !== "Bearer " + attempt) return reject("expired", 410);
    attempt = undefined;
    let data = "";
    for await (const chunk of request) data += chunk;
    const credential = JSON.parse(data).credential;
    if (!credential?.response?.signature || !credential?.response?.userHandle || mode === "inactive") {
      return reject("invalid_credential");
    }
    if (mode === "attempt-expired") return reject("expired", 410);
    credentialId = credential.id;
    session = randomBytes(32).toString("hex");
    // A second session can have an identical profile, down to the expiry.
    if (mode !== "repeat-owner") expiresAt = new Date(Date.now() + 14_400_000).toISOString();
  }
  if (!session || bearer !== "Bearer " + session && action !== "finish" || mode === "revoked") {
    return reject("invalid_session");
  }
  if (action === "logout") {
    if (mode === "logout-offline") return reject("unavailable", 503);
    session = undefined;
    return send({ signedOut: true, internal: "hidden" });
  }
  const profile = { name: "Test " + role.toLowerCase(), role, expiresAt };
  if (!access) return send({ ...profile, session, internal: "hidden" });

  const grants: Record<string, string[]> = {};
  if (role !== "Chef") {
    grants.tables = ["tables.manage", "payments.collect"];
    grants.catalog = ["catalog.manage"];
    grants.sales = ["sales.view"];
    grants.store = ["store.manage"];
  }
  if (role === "Chef" || mode === "admin-kitchen") {
    grants.kitchen = ["kitchen.accept", "kitchen.complete", "kitchen.cancel"];
    grants.history = ["kitchen.history"];
  }
  if (role === "Owner") {
    grants.team = team;
    grants.accounts = ["chef.suspend", "admin.suspend", "staff.changeRole"];
    grants.audit = ["audit.view"];
  }

  let data = "";
  for await (const chunk of request) data += chunk;
  const { section, permission, targetId } = JSON.parse(data);
  if (mode === "access-offline") return reject("unavailable", 503);
  if (action === "menu") {
    if (mode === "malformed-menu") return send({ ...profile, sections: ["unknown"], internal: "hidden" });
    return send({ ...profile, sections: mode === "empty-access" ? [] : Object.keys(grants) });
  }
  if (action === "section") {
    if (!Object.hasOwn(grants, section) || mode === "section-forbidden") return reject("forbidden", 403);
    if (mode === "swapped-section") return send({ section, permissions: ["audit.view"] });
    return send({ section, permissions: grants[section] });
  }
  if (action === "check") {
    if (!Object.values(grants).flat().includes(permission)) return reject("forbidden", 403);
    if (permission === "chef.suspend" && targetId !== "d1d04a5a-1486-49ce-b5dd-b5ae63948c33") {
      return reject("forbidden", 403);
    }
    if (mode === "swapped-check") return send({ permission: "audit.view", requiresReauthentication: false });
    return send({ permission, requiresReauthentication: permission === "chef.suspend" });
  }
  return reject("invalid", 400);
}
