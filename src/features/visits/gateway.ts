import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { guestHeader, joined, operation, receipts, requests, sameVisit } from "./contract";
import { guestBearer, guestBinding, guestCookie } from "./guest-gateway";

export async function forwardVisit(request: NextRequest, raw: string) {
  const checked = await validateAuthRequest(request, raw, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const target = action === "call" || action === "state" ? requests[action].parse(input) : undefined;
  const bearer = target ? guestBearer(request, id, target, action !== "state")
    : action === "lookup" || action === "join" ? undefined : boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  return postAuth("visits", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Invalid visit status");
      return reply(id, error, status);
    }
    if (action === "join") {
      const { token, visit } = joined.parse(body);
      if (visit.tableId !== requests.join.parse(input).tableId) throw new Error("Unexpected table");
      const response = reply(id, { visit });
      response.cookies.set(guestCookie, token, cookieOptions);
      response.headers.set(guestHeader, guestBinding(token, visit));
      return response;
    }
    if (target && bearer) {
      const visit = receipts.state.parse(body);
      if (!sameVisit(target, visit)) throw new Error("Unexpected visit");
      const response = reply(id, visit);
      response.headers.set(guestHeader, guestBinding(bearer, target));
      return response;
    }
    return reply(id, receipts[action].parse(body));
  });
}
