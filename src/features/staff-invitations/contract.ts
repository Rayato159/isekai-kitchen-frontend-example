import { z } from "zod";
import { empty, secret } from "../../shared/auth-contract.ts";
import { creation, requests as enrollment } from "../owner-bootstrap/contract.ts";
import { challenge, requests as authentication } from "../staff-auth/contract.ts";

const id = z.guid().lowercase();
export const username = z.string().trim().regex(/^[a-zA-Z0-9._-]{3,64}$/);
const role = z.enum(["Chef", "Admin"]);
const status = z.enum([
  "Nominated", "Invited", "Enrolling", "PendingApproval", "Active", "Rejected", "Revoked", "Expired",
]);
const permission = z.enum(["chef.nominate", "chef.invite", "chef.approve", "admin.invite", "admin.approve"]);
export type Role = z.infer<typeof role>;
export type Permission = z.infer<typeof permission>;

export const requests = {
  list: empty,
  nominate: z.strictObject({ username }),
  issue: z.strictObject({ username, role }),
  revoke: z.strictObject({ id }),
  "approval-start": z.strictObject({ id, confirmed: z.literal(true) }),
  "approval-finish": z.strictObject({ id, credential: authentication.finish.shape.credential }),
  exchange: z.strictObject({ username, token: secret }),
  status: empty,
  start: empty,
  finish: enrollment.finish,
};
export type Operation = keyof typeof requests;
export const operation = z.enum(Object.keys(requests) as Operation[]);

const fields = { id, username, role, status, expiresAt: z.iso.datetime().nullable() };
const base = z.strictObject(fields);
function validDeadline(row: z.infer<typeof base>) {
  if (row.status === "Nominated") return row.role === "Chef" && row.expiresAt === null;
  if (["Invited", "Enrolling", "PendingApproval"].includes(row.status)) return row.expiresAt !== null;
  return true;
}

export const item = base.refine(validDeadline);
export type Item = z.infer<typeof item>;
export const list = z.strictObject({
  permissions: z.array(permission).max(permission.options.length).refine(values => values.length === new Set(values).size),
  items: z.array(item).refine(values => values.every(row =>
    ["Nominated", "Invited", "Enrolling", "PendingApproval"].includes(row.status)) &&
    values.length === new Set(values.map(row => row.id)).size),
});
export type InvitationList = z.infer<typeof list>;
export const issued = z.strictObject({
  ...fields, status: z.literal("Invited"), expiresAt: z.iso.datetime(), token: secret,
});
const enrolling = z.strictObject({ ...fields, status: z.literal("Enrolling"), expiresAt: z.iso.datetime() });
export const exchanged = enrolling.extend({ session: secret });
export const approvalStart = z.strictObject({ publicKey: challenge.shape.publicKey });
export const receipts = {
  list,
  nominate: item.refine(row => row.status === "Nominated"),
  issue: issued,
  revoke: item.refine(row => row.status === "Revoked" || row.status === "Rejected"),
  "approval-start": approvalStart,
  "approval-finish": item.refine(row => row.status === "Active"),
  exchange: enrolling,
  status: item.refine(row => row.status !== "Nominated" && row.status !== "Invited"),
  start: creation,
  finish: item.refine(row => row.status === "PendingApproval"),
};

export const failure = z.strictObject({
  code: z.enum(["invalid", "invalid_session", "forbidden", "conflict", "expired", "invalid_credential", "unavailable"]),
});
export type Failure = z.infer<typeof failure>["code"];
export const errorStatus: Record<Failure, number> = {
  invalid: 400, invalid_session: 401, forbidden: 403, conflict: 409,
  expired: 410, invalid_credential: 422, unavailable: 503,
};
