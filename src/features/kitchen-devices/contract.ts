import { z } from "zod";
import { empty, secret } from "../../shared/auth-contract.ts";
import { challenge, profile, requests as auth } from "../staff-auth/contract.ts";

const id = z.guid().lowercase();
export const deviceHeader = "x-kitchen-context";
export const deviceContext = z.string().regex(/^[A-Za-z0-9_-]{43}$/).brand<"DeviceContext">();
export type DeviceContext = z.infer<typeof deviceContext>;

export const label = z.string().min(1).max(48)
  .refine(value => value === value.trim() && !/[\p{Cc}\p{Cf}]/u.test(value));

const manage = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("issue"), label }),
  z.strictObject({ action: z.literal("revoke"), deviceId: id }),
]);
export type Management = z.infer<typeof manage>;

const proof = z.strictObject({ attemptId: id, credential: auth.finish.shape.credential });
const operator = z.strictObject({ operatorId: id });
export const requests = {
  list: empty,
  "manage-start": manage,
  "manage-finish": proof,
  pair: z.strictObject({ code: secret }),
  status: operator.partial(),
  start: empty,
  finish: proof,
  activity: operator,
  lock: operator,
  leave: empty,
};
export type Operation = keyof typeof requests;
export const operation = z.enum(Object.keys(requests) as Operation[]);
export function managerOperation(op: Operation) {
  return op === "list" || op === "manage-start" || op === "manage-finish";
}

export const device = z.strictObject({
  id, label, status: z.enum(["Pending", "Active", "Revoked", "Expired"]),
  expiresAt: z.iso.datetime(), pairBy: z.iso.datetime(),
});
export type Device = z.infer<typeof device>;

const active = device.refine(d => d.status === "Active");
const pair = z.strictObject({ device: active });
export const paired = pair.extend({ token: secret });
export const station = pair.extend({
  operator: z.strictObject({
    name: profile.shape.name, role: profile.shape.role, idleUntil: z.iso.datetime(),
  }).nullable(),
});
export type Station = z.infer<typeof station>;

const assertion = z.strictObject({ attemptId: id, publicKey: challenge.shape.publicKey });
export const receipts = {
  list: z.strictObject({ items: z.array(device).refine(rows => new Set(rows.map(row => row.id)).size === rows.length) }),
  "manage-start": assertion,
  "manage-finish": z.strictObject({ device, code: secret.nullable() }).refine(row =>
    row.code ? row.device.status === "Pending" : row.device.status === "Revoked"),
  pair,
  status: station,
  start: assertion,
  finish: operator.extend({ station: station.refine(row => row.operator !== null) }),
  activity: station,
  lock: station.refine(row => row.operator === null),
  leave: z.strictObject({ left: z.literal(true) }),
};

export const failure = z.strictObject({
  code: z.enum(["invalid", "invalid_session", "forbidden", "conflict", "expired", "invalid_credential", "unavailable"]),
});
export type Failure = z.infer<typeof failure>["code"];
export const errorStatus: Record<Failure, number> = {
  invalid: 400, invalid_session: 401, forbidden: 403, conflict: 409,
  expired: 410, invalid_credential: 422, unavailable: 503,
};
