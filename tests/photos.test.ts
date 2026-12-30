import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { fixture } from "./fixtures.ts";
import { addLine } from "../src/features/cart/cart.ts";
import { canToggle, command, menuFields, state } from "../src/features/catalog/contract.ts";
import { menuSchema } from "../src/features/menu/contract.ts";
import { prepare } from "../src/features/orders/contract.ts";
import { boundedBytes, TooLarge } from "../src/features/photos/bytes.ts";
import { changedPhoto, fits, matchesType, maxUpload, photoKey, requests } from "../src/features/photos/contract.ts";

import { verifiedResponse } from "../src/features/photos/signed-response.ts";
import { acquirePhoto } from "../src/features/photos/downloads.ts";

test("a photo key is strictly an opaque identifier, never a catalog write or kitchen instruction", () => {
  const dish = { ...fixture.items[0], photoKey: randomUUID() };
  const catalog = state.parse({ items: [{ ...dish, revision: 1 }] });
  const row = catalog.items[0];
  assert.ok(canToggle(row));
  const item = menuFields(row);
  assert.equal("photoKey" in item, false);
  assert.equal(command.safeParse({ action: "create", item: { ...item, photoKey: dish.photoKey } }).success, false);
  assert.equal(menuSchema.parse({ ...fixture, items: [dish] }).items[0].photoKey, dish.photoKey);
  const basket = addLine([], dish, 1, "");
  assert.ok(basket);
  const order = prepare({ tableId: randomUUID(), sessionId: randomUUID() }, basket, randomUUID());
  assert.ok(order);
  assert.equal("photoKey" in order.lines[0], false);
  for (const invalid of ["../image", "https://example.invalid/image", "x", "00000000-0000-0000-0000-000000000000"]) {
    assert.equal(photoKey.safeParse(invalid).success, false);
  }
});

test("photo changes must match the reviewed dish, next revision and expected operation", () => {
  const target = requests.remove.parse({ id: 1, revision: 2 });
  for (const bad of [-1, 0, 1.2, "2", 2147483648]) {
    assert.equal(requests.remove.safeParse({ ...target, revision: bad }).success, false);
  }
  const upload = { id: 1, revision: 3, photoKey: randomUUID() };
  assert.deepEqual(changedPhoto(target, true, upload), upload);
  assert.throws(() => changedPhoto(target, true, { ...upload, id: 2 }));
  assert.throws(() => changedPhoto(target, true, { ...upload, revision: 2 }));
  assert.throws(() => changedPhoto(target, false, upload));
  assert.equal(changedPhoto(target, false, { ...upload, photoKey: null }).photoKey, null);
});

test("file type, image dimensions and decoded pixel budget are bounded independently", () => {
  assert.equal(maxUpload, 2097152);
  assert.equal(fits(4000, 3000), true);
  assert.equal(fits(4000, 3001), false);
  assert.equal(fits(4097, 1), false);
  assert.equal(fits(0, 1), false);
  assert.ok(matchesType(Uint8Array.of(255, 216, 255), "image/jpeg"));
  assert.ok(matchesType(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), "image/png"));
  assert.ok(matchesType(new TextEncoder().encode("RIFF1234WEBP"), "image/webp"));
  assert.equal(matchesType(new TextEncoder().encode("<svg/>"), "image/png"), false);
  assert.equal(matchesType(Uint8Array.of(255, 216, 255), "image/png"), false);
});

test("byte limits apply even to chunked bodies and false content lengths", async () => {
  const signal = new AbortController().signal;
  const data = new Response(Uint8Array.of(1, 2, 3));
  assert.deepEqual(await boundedBytes(data, 3, signal), Uint8Array.of(1, 2, 3));
  const streamed = () => new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Uint8Array.of(4, 5));
      controller.enqueue(Uint8Array.of(6, 7));
      controller.close();
    },
  });
  for (const headers of [undefined, { "content-length": "1" }, { "content-length": "12" }]) {
    await assert.rejects(boundedBytes(new Response(streamed(), { headers }), 3, signal), TooLarge);
  }
});

