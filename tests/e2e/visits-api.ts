import { randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { floorState } from "./floor-api.ts";

type Call = { id: string; kind: "bill" | "staff"; requestedAt: string };
const grants = new Map<string, { sessionId: string; guestId: string }>();
export function visitGuest(authorization: string | undefined, sessionId: string) {
  const grant = authorization ? grants.get(authorization) : undefined;
  return grant?.sessionId === sessionId ? grant.guestId : undefined;
}
const qrTokens = new Map<string, string>();
const pending = new Map<string, Call[]>();
export function resetVisits() {
  grants.clear();
  qrTokens.clear();
  pending.clear();
}

export async function visits(req: IncomingMessage, send: (data: unknown, status?: number) => void,
  role: string, session?: string) {
  const op = req.url?.split("/").at(-1);
  const authorization = req.headers.authorization;
  const reject = (code: string, status: number) => send({ code }, status);
  let body = "";
  for await (const part of req) body += part;
  const { tableId, sessionId, kind, id, token: joinToken } = JSON.parse(body);
  const { tables, shift } = floorState();
  const table = tables.find(t => t.id === tableId);
  if (op === "lookup") return send({
    status: !table ? "retired" : !shift ? "closed" : table.session ? "open" : "vacant", number: table?.number ?? null,
  });
  if (op === "requests" || op === "ack" || op === "qr") {
    if (role === "Chef" || !session || authorization !== "Bearer " + session) return reject("forbidden", 403);
    const items = tables.flatMap(t => t.session ? (pending.get(t.session.id) ?? []).map(c =>
      ({ ...c, tableId: t.id, sessionId: t.session?.id, number: t.number })) : []);
    if (op === "requests") return send({ items });
    if (op === "ack") {
      if (!items.some(i => i.sessionId === sessionId && i.id === id)) return reject("conflict", 409);
      pending.set(sessionId, (pending.get(sessionId) ?? []).filter(i => i.id !== id));
      return send({ acknowledged: true });
    }
    if (!table?.session || table.session.id !== sessionId) return reject("conflict", 409);
    const token = randomBytes(32).toString("hex");
    qrTokens.set(token, sessionId);
    return send({ token });
  }
  if (!table?.session) return reject("expired", 410);
  const current = table.session.id;
  const calls = pending.get(current) ?? [];
  const visit = { tableId, sessionId: current, number: table.number, calls };
  if (op === "join") {
    if (authorization || !joinToken || qrTokens.get(joinToken) !== current) return reject("invalid_credential", 422);
    const token = randomBytes(32).toString("hex");
    grants.set("Bearer " + token, { sessionId: current, guestId: randomUUID() });
    return send({ token, visit });
  }
  if (!visitGuest(authorization, current) || current !== sessionId) return reject("expired", 410);
  if (op === "call" && !calls.some(c => c.kind === kind)) {
    calls.push({ kind, id: randomUUID(), requestedAt: new Date().toISOString() });
    pending.set(current, calls);
  }
  return send(visit);
}
