import { z } from "zod";
import { secret } from "../../shared/auth-contract.ts";
import { creation, requests as enrollment } from "../owner-bootstrap/contract.ts";
import { started as assertion, requests as accounts } from "../staff-accounts/contract.ts";
import { username } from "../staff-invitations/contract.ts";

export { failure, errorStatus, type Failure } from "../staff-accounts/contract.ts";
export const recoveryHeader = "x-recovery-context";
export const recoveryContext = z.string().regex(/^[A-Za-z0-9_-]{43}$/).brand<"RecoveryContext">();
export const reason = z.enum(["lost_device", "replaced_device"]);
export type Reason = z.infer<typeof reason>;
export const requests = {
  "issue-start": z.strictObject({
    targetId: accounts.start.shape.targetId, revision: accounts.start.shape.revision,
    reason, identityChecked: z.literal(true),
  }),
  "issue-finish": accounts.finish,
  start: z.strictObject({ code: secret, username, password: enrollment.exchange.shape.password.optional() }),
  finish: enrollment.finish.refine(({ credential }) => credential.id === credential.rawId),
};
export type Operation = keyof typeof requests;
export const operation = z.enum(Object.keys(requests) as Operation[]);
const expiresAt = z.iso.datetime();
const registration = z.strictObject({ expiresAt, publicKey: creation.shape.publicKey });
export const started = registration.extend({ token: secret });
export const issued = z.strictObject({ code: secret, expiresAt });
export type Issued = z.infer<typeof issued>;
export const receipts = {
  "issue-start": assertion,
  "issue-finish": issued,
  start: registration,
  finish: z.strictObject({ completed: z.literal(true) }),
};
