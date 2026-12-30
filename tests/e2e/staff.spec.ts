import { expect, test } from "@playwright/test";
import { prepareKey, signIn } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const path = "/staff/login";
const api = "/api/staff-auth/";
const session = "__Host-staff-session";
const attempt = "__Host-staff-attempt";
const client = "__Host-staff-client";

test.use({ baseURL: origin });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "staff");
});

test("a discoverable passkey signs in, refresh retains the original deadline and logout revokes the cookie", async ({ page, context, request }) => {
  await prepareKey(page);
  await expect(page.locator("input")).toHaveCount(0);
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  const starting = page.waitForResponse(r => r.url().endsWith(api + "start"));
  const finishing = page.waitForResponse(r => r.url().endsWith(api + "finish"));
  await page.getByRole("button", { name: "Sign in with a passkey" }).press("Enter");
  const start = await starting;
  expect(Object.keys(await start.json()).sort()).toEqual(["expiresAt", "publicKey"]);
  const finish = await finishing;
  expect(finish.headers()["cache-control"]).toContain("no-store");
  const profile = await finish.json();
  expect(Object.keys(profile).sort()).toEqual(["expiresAt", "name", "role"]);
  await expect(page.getByRole("heading", { name: "Signed in" })).toBeFocused();
  await expect(page.getByText("Test owner")).toBeVisible();
  await expect(page.getByText("Owner", { exact: true })).toBeVisible();
  const cookie = (await context.cookies()).find(c => c.name === session);
  expect(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict" && cookie.path === "/").toBe(true);
  expect((await context.cookies()).some(c => c.name === attempt)).toBe(false);
  expect(await page.evaluate(() => document.cookie)).not.toContain("__Host-staff-");
  const local = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).format(new Date(profile.expiresAt));
  await expect(page.locator("time")).toContainText(local);
  const checking = page.waitForResponse(r => r.url().endsWith(api + "session"));
  await page.reload();
  expect(await (await checking).json()).toEqual(profile);
  await expect(page.locator("time")).toHaveAttribute("datetime", profile.expiresAt);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Signed out");
  expect((await context.cookies()).some(c => c.name === session)).toBe(false);
  await expect(page.getByText("Test owner")).toHaveCount(0);
  if (!cookie) throw new Error("missing session");
  const result = await request.post(api + "session", { headers: { origin, cookie: session + "=" + cookie.value }, data: {} });
  expect(result.status()).toBe(401);
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
});

test("logout retries after an outage without claiming success or erasing the session", async ({ page, request, context }) => {
  await signIn(page);
  await request.post(mode + "logout-offline");
  const button = page.getByRole("button", { name: "ออกจากระบบ" });
  await button.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("ยังยืนยันการออกจากระบบไม่ได้");
  expect((await context.cookies()).some(c => c.name === session)).toBe(true);
  await request.post(mode + "ok");
  await button.click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("ออกจากระบบแล้ว");
  expect((await context.cookies()).some(c => c.name === session)).toBe(false);
});

test("a revoked session is removed on recheck and the public menu stays accessible", async ({ page, request, context }) => {
  await signIn(page);
  await request.post(mode + "revoked");
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("เซสชันสิ้นสุดแล้ว");
  expect((await context.cookies()).some(c => c.name === session)).toBe(false);
  await page.getByRole("link", { name: "ดูเมนูอาหาร" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
});

test("inactive accounts and expired attempts cannot open sessions and can retry using a fresh challenge", async ({ page, request, context }) => {
  await prepareKey(page);
  for (const [fixture, message] of [["inactive", "ยืนยันบัญชีไม่ได้"], ["attempt-expired", "หมดเวลา"]]) {
    await request.post(mode + fixture);
    await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
    expect((await context.cookies()).some(c => c.name === session || c.name === attempt)).toBe(false);
  }
  await request.post(mode + "ok");
  await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบแล้ว" })).toBeVisible();
});

test("cancelled or unsupported device prompts do not send a credential", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator.credentials, "get", {
      value: async () => { throw new DOMException("do not forward", "NotAllowedError"); },
    });
  });
  const actions: string[] = [];
  page.on("request", r => { if (r.url().includes(api)) actions.push(new URL(r.url()).pathname); });
  await page.goto(path);
  const login = page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" });
  await login.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("ยังไม่ได้รับการยืนยัน");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("หากใช้ Chrome Guest");
  await page.evaluate(() => { Object.defineProperty(window, "PublicKeyCredential", { value: undefined }); });
  await login.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("เบราว์เซอร์");
  expect(actions).toEqual([api + "start"]);
  await expect(page.getByRole("main")).not.toContainText("do not forward");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
});

