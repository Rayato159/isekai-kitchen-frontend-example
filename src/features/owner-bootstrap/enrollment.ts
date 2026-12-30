import type { z } from "zod";
import { completed, creation, failure, primary, progress, requests, type Failure, type Operation } from "./contract";

export type Notice = Failure | "username" | "password" | "mismatch" | "unsupported" | "interrupted" | "duplicate" | "device";

class EnrollmentError extends Error {
  constructor(readonly code: Notice) {
    super(code);
  }
}

export function notice(error: unknown): Notice {
  return error instanceof EnrollmentError ? error.code : "unavailable";
}

async function post<T>(action: Operation, body: unknown, schema: z.ZodType<T>, signal?: AbortSignal) {
  const response = await fetch("/api/owner-bootstrap/" + action, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), cache: "no-store", redirect: "error", signal,
  });
  const data: unknown = await response.json();
  if (!response.ok) throw new EnrollmentError(failure.parse(data).code);
  return schema.parse(data);
}

function requireWebAuthn() {
  if (!window.isSecureContext || !window.PublicKeyCredential ||
      typeof PublicKeyCredential.parseCreationOptionsFromJSON !== "function" ||
      typeof PublicKeyCredential.prototype.toJSON !== "function") {
    throw new EnrollmentError("unsupported");
  }
}

export async function exchange(form: HTMLFormElement) {
  requireWebAuthn();
  const field = (id: string) => form.elements.namedItem(id) as HTMLInputElement;
  const code = field("token");
  const input = requests.exchange.safeParse({
    token: code.value.trim(), username: field("username").value, password: field("password").value,
  });
  if (!input.success) {
    const name = input.error.issues[0]?.path[0];
    if (name === "username" || name === "password") {
      field(name).focus();
      throw new EnrollmentError(name);
    }
    code.focus();
    throw new EnrollmentError("invalid");
  }
  if (input.data.password !== field("confirmPassword").value) {
    field("confirmPassword").focus();
    throw new EnrollmentError("mismatch");
  }
  try {
    return await post("exchange", input.data, primary);
  } catch (error) {
    if (["expired", "used", "revoked"].includes(notice(error))) {
      form.reset();
      code.focus();
    }
    throw error;
  }
}

export function checkStatus(signal: AbortSignal) {
  return post("status", {}, progress, signal);
}

export async function registerPasskey() {
  requireWebAuthn();
  const options = await post("start", {}, creation);
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options.publicKey);
  let key: Credential | null;
  try {
    key = await navigator.credentials.create({ publicKey });
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === "InvalidStateError") throw new EnrollmentError("duplicate");
      if (error.name === "NotSupportedError") throw new EnrollmentError("unsupported");
      if (error.name === "AbortError" || error.name === "NotAllowedError") throw new EnrollmentError("interrupted");
    }
    throw new EnrollmentError("device");
  }
  if (!(key instanceof PublicKeyCredential)) throw new EnrollmentError("interrupted");
  return post("finish", { credential: key.toJSON() }, completed);
}
