import "server-only";
import { apiFetch } from "../../shared/api-fetch";
import { NextResponse, type NextRequest } from "next/server";
import { reply, validateAuthRequest } from "../../shared/auth-gateway";
import { logger } from "../../shared/logger";
import { UpstreamTiming } from "../../shared/upstream-timing";
import { failure, errorStatus } from "../staff-accounts/contract";
import { boundBearer } from "../staff-auth/bound-gateway";
import { boundedBytes } from "./bytes";
import { operation, requests } from "./contract";
import { verifiedResponse } from "./signed-response";

export async function photoRequest(request: NextRequest, op: string) {
  const timing = new UpstreamTiming();
  const checked = await validateAuthRequest(request, op, operation, requests, op === "download" ? "public" : "personal");
  if (checked instanceof NextResponse) return checked;
  const { id, origin, input, action } = checked;
  if (request.headers.has("content-encoding")) return reply(id, { code: "invalid" }, 400);
  const headers = new Headers({ "x-request-id": id, origin, "content-type": "application/json" });
  if (action !== "download") {
    const bearer = boundBearer(request, id);
    if (bearer instanceof NextResponse) return bearer;
    headers.set("authorization", "Bearer " + bearer);
  }

  const route = "/api/v1/photos/" + action;
  const log = logger.child({ request_id: id, method: "POST", route });
  let status = 502;
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(action === "complete" ? 30_000 : 12_000)]);
    timing.sending();
    const response = await apiFetch(route, {
      method: "POST", headers, signal, cache: "no-store", redirect: "error", body: JSON.stringify(input),
    });
    const bytes = await boundedBytes(response, action === "download" ? 300 * 1024 : 8192, signal);
    const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    timing.receivedBody();
    if (response.status !== 200) {
      const issue = failure.parse(data);
      if (errorStatus[issue.code] !== response.status) throw new Error("Unexpected photo status");
      status = response.status;
      return reply(id, issue, status);
    }
    const result = verifiedResponse(action, input, data, origin, process.env.MENU_PHOTO_BUCKET);
    const output = reply(id, result);
    timing.addTo(output.headers);
    status = 200;
    return output;
  } catch {
    return reply(id, { code: "unavailable" }, 502);
  } finally {
    const fields = { status, ...timing.fields() };
    if (status === 200) log.info(fields, "menu.photo");
    else log.warn(fields, "menu.photo");
  }
}