test("a device error sends no assertion and a platform passkey retries with a fresh challenge", async ({ page, request }) => {
  await request.post(mode + "chef");
  await prepareKey(page, "internal");
  await page.setViewportSize({ width: 320, height: 680 });
  await page.evaluate(() => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    let first = true;
    Object.defineProperty(navigator.credentials, "get", {
      value: async (options: CredentialRequestOptions) => {
        if (!first) return get(options);
        first = false;
        throw new DOMException("private device detail", "UnknownError");
      },
    });
  });
  const actions: string[] = [];
  page.on("request", r => { if (r.url().includes(api)) actions.push(new URL(r.url()).pathname); });
  const firstStart = page.waitForResponse(r => r.url().endsWith(api + "start"));
  await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
  const first = (await (await firstStart).json()).publicKey;
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("เว็บไม่ได้รับผลยืนยัน Passkey ที่ใช้ได้");
  await expect(alert).toContainText("หากใช้ Chrome Guest");
  await expect(alert).toContainText("หน้าต่างยืนยันของอุปกรณ์เท่านั้น");
  await expect(alert).not.toContainText("private device detail");
  expect(actions).toEqual([api + "start"]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await expect(alert).toContainText("Your device didn’t return a usable passkey response");
  await expect(alert).toContainText("If you’re using Chrome Guest");
  await expect(alert).not.toContainText("private device detail");
  const nextStart = page.waitForResponse(r => r.url().endsWith(api + "start"));
  const finish = page.waitForResponse(r => r.url().endsWith(api + "finish"));
  await page.getByRole("button", { name: "Sign in with a passkey" }).press("Enter");
  const next = (await (await nextStart).json()).publicKey;
  expect(next.pubKeyCredParams).toBeUndefined();
  expect(next.userVerification).toBe("required");
  expect(next.allowCredentials).toEqual([]);
  const { credential } = (await finish).request().postDataJSON();
  const proof = JSON.parse(Buffer.from(credential.response.clientDataJSON, "base64url").toString());
  expect(first.challenge !== next.challenge && proof.challenge === next.challenge).toBe(true);
  await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
  await expect(page.getByText("Chef", { exact: true })).toBeVisible();
  expect(actions).toEqual([api + "start", api + "start", api + "finish"]);
});

test("unusable responses and non-DOM errors stay local and differ from a timeout", async ({ page }) => {
  await page.goto(path);
  const actions: string[] = [];
  page.on("request", r => { if (r.url().includes(api)) actions.push(new URL(r.url()).pathname); });
  const alert = page.getByRole("main").getByRole("alert");
  for (const result of ["error", "missing", "malformed", "timeout"]) {
    await page.evaluate(outcome => {
      Object.defineProperty(navigator.credentials, "get", {
        configurable: true,
        value: async () => {
          if (outcome === "timeout") throw new DOMException("private reason", "TimeoutError");
          if (outcome === "error") throw new Error("private reason");
          if (outcome === "missing") return null;
          return Object.create(PublicKeyCredential.prototype, { toJSON: { value: () => ({}) } });
        },
      });
    }, result);
    const start = page.waitForResponse(r => r.url().endsWith(api + "start"));
    await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
    await start;
    await expect(alert).toContainText(result === "timeout" ? "หมดเวลายืนยัน" : "เว็บไม่ได้รับผลยืนยัน Passkey ที่ใช้ได้");
    await expect(alert).not.toContainText("private reason");
  }
  expect(actions).toEqual(Array(4).fill(api + "start"));
});

test("BFF protects all operations against cross-site requests, injected fields and replay without an attempt", async ({ request }) => {
  const headers = { origin };
  for (const op of ["start", "session", "finish", "logout"]) {
    expect((await request.post(api + op, { data: {} })).status()).toBe(403);
    expect((await request.post(api + op, { data: {}, headers: { origin: "https://other.example" } })).status()).toBe(403);
    expect((await request.post(api + op, { data: { password: "test", role: "Owner" }, headers })).status()).toBe(400);
  }
  expect((await request.post(api + "session", { data: {}, headers })).status()).toBe(401);
  expect((await request.post(api + "start?role=Owner", { data: {}, headers })).status()).toBe(400);
  expect((await request.post(api + "password", { data: {}, headers })).status()).toBe(404);
  expect((await request.post(api + "finish", { data: { credential: {
    type: "public-key", id: "AQID", rawId: "AQID", clientExtensionResults: {},
    response: { signature: "AQID", clientDataJSON: "AQID", authenticatorData: "AQID", userHandle: "AQID" },
  } }, headers })).status()).toBe(410);
});

test("start ignores forged headers, separates cookies and surfaces the retry limit", async ({ page, context, request }) => {
  const post = () => context.request.post(api + "start", { data: {}, headers: {
    origin, "x-login-client": "0".repeat(64), authorization: "Bearer test",
  } });
  expect((await post()).status()).toBe(200);
  for (const name of [attempt, client]) {
    const cookie = (await context.cookies()).find(c => c.name === name);
    expect(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict").toBe(true);
  }
  await request.post(mode + "limited");
  const result = await post();
  expect(result.status()).toBe(429);
  expect(result.headers()["retry-after"]).toBe("60");
  expect(await result.json()).toEqual({ code: "rate_limited" });
  await page.goto(path);
  await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("รอ 1 นาที");
});

test("returning to a signed-out page keeps the sign-in prompt free of stale session errors", async ({ page }) => {
  let checks = 0;
  page.on("request", r => { if (r.url().endsWith(api + "session")) checks++; });
  await page.goto(path);
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByRole("button", { name: "Switch to Thai" }).click();
  await expect(page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(checks).toBe(0);
});
