import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { command, reflects, state } from "../src/features/floor/contract.ts";

const openedAt = "2030-01-01T16:00:00Z";
const shift = { id: randomUUID(), openedAt };
const table = { id: randomUUID(), number: 7, session: null };
const occupied = { ...table, session: { id: randomUUID(), openedAt, orderCount: 1 } };

test("floor snapshot cannot represent duplicate signs, duplicated sessions or an occupied closed shop", () => {
  for (const tables of [
    [table, { ...table, id: randomUUID() }],
    [table, { ...table, number: 8 }],
    [occupied, { ...occupied, number: 8, id: randomUUID() }],
  ]) assert.equal(state.safeParse({ shift, tables }).success, false);
  assert.equal(state.safeParse({ shift: null, tables: [occupied] }).success, false);
  assert.equal(state.safeParse({ shift, tables: [occupied] }).success, true);
});

test("floor command confirmations must describe the reviewed shift and table", () => {
  const open = { action: "openTable", tableId: table.id, shiftId: shift.id } as const;
  const view = { shift, tables: [occupied] };
  assert.equal(command.safeParse({ ...open, role: "Owner" }).success, false);
  assert.equal(reflects(view, open), true);
  assert.equal(reflects(view, { ...open, shiftId: randomUUID() }), false);
  assert.equal(reflects(view, { ...open, tableId: randomUUID() }), false);
  assert.equal(reflects(view, { action: "closeEmpty", tableId: table.id, sessionId: occupied.session.id }), false);
});
