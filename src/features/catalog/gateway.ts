import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { catalogReceipt, operation, reflects, requests, state } from "./contract";

export async function forwardCatalog(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  return postAuth("catalog", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected catalog response");
      return reply(id, error, status);
    }
    if (action === "state") return reply(id, state.parse(body));
    const result = catalogReceipt.parse(body);
    if (!reflects(result, requests.command.parse(input))) {
      throw new Error("Catalog command receipt mismatch");
    }
    return reply(id, result);
  });
}
