import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { operation, reflects, requests, state } from "./contract";

export async function forwardFloor(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const bearer = boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  return postAuth("floor", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected floor response");
      return reply(id, error, status);
    }
    const result = state.parse(body);
    if (action === "command" && !reflects(result, requests.command.parse(input))) {
      throw new Error("Floor command receipt mismatch");
    }
    return reply(id, result);
  });
}
