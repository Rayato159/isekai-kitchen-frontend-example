import { z } from "zod";
import { includedVat, sumLines } from "../../shared/money.ts";
import { tableNumber } from "../floor/contract.ts";
import { sameVisit, scope } from "../visits/contract.ts";

export const methods = ["cash", "scan", "credit", "other"] as const;
const method = z.enum(methods);
export type Method = z.infer<typeof method>;
const satang = z.int().nonnegative();
const revision = z.string().regex(/^[0-9a-f]{64}$/);
const line = z.strictObject({
  id: z.int().positive(), orderId: z.int().positive(),
  nameTh: z.string().min(1), nameEn: z.string().min(1),
  quantity: z.int32().positive(), priceSatang: z.int32().nonnegative(),
  status: z.enum(["pending", "cooking", "done", "cancelled"]),
  reason: z.string().refine(value => value.trim().length > 0).nullable(),
}).refine(row => (row.status === "cancelled") === (row.reason !== null) &&
  Number.isSafeInteger(row.priceSatang * row.quantity));

export { includedVat };
const totals = { number: tableNumber, totalSatang: satang, vatSatang: satang };
function validTax(value: { totalSatang: number; vatSatang: number }) {
  return Number.isSafeInteger(value.totalSatang) && value.totalSatang >= 0 &&
    value.vatSatang === includedVat(value.totalSatang);
}

export const quote = scope.extend({
  ...totals, revision, lines: z.array(line), ready: z.boolean(),
}).refine(validTax).refine(({ lines, totalSatang, ready }) => {
  if (new Set(lines.map(row => row.id)).size !== lines.length) return false;
  const total = sumLines(lines.filter(row => row.status !== "cancelled"));
  return total === totalSatang && ready === (lines.length > 0 &&
    lines.every(row => row.status === "done" || row.status === "cancelled"));
});
export type Quote = z.infer<typeof quote>;

const payment = { requestId: z.uuidv4(), method: method.nullable() };
function validMethod(input: { method: Method | null; totalSatang: number }) {
  return (input.totalSatang === 0) === (input.method === null);
}
export const settle = scope.extend({ ...payment, revision, totalSatang: satang }).refine(validMethod);
export type Settlement = z.infer<typeof settle>;
export const receipt = scope.extend({
  ...totals, ...payment, closedAt: z.iso.datetime(), billId: z.int().positive().nullable(),
}).refine(validTax).refine(validMethod).refine(data => (data.billId === null) === (data.totalSatang === 0));
export type Receipt = z.infer<typeof receipt>;
export const requests = { quote: scope, settle };
export const operation = z.enum(["quote", "settle"]);

export function reflects(command: Settlement, result: Receipt) {
  return sameVisit(command, result) && result.requestId === command.requestId &&
    result.totalSatang === command.totalSatang && result.method === command.method;
}
