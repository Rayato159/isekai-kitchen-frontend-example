import "server-only";
import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { cookieOptions, postAuth, recoveryCookie, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { contextHeader, sessionContext } from "../staff-auth/contract";
import { sessionCookie, staffContext } from "../staff-auth/gateway";
import { errorStatus, failure, operation, receipts, recoveryContext, recoveryHeader, requests, started } from "./contract";

function binding(token: string) {
  return createHmac("sha256", Buffer.from(token, "hex"))
    .update("isekai-kitchen:staff-recovery:registration:v1").digest("base64url");
}

export async function forwardRecovery(request: NextRequest, raw: string) {
  const checked = await validateAuthRequest(request, raw, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action } = checked;
  if ((action === "start" || action === "finish") && request.cookies.has(sessionCookie)) {
    return reply(id, { code: "session_changed" }, 409);
  }
  let bearer: string | undefined;
  if (action !== "start") {
    const issuer = action !== "finish";
    bearer = secret.safeParse(request.cookies.get(issuer ? sessionCookie : recoveryCookie)?.value).data;
    if (!bearer) return reply(id, { code: "invalid_session" }, 401);
    const marker = issuer
      ? sessionContext.safeParse(request.headers.get(contextHeader)).data
      : recoveryContext.safeParse(request.headers.get(recoveryHeader)).data;
    if (marker !== (issuer ? staffContext(bearer) : binding(bearer))) {
      return reply(id, { code: "session_changed" }, 409);
    }
  }
  return postAuth("staff-recovery", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected recovery status");
      return reply(id, error, status);
    }
    if (action === "start") {
      const { token, ...options } = started.parse(body);
      const ttl = Math.ceil((Date.parse(options.expiresAt) - Date.now()) / 1000);
      if (ttl <= 0) return reply(id, { code: "expired" }, 410);
      const result = reply(id, options);
      result.headers.set(recoveryHeader, binding(token));
      result.cookies.set(recoveryCookie, token, { ...cookieOptions, maxAge: Math.min(120, ttl) });
      return result;
    }
    // PostgreSQL consumed the registration. A delayed Set-Cookie here would
    // delete another tab's fresh registration. The cookie expires within 120s.
    return reply(id, receipts[action].parse(body));
  });
}
