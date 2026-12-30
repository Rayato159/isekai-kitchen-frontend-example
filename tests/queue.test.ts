import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { command, deviceCommand, history, queue, reason, reflects } from "../src/features/queue/contract.ts";

const target = { lineId: 1, expected: "pending", action: "cancel", reason: "  วัตถุดิบหมด  " };
const dish = { orderId: 41, number: 7, nameTh: "ผัดไทย", nameEn: "Pad Thai", quantity: 2 };
const at = "2026-05-01T01:01:01Z";
test("explicit source status and operator are checked separately from the display grant", () => {
  assert.deepEqual(command.parse(target), { ...target, reason: "วัตถุดิบหมด" });
  assert.equal(deviceCommand.safeParse(target).success, false);
  const claim = { ...target, operatorId: randomUUID() };
  assert.ok(deviceCommand.safeParse(claim).success);
  assert.equal(command.safeParse(claim).success, false);
  for (const value of [{ expected: "done" }, { quantity: 1 }, { reason: " " }, { reason: "ก".repeat(534) }]) {
    assert.equal(command.safeParse({ ...target, ...value }).success, false);
  }
  assert.ok(reason.safeParse("🙂".repeat(400)).success);
});

test("only acknowledge a transition when the queue reflects it and history stays in order", () => {
  const accepted = command.parse({ lineId: 1, action: "accept", expected: "pending" });
  const cooking = { ...dish, id: 1, note: "", orderedAt: at, status: "cooking" };
  assert.equal(reflects(accepted, { items: [] }), false);
  assert.ok(reflects(accepted, queue.parse({ items: [cooking] })));
  assert.equal(queue.safeParse({ items: [cooking, cooking] }).success, false);
  const entry = { ...dish, id: 1, lineId: 1, actor: "Fixture chef", status: "cooking", reason: null, at };
  const last = { ...entry, id: 2, status: "cancelled", reason: "หมด" };
  assert.ok(history.safeParse({ items: [last, entry], next: null }).success);
  assert.equal(history.safeParse({ items: [entry, last], next: null }).success, false);
});
