import "server-only";

// Cloud Run authenticates the service using a separate header. The other
// Authorization header still belongs to the person or device using the app.
const identity = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";
let cached: { audience: string; until: number; value: Promise<string> } | undefined;

async function identityToken(audience: string) {
  const url = new URL(identity);
  url.searchParams.set("audience", audience);
  const response = await fetch(url, {
    headers: { "Metadata-Flavor": "Google" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok || response.headers.get("metadata-flavor") !== "Google") {
    throw new Error("Service identity unavailable");
  }
  const token = (await response.text()).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new Error("Invalid service identity");
  return token;
}

function currentIdentity(audience: string) {
  if (cached?.audience === audience && cached.until > Date.now()) return cached.value;
  // Metadata ID tokens last one hour. Coalesce concurrent requests and
  // discard failed lookups immediately. Never persist or log the result.
  const value = identityToken(audience);
  cached = { audience, value, until: Date.now() + 40 * 60_000 };
  value.catch(() => { if (cached?.value === value) cached = undefined; });
  return value;
}

export async function apiFetch(path: string, init: RequestInit) {
  const base = new URL(process.env.API_BASE_URL ?? "http://127.0.0.1:8080");
  const url = new URL(path, base);
  const audience = process.env.CLOUD_RUN_AUDIENCE;
  if (url.origin !== base.origin || !url.pathname.startsWith("/api/v1/") ||
      base.username || base.password || url.username || url.password) {
    throw new Error("Invalid API destination");
  }
  const headers = new Headers(init.headers);
  headers.delete("X-Serverless-Authorization");
  if (audience) {
    if (base.protocol !== "https:") throw new Error("HTTPS required for service identity");
    headers.set("X-Serverless-Authorization", "Bearer " + await currentIdentity(audience));
  } else if (process.env.K_SERVICE) {
    throw new Error("Missing service audience");
  }
  return fetch(url, { ...init, headers, cache: "no-store", redirect: "error" });
}
