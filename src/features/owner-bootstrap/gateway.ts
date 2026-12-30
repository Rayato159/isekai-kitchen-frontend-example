import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { cookieOptions, postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { completed, creation, exchanged, failure, operation, progress, requests, type Failure } from "./contract";

export const sessionCookie = "__Host-owner-enrollment";
const responses = { start: creation, finish: completed, status: progress };

export async function forwardEnrollment(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action } = checked;
  const error = (code: Failure, status: number) => {
    const response = reply(id, { code }, status);
    if (code === "invalid_session" || code === "revoked" || code === "expired") {
      response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    }
    return response;
  };
  const bearer = action === "exchange" ? undefined : secret.safeParse(request.cookies.get(sessionCookie)?.value).data;
  if (action !== "exchange" && !bearer) return error("invalid_session", 401);

  return postAuth("owner-bootstrap", checked, { bearer }, (body, status) => {
    if (status !== 200) return error(failure.parse(body).code, status);
    if (action === "exchange") {
      const { session, ...state } = exchanged.parse(body);
      const response = reply(id, state);
      // The API enforces the deadline. Allow a last status check if the finish response was lost.
      const ttl = Math.ceil((Date.parse(state.expiresAt) - Date.now()) / 1000);
      response.cookies.set(sessionCookie, session, { ...cookieOptions, maxAge: Math.min(600, Math.max(0, ttl)) + 15 });
      return response;
    }
    const state = responses[action].parse(body);
    const response = reply(id, state);
    if ("status" in state && state.status === "completed") {
      response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    }
    return response;
  });
}
