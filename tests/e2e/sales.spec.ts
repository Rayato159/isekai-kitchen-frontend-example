import { expect, test, type Page } from "@playwright/test";
import { click, mode, origin } from "./guest-visit";
import { signIn, switchSession } from "./staff-login";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off", timezoneId: "America/New_York" });

async function inspectPrint(page: Page) {
  await page.addInitScript(() => {
    window.print = () => {
      const visible = Array.from(document.querySelectorAll<HTMLElement>("[data-print-copy]"))
        .filter(copy => copy.getClientRects().length).map(copy => copy.dataset.printCopy);
      document.body.dataset.sheets = visible.join(",");
      window.dispatchEvent(new Event("afterprint"));
    };
  });
}

test.beforeEach(async ({ request, page }) => {
  await request.post(mode + "staff");
  await inspectPrint(page);
  await signIn(page);
  await page.goto("/staff/sales");
  await expect(page.locator("[data-sales-total]")).toContainText("240.00");
});

test("reprinting uses the same bill for customer and shop and makes no payment request", async ({ page }) => {
  const charges: string[] = [];
  page.on("request", req => { if (req.url().endsWith("/billing/settle")) charges.push("write"); });
  await expect(page.locator("[data-method=cash]")).toContainText("240.00");
  await expect(page.locator("[data-sales-vat]")).toContainText("15.70");
  await click(page, "receipt");
  const copy = page.locator("[data-copy=customer][data-receipt-id='1']");
  await expect(copy).toContainText("ผัดไทย");
  await expect(copy).toContainText("224.30");
  await expect(copy).toContainText("Test cashier");
  await page.emulateMedia({ media: "print" });
  for (const [action, expected] of [["print-two", "customer,shop"], ["print-one", "customer"]]) {
    await page.locator("[data-action=" + action + "]").evaluate((button: HTMLButtonElement) => button.click());
    await expect(page.locator("body")).toHaveAttribute("data-sheets", expected);
  }
  await page.emulateMedia({ media: "screen" });
  await click(page, "close-receipt");
  await expect(page.locator("[data-sales-count]")).toContainText("1");
  expect(charges).toHaveLength(0);
});

test("local midnight boundaries are converted separately on a short day", async ({ page }) => {
  await expect(page.locator("[data-timezone]")).toContainText("America/New_York");
  await click(page, "by-day");
  const observed = page.waitForRequest(req => req.url().endsWith("/sales/report") &&
    req.postDataJSON()?.from?.startsWith("2026-03-08"));
  await page.fill("[name=day]", "2026-03-08");
  const { from, until } = (await observed).postDataJSON();
  expect(Date.parse(from)).toBe(Date.parse("2026-03-08T05:00:00Z"));
  expect(Date.parse(until)).toBe(Date.parse("2026-03-09T04:00:00Z"));
  await expect(page.locator("[data-sales-total]")).toContainText("240.00");
});

test("another tab cannot substitute a different cashier session during receipt review", async ({ page }) => {
  await switchSession(page, "repeat-owner");
  const refused = page.waitForResponse("**/api/sales/receipt");
  await click(page, "receipt");
  expect((await refused).status()).toBe(409);
  await expect(page.locator("[data-copy]")).toHaveCount(0);
});
