import { z } from "zod";
import { empty } from "../../shared/auth-contract.ts";
import { tableNumber } from "../floor/contract.ts";
import { requests as devices } from "../kitchen-devices/contract.ts";

const id = z.int().positive();
const active = z.enum(["pending", "cooking"]);
const utf8 = new TextEncoder();
export const reason = z.string().trim().min(1)
  .refine(text => text.isWellFormed() && !text.includes("\0") && utf8.encode(text).length <= 1600);

const target = { lineId: id };
const accept = z.strictObject({ ...target, expected: z.literal("pending"), action: z.literal("accept") });
const complete = z.strictObject({ ...target, expected: z.literal("cooking"), action: z.literal("complete") });
const cancel = z.strictObject({ ...target, expected: active, action: z.literal("cancel"), reason });
export const command = z.discriminatedUnion("action", [accept, complete, cancel]);
export type Command = z.infer<typeof command>;
const operator = devices.activity.shape;
export const deviceCommand = z.discriminatedUnion("action", [
  accept.extend(operator), complete.extend(operator), cancel.extend(operator),
]);
const page = z.strictObject({ before: id.optional() });
export const requests = {
  state: empty, command, history: page,
  "device-state": empty, "device-command": deviceCommand, "device-history": page.extend(operator),
};
export const operation = z.enum(Object.keys(requests) as (keyof typeof requests)[]);

const dish = {
  orderId: id, number: tableNumber, nameTh: z.string().min(1), nameEn: z.string().min(1),
  quantity: z.int32().positive(),
};
const line = z.strictObject({
  ...dish, id, orderedAt: z.iso.datetime(), note: z.string(), status: active,
});
export type Line = z.infer<typeof line>;
export const queue = z.strictObject({
  items: z.array(line).refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
});
export type Queue = z.infer<typeof queue>;

const event = z.strictObject({
  ...dish, id, lineId: id, at: z.iso.datetime(), actor: z.string().min(1),
  status: z.enum(["cooking", "done", "cancelled"]), reason: reason.nullable(),
}).refine(row => (row.status === "cancelled") === (row.reason !== null));
export const history = z.strictObject({ items: z.array(event).max(50), next: id.nullable() })
  .refine(({ items, next }) => items.every((row, i) => i === 0 || items[i - 1].id > row.id) &&
    (next === null || next === items.at(-1)?.id));
export type History = z.infer<typeof history>;

export function reflects(sent: Command, result: Queue) {
  const target = result.items.find(row => row.id === sent.lineId);
  return sent.action === "accept" ? target?.status === "cooking" : !target;
}
