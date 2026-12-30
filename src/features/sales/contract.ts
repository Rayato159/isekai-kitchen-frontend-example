import { z } from "zod";
import { methods } from "../billing/contract.ts";
import { includedVat, sumLines } from "../../shared/money.ts";
import { tableNumber } from "../floor/contract.ts";

const id = z.guid().lowercase();
const time = z.iso.datetime();
const natural = z.int().nonnegative();
const positive = z.int().positive();
const method = z.enum(methods);

const shift = z.strictObject({ id, openedAt: time, closedAt: time.nullable() })
  .refine(row => !row.closedAt || Date.parse(row.openedAt) <= Date.parse(row.closedAt));
export const shifts = z.strictObject({ items: z.array(shift).max(50), next: id.nullable() })
  .refine(({ items, next }) => new Set(items.map(row => row.id)).size === items.length &&
    (!next || items.at(-1)?.id === next));
export type Shifts = z.infer<typeof shifts>;

const page = { before: positive.optional() };
const range = z.strictObject({ from: time, until: time, ...page }).refine(({ from, until }) => {
  const span = Date.parse(until) - Date.parse(from);
  return span > 0 && span <= 26 * 3600_000;
});
export const operation = z.enum(["shifts", "report", "receipt"]);
export const requests = {
  shifts: z.strictObject({ before: id.optional() }),
  report: z.union([z.strictObject({ shiftId: id, ...page }), range]),
  receipt: z.strictObject({ billId: positive }),
};

const summary = z.strictObject({
  billId: positive, number: tableNumber, closedAt: time, method,
  totalSatang: positive, vatSatang: natural,
});
export type Bill = z.infer<typeof summary>;
const validTax = (row: Bill) => Number.isSafeInteger(row.totalSatang) && row.totalSatang > 0 &&
  includedVat(row.totalSatang) === row.vatSatang;
const subtotal = z.strictObject({ method, count: natural, totalSatang: natural })
  .refine(row => (row.count === 0) === (row.totalSatang === 0));

export const report = z.strictObject({
  count: natural, totalSatang: natural, vatSatang: natural,
  methods: z.array(subtotal).length(methods.length),
  items: z.array(summary.refine(validTax)).max(50), next: positive.nullable(),
}).refine(({ items, methods: rows, count, totalSatang, vatSatang, next }) => {
  const pageTotal = items.reduce((sum, row) => sum + row.totalSatang, 0);
  const pageVat = items.reduce((sum, row) => sum + row.vatSatang, 0);
  // The summary includes other pages. Reconcile exact amounts when all bills are present.
  return new Set(rows.map(row => row.method)).size === methods.length &&
    rows.reduce((n, row) => n + row.count, 0) === count &&
    rows.reduce((n, row) => n + row.totalSatang, 0) === totalSatang &&
    vatSatang <= totalSatang && items.length <= count &&
    pageTotal <= totalSatang && pageVat <= vatSatang &&
    (items.length !== count || (pageTotal === totalSatang && pageVat === vatSatang)) &&
    items.every((row, i) => !i || row.billId < items[i - 1].billId) &&
    (!next || items.at(-1)?.billId === next);
});
export type Report = z.infer<typeof report>;

const line = z.strictObject({
  lineId: positive, orderId: positive, nameTh: z.string().trim().min(1), nameEn: z.string().trim().min(1),
  quantity: z.int32().positive(), priceSatang: z.int32().nonnegative(),
});
export const receipt = summary.extend({ cashier: z.string().trim().min(1), lines: z.array(line).min(1) })
  .refine(validTax).refine(({ lines, totalSatang }) =>
    new Set(lines.map(row => row.lineId)).size === lines.length &&
    sumLines(lines) === totalSatang);
export type Receipt = z.infer<typeof receipt>;

export function matches(bill: Bill, value: Receipt) {
  return summary.keyof().options.every(key => key === "closedAt"
    ? Date.parse(bill.closedAt) === Date.parse(value.closedAt) : bill[key] === value[key]);
}

export function localDay(date: Date) {
  const two = (n: number) => String(n).padStart(2, "0");
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
}

// Calendar boundaries in the device zone. An offset change can move either instant.
export function dayWindow(value: string) {
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return;
  const [year, month, day] = value.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  const end = new Date(year, month - 1, day + 1);
  if (localDay(start) !== value || end.getFullYear() > 9999) return;
  return { from: start.toISOString(), until: end.toISOString() };
}
