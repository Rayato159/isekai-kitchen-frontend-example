import { expect, test, type Page } from "@playwright/test";
import { signIn, switchSession } from "./staff-login";

const origin = "http://localhost:13130";
const mode = "http://127.0.0.1:18432/mode/";
const row = (page: Page, id: number) => page.locator('[data-queue-line="' + id + '"]');
const action = (key: string) => '[data-action="' + key + '"]';

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request, page }) => {
  await request.post(mode + "staff");
  await request.post(mode + "chef");
  await signIn(page);
  await page.click("button[data-section=kitchen]");
  await expect(row(page, 11)).toBeVisible();
});

test("cancel the full quantity with a reason and check shift history", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(row(page, 11)).toContainText("ไม่ใส่ถั่ว");
  await row(page, 11).locator(action("accept")).click();
  await expect(row(page, 11)).toHaveAttribute("data-status", "cooking");
  await row(page, 11).locator(action("complete")).click();
  await expect(row(page, 11)).toHaveCount(0);
  await row(page, 12).locator(action("cancel")).click();
  await page.fill("textarea[name=reason]", "  ");
  await expect(page.locator(action("confirm-cancel"))).toBeDisabled();
  await page.fill("textarea[name=reason]", " ชาหมด ");
  const result = page.waitForResponse(r => r.url().endsWith("/api/queue/command"));
  await page.click(action("confirm-cancel"));
  const response = await result;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toEqual({ action: "cancel", lineId: 12, expected: "pending", reason: "ชาหมด" });
  await expect(row(page, 12)).toHaveCount(0);
  await page.click(action("history"));
  const history = page.locator("dialog[data-history]");
  await expect(history.locator("[data-event-id]")).toHaveCount(3);
  await expect(history).toContainText("Test chef");
  await expect(history).toContainText("ชาหมด");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
});

test("a competing cook cannot cancel a line based on its former status", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/staff/kitchen");
  await row(page, 11).locator(action("cancel")).click();
  await page.fill("textarea[name=reason]", "out");
  await row(other, 11).locator(action("accept")).click();
  await expect(row(other, 11)).toHaveAttribute("data-status", "cooking");
  const result = page.waitForResponse(r => r.url().endsWith("/api/queue/command"));
  await page.click(action("confirm-cancel"));
  expect((await result).status()).toBe(409);
  await expect(row(page, 11)).toHaveAttribute("data-status", "cooking");
  await expect(page.locator(action("confirm-cancel"))).toHaveCount(0);
});

test("a replaced personal session cannot confirm the previous cook's cancellation", async ({ page }) => {
  await row(page, 11).locator(action("cancel")).click();
  await page.fill("textarea[name=reason]", "out");
  await switchSession(page, "admin");
  const result = page.waitForResponse(r => r.url().endsWith("/api/queue/command"));
  await page.click(action("confirm-cancel"));
  expect((await result).status()).toBe(409);
  await expect(row(page, 11)).toHaveCount(0);
});
