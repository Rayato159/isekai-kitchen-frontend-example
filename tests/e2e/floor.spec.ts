import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { signIn, switchSession } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/floor/";
const action = (p: Page, name: string) => p.locator('[data-action="' + name + '"]');
const table = (p: Page) => p.locator('article[data-number="7"]');
test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => { await request.post(mode + "staff"); });

async function enter(page: Page) {
  await signIn(page);
  await page.locator("button[data-section=tables]").click();
  await expect(page.locator("main[data-stage=ready]")).toBeVisible();
}

async function confirm(p: Page, status = 200) {
  const result = p.waitForResponse(r => r.url().endsWith(api + "command"));
  await action(p, "confirm").click();
  const response = await result;
  expect(response.status()).toBe(status);
  expect(response.headers()["cache-control"]).toContain("no-store");
  return response.request().postDataJSON();
}

test("only an occupied table can show and print the current visit QR", async ({ page, request }) => {
  await request.post(mode + "admin");
  await enter(page);
  await action(page, "openShift").click();
  expect(await confirm(page)).toEqual({ action: "openShift" });
  await action(page, "addTable").click();
  await page.fill("input[name=number]", "7");
  expect(await confirm(page)).toEqual({ action: "addTable", number: 7 });
  await expect(table(page)).toHaveAttribute("data-status", "available");
  await expect(action(page, "qr")).toHaveCount(0);
  await action(page, "openTable").click();
  const opening = await confirm(page);
  expect(opening.action).toBe("openTable");
  await expect(table(page)).toHaveAttribute("data-status", "occupied");
  let requests = 0;
  page.on("request", req => { if (req.url().endsWith("/api/visits/qr")) requests++; });
  const grant = page.waitForResponse(r => r.url().endsWith("/api/visits/qr"));
  await action(page, "qr").click();
  expect((await grant).headers()["cache-control"]).toContain("no-store");
  await expect(page.locator("dialog canvas")).toBeVisible();
  const image = await page.locator("dialog canvas").evaluate((node: HTMLCanvasElement) => {
    const { width, height } = node;
    const data = node.getContext("2d")?.getImageData(0, 0, width, height).data;
    return { width, height, data: Array.from(data ?? []) };
  });
  const locator = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
  const link = page.locator("dialog a[data-action=open-visit]");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const address = await link.getAttribute("href");
  expect(locator?.data === address).toBe(true);
  expect(address?.startsWith(origin + "/t/" + opening.tableId + "#join=")).toBe(true);
  expect(/#join=[a-f0-9]{64}$/.test(address ?? "")).toBe(true);
  await expect(page.locator("dialog input")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("dialog canvas")).toBeVisible();
  await expect(link).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = "yes"; }; });
  await action(page, "print").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  await action(page, "refresh").click();
  await expect(table(page)).toHaveAttribute("data-status", "occupied");
  await expect(action(page, "qr")).toBeEnabled();
  expect(requests).toBe(1);
  await expect(action(page, "archiveTable")).toBeDisabled();
  await expect(action(page, "closeShift")).toBeDisabled();
  await action(page, "closeEmpty").click();
  expect(await confirm(page)).toMatchObject({ action: "closeEmpty", tableId: opening.tableId });
  await expect(table(page)).toHaveAttribute("data-status", "available");
  await expect(action(page, "qr")).toHaveCount(0);
  await action(page, "archiveTable").click();
  expect(await confirm(page)).toEqual({ action: "archiveTable", tableId: opening.tableId });
  await expect(table(page)).toHaveCount(0);
  await action(page, "closeShift").click();
  expect(await confirm(page)).toEqual({ action: "closeShift", shiftId: opening.shiftId });
  await expect(action(page, "openShift")).toBeEnabled();
});

test("a different session cannot confirm an old shift review", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await enter(page);
  await action(page, "openShift").click();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  await switchSession(page, "repeat-owner");
  await confirm(page, 409);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("เปลี่ยนไป");
  await expect(action(page, "confirm")).toHaveCount(0);
});

test("staff floor rejects missing cookie, invalid origin and invalid numbers", async ({ page, request }) => {
  const post = (path: string, data: object, extras = {}) => page.request.post(api + path, { headers: { origin, ...extras }, data });
  expect((await post("state", {})).status()).toBe(401);
  await enter(page);
  expect((await post("state", {}, { origin: "https://example.test" })).status()).toBe(403);
  expect((await post("state", {})).status()).toBe(409);
  for (const number of [0, 10000, 0.5, "7"]) {
    expect((await post("command", { action: "addTable", number })).status()).toBe(400);
  }
  await request.post(mode + "floor-conflict");
  await action(page, "openShift").click();
  await confirm(page, 409);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
});
