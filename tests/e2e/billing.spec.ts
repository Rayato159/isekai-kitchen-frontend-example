import { expect, type Page } from "@playwright/test";
import { click, guestTest as test, mode, origin } from "./guest-visit";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });

async function review(page: Page, guest: Page) {
  await guest.locator("button.dish").first().click();
  await guest.fill("[name=quantity]", "2");
  for (const key of ["add-line", "cart", "review", "place"]) await click(guest, key);
  await expect(guest.locator("[data-placed-id]")).toBeVisible();
  await click(page, "refresh");
  await click(page, "billing");
  await expect(page.locator("[data-billing-total]")).toBeVisible();
}

test("the bill excludes cancellations, includes VAT and requires a deliberate payment method", async ({ page, guest }) => {
  await review(page, guest);
  await expect(page.locator("[data-billing-line='12'][data-status=cancelled]")).toContainText("ชาไทยหมด");
  await expect(page.locator("[data-billing-total]")).toContainText("240.00");
  await expect(page.locator("[data-billing-base]")).toContainText("224.30");
  await expect(page.locator("[data-billing-vat]")).toContainText("15.70");
  await expect(page.locator("[data-action=settle]")).toBeDisabled();
  const options = page.getByRole("radio");
  await expect(options).toHaveCount(4);
  await options.first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toBeChecked();
  await click(page, "settle");
  await expect(page.locator("[data-billing-result=paid] [data-bill-id]")).toBeVisible();
  await click(page, "back-to-floor");
  await expect(page.locator("[data-action=openTable]")).toBeEnabled();
});

test("a new order with the same payable total invalidates the selected method", async ({ page, guest, request }) => {
  await review(page, guest);
  await page.check("input[value=cash]");
  await request.post(mode + "bill-change");
  await expect(page.locator("[data-billing-changed]")).toBeVisible({ timeout: 12000 });
  await click(page, "review-bill");
  await expect(page.locator("[data-billing-line]")).toHaveCount(3);
  await expect(page.locator("input[name=method]:checked")).toHaveCount(0);
  await expect(page.locator("[data-action=settle]")).toBeDisabled();
});

test("pending work cannot be paid, cancelled-only visits close without a bill", async ({ page, guest, request }) => {
  await request.post(mode + "bill-pending");
  await review(page, guest);
  await expect(page.locator("[data-action=settle]:enabled")).toHaveCount(0);
  await request.post(mode + "bill-zero");
  await expect(page.locator("[data-billing-total]")).toHaveText(/(?:^|[^0-9])0\.00/, { timeout: 12000 });
  await expect(page.getByRole("radio")).toHaveCount(0);
  await click(page, "settle");
  await expect(page.locator("[data-billing-result=zero]")).toBeVisible();
  await expect(page.locator("[data-bill-id]")).toHaveCount(0);
});

test("a change between review and commit requires fresh consent even before the next poll", async ({ page, guest, request }) => {
  await review(page, guest);
  await page.check("input[value=other]");
  await page.route("**/api/billing/settle", async route => {
    await request.post(mode + "bill-change");
    await route.continue();
  }, { times: 1 });
  const refused = page.waitForResponse("**/api/billing/settle");
  await click(page, "settle");
  expect((await refused).status()).toBe(409);
  await expect(page.locator("[data-billing-changed]")).toBeVisible({ timeout: 12000 });
  await click(page, "review-bill");
  await expect(page.locator("[data-billing-line]")).toHaveCount(3);
  await expect(page.locator("[data-action=settle]")).toBeDisabled();
});

test("a committed but lost response is retried manually with the identical command", async ({ page, guest }) => {
  await review(page, guest);
  const attempts: (string | null)[] = [];
  await page.route("**/api/billing/settle", async route => {
    attempts.push(route.request().postData());
    if (attempts.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(200);
    await route.abort("connectionreset");
  });
  await page.check("input[value=credit]");
  await click(page, "settle");
  await expect(page.locator("[data-action=retry-settle]")).toBeVisible();
  // A background read already sees a vacant table. It must neither lose the receipt nor write again.
  await page.waitForResponse("**/api/floor/state");
  expect(attempts.length).toBe(1);
  await click(page, "retry-settle");
  await expect(page.locator("[data-billing-result=paid]")).toBeVisible();
  expect(attempts.length === 2 && attempts[0] === attempts[1]).toBe(true);
});
