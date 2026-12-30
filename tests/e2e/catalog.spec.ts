import { expect, test, type Page } from "@playwright/test";
import { signIn, switchSession } from "./staff-login";

const origin = "http://localhost:13130";
const mode = "http://127.0.0.1:18432/mode/";
const row = (id: number) => '[data-item-id="' + id + '"] ';
const action = (key: string) => '[data-action="' + key + '"]';
test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => { await request.post(mode + "staff"); });

async function enter(page: Page) {
  await signIn(page);
  await page.click("[data-section=catalog]");
  await expect(page).toHaveURL(origin + "/staff/menu");
  await expect(page.locator("main[data-stage=ready]")).toBeVisible();
}

async function send(page: Page, selector: string, status = 200) {
  const done = page.waitForResponse(r => r.url().endsWith("/api/catalog/command"));
  await page.click(selector);
  const res = await done;
  expect(res.status()).toBe(status);
  expect(res.headers()["cache-control"]).toContain("no-store");
  return res.request().postDataJSON();
}

test("admin adds a drink, edits baht and satang, toggles availability and confirms removal", async ({ page, request }) => {
  let photoRequests = 0;
  page.on("request", req => {
    if (/\/api\/photos\/|\/menu\/plates/.test(new URL(req.url()).pathname)) photoRequests++;
  });
  await request.post(mode + "admin");
  await page.setViewportSize({ width: 320, height: 700 });
  await enter(page);
  await page.click(action("add"));
  for (const [key, value] of Object.entries({
    nameTh: "ชามะนาว", nameEn: "Lime tea", descriptionTh: "ชาใส่มะนาว", descriptionEn: "Tea with lime", price: "45.15",
  })) await page.fill('dialog [name="' + key + '"]', value);
  await page.selectOption("[name=category]", "drinks");
  await expect(page.locator("dialog [name=art]")).toHaveCount(0);
  await expect(page.locator("dialog img")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  const created = await send(page, action("save"));
  expect(created).toMatchObject({
    action: "create", item: { priceSatang: 4515, category: "drinks", available: true },
  });
  expect(created.item).not.toHaveProperty("art");
  expect(created.item).not.toHaveProperty("photoKey");
  await expect(page.locator(row(7))).toContainText("45.15");
  await expect(page.locator(row(7) + "img")).toHaveCount(0);
  await page.click(row(7) + action("edit"));
  await expect(page.locator("dialog [name=art]")).toHaveCount(0);
  await expect(page.locator("[name=price]")).toHaveValue("45.15");
  await page.fill("[name=price]", "51.09");
  const updated = await send(page, action("save"));
  expect(updated).toMatchObject({ action: "update", id: 7, revision: 1, item: { priceSatang: 5109 } });
  expect(updated.item).not.toHaveProperty("art");
  await expect(page.locator(row(7))).toContainText("51.09");
  expect(await send(page, row(7) + action("toggle"))).toMatchObject({ revision: 2, item: { available: false } });
  await page.click(row(7) + action("retire"));
  await expect(page.locator("dialog")).toContainText("ชามะนาว");
  expect(await send(page, action("confirm"))).toEqual({ action: "retire", id: 7, revision: 3 });
  await expect(page.locator(row(7))).toHaveCount(0);
  expect(photoRequests).toBe(0);
});

test("review in a stale staff session cannot retire a dish", async ({ page }) => {
  await enter(page);
  await page.click(row(1) + action("retire"));
  await switchSession(page, "repeat-owner");
  await send(page, action("confirm"), 409);
  await expect(page.locator("main [role=alert]").first()).toBeVisible();
  await expect(page.locator(action("confirm"))).toHaveCount(0);
});

test("concurrent price changes surface a conflict and chef is denied access", async ({ page, request }) => {
  await enter(page);
  await page.click(row(1) + action("edit"));
  await page.fill("[name=price]", "1.01");
  await request.post(mode + "catalog-conflict");
  await send(page, action("save"), 409);
  await expect(page.locator("main [role=alert]").first()).toBeVisible();
  await request.post(mode + "chef");
  await page.reload();
  await expect(page.locator("main [role=alert]").first()).toBeVisible();
  await expect(page.locator(action("add"))).toHaveCount(0);
});
