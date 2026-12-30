import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { receipts, requests, sameVisit } from "../src/features/visits/contract.ts";

const tableId = randomUUID();
const sessionId = randomUUID();
const guest = { tableId, sessionId };

test("only the scoped staff request issues a QR and only its exact token can be submitted", () => {
  const token = randomBytes(32).toString("hex");
  assert.ok(requests.qr.safeParse(guest).success);
  assert.ok(!requests.qr.safeParse({ tableId }).success);
  assert.ok(receipts.qr.safeParse({ token }).success);
  assert.ok(!receipts.qr.safeParse({ token, expiresAt: null }).success);
  assert.ok(requests.join.safeParse({ tableId, token }).success);
  assert.ok(!requests.join.safeParse({ tableId, code: "00000012" }).success);
  for (const value of [null, undefined, 12, "00000012", "A".repeat(64), token.slice(1), token + "0"]) {
    assert.ok(!requests.join.safeParse({ tableId, token: value }).success);
  }
  assert.ok(!requests.join.safeParse({ tableId, token, sessionId }).success);
  assert.ok(!requests.lookup.safeParse({ tableId, token }).success);
});

test("guest views require a matching table and session and one pending call per kind", () => {
  const call = { id: randomUUID(), kind: "staff", requestedAt: "2030-12-31T19:00:00Z" };
  const visit = { ...guest, number: 7, calls: [call] };
  assert.equal(sameVisit(guest, visit), true);
  assert.equal(sameVisit(guest, { tableId, sessionId: randomUUID() }), false);
  assert.equal(sameVisit(guest, { tableId: randomUUID(), sessionId }), false);
  assert.equal(receipts.state.safeParse({ ...visit, calls: [call, call] }).success, false);
  assert.equal(receipts.join.safeParse({ visit, token: "a".repeat(64) }).success, false);
  assert.equal(receipts.join.safeParse({ visit }).success, true);
});
