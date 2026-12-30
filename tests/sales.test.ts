import assert from "node:assert/strict";
import { test } from "node:test";
import { dayWindow, localDay, matches, receipt, report, requests, shifts } from "../src/features/sales/contract.ts";

const bill = { billId: 7, number: 7, closedAt: "2026-12-01T00:30:00Z", method: "cash" as const,
  totalSatang: 24000, vatSatang: 1570 };
const line = { lineId: 11, orderId: 41, nameTh: "ข้าว", nameEn: "Rice", quantity: 2, priceSatang: 12000 };
const ticket = { ...bill, lines: [line], cashier: "Test cashier" };
const counts = ["cash", "scan", "credit", "other"].map(method => ({
  method, count: method === "cash" ? 2 : 0, totalSatang: method === "cash" ? 48000 : 0,
}));
const sale = { count: 2, totalSatang: 48000, vatSatang: 3140,
  methods: counts, items: [bill, { ...bill, billId: 6 }], next: null };

test("only a matching paid receipt can be printed and each item appears once", () => {
  assert.ok(matches(bill, receipt.parse(ticket)));
  assert.ok(!matches(bill, { ...ticket, method: "other" }));
  assert.ok(!matches(bill, { ...ticket, billId: 99 }));
  for (const patch of [
    { lines: [] }, { lines: [line, line] }, { lines: [{ ...line, quantity: 1 }] },
    { lines: [{ ...line, note: "unnecessary" }] }, { vatSatang: 1571 }, { cashier: "  " }, { method: null },
  ]) assert.ok(!receipt.safeParse({ ...ticket, ...patch }).success);
});

test("sales totals reconcile all payment methods independently of pagination", () => {
  assert.ok(report.safeParse(sale).success);
  assert.ok(report.safeParse({ ...sale, items: [bill], next: 7 }).success);
  for (const patch of [
    { totalSatang: 48001 }, { count: 1 }, { methods: counts.slice(1) },
    { methods: [...counts.slice(0, 3), counts[2]] }, { items: [bill, bill] }, { next: 7 },
  ]) assert.ok(!report.safeParse({ ...sale, ...patch }).success);
});

test("a complete report sums tax rounded per bill and refuses a one-satang discrepancy", () => {
  const items = [2, 1].map(billId => ({ ...bill, billId, totalSatang: 8, vatSatang: 1 }));
  const methods = counts.map(row => ({ ...row, totalSatang: row.method === "cash" ? 16 : 0 }));
  const paid = { ...sale, totalSatang: 16, vatSatang: 2, items, methods };
  assert.ok(report.safeParse(paid).success);
  assert.ok(report.safeParse({ ...paid, items: items.slice(0, 1), next: 2 }).success);
  for (const vatSatang of [1, 3]) assert.ok(!report.safeParse({ ...paid, vatSatang }).success);
  assert.ok(!report.safeParse({ ...paid, items: items.slice(0, 1), vatSatang: 0 }).success);
  assert.ok(!report.safeParse({ ...sale, totalSatang: 48001,
    methods: [{ ...counts[0], totalSatang: 48001 }, ...counts.slice(1)] }).success);
});

test("local payment day uses two calendar boundaries and cannot be mixed with a shift", () => {
  const shiftId = "3bd05d87-c4fd-4b39-bd0f-e4d1e2fc3729";
  for (const day of ["2026-03-08", "2026-11-01", "2028-02-29", "2026-12-31"]) {
    const interval = dayWindow(day);
    assert.ok(interval);
    const { from, until } = interval;
    assert.equal(localDay(new Date(from)), day);
    assert.equal(localDay(new Date(Date.parse(until) - 1)), day);
    assert.notEqual(localDay(new Date(until)), day);
    assert.ok(requests.report.safeParse(interval).success);
    assert.ok(!requests.report.safeParse({ ...interval, shiftId }).success);
    assert.ok(!requests.report.safeParse({ from: until, until: from }).success);
  }
  assert.equal(dayWindow("2026-02-29"), undefined);
  assert.ok(requests.report.safeParse({ shiftId }).success);
  const shift = { id: shiftId, openedAt: bill.closedAt, closedAt: null };
  assert.ok(shifts.safeParse({ items: [shift], next: shiftId }).success);
  assert.ok(!shifts.safeParse({ items: [shift, shift], next: null }).success);
});
