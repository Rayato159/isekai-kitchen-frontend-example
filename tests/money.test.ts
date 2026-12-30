import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPrice, includedVat, parsePrice, priceInput, sumLines } from "../src/shared/money.ts";

test("unit prices round-trip exactly including every satang suffix and the int32 ceiling", () => {
  for (let suffix = 0; suffix < 100; suffix++) {
    const satang = 12345600 + suffix;
    const digits = String(suffix).padStart(2, "0");
    assert.equal(priceInput(satang), "123456." + digits);
    assert.equal(formatPrice(satang), "฿123,456." + digits);
    assert.equal(parsePrice(priceInput(satang)), satang);
  }
  assert.equal(parsePrice(priceInput(2_147_483_647)), 2_147_483_647);
  assert.equal(parsePrice("21474836.48"), undefined);
  assert.equal(parsePrice("1.005"), undefined);
  assert.equal(parsePrice("0.29"), 29);
  assert.equal(formatPrice(Number.MAX_SAFE_INTEGER), "฿90,071,992,547,409.91");
  for (const invalid of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => formatPrice(invalid), RangeError);
    assert.throws(() => includedVat(invalid), RangeError);
  }
});

test("multiplication and summation preserve the last representable satang and reject overflow", () => {
  const lines = [
    { priceSatang: 2_147_483_647, quantity: 4_194_304 },
    { priceSatang: 4_194_303, quantity: 1 },
  ];
  assert.equal(sumLines(lines), Number.MAX_SAFE_INTEGER);
  assert.equal(sumLines([...lines, { priceSatang: 1, quantity: 1 }]), undefined);
  assert.equal(sumLines([{ priceSatang: 2_147_483_647, quantity: 4_194_305 }]), undefined);
  assert.equal(sumLines([{ priceSatang: 29, quantity: 3 }, { priceSatang: 13, quantity: 1 }]), 100);
  for (const invalid of [-1, 1.5, NaN, Infinity, 2_147_483_648]) {
    assert.equal(sumLines([{ priceSatang: invalid, quantity: 1 }]), undefined);
    assert.equal(sumLines([{ priceSatang: 1, quantity: invalid }]), undefined);
  }
});

test("VAT matches Rust on each side of the rounding boundary even for large totals", () => {
  assert.equal(includedVat(9_007_199_254_740_970), 589_256_026_011_091);
  assert.equal(includedVat(9_007_199_254_740_909), 589_256_026_011_088);
  assert.equal(includedVat(Number.MAX_SAFE_INTEGER), 589_256_026_011_093);
});
