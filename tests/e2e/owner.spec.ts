import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { enablePasskey } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const path = "/owner/bootstrap";
const api = "/api/owner-bootstrap/";
const cookieName = "__Host-owner-enrollment";

test.use({ baseURL: origin });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "owner");
});

async function fill(page: Page) {
  const password = randomBytes(16).toString("hex");
  await page.locator("#token").fill(randomBytes(32).toString("hex"));
  await page.locator("#username").fill("test-owner");
  await page.locator("#password").fill(password);
  await page.locator("#confirmPassword").fill(password);
}

test("account settings survive a language switch and one passkey activates the owner after a reload", async ({ page, context }) => {
  const cdp = await enablePasskey(page);
  const registration: string[] = [];
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (path === api + "start" || path === api + "finish") registration.push(path);
  });
  await page.goto(path);
  const steps = page.getByRole("main").getByRole("list");
  await expect(steps.locator("li span")).toHaveText(["ตั้งค่าบัญชี", "Passkey"]);
  await fill(page);
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await expect(steps.locator("li span")).toHaveText(["Account", "Passkey"]);
  await expect(page.getByLabel("Username")).toHaveValue("test-owner");
  const exchanging = page.waitForResponse(resp => resp.url().endsWith(api + "exchange"));
  await page.getByRole("button", { name: "Continue" }).click();
  const result = await exchanging;
  expect(result.headers()["cache-control"]).toContain("no-store");
  expect(Object.keys(result.request().postDataJSON()).sort()).toEqual(["password", "token", "username"]);
  const payload = await result.json();
  expect(Object.keys(payload).sort()).toEqual(["expiresAt", "status"]);
  expect(payload.status).toBe("primary");
  const cookie = (await context.cookies()).find(item => item.name === cookieName);
  expect(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict" && cookie.path === "/").toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain(cookieName);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).format(new Date(payload.expiresAt));
  await expect(page.locator("time")).toContainText(time);
  await expect(page.locator("input")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await expect(steps.locator('[aria-current="step"]')).toContainText("Passkey");
  const finishing = page.waitForResponse(resp => resp.url().endsWith(api + "finish"));
  await page.getByRole("button", { name: "Create your passkey" }).click();
  expect(await (await finishing).json()).toEqual({ status: "completed", expiresAt: payload.expiresAt });
  await expect(page.getByRole("heading", { name: "Account activated" })).toBeFocused();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  expect(page.url()).toBe(origin + path);
  expect(registration).toEqual([api + "start", api + "finish"]);
  expect((await context.cookies()).some(item => item.name === cookieName)).toBe(false);
  await cdp.detach();
});

test("a lost finish response restores the completed account from the server", async ({ page, request, context }) => {
  const cdp = await enablePasskey(page);
  await request.post(mode + "lost-finish");
  await page.goto(path);
  await fill(page);
  await page.getByRole("button", { name: "ถัดไป" }).click();
  await page.getByRole("button", { name: "สร้าง Passkey" }).click();
  await expect(page.getByRole("heading", { name: "เปิดบัญชีสำเร็จ" })).toBeVisible();
  expect((await context.cookies()).some(item => item.name === cookieName)).toBe(false);
  await cdp.detach();
});

test("invalid username, weak recovery password and mismatch never consume the setup code", async ({ page }) => {
  let exchanges = 0;
  page.on("request", req => {
    if (req.url().endsWith(api + "exchange")) exchanges++;
  });
  await page.goto(path);
  await fill(page);
  const next = page.getByRole("button", { name: "ถัดไป" });
  const alert = page.getByRole("main").getByRole("alert");
  await page.locator("#username").fill("bad name");
  await next.click();
  await expect(alert).toContainText("ชื่อผู้ใช้");
  await page.locator("#username").fill("test-owner");
  await page.locator("#password").fill("🐱".repeat(14));
  await next.click();
  await expect(alert).toContainText("15–128");
  await page.locator("#password").fill("🐱".repeat(15));
  await next.click();
  await expect(alert).toContainText("ไม่ตรงกัน");
  await expect(page.locator("#confirmPassword")).toBeFocused();
  expect(exchanges).toBe(0);
});

test("an interrupted device prompt keeps the owner on the passkey step without submitting a credential", async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(navigator.credentials, "create", {
      value: async () => {
        throw new DOMException("do not forward", ["NotAllowedError", "InvalidStateError", "UnknownError"][attempts++]);
      },
    });
  });
  let finishes = 0;
  page.on("request", req => {
    if (req.url().endsWith(api + "finish")) finishes++;
  });
  await page.goto(path);
  await fill(page);
  await page.getByRole("button", { name: "ถัดไป" }).click();
  const register = page.getByRole("button", { name: "สร้าง Passkey" });
  const alert = page.getByRole("main").getByRole("alert");
  await register.click();
  await expect(alert).toContainText("ยังไม่ได้รับผลยืนยัน Passkey");
  await register.click();
  await expect(alert).toContainText("มี Passkey นี้แล้ว");
  await register.click();
  await expect(alert).toContainText("เบราว์เซอร์สร้าง Passkey ไม่สำเร็จ");
  await expect(alert).not.toContainText("do not forward");
  expect(finishes).toBe(0);
});

test("unsupported browser keeps the setup code available for a compatible device", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "PublicKeyCredential", { value: undefined });
  });
  let exchanges = 0;
  page.on("request", req => {
    if (req.url().endsWith(api + "exchange")) exchanges++;
  });
  await page.goto(path);
  await fill(page);
  await page.getByRole("button", { name: "ถัดไป" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("เบราว์เซอร์");
  expect(exchanges).toBe(0);
});

test("mobile setup errors stay actionable and never echo upstream details", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(path);
  for (const [fixture, text] of [
    ["expired", "หมดเวลา"], ["revoked", "ยกเลิกรหัสนี้"], ["used", "ใช้รหัสนี้ไปแล้ว"],
    ["bad-payload", "เชื่อมต่อไม่สำเร็จ"],
  ]) {
    await request.post(mode + fixture);
    await fill(page);
    await page.getByRole("button", { name: "ถัดไป" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(text);
    if (fixture !== "bad-payload") {
      for (const id of ["token", "password", "confirmPassword"]) await expect(page.locator("#" + id)).toHaveValue("");
    }
    await expect(page.locator("body")).not.toContainText("do not forward");
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
    expect(page.url()).toBe(origin + path);
  }
});

test("BFF rejects missing or foreign Origin, role overrides, invalid sizes and unauthenticated status", async ({ request }) => {
  const data = { username: "test", password: randomBytes(16).toString("hex"), token: randomBytes(32).toString("hex") };
  const url = api + "exchange";
  expect((await request.post(url, { data })).status()).toBe(403);
  expect((await request.post(url, { data, headers: { origin: "https://other.example" } })).status()).toBe(403);
  const headers = { origin };
  expect((await request.post(url, { headers, data: { ...data, role: "owner" } })).status()).toBe(400);
  expect((await request.post(url, { headers, data: { ...data, recipient: "test" } })).status()).toBe(400);
  expect((await request.post(url, { headers, data: { ...data, password: "a".repeat(65536) } })).status()).toBe(400);
  expect((await request.post(api + "status", { headers, data: {} })).status()).toBe(401);
  expect((await request.post(api + "approve", { headers, data: {} })).status()).toBe(404);
});
