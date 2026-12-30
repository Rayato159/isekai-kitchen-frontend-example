import type { IncomingMessage } from "node:http";
import type { Command, Snapshot } from "../../src/features/orders/contract.ts";
import { floorState } from "./floor-api.ts";
import { visitGuest } from "./visits-api.ts";

type Ticket = Snapshot["orders"][number];
const tickets = new Map<string, Ticket[]>();
const receipts = new Map<string, Ticket>();
let orderId = 0;
let lineId = 0;

export function cookFixtureOrder() {
  for (const table of tickets.values()) {
    for (const ticket of table) for (const line of ticket.lines) line.status = "cooking";
  }
}

export function resetOrders() {
  tickets.clear();
  receipts.clear();
  orderId = lineId = 0;
}

// Exercise the real BFF and guest binding. PostgreSQL transaction semantics
// are tested separately against Rust.
export async function orders(req: IncomingMessage, send: (body: unknown, code?: number) => void, mode: string) {
  let body = "";
  for await (const chunk of req) body += chunk;
  const { tableId, sessionId, requestId, lines }: Command = JSON.parse(body);
  const session = floorState().tables.find(table => table.id === tableId)?.session;
  const guest = visitGuest(req.headers.authorization, sessionId);
  if (!guest || !session || session.id !== sessionId) return send({ code: "expired" }, 410);
  if (req.headers["x-guest-context"]) return send({ code: "forbidden" }, 403);
  const orders = tickets.get(sessionId) ?? [];
  let placed: Ticket | undefined;
  if (req.url?.endsWith("/place")) {
    const key = [sessionId, guest, requestId].join("/");
    placed = receipts.get(key);
    if (!placed) {
      if (mode === "cart-price" && lines.some(line => line.priceSatang !== 13009)) {
        return send({ code: "conflict" }, 409);
      }
      placed = {
        id: ++orderId, orderedAt: new Date().toISOString(),
        lines: lines.map(line => ({ ...line, id: ++lineId, status: "pending", reason: null })),
      };
      orders.push(placed);
      session.orderCount++;
      tickets.set(sessionId, orders);
      receipts.set(key, placed);
    }
  }
  const totalSatang = orders.flatMap(ticket => ticket.lines)
    .reduce((sum, line) => sum + line.priceSatang * line.quantity, 0);
  send({ tableId, sessionId, orders, totalSatang, orderId: placed?.id });
}
