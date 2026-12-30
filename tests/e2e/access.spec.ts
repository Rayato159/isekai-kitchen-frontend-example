import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/staff-access/";
const headers = { origin };

test.use({ baseURL: origin });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "staff");
});

async function refresh(page: Page) {
  const response = page.waitForResponse(r => r.url().endsWith(api + "menu"));
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await response;
}

async function expectSections(page: Page, keys: string[]) {
  await expect(page.locator("[data-section]")).toHaveCount(keys.length);
  for (const key of keys) await expect(page.locator(`button[data-section="${key}"]`)).toBeVisible();
}

test("owner enters an authorized section in one keyboard action without a grants dialog", async ({ page }) => {
  await signIn(page);
  await expectSections(page, ["tables", "catalog", "sales", "store", "team", "accounts", "audit"]);
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await page.getByRole("button", { name: "Tables" }).press("Enter");
  await expect(page).toHaveURL(/\/staff\/tables$/);
  await expect(page.locator("[data-permission], dialog")).toHaveCount(0);
});

test("chef and admin see only their current destinations at 320px", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await request.post(mode + "chef");
  await signIn(page);
  await expectSections(page, ["kitchen", "history"]);
  await request.post(mode + "admin");
  await refresh(page);
  await expectSections(page, ["tables", "catalog", "sales", "store"]);
  await request.post(mode + "admin-kitchen");
  await refresh(page);
  await expectSections(page, ["tables", "catalog", "sales", "store", "kitchen", "history"]);
  await request.post(mode + "admin");
  await refresh(page);
  await expect(page.locator("[data-section=kitchen], [data-permission], dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
});

test("a forbidden section closes and refreshes the menu", async ({ page, request }) => {
  await signIn(page);
  const audit = page.getByRole("button", { name: "ประวัติสิทธิ์" });
  await expect(audit).toBeVisible();
  await request.post(mode + "section-forbidden");
  const recheck = page.waitForResponse(r => r.url().endsWith("/api/staff-auth/session"));
  await audit.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("สิทธิ์เปลี่ยนไป");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await recheck).status()).toBe(200);
});

test("a new role replaces the previous menu and a revoked session removes all permissions", async ({ page, request }) => {
  await signIn(page);
  const audit = page.getByRole("button", { name: "ประวัติสิทธิ์" });
  await expect(audit).toBeVisible();
  await request.post(mode + "chef");
  await audit.click();
  await expectSections(page, ["kitchen", "history"]);
  await expect(page.locator("[data-permission]")).toHaveCount(0);
  await request.post(mode + "revoked");
  await page.getByRole("button", { name: "คิวครัว" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("เซสชันสิ้นสุดแล้ว");
  await expect(page.locator("[data-section], [data-permission]")).toHaveCount(0);
});

test("malformed menu or mismatched permissions fail closed and the user can retry or sign out", async ({ page, request }) => {
  await request.post(mode + "malformed-menu");
  await signIn(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("โหลดเมนูไม่ได้");
  await expect(page.locator("[data-section]")).toHaveCount(0);
  await request.post(mode + "swapped-section");
  await page.getByRole("button", { name: "ลองอีกครั้ง" }).click();
  await page.getByRole("button", { name: "จัดการโต๊ะ" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("ตรวจสิทธิ์ไม่ได้");
  await expect(page.locator("[data-permission], dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/staff\/login$/);
  await request.post(mode + "empty-access");
  await refresh(page);
  await expect(page.getByRole("main").getByRole("status")).toContainText("ยังไม่มีเมนู");
  await request.post(mode + "access-offline");
  await refresh(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("โหลดเมนูไม่ได้");
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("ออกจากระบบแล้ว");
});

test("access BFF enforces origin, cookie, strict contracts and exact preflight receipts without mutation", async ({ page, context, request }) => {
  for (const [action, data] of [
    ["menu", {}], ["section", { section: "accounts" }], ["check", { permission: "sales.view" }],
  ] as const) {
    const url = api + action;
    expect((await request.post(url, { data })).status()).toBe(403);
    expect((await request.post(url, { headers: { origin: "https://other.example" }, data })).status()).toBe(403);
    expect((await request.post(url, { headers: { origin, authorization: "Bearer fake" }, data })).status()).toBe(401);
    expect((await request.post(url, { headers, data: { ...data, role: "Owner" } })).status()).toBe(400);
    expect((await request.post(url + "?role=Owner", { headers, data })).status()).toBe(400);
  }
  await request.post(mode + "admin");
  await signIn(page);
  const post = (path: string, data: object) => context.request.post(api + path, {
    headers: { origin, authorization: "Bearer fake", "x-login-client": "not-allowed" }, data,
  });
  const menu = await post("menu", {});
  expect(menu.status()).toBe(200);
  expect(menu.headers()["cache-control"]).toContain("no-store");
  expect(menu.headers()["set-cookie"]).toBeUndefined();
  expect(Object.keys(await menu.json()).sort()).toEqual(["expiresAt", "name", "role", "sections"]);
  const denied = await post("section", { section: "audit" });
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toEqual({ code: "forbidden" });
  const permission = "chef.suspend";
  const targetId = "d1d04a5a-1486-49ce-b5dd-b5ae63948c33";
  for (const section of ["team", "accounts"]) {
    expect((await post("section", { section })).status()).toBe(403);
  }
  for (const denied of ["chef.nominate", "chef.invite", "chef.approve", "admin.invite", "admin.approve",
    "chef.suspend", "admin.suspend", "staff.changeRole"]) {
    expect((await post("check", { permission: denied, targetId })).status()).toBe(403);
  }
  await request.post(mode + "staff-owner");
  const allowed = await post("check", { permission, targetId });
  expect(allowed.status()).toBe(200);
  expect(await allowed.json()).toEqual({ permission, requiresReauthentication: true });
  expect((await post("check", { permission, targetId: targetId.replace("c33", "c34") })).status()).toBe(403);
  expect((await post("check", { permission, targetId: targetId.toUpperCase() })).status()).toBe(400);
  await request.post(mode + "swapped-check");
  const swapped = await post("check", { permission, targetId });
  expect(swapped.status()).toBe(502);
  expect(await swapped.json()).toEqual({ code: "unavailable" });
});
