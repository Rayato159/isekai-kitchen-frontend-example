import type { IncomingMessage } from "node:http";
import { floorState } from "./floor-api.ts";

let saved: { body: string; result: object } | undefined;
export function resetBilling() { saved = undefined; }

export async function billing(req: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  if (!session || req.headers.authorization !== "Bearer " + session) return send({ code: "invalid_session" }, 401);
  if (role === "Chef") return send({ code: "forbidden" }, 403);
  let body = "";
  for await (const chunk of req) body += chunk;
  const { tableId, sessionId, method, requestId, revision, totalSatang } = JSON.parse(body);
  const read = req.url?.endsWith("/quote");
  if (!read && saved?.body === body) return send(saved.result);
  const table = floorState().tables.find(t => t.id === tableId);
  const conflict = () => send({ code: "conflict" }, 409);
  if (!table?.session || table.session.id !== sessionId) return conflict();
  const zero = mode === "bill-zero";
  const pending = mode === "bill-pending";
  const extra = mode === "bill-change";
  const reason = "ชาไทยหมด";
  const lines = [
    { id: 11, orderId: 41, nameTh: "ผัดไทย", nameEn: "Pad Thai", quantity: 2, priceSatang: 12000,
      status: zero ? "cancelled" : pending ? "cooking" : "done", reason: zero ? "หมด" : null },
    { id: 12, orderId: 42, nameTh: "ชาไทย", nameEn: "Tea", quantity: 1, priceSatang: 4500,
      status: "cancelled", reason },
  ];
  if (extra) lines.push({ ...lines[1], id: 13, orderId: 43 });
  const quote = { tableId, sessionId, number: table.number, lines, totalSatang: zero ? 0 : 24000,
    vatSatang: zero ? 0 : 1570, revision: (zero ? "1" : pending ? "2" : extra ? "3" : "4").repeat(64),
    ready: !pending };
  if (read) return send(quote);
  if (pending || revision !== quote.revision || totalSatang !== quote.totalSatang ||
    (zero ? method !== null : !["cash", "scan", "credit", "other"].includes(method))) return conflict();
  table.session = null;
  const result = { tableId, sessionId, number: table.number, requestId, billId: zero ? null : 1,
    closedAt: new Date().toISOString(), totalSatang, vatSatang: quote.vatSatang, method };
  saved = { body, result };
  send(result);
}
