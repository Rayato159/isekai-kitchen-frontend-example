import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { sessionCookie } from "../staff-auth/gateway";
import { decisionFor, detailsFor, errorFor, menu, operation, requests } from "./contract";

export async function forwardStaffAccess(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = secret.safeParse(request.cookies.get(sessionCookie)?.value).data;
  if (!bearer) return reply(id, { code: "invalid_session" }, 401);

  // This read-only gateway never writes cookies. A late denial must not erase a newer session.
  return postAuth("staff-access", checked, { bearer }, (body, status) => {
    if (status !== 200) return reply(id, errorFor(status, body), status);
    switch (action) {
      case "menu":
        return reply(id, menu.parse(body));
      case "section":
        return reply(id, detailsFor(requests.section.parse(input).section).parse(body));
      case "check":
        return reply(id, decisionFor(requests.check.parse(input).permission).parse(body));
    }
  });
}
