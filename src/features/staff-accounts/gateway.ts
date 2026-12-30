import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { boundBearer } from "../staff-auth/bound-gateway";
import { audit, earlier, errorStatus, failure, operation, receipts, requests } from "./contract";

export async function forwardStaffAccounts(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;

  return postAuth("staff-accounts", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected account response");
      return reply(id, error, status);
    }
    if (action === "audit") {
      const { before } = requests.audit.parse(input);
      const page = audit.parse(body);
      if (before && page.items.length && !earlier(page.items[0].id, before)) {
        throw new Error("Unexpected audit cursor");
      }
      return reply(id, page);
    }
    return reply(id, receipts[action].parse(body));
  });
}
