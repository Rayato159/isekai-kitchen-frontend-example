import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { operation, receipt, report, requests, shifts } from "./contract";

export async function forwardSales(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  return postAuth("sales", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected sales response");
      return reply(id, error, status);
    }
    if (action === "receipt") {
      const value = receipt.parse(body);
      if (value.billId !== requests.receipt.parse(input).billId) throw new Error("Receipt mismatch");
      return reply(id, value);
    }
    if (action === "shifts") return reply(id, shifts.parse(body));
    const scope = requests.report.parse(input);
    const value = report.parse(body);
    if (value.items.some(row => (scope.before && row.billId >= scope.before) || ("from" in scope &&
      (Date.parse(row.closedAt) < Date.parse(scope.from) || Date.parse(row.closedAt) >= Date.parse(scope.until))))) {
      throw new Error("Unexpected sales period");
    }
    return reply(id, value);
  });
}
