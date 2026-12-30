import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:18432";
test.beforeEach(async ({ request }) => {
  await request.post(api + "/mode/ok");
});

test("cart refresh reads the public menu without caching or leaking upstream errors", async ({ request }) => {
  const menu = await request.get("/api/menu");
  expect(menu.status()).toBe(200);
  expect(menu.headers()["cache-control"]).toContain("no-store");
  expect(menu.headers()["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  expect(menu.headers()["server-timing"]).toMatch(/^api;dur=\d+\.\d{2}, bff;dur=\d+\.\d{2}$/);
  expect((await menu.json()).items[0].priceSatang).toBe(12000);
  await request.post(api + "/mode/error");
  const failed = await request.get("/api/menu");
  expect(failed.status()).toBe(503);
  expect(failed.headers()["cache-control"]).toContain("no-store");
  expect(await failed.json()).toEqual({ code: "unavailable" });
});

test("desktop shows local time and preserves keyboard focus after Escape", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-scan-hint]")).toContainText("สแกน QR");
  await expect(page.locator('a[href^="/staff"]')).toHaveCount(0);
  await expect(page.locator("time")).toContainText("01:25");
  const padThai = page.getByRole("button", { name: /ผัดไทยกุ้งสด.*120\.00/ });
  await expect(padThai.locator(".photo")).toHaveText("ยังไม่มีรูป");
  await expect(padThai.locator(".photo")).toHaveCSS("background-image", "none");
  await padThai.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("เส้นผัดซอสมะขาม");
  await expect(dialog.locator("[data-action=add-line]")).toHaveCount(0);
  await expect(dialog.locator(".photo")).toHaveText("ยังไม่มีรูป");
  await expect(dialog.locator(".photo img")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(padThai).toBeFocused();
});

test("mobile filters persist through language switch, no matches can reset", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "เครื่องดื่ม" }).click();
  await page.getByRole("searchbox").fill("ชาไทย");
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await expect(page.locator("[data-scan-hint]")).toContainText("scan the QR");
  await expect(page.getByRole("button", { name: "Drinks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("searchbox")).toHaveValue("ชาไทย");
  const sold = page.getByRole("button", { name: /Sold out.*Thai Iced Tea/ });
  await expect(sold).toBeDisabled();
  await expect(sold.locator(".photo")).toHaveText("No photo");
  await expect(sold).toHaveCSS("filter", "grayscale(1)");
  await expect(sold.locator(".arrow")).toHaveCount(0);
  const shadow = await sold.evaluate(el => getComputedStyle(el).boxShadow);
  await sold.hover();
  await expect(sold).toHaveCSS("transform", "none");
  await expect(sold).toHaveCSS("box-shadow", shadow);
  await sold.click({ force: true });
  await sold.evaluate(el => el.focus());
  await expect(sold).not.toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("searchbox").fill("Pad Thai");
  await page.getByRole("button", { name: "See all dishes" }).click();
  await expect(page.getByRole("button", { name: /Shrimp Pad Thai/ })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("time")).toContainText("1 Mar");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
});

test("handles outage, empty menu and retry without showing internal details", async ({ page, request }) => {
  await request.post(api + "/mode/error");
  await page.goto("/");
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("โหลดเมนูไม่สำเร็จ");
  await expect(page.locator("body")).not.toContainText("upstream error detail");
  await request.post(api + "/mode/empty");
  const retry = page.getByRole("button", { name: "ลองอีกครั้ง" });
  await retry.click();
  await expect(alert).toContainText("ยังไม่มีเมนู");
  await request.post(api + "/mode/ok");
  await retry.click();
  await expect(page.getByRole("button", { name: /ผัดไทยกุ้งสด/ })).toBeVisible();
});
