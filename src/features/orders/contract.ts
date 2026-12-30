import { z } from "zod";
import { sumLines } from "../../shared/money.ts";
import { noteSize, type Line } from "../cart/cart.ts";
import { sameVisit, scope, type Scope } from "../visits/contract.ts";

const positiveId = z.int().positive();
const requested = z.strictObject({
  itemId: z.int32().positive(),
  nameTh: z.string().min(1),
  nameEn: z.string().min(1),
  priceSatang: z.int32().nonnegative(),
  quantity: z.int32().positive(),
  note: z.string().refine(value => noteSize(value).valid),
});
const lines = z.array(requested).min(1).refine(items => sumLines(items) !== undefined);
export const command = scope.extend({ requestId: z.uuidv4(), lines });
export type Command = z.infer<typeof command>;
export const operation = z.enum(["place", "state"]);
export const requests = { state: scope, place: command };

export function prepare(visit: Scope, basket: Line[], requestId: string): Command | null {
  const parsed = command.safeParse({
    tableId: visit.tableId, sessionId: visit.sessionId, requestId,
    lines: basket.map(({ itemId, nameTh, nameEn, priceSatang, quantity, note }) =>
      ({ itemId, nameTh, nameEn, priceSatang, quantity, note })),
  });
  if (!parsed.success || new TextEncoder().encode(JSON.stringify(parsed.data)).length > 64 * 1024) return null;
  return parsed.data;
}

export const orderLine = requested.extend({
  id: positiveId,
  status: z.enum(["pending", "cooking", "done", "cancelled"]),
  reason: z.string().refine(value => value.trim().length > 0).nullable(),
}).refine(line => (line.status === "cancelled") === (line.reason !== null));
export type OrderLine = z.infer<typeof orderLine>;
export const order = z.strictObject({
  id: positiveId, orderedAt: z.iso.datetime(), lines: z.array(orderLine).min(1),
});
const snapshot = scope.extend({ orders: z.array(order), totalSatang: z.int().nonnegative() });
export type Snapshot = z.infer<typeof snapshot>;

function consistent(value: Snapshot) {
  const tickets = new Set<number>();
  const entries = new Set<number>();
  const active: OrderLine[] = [];
  for (const ticket of value.orders) {
    if (tickets.has(ticket.id)) return false;
    tickets.add(ticket.id);
    for (const line of ticket.lines) {
      if (entries.has(line.id)) return false;
      entries.add(line.id);
      if (line.status !== "cancelled") active.push(line);
      else if (!Number.isSafeInteger(line.quantity * line.priceSatang)) return false;
    }
  }
  return sumLines(active) === value.totalSatang;
}

export const state = snapshot.refine(consistent);
export const placement = snapshot.extend({ orderId: positiveId }).refine(consistent)
  .refine(data => data.orders.some(ticket => ticket.id === data.orderId));
export type Placement = z.infer<typeof placement>;

// A replay can legitimately have newer preparation statuses, but the kitchen
// must acknowledge the original dishes in full before we clear the basket.
export function reflects(sent: Command, result: Placement) {
  const ticket = result.orders.find(entry => entry.id === result.orderId);
  return sameVisit(sent, result) && !!ticket && ticket.lines.length === sent.lines.length &&
    sent.lines.every((line, i) => requested.keyof().options.every(key => ticket.lines[i][key] === line[key]));
}
