const maxUnitSatang = 2_147_483_647;
const maxTotalSatang = BigInt(Number.MAX_SAFE_INTEGER);
const wholeBaht = new Intl.NumberFormat("en-US");

// Keep the decimal point out of all arithmetic. Prices travel as signed int32
// satang and totals as integers that round-trip through JSON without loss.
export function parsePrice(baht: string) {
  const parts = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(baht.trim());
  if (!parts) return undefined;
  const satang = Number(parts[1] + (parts[2] ?? "").padEnd(2, "0"));
  return satang > 0 && satang <= maxUnitSatang ? satang : undefined;
}

function exact(satang: number) {
  if (!Number.isSafeInteger(satang) || satang < 0) throw new RangeError("Invalid satang amount");
  return BigInt(satang);
}

function decimal(satang: number, grouped: boolean) {
  const amount = exact(satang);
  const baht = amount / 100n;
  return (grouped ? wholeBaht.format(baht) : String(baht)) + "." + String(amount % 100n).padStart(2, "0");
}

export const priceInput = (satang: number) => decimal(satang, false);
export const formatPrice = (satang: number) => "฿" + decimal(satang, true);

// Inclusive VAT is rounded once per bill, never once per line or report.
export function includedVat(total: number) {
  return Number((exact(total) * 7n + 53n) / 107n);
}

type PricedLine = { priceSatang: number; quantity: number };
export function sumLines(lines: readonly PricedLine[]) {
  let total = 0n;
  for (const { priceSatang, quantity } of lines) {
    if (!Number.isInteger(priceSatang) || priceSatang < 0 || priceSatang > maxUnitSatang ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 2_147_483_647) return undefined;
    total += BigInt(priceSatang) * BigInt(quantity);
    if (total > maxTotalSatang) return undefined;
  }
  return Number(total);
}
