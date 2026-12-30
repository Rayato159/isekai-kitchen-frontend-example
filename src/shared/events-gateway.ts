import "server-only";
import { apiFetch } from "./api-fetch";
import type { NextRequest } from "next/server";
import { reply } from "./auth-gateway";
import { logger } from "./logger";
import { orderSignals, type OrderSignal } from "./order-events";

type Route = "queue/events" | "queue/device-events" | "orders/events";
type Checked = { id: string; origin: string; input: unknown };
const encoder = new TextEncoder();

// Context and cookies have already been checked by the corresponding state gateway.
// Never forward raw upstream events, headers, comments or errors to the browser.
export async function forwardEvents(request: NextRequest, path: Route, { id, origin, input }: Checked, bearer: string) {
  const route = "/api/v1/" + path;
  const log = logger.child({ route, request_id: id, method: "POST" });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(135_000)]);
  try {
    const response = await apiFetch(route, {
      method: "POST", cache: "no-store", redirect: "error", signal, body: JSON.stringify(input),
      headers: { origin, "content-type": "application/json", accept: "text/event-stream",
        "x-request-id": id, authorization: "Bearer " + bearer },
    });
    if (response.status !== 200 || !response.body ||
      response.headers.get("content-type")?.split(";")[0].trim() !== "text/event-stream") {
      await response.body?.cancel();
      const status = [401, 403, 409, 410, 503].includes(response.status) ? response.status : 502;
      log.warn({ status }, "orders.stream.unavailable");
      return reply(id, { code: "unavailable" }, status);
    }
    const body = response.body.pipeThrough(orderSignals()).pipeThrough(new TransformStream<OrderSignal, Uint8Array>({
      transform(event, out) {
        out.enqueue(encoder.encode(event === "ping" ? ": ping\n\n" : "data: " + event + "\n\n"));
      },
    }));
    log.info({ status: 200 }, "orders.stream.open");
    return new Response(body, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no", "X-Request-Id": id, "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    if (!signal.aborted) log.warn({ status: 503 }, "orders.stream.unavailable");
    return reply(id, { code: "unavailable" }, 503);
  }
}
