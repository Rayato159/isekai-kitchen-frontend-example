import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  account, audit, event, failure, list, operation, requests, started,
} from "../src/features/staff-accounts/contract.ts";

const id = "6c1bdf63-11c9-4bd3-b06f-f245293bf4e4";
const active = { role: "Chef", status: "Active", kitchenAccess: true };
const chef = { ...active, name: "Fixture-Chef", id, revision: 0, actions: ["suspend"] };
const owner = { ...chef, id: randomUUID(), name: "Fixture-Owner", role: "Owner", actions: ["revokeKitchen"] };

test("account rows accept server actions once per target and guard Owner and closed accounts", () => {
  const admin = { ...chef, id: randomUUID(), role: "Admin", actions: ["revokeKitchen"] };
  assert.ok(list.safeParse({ items: [chef, admin] }).success);
  assert.ok(!list.safeParse({ items: [chef, owner] }).success);
  assert.ok(!list.safeParse({ items: [chef, chef] }).success);
  assert.ok(account.safeParse({ ...chef, status: "Deactivated", actions: [] }).success);
  for (const row of [
    owner, { ...owner, actions: [] }, { ...owner, actions: ["suspend"] }, { ...owner, actions: ["deactivate"] },
    { ...chef, actions: ["grantKitchen"] }, { ...chef, actions: ["revokeKitchen"] },
    { ...chef, status: "Deactivated" }, { ...chef, actions: ["suspend", "suspend"] },
    { ...chef, actions: ["delete"] }, { ...chef, revision: -1 }, { ...chef, role: "Guest" },
    { ...chef, token: "private" }, { ...chef, kitchenAccess: "false" },
  ]) assert.ok(!account.safeParse(row).success);
  assert.ok(!operation.safeParse("delete").success);
  assert.ok(!failure.safeParse({ code: "conflict", internal: "private" }).success);
});

test("confirmation binds a single target, action and revision before a UV-required assertion", () => {
  const start = { targetId: id, revision: 0, action: "suspend", confirmed: true };
  for (const action of ["suspend", "restore", "deactivate", "promote", "demote", "grantKitchen", "revokeKitchen"]) {
    assert.ok(requests.start.safeParse({ ...start, action }).success);
  }
  for (const invalid of [
    { targetId: id.toUpperCase() }, { targetId: null }, { revision: -1 }, { revision: 1.5 }, { revision: "0" },
    { confirmed: false }, { confirmed: undefined }, { action: "grantOwner" }, { actorId: id }, { role: "Owner" },
  ]) assert.ok(!requests.start.safeParse({ ...start, ...invalid }).success);
  const publicKey = {
    challenge: "Zml4dHVyZQ", rpId: "localhost", timeout: 120000, userVerification: "required", allowCredentials: [],
  };
  const options = { publicKey, attemptId: randomUUID() };
  assert.ok(started.safeParse(options).success);
  assert.ok(!started.safeParse({ ...options, session: "private" }).success);
  for (const invalid of [{ timeout: 120001 }, { userVerification: "preferred" }]) {
    assert.ok(!started.safeParse({ ...options, publicKey: { ...publicKey, ...invalid } }).success);
  }
  const finish = { attemptId: options.attemptId, credential: {
    id: "Zml4dHVyZQ", rawId: "Zml4dHVyZQ", type: "public-key", authenticatorAttachment: "platform",
    response: { clientDataJSON: "YQ", authenticatorData: "Yg", signature: "Yw", userHandle: "ZA" },
    clientExtensionResults: {},
  } };
  assert.ok(requests.finish.safeParse(finish).success);
  for (const invalid of [{ targetId: id }, { action: "restore" }, { revision: 1 }, { credential: {} }]) {
    assert.ok(!requests.finish.safeParse({ ...finish, ...invalid }).success);
  }
});

test("audit pagination keeps exact decimal identifiers, descending order and a matching cursor", () => {
  const entry = {
    id: "9007199254740993", actor: "Fixture-Admin", target: "Fixture-Chef", action: "staff.suspended",
    occurredAt: "2030-01-01T21:05:00Z", from: active, to: { ...active, status: "Suspended" },
  };
  const prior = { ...entry, id: "9007199254740992" };
  const oldest = { ...entry, id: "9", action: "staff.invited", from: null, to: null };
  const page = { items: [entry, prior, oldest], nextBefore: oldest.id };
  assert.deepEqual(audit.parse(page), page);
  assert.ok(audit.safeParse({ items: [], nextBefore: null }).success);
  for (const invalid of [
    { items: [prior, entry] }, { items: [entry, entry] }, { items: [], nextBefore: "1" },
    { items: [entry], nextBefore: prior.id },
  ]) assert.ok(!audit.safeParse({ nextBefore: null, ...invalid }).success);
  assert.ok(requests.audit.safeParse({ before: "9223372036854775807" }).success);
  for (const before of [0, 1, "0", "001", "-1", "1.2", "9223372036854775808", null]) {
    assert.ok(!requests.audit.safeParse({ before }).success);
  }
  for (const invalid of [
    { id: 1 }, { actorId: id }, { action: "staff.unknown" }, { occurredAt: "2030-01-02T04:05:00+07:00" },
    { from: { ...active, credential: "private" } }, { to: { ...active, status: "Unknown" } },
  ]) assert.ok(!event.safeParse({ ...entry, ...invalid }).success);
});
