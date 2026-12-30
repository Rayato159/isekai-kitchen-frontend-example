import { z } from "zod";
import { empty } from "../../shared/auth-contract.ts";
import { challenge, profile, requests as authentication } from "../staff-auth/contract.ts";

export const action = z.enum([
  "suspend", "restore", "deactivate", "promote", "demote", "grantKitchen", "revokeKitchen",
]);
export type Action = z.infer<typeof action>;
const id = z.guid().lowercase();
const revision = z.int().nonnegative();
const { role, name } = profile.shape;
const status = z.enum(["Active", "Suspended", "Deactivated"]);
const unique = (values: string[]) => new Set(values).size === values.length;
export const snapshot = z.strictObject({ role, status, kitchenAccess: z.boolean() });
export type Snapshot = z.infer<typeof snapshot>;
export const account = snapshot.extend({
  // Historical events may mention the owner, but the owner cannot be a target.
  role: z.enum(["Admin", "Chef"]),
  id, name, revision, actions: z.array(action).max(action.options.length).refine(unique),
  canRecover: z.boolean().optional(),
}).refine(row => row.status !== "Deactivated" || row.actions.length === 0)
  .refine(row => !row.canRecover || row.status === "Active")
  .refine(row => row.role === "Admin" ||
    !row.actions.some(key => key === "grantKitchen" || key === "revokeKitchen"));
export type Account = z.infer<typeof account>;
export const list = z.strictObject({
  items: z.array(account).refine(rows => unique(rows.map(row => row.id))),
});

// PostgreSQL bigint event IDs must stay decimal strings even above Number.MAX_SAFE_INTEGER.
const cursor = z.string().regex(/^[1-9][0-9]{0,18}$/)
  .refine(value => value.length < 19 || value <= "9223372036854775807");
export function earlier(id: string, before: string) {
  return id.length < before.length || (id.length === before.length && id < before);
}

export const event = z.strictObject({
  id: cursor, actor: name.nullable(), target: name, occurredAt: z.iso.datetime(),
  action: z.enum([
    "staff.nominated", "staff.invited", "staff.claimed", "staff.enrolled", "staff.approved",
    "staff.rejected", "staff.revoked", "staff.expired", "staff.suspended", "staff.restored",
    "staff.deactivated", "staff.promoted", "staff.demoted", "staff.kitchen_granted", "staff.kitchen_revoked",
  ]),
  from: snapshot.nullable(), to: snapshot.nullable(),
});
export type AuditEvent = z.infer<typeof event>;
export const audit = z.strictObject({
  items: z.array(event),
  nextBefore: cursor.nullable(),
}).refine(({ items, nextBefore }) =>
  (nextBefore === null || nextBefore === items.at(-1)?.id) &&
  items.every((entry, index) => index === 0 || earlier(entry.id, items[index - 1].id)));
export type Audit = z.infer<typeof audit>;

export const requests = {
  list: empty,
  start: z.strictObject({ targetId: id, revision, action, confirmed: z.literal(true) }),
  finish: z.strictObject({ attemptId: id, credential: authentication.finish.shape.credential }),
  audit: z.strictObject({ before: cursor.optional() }),
};
export type Operation = keyof typeof requests;
export const operation = z.enum(Object.keys(requests) as Operation[]);
export const started = z.strictObject({ attemptId: id, publicKey: challenge.shape.publicKey });
export const receipts = { list, start: started, finish: account, audit };
// Generated only by the BFF. Keep it separate from Rust revision conflicts.
export const sessionChanged = z.strictObject({ code: z.literal("session_changed") });
export const failure = z.strictObject({
  code: z.enum(["invalid", "invalid_session", "forbidden", "conflict", "expired", "invalid_credential", "unavailable"]),
});
export type Failure = z.infer<typeof failure>["code"];
export const errorStatus: Record<Failure, number> = {
  invalid: 400, invalid_session: 401, forbidden: 403, conflict: 409,
  expired: 410, invalid_credential: 422, unavailable: 503,
};
