import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { includedVat, quote, receipt, reflects, settle } from "../src/features/billing/contract.ts";

const scope = { tableId: randomUUID(), sessionId: randomUUID() };
const line = {
  id: 11, orderId: 41, nameTh: "ข้าว", nameEn: "Rice", status: "done",
  priceSatang: 12000, quantity: 2, reason: null,
};
const cancelled = { ...line, id: 12, orderId: 42, status: "cancelled", reason: "หมด" };
const totals = { ...scope, number: 7, totalSatang: 24000, vatSatang: 1570 };
const revision = "a".repeat(64);
const current = { ...totals, lines: [line, cancelled], revision, ready: true };

test("billing checks each line, readiness, cancellations and totals before presenting a payable quote", () => {
  assert.ok(quote.safeParse(current).success);
  for (const patch of [
    { lines: [line, line] },
    { lines: [line, { ...cancelled, reason: " " }] },
    { lines: [{ ...line, status: "cooking" }] },
    { lines: [], totalSatang: 0, vatSatang: 0 },
    { totalSatang: 23999 }, { vatSatang: 1571 }, { revision: "" },
    { lines: [{ ...line, quantity: 2147483647, priceSatang: 2147483647 }] },
  ]) assert.equal(quote.safeParse({ ...current, ...patch }).success, false);
  assert.ok(quote.safeParse({ ...current, lines: [{ ...line, status: "pending" }], ready: false }).success);
  assert.ok(quote.safeParse({ ...current, lines: [cancelled], totalSatang: 0, vatSatang: 0 }).success);
});

test("included VAT rounds once per bill to the nearest satang", () => {
  assert.equal(includedVat(7), 0);
  assert.equal(includedVat(8), 1);
  assert.equal(includedVat(24000), 1570);
  assert.equal(includedVat(107), 7);
  assert.equal(includedVat(0), 0);
});

test("a settlement receipt must match table, session, request, method and amount", () => {
  const requestId = randomUUID();
  const command = settle.parse({ ...scope, revision, requestId, method: "cash", totalSatang: 24000 });
  const paid = receipt.parse({
    ...totals, requestId, method: "cash", closedAt: "2026-06-01T10:30:00Z", billId: 1,
  });
  assert.ok(reflects(command, paid));
  for (const patch of [
    { requestId: randomUUID() }, { tableId: randomUUID() }, { sessionId: randomUUID() },
    { totalSatang: 23999 }, { method: "scan" as const },
  ]) assert.equal(reflects(command, { ...paid, ...patch }), false);
  assert.equal(receipt.safeParse({ ...paid, closedAt: "2026-06-01T10:30:00+07:00" }).success, false);
  assert.equal(receipt.safeParse({ ...paid, billId: null }).success, false);
  assert.equal(settle.safeParse({ ...command, method: null }).success, false);
  assert.equal(settle.safeParse({ ...command, totalSatang: 0 }).success, false);
  const zero = { ...paid, method: null, totalSatang: 0, vatSatang: 0 };
  assert.equal(receipt.safeParse(zero).success, false);
  assert.ok(receipt.safeParse({ ...zero, billId: null }).success);
});
