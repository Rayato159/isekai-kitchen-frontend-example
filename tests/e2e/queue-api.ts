import type { IncomingMessage } from "node:http";
import { deviceAccess } from "./kitchen-api.ts";

const time = "2026-05-01T00:00:00Z";
const line = {
  id: 11, orderId: 41, number: 7, orderedAt: time, nameTh: "ผัดไทย", nameEn: "Pad Thai",
  quantity: 2, note: "ไม่ใส่ถั่ว", status: "pending",
};
const rows = () => [{ ...line }, { ...line, id: 12, orderId: 42, nameTh: "ชาไทย", nameEn: "Tea", note: "" }];
let items = rows();
const events: object[] = [];

export function resetQueue() {
  items = rows();
  events.length = 0;
}

export async function queue(req: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  const endpoint = req.url?.split("/").at(-1);
  const device = endpoint?.startsWith("device-");
  const operation = endpoint?.replace(/^device-/, "");
  if (req.headers["x-kitchen-context"]) return send({ code: "invalid" }, 400);
  let data = "";
  for await (const chunk of req) data += chunk;
  const { action, reason, lineId, expected, operatorId } = JSON.parse(data);
  const allowed = device ? deviceAccess(req.headers.authorization, operatorId, operation === "state")
    : session && req.headers.authorization === "Bearer " + session && (role === "Chef" || mode === "admin-kitchen");
  if (!allowed) return send({ code: "forbidden" }, 403);
  if (operation === "state") return send({ items });
  if (operation === "history") return send({ items: events, next: null });
  const row = items.find(item => item.id === lineId);
  if (!row || row.status !== expected) return send({ code: "conflict" }, 409);
  const status = action === "accept" ? "cooking" : action === "complete" ? "done" : "cancelled";
  if (action === "cancel" && !reason?.trim()) return send({ code: "invalid" }, 400);
  const { orderId, number, nameTh, nameEn, quantity } = row;
  events.unshift({
    id: events.length + 1, lineId, orderId, number, nameTh, nameEn, quantity,
    status, actor: device ? "Fixture cook 1" : "Test chef", at: time, reason: reason ?? null,
  });
  if (status === "cooking") row.status = status;
  else items = items.filter(item => item.id !== lineId);
  return send({ items });
}
