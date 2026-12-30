import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

let attempt: string | undefined;
let code: string | undefined;
let token: string | undefined;
const expires = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
const makeCode = () => randomBytes(32).toString("hex");

export function resetRecovery() {
  attempt = code = token = undefined;
}

// Transport fixture only. PostgreSQL integration tests own policy and credential replacement.
export async function recovery(request: IncomingMessage, send: (data: unknown, status?: number) => void,
  mode: string, role: string, session?: string, staffKey?: string) {
  const op = request.url?.split("/").at(-1);
  const bearer = request.headers.authorization;
  if (request.headers["x-recovery-context"]) return send({ code: "forbidden" }, 403);
  let raw = "";
  for await (const part of request) raw += part;
  const data = JSON.parse(raw);
  if (op?.startsWith("issue-")) {
    if (role !== "Owner" || !session || bearer !== "Bearer " + session) return send({ code: "forbidden" }, 403);
    if (op === "issue-start" && data.identityChecked && data.revision === 0) {
      attempt = randomUUID();
      return send({ attemptId: attempt, publicKey: { challenge: randomBytes(32).toString("base64url"),
        rpId: "localhost", timeout: 120000, userVerification: "required", allowCredentials: [] } });
    }
    if (!attempt || data.attemptId !== attempt || data.credential?.id !== staffKey ||
        !data.credential.response.signature) return send({ code: "invalid_credential" }, 422);
    attempt = undefined;
    code = makeCode();
    return send({ code, expiresAt: expires(600) });
  }
  if (op === "start" && !bearer) {
    const owner = mode === "installer" && data.username === "Fixture-Owner" && !!data.password;
    const staff = code && code === data.code && data.username === "Fixture-Chef" && !data.password;
    if (!owner && !staff) return send({ code: "invalid_credential" }, 422);
    code = undefined;
    token = makeCode();
    return send({ token, expiresAt: expires(120), publicKey: {
      challenge: randomBytes(32).toString("base64url"), rp: { id: "localhost", name: "Kitchen fixture" },
      user: { id: randomBytes(16).toString("base64url"), name: data.username, displayName: data.username },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { userVerification: "required", residentKey: "required", requireResidentKey: true },
      excludeCredentials: [{ type: "public-key", id: randomBytes(32).toString("base64url") }],
      extensions: { credProps: true },
    } });
  }
  if (op === "finish" && token && bearer === "Bearer " + token && data.credential?.response?.attestationObject) {
    token = undefined;
    return send({ completed: true });
  }
  return send({ code: "invalid_session" }, 401);
}
