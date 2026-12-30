import "server-only";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { reply } from "../../shared/auth-gateway";
import { guestHeader, type Scope } from "./contract";

export const guestCookie = "__Host-guest-session";

// The comparison value is scoped to both the cookie and the displayed visit.
// It never grants access on its own. Rust validates the exact visit on every operation.
export function guestBinding(token: string, visit: Scope) {
  return createHmac("sha256", Buffer.from(token, "hex"))
    .update("isekai-kitchen:visit:v1:" + visit.tableId + ":" + visit.sessionId).digest("base64url");
}

export function guestBearer(request: NextRequest, id: string, visit: Scope, requireBinding = true) {
  const token = secret.safeParse(request.cookies.get(guestCookie)?.value).data;
  if (!token) return reply(id, { code: "invalid_session" }, 401);
  const marker = request.headers.get(guestHeader);
  if ((requireBinding || marker !== null) && marker !== guestBinding(token, visit)) {
    return reply(id, { code: "session_changed" }, 409);
  }
  return token;
}
