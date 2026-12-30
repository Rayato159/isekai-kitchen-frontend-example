import { test } from "node:test";
import assert from "node:assert/strict";
import { menuSchema } from "../src/features/menu/contract.ts";
import { filterMenu, formatPrice } from "../src/features/menu/menu.ts";
import { fixture } from "./fixtures.ts";

test("menu data requires UTC, valid upload keys if present, unique IDs and whole satang", () => {
  assert.deepEqual(menuSchema.parse(fixture), fixture);
  const [item] = fixture.items;
  for (const patch of [
    { asOf: "2026-01-01T12:00:00" },
    { asOf: "2026-01-01T12:00:00+07:00" },
    { items: [item, item] },
    { items: [{ ...item, priceSatang: 0.5 }] },
    { items: [{ ...item, priceSatang: -100 }] },
    { items: [{ ...item, photoKey: "/menu/plates0.webp" }] },
    { items: [{ ...item, available: 1 }] },
  ]) assert.equal(menuSchema.safeParse({ ...fixture, ...patch }).success, false);
});

test("filters combine either language with category, retaining sold-out items", () => {
  const { items } = fixture;
  assert.deepEqual(filterMenu(items, "all", "  tHAi "), items);
  assert.deepEqual(filterMenu(items, "drinks", "ไทย"), [items[1]]);
  assert.deepEqual(filterMenu(items, "drinks", "Pad"), []);
  assert.deepEqual(filterMenu(items, "all", " "), items);
});

test("prices keep both satang digits", () => {
  assert.equal(formatPrice(0), "฿0.00");
  assert.equal(formatPrice(1), "฿0.01");
  assert.equal(formatPrice(120005), "฿1,200.05");
});
