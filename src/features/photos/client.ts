import { boundPost, readBound } from "../staff-auth/bound-client";
import { contextHeader, type SessionContext } from "../staff-auth/contract";
import { changedPhoto, prepared, receipt, type Target } from "./contract";
import { measure, uploadFile } from "./transfer";

async function metadata(action: "prepare" | "complete", body: unknown, context: SessionContext, signal: AbortSignal) {
  const start = performance.now();
  let response: Response | undefined;
  try {
    response = await fetch("/api/photos/" + action, {
      method: "POST", headers: { "content-type": "application/json", [contextHeader]: context },
      body: JSON.stringify(body), cache: "no-store", redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(action === "complete" ? 32_000 : 14_000)]),
    });
    if (response.status === 400 || response.status === 413) {
      await response.body?.cancel();
      return;
    }
    return response;
  } finally {
    measure(action, start, response?.status ?? 0, response?.headers.get("x-request-id") ?? null);
  }
}

export async function changePhoto({ id, revision }: Target, file: File | null, context: SessionContext, signal: AbortSignal) {
  const input = { id, revision };
  if (!file) {
    const result = await boundPost("/api/photos/remove", input, receipt, context, signal);
    return changedPhoto(input, false, result);
  }

  const first = await metadata("prepare", { ...input, contentType: file.type, size: file.size }, context, signal);
  if (!first) return;
  const { uploadId, url } = await readBound(first, prepared, signal);
  await uploadFile(url, file, signal, first.headers.get("x-request-id"));
  signal.throwIfAborted();

  // Reuse the reviewed session context even if another tab has changed accounts.
  const last = await metadata("complete", { uploadId }, context, signal);
  if (!last) return;
  const result = changedPhoto(input, true, await readBound(last, receipt, signal));
  if (result.photoKey !== uploadId) throw new Error("Unexpected upload");
  return result;
}
