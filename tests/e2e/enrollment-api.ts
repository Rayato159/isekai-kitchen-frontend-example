import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

// Transport fixture only. Cryptographic verification belongs to the separate Rust integration run.
let session: string;
let expiresAt: string;
let status: "primary" | "completed";

export function resetEnrollment() {
  session = randomBytes(32).toString("hex");
  expiresAt = new Date(Date.now() + 600_000).toISOString();
  status = "primary";
}

export async function enrollment(request: IncomingMessage, response: ServerResponse, mode: string) {
  const action = request.url?.split("/").at(-1);
  const send = (body: unknown, code = 200) => {
    response.writeHead(code, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (request.method !== "POST" || request.headers.origin !== "http://localhost:13130") {
    return send({ code: "forbidden" }, 403);
  }
  if (["used", "expired", "revoked"].includes(mode)) {
    return send({ code: mode, internal: "do not forward" }, 410);
  }
  if (mode === "bad-payload") return send({ status: "primary", expiresAt: "invalid" });
  let data = "";
  for await (const chunk of request) data += chunk;
  const input = JSON.parse(data);
  if (action === "exchange") {
    if (!input.token || !input.username || !input.password || Object.keys(input).length !== 3) {
      return send({ code: "invalid" }, 400);
    }
    return send({ session, status, expiresAt, internal: "do not forward" });
  }
  if (!session || request.headers.authorization !== "Bearer " + session) {
    return send({ code: "invalid_session" }, 401);
  }
  if (status === "completed" && (action === "start" || action === "finish")) {
    return send({ code: "conflict" }, 409);
  }
  if (action === "start") {
    return send({ publicKey: {
      challenge: randomBytes(32).toString("base64url"),
      rp: { id: "localhost", name: "Kitchen fixture" },
      user: { id: "dGVzdA", name: "test", displayName: "Fixture" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { userVerification: "required", residentKey: "required", requireResidentKey: true },
      extensions: { credProps: true },
    } });
  }
  if (action === "finish") {
    const credential = input.credential;
    if (!credential.response.attestationObject || !credential.response.clientDataJSON ||
        !credential.id) return send({ code: "invalid_credential" }, 422);
    status = "completed";
    if (mode === "lost-finish") return send({ code: "unavailable" }, 503);
  }
  return send({ status, expiresAt, internal: "do not forward" });
}
