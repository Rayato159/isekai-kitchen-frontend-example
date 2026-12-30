import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  device, failure, managerOperation, operation, paired, receipts, requests, station,
} from "../src/features/kitchen-devices/contract.ts";

const id = randomUUID();
const code = randomBytes(32).toString("hex");
const active = {
  id, label: "Kitchen 1", status: "Active", expiresAt: "2030-01-02T06:00:00Z", pairBy: "2030-01-01T18:10:00Z",
};
const pending = { ...active, status: "Pending" };
const locked = { device: active, operator: null };
const unlocked = { ...locked, operator: { name: "Fixture cook", role: "Chef", idleUntil: "2030-01-01T18:04:00Z" } };

test("device management separates Owner commands from pairing and kitchen requests", () => {
  assert.deepEqual(operation.options.filter(managerOperation).sort(), ["list", "manage-finish", "manage-start"]);
  assert.ok(!operation.safeParse("accept-order").success);
  const start = requests["manage-start"];
  const issue = { action: "issue", label: active.label };
  const revoke = { action: "revoke", deviceId: id };
  for (const valid of [issue, revoke, { ...issue, label: "ก".repeat(48) }]) assert.ok(start.safeParse(valid).success);
  for (const label of ["", " ", "prep ", " Kitchen", "A\nB", "X".repeat(49)]) {
    assert.ok(!start.safeParse({ ...issue, label }).success);
  }
  for (const invalid of [
    { ...issue, deviceId: id }, { ...issue, ownerId: id }, { ...issue, expiresAt: active.expiresAt },
    { ...revoke, label: active.label }, { ...revoke, deviceId: "unknown" }, { action: "activate" },
  ]) assert.ok(!start.safeParse(invalid).success);
  const finish = receipts["manage-finish"];
  assert.ok(finish.safeParse({ device: pending, code }).success);
  assert.ok(finish.safeParse({ device: { ...active, status: "Revoked" }, code: null }).success);
  assert.ok(!finish.safeParse({ device: pending, code: null }).success);
  assert.ok(!finish.safeParse({ device: active, code }).success);
  assert.ok(!receipts.list.safeParse({ items: [active, active] }).success);
});

test("pairing exposes the device description only and requires exact UTC timestamps", () => {
  assert.ok(requests.pair.safeParse({ code }).success);
  assert.ok(!requests.pair.safeParse({ code: code.slice(1) }).success);
  assert.ok(!requests.pair.safeParse({ code, role: "Owner" }).success);
  assert.ok(!device.safeParse({ ...active, expiresAt: "2030-01-02T13:00:00+07:00" }).success);
  assert.ok(!device.safeParse({ ...active, pairBy: "2030-01-01T18:10:00" }).success);
  assert.ok(!device.safeParse({ ...active, code }).success);
  const server = { device: active, token: randomBytes(32).toString("hex") };
  assert.ok(paired.safeParse(server).success);
  assert.ok(!paired.safeParse({ ...server, device: pending }).success);
  assert.ok(!receipts.pair.safeParse(server).success);
  assert.ok(receipts.pair.safeParse({ device: active }).success);
  assert.ok(!failure.safeParse({ code: "invalid_session", internal: "private" }).success);
});

test("reading a station, renewing an operator, locking and leaving have distinct contracts", () => {
  const operatorId = randomUUID();
  for (const input of [{}, { operatorId }]) assert.ok(requests.status.safeParse(input).success);
  for (const schema of [requests.activity, requests.lock]) {
    assert.ok(schema.safeParse({ operatorId }).success);
    for (const input of [{}, { operatorId, role: "Chef" }, { operatorId, idleUntil: active.expiresAt }]) {
      assert.ok(!schema.safeParse(input).success);
    }
  }
  for (const schema of [requests.leave, requests.start]) assert.ok(!schema.safeParse({ operatorId }).success);
  assert.ok(station.safeParse(unlocked).success);
  assert.ok(!station.safeParse({ ...unlocked, operatorId }).success);
  assert.ok(!station.safeParse({ ...unlocked, device: { ...active, status: "Revoked" } }).success);
  assert.ok(receipts.finish.safeParse({ operatorId, station: unlocked }).success);
  assert.ok(!receipts.finish.safeParse({ operatorId, station: locked }).success);
  assert.ok(receipts.lock.safeParse(locked).success);
  assert.ok(!receipts.lock.safeParse(unlocked).success);
  assert.ok(!receipts.leave.safeParse({ left: false }).success);
});
