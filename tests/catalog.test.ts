import { test } from "node:test";
import assert from "node:assert/strict";
import { canToggle, command, menuFields, parsePrice, reflects, sameDetails, state } from "../src/features/catalog/contract.ts";
import { fixture } from "./fixtures.ts";

test("a legacy dish remains editable without allowing incomplete writes", () => {
  const items = fixture.items.map(dish => ({ ...dish, revision: 1 }));
  const old = { ...items[0], descriptionEn: "", priceSatang: 0 };
  const catalog = state.parse({ items: [old, items[1]] });
  assert.equal(canToggle(catalog.items[0]), false);
  assert.equal(canToggle(catalog.items[1]), true);
  const { id, revision, ...item } = old;
  assert.equal(command.safeParse({ action: "update", id, revision, item }).success, false);
  assert.equal(command.safeParse({ action: "retire", id, revision }).success, true);
});

test("price inputs convert whole and fractional baht without floating point drift", () => {
  for (const [input, satang] of Object.entries({
    "0.01": 1, "2": 200, "2.1": 210, "1.15": 115, "21474836.47": 2147483647,
  })) assert.equal(parsePrice(input), satang);
});

test("catalog commands accept dishes without photos and reject illustration and photo fields", () => {
  const entry = { ...fixture.items[0], revision: 1 };
  const fields = menuFields(entry);
  assert.ok(command.safeParse({ action: "create", item: fields }).success);
  assert.equal("art" in fields || "photoKey" in fields, false);
  for (const extra of [{ art: 0 }, { photoKey: null }]) {
    const item = { ...fields, ...extra };
    assert.equal(command.safeParse({ action: "create", item }).success, false);
    assert.equal(command.safeParse({ action: "update", id: entry.id, revision: 1, item }).success, false);
  }
});

test("do not round, truncate or accept price overflow", () => {
  for (const invalid of ["", "0", "0.00", "2e3", "1.005", "-1", "1,200", "21474836.48", "99999999999999"]) {
    assert.equal(parsePrice(invalid), undefined);
  }
});

test("creation receipt identifies one fresh row even when the same details already exist", () => {
  const rows = fixture.items.map(dish => ({ ...dish, revision: 1 }));
  const item = menuFields(rows[0]);
  const sent = command.parse({ action: "create", item });
  const items = [...rows, { ...item, id: 7, revision: 1 }];
  assert.ok(reflects({ items, createdId: 7 }, sent));
  assert.equal(reflects({ items }, sent), false);
  assert.equal(reflects({ items, createdId: 99 }, sent), false);
  assert.equal(reflects({ items, createdId: rows[1].id }, sent), false);
  assert.equal(reflects({ items: [{ ...item, id: 7, revision: 2 }], createdId: 7 }, sent), false);
  assert.equal(reflects({ items, createdId: 7 }, { action: "retire", id: 8, revision: 1 }), false);
  assert.ok(sameDetails(rows[0], item));
  assert.equal(sameDetails(rows[0], { ...item, priceSatang: item.priceSatang + 1 }), false);
});
