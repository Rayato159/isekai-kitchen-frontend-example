import "server-only";
import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { secret } from "../../shared/auth-contract";
import { cookieOptions, deviceCookie, postAuth, recoveryCookie, reply, validateAuthRequest } from "../../shared/auth-gateway";
import { sessionCookie as ownerEnrollment } from "../owner-bootstrap/gateway";
import { contextHeader, sessionContext } from "../staff-auth/contract";
import { attemptCookie, sessionCookie, staffContext } from "../staff-auth/gateway";
import { enrollmentCookie } from "../staff-invitations/gateway";
import { deviceContext, deviceHeader, errorStatus, failure, managerOperation, operation, paired, receipts, requests } from "./contract";

const clear = { ...cookieOptions, maxAge: 0 };

// Compare the displayed tablet to the current cookie without exposing its bearer.
function binding(token: string) {
  return createHmac("sha256", Buffer.from(token, "hex"))
    .update("isekai-kitchen:kitchen-device:display:v1").digest("base64url");
}

export function boundDevice(request: NextRequest, id: string) {
  const bearer = secret.safeParse(request.cookies.get(deviceCookie)?.value).data;
  if (!bearer) return reply(id, { code: "invalid_session" }, 401);
  const expected = deviceContext.safeParse(request.headers.get(deviceHeader));
  if (!expected.success || expected.data !== binding(bearer)) {
    return reply(id, { code: "session_changed" }, 409);
  }
  return bearer;
}

async function checkReplacement(id: string, origin: string, bearer: string) {
  return postAuth("kitchen-devices", { id, origin, action: "status", input: {} }, { bearer }, (body, status) => {
    if (status === 200) return reply(id, { code: "conflict" }, 409);
    const error = failure.parse(body);
    if (errorStatus[error.code] !== status) throw new Error("Unexpected device status");
    return reply(id, error, status);
  });
}

export async function forwardDevice(request: NextRequest, rawAction: string) {
  const checked = await validateAuthRequest(request, rawAction, operation, requests, "kitchen");
  if (checked instanceof NextResponse) return checked;
  const { id, action, input } = checked;
  const cookies = request.cookies;
  const manager = managerOperation(action);
  if (manager && cookies.has(deviceCookie)) return reply(id, { code: "forbidden" }, 403);
  if (action === "pair" && [sessionCookie, attemptCookie, ownerEnrollment, enrollmentCookie, recoveryCookie]
    .some(name => cookies.has(name))) return reply(id, { code: "conflict" }, 409);

  const cookie = secret.safeParse(cookies.get(manager ? sessionCookie : deviceCookie)?.value).data;
  const bearer = action === "pair" ? undefined : cookie;
  if (action !== "pair" && !bearer) return reply(id, { code: "invalid_session" }, 401);
  if (action === "pair" && cookie) {
    // A delayed status response cannot safely clear the browser's current cookie.
    // Replace only a grant the API has definitively rejected.
    const previous = await checkReplacement(id, checked.origin, cookie);
    if (previous.status !== 401 && previous.status !== 410) return previous;
  }
  if (manager && bearer) {
    const expected = sessionContext.safeParse(request.headers.get(contextHeader));
    if (!expected.success || expected.data !== staffContext(bearer)) {
      return reply(id, { code: "session_changed" }, 409);
    }
  } else if (bearer && action !== "status") {
    const device = boundDevice(request, id);
    if (device instanceof NextResponse) return device;
  }
  if (action === "finish" && requests.finish.parse(input).credential.authenticatorAttachment !== "cross-platform") {
    return reply(id, { code: "invalid_credential" }, 422);
  }
  return postAuth("kitchen-devices", checked, { bearer }, (body, status) => {
    if (status !== 200) {
      const error = failure.parse(body);
      if (errorStatus[error.code] !== status) throw new Error("Unexpected device status");
      return reply(id, error, status);
    }
    if (action === "pair") {
      const { token, device } = paired.parse(body);
      const response = reply(id, { device });
      response.headers.set(deviceHeader, binding(token));
      const seconds = Math.ceil((Date.parse(device.expiresAt) - Date.now()) / 1000);
      response.cookies.set(deviceCookie, token, { ...cookieOptions, maxAge: Math.max(0, Math.min(seconds, 43_200)) });
      return response;
    }
    if (action === "status") {
      const current = receipts.status.parse(body);
      if (!bearer || (current.operator && !requests.status.parse(input).operatorId)) throw new Error("Unexpected operator");
      const response = reply(id, current);
      response.headers.set(deviceHeader, binding(bearer));
      return response;
    }
    const response = reply(id, receipts[action].parse(body));
    if (action === "leave") response.cookies.set(deviceCookie, "", clear);
    return response;
  });
}
