import { batchLimit, downloads, type Variant } from "./contract.ts";
import { downloadFile, measure } from "./transfer.ts";

type Grant = { url: string; requestId: string | null };
type Pending = { key: string; signal: AbortSignal; resolve: (grant?: Grant) => void };
const waiting: Record<Variant, Pending[]> = { thumb: [], full: [] };

async function sign(variant: Variant, batch: Pending[]) {
  const start = performance.now();
  const grants = new Map<string, Grant>();
  let status = 0;
  let requestId: string | null = null;
  try {
    const response = await fetch("/api/photos/download", {
      method: "POST", credentials: "omit", redirect: "error", cache: "no-store",
      headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(14_000),
      body: JSON.stringify({ variant, keys: batch.map(task => task.key) }),
    });
    status = response.status;
    requestId = response.headers.get("x-request-id");
    if (!response.ok) return;
    const { items } = downloads.parse(await response.json());
    for (const { key, url } of items) grants.set(key, { url, requestId });
  } catch {
    // Missing grants produce a text-only error. Never forward errors that may include a URL.
  } finally {
    for (const task of batch) task.resolve(grants.get(task.key));
    measure("download", start, status, requestId);
  }
}

function resolveGrant(key: string, variant: Variant, signal: AbortSignal) {
  return new Promise<Grant | undefined>(resolve => {
    const pending = waiting[variant];
    pending.push({ key, signal, resolve });
    if (pending.length !== 1) return;
    // Collect visible cards from the same render, not one signing call per card.
    setTimeout(() => {
      const live = pending.splice(0).filter(task => {
        if (!task.signal.aborted) return true;
        task.resolve();
        return false;
      });
      for (let i = 0; i < live.length; i += batchLimit) void sign(variant, live.slice(i, i + batchLimit));
    }, 0);
  });
}

async function load(key: string, variant: Variant, signal: AbortSignal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const grant = await resolveGrant(key, variant, signal);
    if (!grant || signal.aborted) return;
    const file = await downloadFile(grant.url, variant, grant.requestId, signal);
    if (file !== "expired") return file;
    if (signal.aborted) return;
  }
}

type Flight = { users: number; controller: AbortController; result: Promise<Blob | undefined> };
const flights = new Map<string, Flight>();
// Cache only verified thumbnail bytes. Never retain grants or full-size photos.
const thumbnails = new Map<string, { file: Blob; until: number }>();

export function acquirePhoto(key: string, variant: Variant) {
  const cached = variant === "thumb" && thumbnails.get(key);
  if (cached && cached.until > Date.now()) return { result: Promise.resolve(cached.file), release() {} };
  const resource = key + "." + variant;
  let flight = flights.get(resource);
  if (!flight) {
    const controller = new AbortController();
    const result = load(key, variant, controller.signal).then(file => {
      if (file && variant === "thumb" && !controller.signal.aborted) {
        const oldest = thumbnails.keys().next().value;
        if (thumbnails.size >= 32 && oldest !== undefined) thumbnails.delete(oldest);
        thumbnails.set(key, { file, until: Date.now() + 30_000 });
      }
      return file;
    }).catch(() => undefined).finally(() => {
      if (flights.get(resource)?.controller === controller) flights.delete(resource);
    });
    flight = { users: 0, controller, result };
    flights.set(resource, flight);
  }
  const current = flight;
  current.users++;
  return { result: current.result, release() {
    if (--current.users === 0 && flights.get(resource) === current) {
      flights.delete(resource);
      current.controller.abort();
    }
  } };
}
