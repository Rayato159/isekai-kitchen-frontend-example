import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { addLine } from "../src/features/cart/cart.ts";
import { placement, prepare, reflects, state } from "../src/features/orders/contract.ts";
import { fixture } from "./fixtures.ts";

const scope = { tableId: randomUUID(), sessionId: randomUUID() };
const basket = addLine([], fixture.items[0], 2, " ไม่ใส่ถั่วทั้งสองจาน ");
assert.ok(basket);
const command = prepare(scope, basket, randomUUID());
assert.ok(command);
const line = { ...command.lines[0], id: 1, status: "pending", reason: null };
const ticket = { id: 41, orderedAt: "2026-01-01T00:00:01Z", lines: [line] };
const snapshot = { ...scope, orders: [ticket], totalSatang: 24000 };

test("confirm only a complete receipt matching this table and basket", () => {
  assert.equal("art" in command.lines[0], false);
  const receipt = placement.parse({ ...snapshot, orderId: 41 });
  assert.ok(reflects(command, receipt));
  assert.equal(reflects({ ...command, sessionId: randomUUID() }, receipt), false);
  assert.equal(reflects({ ...command, lines: [...command.lines, ...command.lines] }, receipt), false);
  assert.equal(reflects({ ...command, lines: [{ ...command.lines[0], note: "" }] }, receipt), false);
  assert.equal(placement.safeParse({ ...snapshot, orderId: 42 }).success, false);
});

test("validate totals, identities, cancelled quantities and business snapshots", () => {
  assert.equal(state.safeParse({ ...snapshot, totalSatang: 23999 }).success, false);
  assert.equal(state.safeParse({ ...snapshot, totalSatang: 48000, orders: [ticket, ticket] }).success, false);
  const updated = { ...ticket, lines: [{ ...line, status: "cancelled", reason: "Sold out" }] };
  const result = { ...snapshot, totalSatang: 0, orders: [updated] };
  assert.ok(reflects(command, placement.parse({ ...result, orderId: 41 })));
  assert.equal(state.safeParse({ ...result, totalSatang: 24000 }).success, false);
});

test("reject oversized requests locally without splitting the order or mutating notes", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ ...basket[0], note: String(i) + "🇹🇭".repeat(198) }));
  assert.equal(prepare(scope, rows, randomUUID()), null);
  assert.equal(rows.length, 50);
});
