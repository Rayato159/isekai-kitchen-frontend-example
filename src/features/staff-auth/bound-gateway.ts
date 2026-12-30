import "server-only";
import type { NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { reply } from "../../shared/auth-gateway";
import { contextHeader, sessionContext } from "./contract";
import { sessionCookie, staffContext } from "./gateway";

// Only the cookie on this request can authorize the action reviewed on screen.
export function boundBearer(request: NextRequest, id: string) {
  const bearer = secret.safeParse(request.cookies.get(sessionCookie)?.value).data;
  if (!bearer) return reply(id, { code: "invalid_session" }, 401);
  const expected = sessionContext.safeParse(request.headers.get(contextHeader));
  if (!expected.success || expected.data !== staffContext(bearer)) {
    return reply(id, { code: "session_changed" }, 409);
  }
  return bearer;
}
