import { z } from "zod";
import { binary, empty, secret } from "../../shared/auth-contract.ts";

export const operation = z.enum(["exchange", "status", "start", "finish"]);
export type Operation = z.infer<typeof operation>;

const usernamePattern = /^[a-zA-Z0-9._-]{3,64}$/;

// Match the server's Unicode scalar count without trimming or normalizing the password.
const recoveryPassword = z.string()
  .regex(/^[^\p{Cc}\p{Cs}]{15,128}$/u)
  .regex(/[^\p{White_Space}]/u);

export const requests = {
  exchange: z.strictObject({
    token: secret,
    username: z.string().trim().regex(usernamePattern),
    password: recoveryPassword,
  }).refine(({ username, password }) =>
    !usernamePattern.test(password) || username.toLowerCase() !== password.toLowerCase(), { path: ["password"] }),
  status: empty,
  start: empty,
  finish: z.strictObject({
    credential: z.object({
      id: binary,
      rawId: binary,
      type: z.literal("public-key"),
      authenticatorAttachment: z.enum(["platform", "cross-platform"]).nullish(),
      response: z.object({
        attestationObject: binary,
        clientDataJSON: binary,
        transports: z.array(z.string()).optional(),
      }),
      clientExtensionResults: z.object({ credProps: z.object({ rk: z.boolean().optional() }).optional() }),
    }),
  }),
};

// Whitelist the data returned to the browser. Session material belongs to the BFF.
const expiresAt = z.iso.datetime();
export const primary = z.object({ status: z.literal("primary"), expiresAt });
export const exchanged = primary.extend({ session: secret });
export const completed = z.object({ status: z.literal("completed"), expiresAt });
export const progress = z.union([primary, completed]);
export type Progress = z.infer<typeof progress>;

export const creation = z.object({
  publicKey: z.object({
    challenge: binary,
    rp: z.object({ id: z.string().min(1), name: z.string() }),
    user: z.object({ id: binary, name: z.string(), displayName: z.string() }),
    pubKeyCredParams: z.array(z.object({ type: z.literal("public-key"), alg: z.int() })).min(1),
    timeout: z.number().positive().optional(),
    attestation: z.string().optional(),
    authenticatorSelection: z.object({
      userVerification: z.literal("required"),
      authenticatorAttachment: z.enum(["platform", "cross-platform"]).nullish().transform(value => value ?? undefined),
      residentKey: z.enum(["required", "preferred", "discouraged"]).optional(),
      requireResidentKey: z.boolean().optional(),
    }),
    excludeCredentials: z.array(z.object({
      id: binary, type: z.literal("public-key"), transports: z.array(z.string()).optional(),
    })).optional(),
    extensions: z.object({
      credProps: z.boolean().optional(),
      credentialProtectionPolicy: z.enum([
        "userVerificationOptional", "userVerificationOptionalWithCredentialIDList", "userVerificationRequired",
      ]).optional(),
      enforceCredentialProtectionPolicy: z.boolean().optional(),
      minPinLength: z.boolean().optional(),
      hmacCreateSecret: z.boolean().optional(),
      uvm: z.boolean().optional(),
    }).optional(),
    hints: z.array(z.string()).optional(),
  }),
});

export const failure = z.object({
  code: z.enum([
    "invalid", "used", "expired", "revoked", "unavailable", "invalid_credential",
    "conflict", "forbidden", "invalid_session",
  ]),
});
export type Failure = z.infer<typeof failure>["code"];
