import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { sameVisit } from "../visits/contract";
import { operation, quote, receipt, reflects, requests } from "./contract";

export async function forwardBilling(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  return postAuth("billing", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected billing response");
      return reply(id, error, status);
    }
    if (action === "quote") {
      const value = quote.parse(body);
      if (!sameVisit(requests.quote.parse(input), value)) throw new Error("Quote scope mismatch");
      return reply(id, value);
    }
    const result = receipt.parse(body);
    if (!reflects(requests.settle.parse(input), result)) throw new Error("Settlement receipt mismatch");
    return reply(id, result);
  });
}
