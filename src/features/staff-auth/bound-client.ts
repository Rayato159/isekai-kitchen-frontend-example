import type { z } from "zod";
import { errorStatus, failure, sessionChanged } from "../staff-accounts/contract";
import { notice } from "./authentication";
import { contextHeader, type SessionContext } from "./contract";

export type StaffIssue = "changed" | "signin" | "forbidden" | "conflict" | "unavailable";
class RequestError extends Error {
  constructor(readonly code: StaffIssue) { super(code); }
}

export function staffIssue(error: unknown): StaffIssue {
  if (error instanceof RequestError) return error.code;
  const code = notice(error);
  if (code === "expired" || code === "invalid_session") return "signin";
  return code === "forbidden" ? code : "unavailable";
}

export async function boundPost<T>(path: `/api/${string}`, input: unknown, schema: z.ZodType<T>,
  context: SessionContext, signal: AbortSignal): Promise<T> {
  return displayPost(path, input, schema, contextHeader, context, signal);
}

export async function displayPost<T>(path: `/api/${string}`, input: unknown, schema: z.ZodType<T>,
  header: typeof contextHeader | "x-kitchen-context", context: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "POST", headers: { "content-type": "application/json", [header]: context },
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    body: JSON.stringify(input), cache: "no-store", redirect: "error",
  });
  return readBound(response, schema, signal);
}

export async function readBound<T>(response: Response, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
  const json: unknown = await response.json();
  signal.throwIfAborted();
  if (response.ok) return schema.parse(json);
  if (response.status === 409 && sessionChanged.safeParse(json).success) throw new RequestError("changed");
  const { code } = failure.parse(json);
  if (response.status !== errorStatus[code]) throw new RequestError("unavailable");
  if (code === "expired" || code === "invalid_session") throw new RequestError("signin");
  if (code === "forbidden" || code === "conflict") throw new RequestError(code);
  throw new RequestError("unavailable");
}
