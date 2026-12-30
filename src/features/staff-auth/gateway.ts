import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { cookieOptions, postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { contextHeader, failure, operation, profile, requests, signedIn, signedOut, started } from "./contract";

export const sessionCookie = "__Host-staff-session";
export const attemptCookie = "__Host-staff-attempt";
const clientCookie = "__Host-staff-client";
const clear = { ...cookieOptions, maxAge: 0 };

// Stateless across BFF instances. Keep the bearer and Rust's storage digest private.
export function staffContext(bearer: string) {
  return createHmac("sha256", Buffer.from(bearer, "hex"))
    .update("isekai-kitchen:staff-accounts:display:v1").digest("base64url");
}

function lifetime(expiresAt: string, maximum: number) {
  return Math.max(0, Math.min(maximum, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));
}

function clearLogin(response: NextResponse) {
  response.cookies.set(sessionCookie, "", clear);
  response.cookies.set(attemptCookie, "", clear);
  return response;
}

export async function forwardStaffAuth(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { action, id } = checked;
  // A delayed directory recheck must not clear a newer login in another tab.
  const contextRead = action === "session" && request.headers.get(contextHeader) === "read";
  const cookie = (name: string) => secret.safeParse(request.cookies.get(name)?.value).data;
  // Client-supplied Authorization and X-Login-Client headers never reach the API.
  const bearer = action === "start" ? undefined : cookie(action === "finish" ? attemptCookie : sessionCookie);
  if (!bearer && action === "finish") return reply(id, { code: "expired" }, 410);
  if (!bearer && action === "session") return reply(id, { code: "invalid_session" }, 401);
  if (!bearer && action === "logout") return clearLogin(reply(id, { signedOut: true }));

  const client = action === "start" ? cookie(clientCookie) ?? randomBytes(32).toString("hex") : undefined;
  const response = await postAuth("staff-auth", checked, { bearer, client }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      const rejected = reply(id, error, status);
      if (status === 429) rejected.headers.set("Retry-After", "60");
      if (!contextRead && (action === "session" || action === "logout") &&
          (status === 401 || status === 410) && (error.code === "invalid_session" || error.code === "expired")) {
        rejected.cookies.set(sessionCookie, "", clear);
      }
      return rejected;
    }

    switch (action) {
      case "start": {
        const { attempt, ...options } = started.parse(body);
        const result = reply(id, options);
        result.cookies.set(attemptCookie, attempt, { ...cookieOptions, maxAge: lifetime(options.expiresAt, 120) });
        return result;
      }
      case "finish": {
        const { session, ...account } = signedIn.parse(body);
        const result = reply(id, account);
        result.cookies.set(sessionCookie, session, { ...cookieOptions, maxAge: lifetime(account.expiresAt, 4 * 3600) });
        return result;
      }
      case "session": {
        // Reading a session must never refresh its absolute deadline.
        if (!bearer) return reply(id, { code: "invalid_session" }, 401);
        const result = reply(id, profile.parse(body));
        if (contextRead) result.headers.set(contextHeader, staffContext(bearer));
        return result;
      }
      case "logout":
        return clearLogin(reply(id, signedOut.parse(body)));
    }
  });
  if (client) response.cookies.set(clientCookie, client, { ...cookieOptions, maxAge: 120 });
  if (action === "finish") response.cookies.set(attemptCookie, "", clear);
  return response;
}
