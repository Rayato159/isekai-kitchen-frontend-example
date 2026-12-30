import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { forwardEvents } from "../../shared/events-gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { sameVisit } from "../visits/contract";
import { guestBearer } from "../visits/guest-gateway";
import { operation, placement, reflects, requests, state } from "./contract";

export async function forwardOrders(request: NextRequest, raw: string) {
  const checked = await validateAuthRequest(request, raw === "events" ? "state" : raw, operation, requests);
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const sent = action === "place" ? requests.place.parse(input) : undefined;
  const expected = sent ?? requests.state.parse(input);
  const bearer = guestBearer(request, id, expected);
  if (bearer instanceof NextResponse) return bearer;
  if (raw === "events") return forwardEvents(request, "orders/events", checked, bearer);
  return postAuth("orders", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected order status");
      return reply(id, error, status);
    }
    if (sent) {
      const result = placement.parse(body);
      if (!reflects(sent, result)) throw new Error("Unexpected order receipt");
      return reply(id, result);
    }
    const result = state.parse(body);
    if (!sameVisit(expected, result)) throw new Error("Unexpected table visit");
    return reply(id, result);
  });
}
