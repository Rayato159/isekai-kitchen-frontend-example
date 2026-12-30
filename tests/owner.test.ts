import { test } from "node:test";
import assert from "node:assert/strict";
import { validOrigin } from "../src/shared/auth-contract.ts";
import { completed, creation, exchanged, progress, requests } from "../src/features/owner-bootstrap/contract.ts";

const input = { username: "demo-A.1", token: "a".repeat(64), password: "x".repeat(15) };

test("exchange accepts only a setup code, trimmed ASCII username and recovery password", () => {
  assert.deepEqual(requests.exchange.parse({ ...input, username: " demo-A.1 " }), input);
  for (const username of ["abc", "a".repeat(64), "._-"]) {
    assert.equal(requests.exchange.safeParse({ ...input, username }).success, true);
  }
  for (const change of [
    { username: "ab" }, { username: "a".repeat(65) }, { username: "demo name" }, { username: "ชื่อ" },
    { username: "a\u202eb" }, { username: "a\nb" }, { token: "A".repeat(64) }, { token: "1".repeat(63) },
    { password: undefined }, { role: "Owner" }, { name: "test" }, { recipient: "test" }, { confirmPassword: "" },
  ]) assert.equal(requests.exchange.safeParse({ ...input, ...change }).success, false);
});

test("recovery passwords count Unicode scalars and preserve whitespace exactly", () => {
  for (const password of ["🐱".repeat(15), "🐱".repeat(128), " " + "ก".repeat(13) + " "]) {
    assert.equal(requests.exchange.parse({ ...input, password }).password, password);
  }
  for (const password of [
    "🐱".repeat(14), "x".repeat(129), " ".repeat(15), "\u2003".repeat(15),
    input.password + "\n", input.password + "\u007f", input.password + "\ud800",
  ]) assert.equal(requests.exchange.safeParse({ ...input, password }).success, false);
  assert.equal(requests.exchange.safeParse({ ...input, username: "X".repeat(15) }).success, false);
  // The API compares ASCII aliases without folding unrelated Unicode scalars.
  assert.equal(requests.exchange.safeParse({ ...input, username: "k".repeat(15), password: "K".repeat(15) }).success, true);
});

test("only a configured secure origin or local development origin may submit", () => {
  const origin = "https://staff.example";
  assert.equal(validOrigin(origin, origin, "same-origin"), true);
  assert.equal(validOrigin("http://localhost:3000", "http://localhost:3000", null), true);
  assert.equal(validOrigin(origin, null, null), false);
  assert.equal(validOrigin(origin, origin, "same-site"), false);
  assert.equal(validOrigin(origin, origin + ".invalid", null), false);
  assert.equal(validOrigin("http://staff.example", "http://staff.example", null), false);
});

test("progress only returns the two valid statuses and their UTC deadlines", () => {
  const expiresAt = "2026-12-28T18:25:00Z";
  for (const status of ["primary", "completed"]) {
    const saved = { status, expiresAt };
    assert.deepEqual(progress.parse({ ...saved, session: "hidden", reference: "hidden", ...input }), saved);
  }
  for (const status of ["backup", "pending", "active"]) {
    assert.equal(progress.safeParse({ status, expiresAt }).success, false);
  }
  assert.equal(progress.safeParse({ status: "primary", expiresAt: "2026-12-28T18:25:00+07:00" }).success, false);
});

test("exchange starts registration and only finish can activate the owner", () => {
  const expiresAt = "2026-12-28T18:25:00Z";
  const receipt = { session: "1".repeat(64), status: "primary", expiresAt };
  assert.deepEqual(exchanged.parse({ ...receipt, ...input }), receipt);
  assert.equal(exchanged.safeParse({ ...receipt, status: "completed" }).success, false);
  assert.equal(completed.safeParse({ status: "completed", expiresAt }).success, true);
  for (const status of ["primary", "backup", "pending"]) {
    assert.equal(completed.safeParse({ status, expiresAt }).success, false);
  }
});

test("passkey options require user verification", () => {
  const options = {
    rp: { id: "localhost", name: "Kitchen" }, challenge: "dGVzdA",
    user: { id: "dGVzdA", name: "test", displayName: "Test" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  };
  const accepts = (userVerification: string) => creation.safeParse({
    publicKey: { ...options, authenticatorSelection: { userVerification } },
  }).success;
  assert.equal(accepts("required"), true);
  assert.equal(accepts("preferred"), false);
});
