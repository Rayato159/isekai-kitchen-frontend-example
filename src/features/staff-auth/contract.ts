import { z } from "zod";
import { binary, empty, secret } from "../../shared/auth-contract.ts";

export const operation = z.enum(["start", "finish", "session", "logout"]);
export type Operation = z.infer<typeof operation>;

export const requests = {
  start: empty,
  finish: z.strictObject({
    credential: z.strictObject({
      id: binary,
      rawId: binary,
      type: z.literal("public-key"),
      authenticatorAttachment: z.enum(["platform", "cross-platform"]).nullish(),
      response: z.strictObject({
        clientDataJSON: binary,
        authenticatorData: binary,
        signature: binary,
        userHandle: binary,
      }),
      clientExtensionResults: z.object({}),
    }).refine(({ id, rawId }) => id === rawId),
  }),
  session: empty,
  logout: empty,
};

const expiresAt = z.iso.datetime();
export const challenge = z.object({
  expiresAt,
  publicKey: z.object({
    challenge: binary,
    rpId: z.string().min(1),
    timeout: z.int().positive().max(120_000),
    userVerification: z.literal("required"),
    allowCredentials: z.array(z.never()).max(0).optional(),
  }),
});
export const profile = z.object({
  name: z.string().min(1).max(160),
  role: z.enum(["Owner", "Admin", "Chef"]),
  expiresAt,
});
export type Profile = z.infer<typeof profile>;

// A comparison value for one browser session. Never accepted as a credential.
export const contextHeader = "x-staff-context";
export const sessionContext = z.string().regex(/^[A-Za-z0-9_-]{43}$/).brand<"SessionContext">();
export type SessionContext = z.infer<typeof sessionContext>;

// Server-only receipts. Strip both bearer values before responding to browser JavaScript.
export const started = challenge.extend({ attempt: secret });
export const signedIn = profile.extend({ session: secret });
export const signedOut = z.object({ signedOut: z.literal(true) });

export const failure = z.object({
  code: z.enum([
    "invalid", "forbidden", "invalid_credential", "invalid_session", "expired", "rate_limited", "unavailable",
  ]),
});
export type Failure = z.infer<typeof failure>["code"];
