import { changedPhoto, downloads, prepared, receipt, requests, type Operation } from "./contract.ts";

// Only the BFF knows which private bucket belongs to this installation.
// Check the raw path too so URL normalization cannot hide an extra segment.
function checkGrant(origin: string, bucket: string | undefined, file: string,
  { url, expiresAt }: { url: string; expiresAt: string }, lifetime: number) {
  const base = bucket === undefined && new URL(origin).hostname === "localhost"
    ? "http://127.0.0.1:9081/"
    : bucket && /^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(bucket)
      ? "https://storage.googleapis.com/" + bucket + "/" : undefined;
  const remaining = Date.parse(expiresAt) - Date.now();
  if (!base || !url.startsWith(base + file + "?") || url.includes("#") || /[\s\\]/.test(url) ||
      new URL(url).search.length < 2 || !(remaining > 0 && remaining <= lifetime + 15_000)) {
    throw new Error("Invalid object grant");
  }
}

export function verifiedResponse(action: Operation, input: unknown, data: unknown, origin: string, bucket?: string) {
  switch (action) {
    case "prepare": {
      const upload = prepared.parse(data);
      checkGrant(origin, bucket, upload.uploadId + ".pending", upload, 120_000);
      return upload;
    }
    case "complete": {
      const result = receipt.parse(data);
      if (result.photoKey !== requests.complete.parse(input).uploadId) throw new Error("Unexpected upload");
      return result;
    }
    case "remove": return changedPhoto(requests.remove.parse(input), false, data);
    case "download": {
      const { keys, variant } = requests.download.parse(input);
      const allowed = new Set(keys);
      const result = downloads.parse(data);
      for (const entry of result.items) {
        if (!allowed.delete(entry.key)) throw new Error("Unexpected photo");
        checkGrant(origin, bucket, entry.key + "." + variant + ".jpg", entry, 300_000);
      }
      return result;
    }
  }
}
