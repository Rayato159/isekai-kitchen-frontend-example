import { z } from "zod";
import { empty, secret } from "../../shared/auth-contract.ts";
import { tableNumber } from "../floor/contract.ts";

export const guestHeader = "x-guest-context";
export const guestContext = z.string().regex(/^[A-Za-z0-9_-]{43}$/).brand<"GuestContext">();
export type GuestContext = z.infer<typeof guestContext>;
export const id = z.guid().lowercase();
const kind = z.enum(["staff", "bill"]);
export type Kind = z.infer<typeof kind>;
export const scope = z.strictObject({ tableId: id, sessionId: id });
export type Scope = z.infer<typeof scope>;
const call = z.strictObject({ id, kind, requestedAt: z.iso.datetime() });
export const visit = scope.extend({
  number: tableNumber,
  calls: z.array(call).max(2).refine(rows => new Set(rows.map(c => c.kind)).size === rows.length),
});
export type Visit = z.infer<typeof visit>;
const item = call.extend({ ...scope.shape, number: tableNumber });
export type ServiceRequest = z.infer<typeof item>;
export const requests = {
  qr: scope,
  lookup: z.strictObject({ tableId: id }),
  join: z.strictObject({ tableId: id, token: secret }),
  state: scope,
  call: scope.extend({ kind }),
  requests: empty,
  ack: z.strictObject({ id, sessionId: id }),
};
export const operation = z.enum(["qr", "lookup", "join", "state", "call", "requests", "ack"]);
export const receipts = {
  qr: z.strictObject({ token: secret }),
  lookup: z.strictObject({ status: z.enum(["closed", "vacant", "open", "retired"]), number: tableNumber.nullable() }),
  join: z.strictObject({ visit }),
  state: visit,
  call: visit,
  requests: z.strictObject({ items: z.array(item).refine(rows => new Set(rows.map(c => c.id)).size === rows.length) }),
  ack: z.strictObject({ acknowledged: z.literal(true) }),
};
export const joined = receipts.join.extend({ token: secret });
export type Lookup = z.infer<typeof receipts.lookup>;
export type TableQr = z.infer<typeof receipts.qr>;
export function sameVisit(expected: Scope, actual: Scope) {
  return expected.tableId === actual.tableId && expected.sessionId === actual.sessionId;
}
