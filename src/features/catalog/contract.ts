import { z } from "zod";
import { empty } from "../../shared/auth-contract.ts";
import { categories } from "../menu/menu.ts";
import { photoKey } from "../photos/contract.ts";
export { parsePrice } from "../../shared/money.ts";

const positive = z.int32().positive();
const bounded = (limit: number) => z.string().regex(/^[^\p{Cc}\p{Cs}]+$/u).trim().min(1)
  .refine(value => Array.from(value).length <= limit);

export const item = z.strictObject({
  nameTh: bounded(100), nameEn: bounded(100),
  descriptionTh: bounded(500), descriptionEn: bounded(500),
  priceSatang: positive, available: z.boolean(),
  category: z.enum(categories),
});
const target = { id: positive, revision: positive };
// F01 allowed empty descriptions and zero prices. Keep legacy rows repairable
// without relaxing the write contract for newly created or edited dishes.
const row = item.extend({
  photoKey: photoKey.nullish(),
  ...target, nameTh: z.string().min(1), nameEn: z.string().min(1),
  descriptionTh: z.string(), descriptionEn: z.string(), priceSatang: z.int32().nonnegative(),
});
export type Row = z.infer<typeof row>;
export function menuFields(row: Row) {
  const { nameTh, nameEn, descriptionTh, descriptionEn, priceSatang, category, available } = row;
  return { nameTh, nameEn, descriptionTh, descriptionEn, priceSatang, category, available };
}
export function canToggle(entry: Row) {
  return item.safeParse(menuFields(entry)).success;
}
export const state = z.strictObject({
  items: z.array(row).refine(items => new Set(items.map(x => x.id)).size === items.length),
});
export const catalogReceipt = state.extend({ createdId: positive.optional() });
export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), item }),
  z.strictObject({ action: z.literal("update"), ...target, item }),
  z.strictObject({ action: z.literal("retire"), ...target }),
]);
export type Command = z.infer<typeof command>;
export const operation = z.enum(["state", "command"]);
export const requests = { state: empty, command };

export function sameDetails(entry: Row, fields: z.infer<typeof item>) {
  return item.keyof().options.every(field => fields[field] === entry[field]);
}

export function reflects({ items, createdId }: z.infer<typeof catalogReceipt>, sent: Command) {
  if ((sent.action === "create") !== (createdId !== undefined)) return false;
  if (sent.action === "retire") return !items.some(entry => entry.id === sent.id);
  const targetId = sent.action === "create" ? createdId : sent.id;
  const entry = items.find(row => row.id === targetId);
  if (!entry || !sameDetails(entry, sent.item)) return false;
  return sent.action === "create"
    ? entry.revision === 1 && !entry.photoKey
    : entry.revision === sent.revision + 1;
}
