import type { Dish, Menu } from "../menu/menu.ts";
import { sumLines } from "../../shared/money.ts";

export type Line = Pick<Dish, "nameTh" | "nameEn" | "priceSatang"> & {
  itemId: number;
  quantity: number;
  note: string;
};

const text = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const utf8 = new TextEncoder();

export function noteSize(note: string) {
  let count = 0;
  for (const part of text.segment(note)) if (part.segment) count++;
  const bytes = utf8.encode(note).length;
  const valid = count <= 200 && bytes <= 1600 && !note.includes("\0") && note.isWellFormed();
  return { count, bytes, valid };
}

export function validQuantity(value: number) {
  return Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function totalSatang(lines: Line[]) {
  const total = sumLines(lines);
  if (total === undefined) throw new RangeError("Invalid basket total");
  return total;
}

function snapshot({ id, nameTh, nameEn, priceSatang }: Dish, quantity: number, note: string): Line {
  return { itemId: id, nameTh, nameEn, priceSatang, quantity, note };
}

// Only merge identical offers. An older price must stay visible until explicitly accepted.
function combine(rows: Line[]): Line[] | null {
  const lines: Line[] = [];
  const positions = new Map<string, number>();
  for (const line of rows) {
    const key = JSON.stringify([line.itemId, line.nameTh, line.nameEn, line.priceSatang, line.note]);
    const position = positions.get(key) ?? lines.length;
    const quantity = line.quantity + (lines[position]?.quantity ?? 0);
    if (!validQuantity(quantity)) return null;
    positions.set(key, position);
    lines[position] = { ...line, quantity };
  }
  return sumLines(lines) === undefined ? null : lines;
}

export function addLine(lines: Line[], dish: Dish, quantity: number, note: string) {
  if (!dish.available || !validQuantity(quantity) || !noteSize(note).valid ||
    !Number.isSafeInteger(dish.priceSatang) || dish.priceSatang < 0) return null;
  return combine([...lines, snapshot(dish, quantity, note)]);
}

export function editLine(lines: Line[], index: number, quantity: number, note: string) {
  if (!lines[index] || !validQuantity(quantity) || !noteSize(note).valid) return null;
  return combine(lines.map((line, i) => i === index ? { ...line, quantity, note } : line));
}

export type Change = "removed" | "sold" | "same" | "changed";

export function compareMenu(lines: Line[], menu: Menu | null): Change[] {
  const dishes = new Map(menu?.items.map(item => [item.id, item]));
  return lines.map(line => {
    const dish = dishes.get(line.itemId);
    if (!dish) return "removed";
    if (!dish.available) return "sold";
    return line.nameTh === dish.nameTh && line.nameEn === dish.nameEn &&
      line.priceSatang === dish.priceSatang ? "same" : "changed";
  });
}

export function acceptMenu(lines: Line[], menu: Menu | null) {
  const dishes = new Map(menu?.items.map(item => [item.id, item]));
  const updated: Line[] = [];
  for (const line of lines) {
    const dish = dishes.get(line.itemId);
    if (!dish?.available) return null;
    updated.push(snapshot(dish, line.quantity, line.note));
  }
  return combine(updated);
}
