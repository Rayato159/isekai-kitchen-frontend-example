import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { postAuth, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { forwardEvents } from "../../shared/events-gateway";
import { boundDevice } from "../kitchen-devices/gateway";
import { errorStatus, failure } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { history, operation, queue, reflects, requests } from "./contract";

export async function forwardQueue(request: NextRequest, raw: string) {
  const tablet = raw.startsWith("device-");
  const operationName = raw === "events" ? "state" : raw === "device-events" ? "device-state" : raw;
  const checked = await validateAuthRequest(request, operationName, operation, requests, tablet ? "kitchen" : "personal");
  if (checked instanceof NextResponse) return checked;
  const { id, input, action } = checked;
  const bearer = tablet ? boundDevice(request, id) : boundBearer(request, id);
  if (bearer instanceof NextResponse) return bearer;
  if (raw === "events" || raw === "device-events") {
    return forwardEvents(request, tablet ? "queue/device-events" : "queue/events", checked, bearer);
  }

  return postAuth("queue", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected kitchen status");
      return reply(id, error, status);
    }
    if (action === "history" || action === "device-history") {
      const result = history.parse(body);
      const { before } = requests[action].parse(input);
      if (before && result.items.some(row => row.id >= before)) throw new Error("Unexpected history page");
      return reply(id, result);
    }
    const result = queue.parse(body);
    if ((action === "command" || action === "device-command") && !reflects(requests[action].parse(input), result)) {
      throw new Error("Unexpected kitchen receipt");
    }
    return reply(id, result);
  });
}
