import { boundedBytes } from "./bytes.ts";
import { matchesType, type Variant } from "./contract.ts";

// A signed URL is a bearer grant. Never use it as a timing name or as an
// image src, and never follow redirects or attach the restaurant's cookies.
const direct = { credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer" } as const;

export function measure(phase: "prepare" | "put" | "complete" | "download" | Variant, start: number,
  status: number, requestId: string | null) {
  const name = "kitchen.photo." + phase;
  if (performance.getEntriesByName(name, "measure").length >= 64) performance.clearMeasures(name);
  const request_id = requestId && /^[0-9a-f-]{36}$/.test(requestId) ? requestId : undefined;
  performance.measure(name, { start, detail: { status, request_id } });
}

export async function uploadFile(url: string, file: File, signal: AbortSignal, requestId: string | null) {
  const start = performance.now();
  let status = 0;
  try {
    // Let the browser derive Content-Length from this exact File object.
    const transfer = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const response = await fetch(url, {
      ...direct, method: "PUT", body: file, signal: transfer,
      headers: { "content-type": file.type, "x-goog-if-generation-match": "0" },
    });
    status = response.status;
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Photo upload failed");
    }
    // Drain the empty acknowledgement. Cancelling even successful responses
    // was showing up as aborted transfers in Chromium network traces.
    if (response.body) await boundedBytes(response, 1024, transfer);
  } finally {
    measure("put", start, status, requestId);
  }
}

export async function downloadFile(url: string, variant: Variant, requestId: string | null, cancel: AbortSignal) {
  const start = performance.now();
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(20_000)]);
  let status = 0;
  try {
    const response = await fetch(url, { ...direct, signal });
    status = response.status;
    if (status !== 200 || response.headers.get("content-type")?.split(";")[0] !== "image/jpeg") {
      await response.body?.cancel();
      if (status === 401 || status === 403 || status === 410) return "expired";
      throw new Error("Photo unavailable");
    }
    const bytes = await boundedBytes(response, variant === "thumb" ? 256 * 1024 : 20 * 1024 * 1024, signal);
    if (!matchesType(bytes, "image/jpeg")) throw new Error("Unexpected image");
    return new Blob([bytes], { type: "image/jpeg" });
  } finally {
    measure(variant, start, status, requestId);
  }
}
