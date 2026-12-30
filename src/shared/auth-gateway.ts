import "server-only";
import { apiFetch } from "./api-fetch";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { validOrigin } from "./auth-contract";
import { logger } from "./logger";
import { UpstreamTiming } from "./upstream-timing";

export const cookieOptions = { httpOnly: true, sameSite: "strict", secure: true, path: "/" } as const;
export const deviceCookie = "__Host-kitchen-device";
export const recoveryCookie = "__Host-staff-recovery";
const maxBodyBytes = 64 * 1024;

async function readBody(request: NextRequest) {
  if (!request.body || Number(request.headers.get("content-length")) > maxBodyBytes) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(body + decoder.decode()) as unknown;
    bytes += value.byteLength;
    if (bytes > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

export function reply(id: string, data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "X-Request-Id": id } });
}

type AuthRequest<A extends string> = { id: string; action: A; origin: string; input: unknown };

// Reject invalid requests before accessing any authentication cookies.
export async function validateAuthRequest<A extends string>(
  request: NextRequest, action: string, operation: z.ZodType<A>, schemas: Record<A, z.ZodType>,
  surface: "personal" | "kitchen" | "public" = "personal",
): Promise<AuthRequest<A> | NextResponse> {
  const id = randomUUID();
  const op = operation.safeParse(action);
  if (!op.success) return reply(id, { code: "invalid" }, 404);
  const origin = process.env.OWNER_ORIGIN ?? "http://localhost:3000";
  if (!validOrigin(origin, request.headers.get("origin"), request.headers.get("sec-fetch-site"))) {
    return reply(id, { code: "forbidden" }, 403);
  }
  if (request.nextUrl.search || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return reply(id, { code: "invalid" }, 400);
  }
  const input = schemas[op.data].safeParse(await readBody(request).catch(() => null));
  if (!input.success) return reply(id, { code: "invalid" }, 400);
  // A paired browser must not enroll personal passkeys or open a normal staff session.
  if (surface === "personal" && request.cookies.has(deviceCookie)) return reply(id, { code: "forbidden" }, 403);
  return { id, origin, action: op.data, input: input.data };
}

export async function postAuth(
  service: "owner-bootstrap" | "staff-auth" | "staff-access" | "staff-invitations" | "staff-accounts" |
    "kitchen-devices" | "staff-recovery" | "floor" | "visits" | "catalog" | "orders" | "queue" | "billing" | "sales",
  { id, action, origin, input }: AuthRequest<string>,
  { bearer, client }: { bearer?: string; client?: string },
  decode: (body: unknown, status: number) => NextResponse,
) {
  const route = "/api/v1/" + service + "/" + action;
  const headers = new Headers({ "content-type": "application/json", "x-request-id": id, origin });
  if (bearer) headers.set("authorization", "Bearer " + bearer);
  if (client) headers.set("x-login-client", client);
  const log = logger.child({ request_id: id, method: "POST", route });
  const event = {
    "owner-bootstrap": "owner.enrollment",
    "staff-auth": "staff.authentication",
    "staff-access": "staff.authorization",
    "staff-invitations": "staff.invitation",
    "staff-accounts": "staff.accounts",
    "kitchen-devices": "kitchen.device",
    "staff-recovery": "staff.recovery",
    floor: "floor.service",
    visits: "visits.service",
    catalog: "catalog.manage",
    orders: "orders.guest",
    queue: "kitchen.queue",
    billing: "billing.service",
    sales: "billing.sales",
  }[service];
  const timing = new UpstreamTiming();
  let status: number | undefined;
  let result = "unavailable";
  try {
    timing.sending();
    const upstream = await apiFetch(route, {
      method: "POST", headers, body: JSON.stringify(input),
      signal: AbortSignal.timeout(8000), cache: "no-store", redirect: "error",
    });
    status = upstream.status;
    result = "invalid_response";
    if (status !== 200 && status < 400) return reply(id, { code: "unavailable" }, 502);
    const body: unknown = await upstream.json();
    timing.receivedBody();
    const response = decode(body, status);
    timing.addTo(response.headers);
    result = upstream.ok ? "ok" : "upstream_error";
    return response;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError") result = "timeout";
    return reply(id, { code: "unavailable" }, 502);
  } finally {
    const fields = { status, result, ...timing.fields() };
    if (result === "ok") log.info(fields, event);
    else log.warn(fields, event);
  }
}
