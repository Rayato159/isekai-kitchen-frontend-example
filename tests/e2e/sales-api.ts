import type { IncomingMessage } from "node:http";

const shift = { id: "019cb121-520c-47fa-8249-806169728807",
  openedAt: "2026-03-08T05:00:00Z", closedAt: "2026-03-09T04:00:00Z" };
const bill = { number: 7, closedAt: "2026-03-08T10:30:00Z", billId: 1, method: "cash",
  totalSatang: 24000, vatSatang: 1570 };

export async function sales(req: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  if (!session || req.headers.authorization !== "Bearer " + session) return send({ code: "invalid_session" }, 401);
  if (role === "Chef") return send({ code: "forbidden" }, 403);
  if (req.url?.endsWith("/shifts")) return send({ items: [shift], next: null });
  let body = "";
  for await (const data of req) body += data;
  const { from, until, shiftId, billId } = JSON.parse(body);
  if (req.url?.endsWith("/receipt")) return send({
    ...bill, billId: mode === "other-bill" ? 2 : billId, cashier: "Test cashier",
    lines: [{ lineId: 10, orderId: 41, nameTh: "ผัดไทย", nameEn: "Pad Thai", quantity: 2, priceSatang: 12000 }],
  });
  const included = shiftId === shift.id ||
    (Date.parse(from) <= Date.parse(bill.closedAt) && Date.parse(bill.closedAt) < Date.parse(until));
  const count = Number(included);
  const methods = ["cash", "scan", "credit", "other"].map(method => ({
    method, count: method === "cash" ? count : 0, totalSatang: method === "cash" ? 24000 * count : 0,
  }));
  send({ count, totalSatang: 24000 * count, vatSatang: 1570 * count, methods,
    items: included ? [bill] : [], next: null });
}
