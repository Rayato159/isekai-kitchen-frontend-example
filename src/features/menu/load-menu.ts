import "server-only";
import { apiFetch } from "../../shared/api-fetch";
import { randomUUID } from "node:crypto";
import { logger } from "../../shared/logger";
import { UpstreamTiming } from "../../shared/upstream-timing";
import { menuSchema } from "./contract";
import type { Menu } from "./menu";

const route = "/api/v1/menu";

export async function loadMenu(requestId = randomUUID(), timing = new UpstreamTiming()): Promise<Menu | null> {
  const log = logger.child({ request_id: requestId, method: "GET", route });
  let status: number | undefined;
  let result = "unavailable";
  try {
    timing.sending();
    const response = await apiFetch(route, {
      cache: "no-store",
      headers: { "x-request-id": requestId, accept: "application/json" },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    status = response.status;
    if (!response.ok) {
      await response.body?.cancel();
      result = "upstream_error";
      return null;
    }
    result = "invalid_response";
    const body: unknown = await response.json();
    timing.receivedBody();
    const parsed = menuSchema.safeParse(body);
    if (!parsed.success) return null;
    result = "ok";
    return parsed.data;
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") result = "timeout";
    return null;
  } finally {
    const fields = { status, result, ...timing.fields() };
    if (result === "ok") log.info(fields, "menu.fetch");
    else log.warn(fields, "menu.fetch");
  }
}
