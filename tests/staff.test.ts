import { test } from "node:test";
import assert from "node:assert/strict";
import { challenge, operation, profile, requests, signedIn, signedOut, started } from "../src/features/staff-auth/contract.ts";

const expiresAt = "2026-12-28T18:25:00Z";
const publicKey = { challenge: "dGVzdA", rpId: "localhost", timeout: 120000, userVerification: "required" };
const account = { name: "Test owner", role: "Owner", expiresAt };

test("staff sign-in is discoverable, requires verification and exposes no server handle", () => {
  const attempt = "a".repeat(64);
  const receipt = { publicKey, expiresAt, attempt, internal: "hidden" };
  assert.deepEqual(challenge.parse(receipt), { publicKey, expiresAt });
  assert.ok(started.safeParse(receipt).success);
  assert.ok(!started.safeParse({ publicKey, expiresAt }).success);
  for (const change of [
    { userVerification: "preferred" }, { allowCredentials: [{ id: "id", type: "public-key" }] },
    { challenge: "invalid!" }, { timeout: 0 }, { timeout: 120001 }, { rpId: "" },
  ]) {
    assert.ok(!challenge.safeParse({ publicKey: { ...publicKey, ...change }, expiresAt }).success);
  }
});

test("staff sessions accept only known roles and UTC deadlines and never expose tokens", () => {
  const session = "a".repeat(64);
  for (const role of ["Owner", "Admin", "Chef"]) {
    const data = { ...account, role, session, credentials: "hidden" };
    assert.deepEqual(profile.parse(data), { ...account, role });
    assert.deepEqual(signedIn.parse(data), { ...account, role, session });
  }
  assert.ok(!signedIn.safeParse(account).success);
  assert.ok(!signedIn.safeParse({ ...account, session: "123" }).success);
  assert.ok(!profile.safeParse({ ...account, expiresAt: "2026-12-28T18:25:00+07:00" }).success);
  assert.ok(!profile.safeParse({ ...account, role: "manager" }).success);
  assert.ok(!signedOut.safeParse({ signedOut: false }).success);
  assert.deepEqual(signedOut.parse({ signedOut: true, session }), { signedOut: true });
});

test("account passwords, client-selected roles and registration data cannot authenticate staff", () => {
  const credential = {
    id: "AQID", rawId: "AQID", type: "public-key",
    response: { clientDataJSON: "AQID", userHandle: "AQID", signature: "AQID", authenticatorData: "AQID" },
    clientExtensionResults: {},
  };
  assert.ok(!operation.safeParse("password").success);
  assert.ok(requests.finish.safeParse({ credential }).success);
  assert.ok(!requests.finish.safeParse({ credential: { ...credential, rawId: "dGVzdA" } }).success);
  assert.ok(!requests.finish.safeParse({ credential: { ...credential, response: { attestationObject: "AQID" } } }).success);
  for (const schema of Object.values(requests)) {
    assert.ok(!schema.safeParse({ password: "test" }).success);
    assert.ok(!schema.safeParse({ role: "Owner", credential }).success);
    assert.ok(!schema.safeParse({ session: "a".repeat(64) }).success);
  }
});
