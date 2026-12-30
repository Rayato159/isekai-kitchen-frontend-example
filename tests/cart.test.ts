import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptMenu, addLine, compareMenu, editLine, noteSize, totalSatang, validQuantity,
} from "../src/features/cart/cart.ts";
import { fixture } from "./fixtures.ts";

const [noodles, soldTea] = fixture.items;
const note = "ไม่ใส่ถั่ว";
const original = addLine([], noodles, 2, note);
assert.ok(original);

test("notes count graphemes without truncating emoji, combining marks or Thai text", () => {
  assert.equal(noteSize("ก้e\u0301👩‍🍳").count, 3);
  assert.deepEqual(noteSize("🙂".repeat(200)), { count: 200, bytes: 800, valid: true });
  assert.equal(noteSize("🙂".repeat(201)).valid, false);
  assert.deepEqual(noteSize("🇹🇭".repeat(200)), { count: 200, bytes: 1600, valid: true });
  assert.deepEqual(noteSize("👩‍🍳".repeat(146)), { count: 146, bytes: 1606, valid: false });
  for (const bad of ["\ud800", "\0", "ก".repeat(201), "🇹🇭".repeat(199) + "👩‍🍳"]) {
    assert.equal(addLine([], noodles, 1, bad), null);
    assert.equal(editLine(original, 0, 1, bad), null);
  }
});

test("merge exact notes, keep whitespace and distinct instructions, allow editing into another line", () => {
  const merged = addLine(original, noodles, 1, note);
  assert.ok(merged);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].quantity, 3);
  const split = addLine(merged, noodles, 1, note + " ");
  assert.ok(split);
  assert.deepEqual(split.map(row => row.note), [note, note + " "]);
  const joined = editLine(split, 1, 2, note);
  assert.ok(joined);
  assert.equal(joined.length, 1);
  assert.equal(totalSatang(joined), 5 * noodles.priceSatang);
  assert.equal(original[0].quantity, 2);
  assert.equal(editLine(split, 3, 2, note), null);
});

test("invalid quantities and unsafe prices never change the running total", () => {
  for (const n of [0, -1, 1.5, NaN, Infinity, 2_147_483_648]) {
    assert.equal(validQuantity(n), false);
    assert.equal(addLine(original, noodles, n, note), null);
    assert.equal(editLine(original, 0, n, note), null);
  }
  assert.equal(addLine(original, noodles, 2_147_483_647, note), null);
  const expensive = { ...noodles, priceSatang: 2_147_483_647 };
  assert.equal(addLine([], expensive, 4_194_305, ""), null);
  const huge = addLine([], expensive, 4_194_304, "");
  assert.ok(huge);
  assert.equal(addLine(huge, expensive, 1, note), null);
  assert.equal(totalSatang(original), 24000);
});

test("price or name changes require acceptance for every line before merging", () => {
  const fresh = { ...noodles, priceSatang: 13001 };
  const latest = { ...fixture, items: [fresh] };
  const mixed = addLine(original, fresh, 1, note);
  assert.ok(mixed);
  assert.deepEqual(compareMenu(mixed, latest), ["changed", "same"]);
  assert.equal(totalSatang(mixed), 37001);
  const accepted = acceptMenu(mixed, latest);
  assert.ok(accepted);
  assert.equal(totalSatang(accepted), 39003);
  assert.deepEqual(compareMenu(accepted, latest), ["same"]);
  assert.equal(accepted[0].note, note);
  const renamed = { ...fixture, items: [{ ...fresh, nameEn: "New name" }] };
  assert.deepEqual(compareMenu(accepted, renamed), ["changed"]);
  assert.equal(acceptMenu(accepted, renamed)?.[0].nameEn, "New name");
});

test("sold or removed dishes block the whole cart even if other changes can be accepted", () => {
  assert.equal(addLine([], soldTea, 1, ""), null);
  const lines = addLine(original, { ...soldTea, available: true }, 1, "");
  assert.ok(lines);
  assert.deepEqual(compareMenu(lines, fixture), ["same", "sold"]);
  assert.equal(acceptMenu(lines, fixture), null);
  const latest = { ...fixture, items: [{ ...noodles, priceSatang: 13000 }] };
  assert.deepEqual(compareMenu(lines, latest), ["changed", "removed"]);
  assert.equal(acceptMenu(lines, latest), null);
  assert.equal(acceptMenu(lines, null), null);
  assert.equal(totalSatang(lines), 28500);
});