test("the signing API accepts bounded metadata only, never names, arbitrary URLs or duplicate keys", () => {
  const item = { id: 1, revision: 2, contentType: "image/png", size: maxUpload };
  assert.ok(requests.prepare.safeParse(item).success);
  for (const change of [{ filename: "x" }, { size: 0 }, { size: maxUpload + 1 }, { contentType: "image/gif" }]) {
    assert.equal(requests.prepare.safeParse({ ...item, ...change }).success, false);
  }
  const key = randomUUID();
  for (const keys of [[], [key, key], ["/any/url"], Array.from({ length: 65 }, () => randomUUID())]) {
    assert.equal(requests.download.safeParse({ keys, variant: "thumb" }).success, false);
  }
  assert.equal(requests.complete.safeParse({ uploadId: key, id: 1 }).success, false);
  assert.throws(() => verifiedResponse("complete", { uploadId: key },
    { id: 1, revision: 2, photoKey: randomUUID() }, "http://localhost:3000"));
});

test("only unexpired grants for this bucket, operation and exact object pass through the BFF", () => {
  const key = randomUUID();
  const file = key + ".pending";
  const local = "http://localhost:3000";
  const remote = "https://restaurant.example";
  const base = "https://storage.googleapis.com/menu-bucket/";
  const url = base + file + "?fixture=1";
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const upload = { url, expiresAt, uploadId: key };
  const verify = (data: unknown) => verifiedResponse("prepare", {}, data, remote, "menu-bucket");
  assert.ok(verify(upload));
  for (const bad of [
    url.replace("menu-bucket", "other"), url.replace(".pending", ".full.jpg"), url.replace("https:", "http:"),
    url.replace("storage.", "bad@storage."), url.replace(".com/", ".com.example/"), url + "#fragment",
    base + file, base + "other/../" + file + "?fixture=1", "http://127.0.0.1:9081/" + file + "?fixture=1",
  ]) assert.throws(() => verify({ ...upload, url: bad }));
  for (const delta of [-1000, 600_000]) {
    assert.throws(() => verify({ ...upload, expiresAt: new Date(Date.now() + delta).toISOString() }));
  }
  const entry = { key, expiresAt, url: "http://127.0.0.1:9081/" + key + ".thumb.jpg?fixture=1" };
  const input = { keys: [key], variant: "thumb" };
  const check = (items: unknown[], origin = local) => verifiedResponse("download", input, { items }, origin);
  assert.ok(check([entry]));
  assert.ok(check([]));
  assert.throws(() => check([entry], remote));
  assert.throws(() => check([entry, entry]));
  assert.throws(() => check([{ ...entry, key: randomUUID() }]));
  assert.throws(() => check([{ ...entry, url: entry.url.replace("thumb", "full") }]));
});

test("visible thumbnails share signing batches and bytes, cancelled subscribers do not block the others", async t => {
  const keys = Array.from({ length: 65 }, () => randomUUID());
  const batches: number[] = [];
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    if (url === "/api/photos/download") {
      const body = JSON.parse(String(init.body));
      batches.push(body.keys.length);
      return Response.json({ items: body.keys.map((key: string) => ({
        key, url: "http://127.0.0.1:9081/" + key + ".thumb.jpg?fixture=1",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      })) });
    }
    reads++;
    return new Response(Uint8Array.of(255, 216, 255), { headers: { "Content-Type": "image/jpeg" } });
  });
  const abandoned = acquirePhoto(keys[0], "thumb");
  const photos = keys.map(key => acquirePhoto(key, "thumb"));
  abandoned.release();
  assert.ok((await Promise.all(photos.map(task => task.result))).every(file => file instanceof Blob));
  photos.forEach(task => task.release());
  assert.deepEqual(batches, [64, 1]);
  const reused = acquirePhoto(keys.at(-1)!, "thumb");
  assert.ok(await reused.result);
  reused.release();
  assert.equal(reads, keys.length);
});
