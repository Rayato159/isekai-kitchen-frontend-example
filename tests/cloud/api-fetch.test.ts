import assert from "node:assert/strict";
import test from "node:test";
import { apiFetch } from "../../src/shared/api-fetch.ts";

test("the BFF isolates user credentials from service identity and never follows redirects", async t => {
  // This file runs in its own Node test process with synthetic configuration.
  process.env.API_BASE_URL = "http://127.0.0.1:8080";
  delete process.env.CLOUD_RUN_AUDIENCE;
  delete process.env.K_SERVICE;
  let lookups = 0;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    const h = new Headers(init.headers);
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    if (url.hostname === "metadata.google.internal") {
      assert.equal(h.get("metadata-flavor"), "Google");
      assert.equal(h.has("authorization"), false);
      assert.equal(url.searchParams.get("audience"), "urn:test");
      if (++lookups === 1) return new Response(null, { status: 503 });
      return new Response("fake.synthetic.identity", { headers: { "Metadata-Flavor": "Google" } });
    }
    calls++;
    assert.equal(h.get("authorization"), "Bearer fixture");
    assert.equal(h.get("x-serverless-authorization"), url.protocol === "https:" ? "Bearer fake.synthetic.identity" : null);
    return new Response(null, { status: 200 });
  });
  const init = { headers: { Authorization: "Bearer fixture", "X-Serverless-Authorization": "discard" } };
  await apiFetch("/api/v1/menu", init);
  process.env.K_SERVICE = "test";
  await assert.rejects(apiFetch("/api/v1/menu", init), /Missing/);
  process.env.CLOUD_RUN_AUDIENCE = "urn:test";
  await assert.rejects(apiFetch("/api/v1/menu", init), /HTTPS/);
  process.env.API_BASE_URL = "https://api.example.test";
  await assert.rejects(apiFetch("//unexpected.example/api/v1/menu", init), /destination/);
  await assert.rejects(apiFetch("/api/v1/menu", init), /unavailable/);
  await Promise.all(["menu", "photos/download", "orders/events", "staff-auth/session"].map(
    path => apiFetch("/api/v1/" + path, init),
  ));
  assert.equal(lookups, 2);
  assert.equal(calls, 5);
});
