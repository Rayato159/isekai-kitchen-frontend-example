import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { cookieOptions, postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { boundBearer } from "../staff-auth/bound-gateway";
import { errorStatus, exchanged, failure, operation, receipts, requests } from "./contract";

export const enrollmentCookie = "__Host-staff-enrollment";

function clear(response: NextResponse) {
  response.cookies.set(enrollmentCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
}

function matches(input: unknown, receipt: unknown) {
  if (!input || typeof input !== "object" || !receipt || typeof receipt !== "object") return false;
  if ("id" in input && "id" in receipt && input.id !== receipt.id) return false;
  if ("role" in input && "role" in receipt && input.role !== receipt.role) return false;
  if ("username" in input && "username" in receipt) {
    return String(input.username).toLowerCase() === String(receipt.username).toLowerCase();
  }
  return true;
}

export async function forwardInvitation(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const recipient = action === "start" || action === "finish" || action === "status";
  const bearer = action === "exchange" ? undefined : recipient
    ? secret.safeParse(request.cookies.get(enrollmentCookie)?.value).data
    : boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  if (!bearer && action !== "exchange") return reply(id, { code: "invalid_session" }, 401);

  return postAuth("staff-invitations", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected invitation status");
      const result = reply(id, error, status);
      return recipient && (status === 401 || status === 410) ? clear(result) : result;
    }
    if (action === "exchange") {
      const { session, ...row } = exchanged.parse(body);
      if (!matches(input, row)) throw new Error("Unexpected recipient");
      const result = reply(id, row);
      const remaining = Math.ceil((Date.parse(row.expiresAt) - Date.now()) / 1000);
      result.cookies.set(enrollmentCookie, session, { ...cookieOptions, maxAge: Math.max(0, Math.min(600, remaining)) });
      return result;
    }
    const receipt = receipts[action].parse(body);
    if (!matches(input, receipt)) throw new Error("Unexpected invitation receipt");
    const result = reply(id, receipt);
    if (action === "status" && "status" in receipt && !["Enrolling", "PendingApproval"].includes(receipt.status)) {
      clear(result);
    }
    return result;
  });
}
