import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { checkPrivacy } from "./pairing";
import { enablePasskey, signIn, switchSession } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/staff-recovery/";
const cookie = "__Host-staff-recovery";
const marker = "x-recovery-context";
const action = (p: Page, key: string) => p.locator('[data-action="' + key + '"]');
const result = (p: Page, key: string) => p.waitForResponse(r => r.url().endsWith(api + key));
const randomCode = () => randomBytes(32).toString("hex");

test.use({ baseURL: origin, trace: "off", video: "off", screenshot: "off" });
test.beforeEach(async ({ request }) => { await request.post(mode + "staff"); });

async function review(page: Page) {
  await signIn(page);
  await page.goto("/staff/accounts");
  await expect(page.locator("article[data-role=Owner] [data-action=recover]")).toHaveCount(0);
  await page.locator("article[data-role=Chef] [data-action=recover]").click();
  await expect(action(page, "issue-recovery")).toBeDisabled();
  await page.selectOption("select[name=reason]", "lost_device");
  await page.check("input[name=identityChecked]");
}

async function submit(p: Page, code: string, password?: string) {
  await p.fill("input[name=code]", code);
  await p.fill("input[name=username]", password ? "Fixture-Owner" : "Fixture-Chef");
  if (password) await p.fill("input[name=password]", password);
  const started = result(p, "start");
  const finished = result(p, "finish");
  await action(p, "recover").click();
  const response = await started;
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const fields = Object.keys(response.request().postDataJSON()).sort();
  expect(fields).toEqual(password ? ["code", "password", "username"] : ["code", "username"]);
  const data = await response.json();
  expect(Object.keys(data).sort()).toEqual(["expiresAt", "publicKey"]);
  expect(data.publicKey.excludeCredentials.length).toBe(1);
  const done = await finished;
  expect(done.status()).toBe(200);
  const markerValue = response.headers()[marker];
  expect(Boolean(markerValue && done.request().headers()[marker] === markerValue)).toBe(true);
  await expect(p.locator("main[data-stage=completed]")).toBeVisible();
  await checkPrivacy(p, code);
  if (password) await checkPrivacy(p, password);
  expect(done.headers()["set-cookie"] === undefined).toBe(true);
  expect((await p.context().cookies()).some(c => c.name === "__Host-staff-session")).toBe(false);
}

test("Owner re-verifies for Chef and a different browser registers without receiving a staff session", async ({ page, browser }) => {
  await review(page);
  const start = result(page, "issue-start");
  const finish = result(page, "issue-finish");
  await action(page, "issue-recovery").click();
  expect((await start).request().postDataJSON()).toMatchObject({ revision: 0, reason: "lost_device", identityChecked: true });
  expect((await finish).status()).toBe(200);
  const field = page.locator("input[name=recoveryCode]");
  await expect(field).toHaveAttribute("type", "password");
  const code = await field.inputValue();
  await action(page, "hide").click();
  await checkPrivacy(page, code);
  const next = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 700 } });
  try {
    await enablePasskey(next);
    await next.goto("/staff/login");
    await next.locator('a[href="/staff/recover"]').click();
    await submit(next, code);
    expect(await next.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
    const replay = await next.request.post(api + "start", { headers: { origin }, data: { username: "Fixture-Chef", code } });
    expect(replay.status()).toBe(422);
  } finally { await next.close(); }
});

test("a stale Owner tab cannot begin recovery under a different staff session", async ({ page }) => {
  await review(page);
  await switchSession(page, "repeat-owner");
  const start = result(page, "issue-start");
  await action(page, "issue-recovery").click();
  expect((await start).status()).toBe(409);
  await expect(page.locator("input[name=recoveryCode]")).toHaveCount(0);
});

test("a signed-in staff profile cannot be handed to a recipient for registration", async ({ page }) => {
  await signIn(page);
  await page.goto("/staff/recover");
  await expect(page).toHaveURL(origin + "/staff/login");
  const denied = await page.request.post(api + "start", {
    headers: { origin }, data: { username: "Fixture-Chef", code: randomCode() },
  });
  expect(denied.status()).toBe(409);
  expect(denied.headers()["set-cookie"] === undefined).toBe(true);
});

test("installer-authorized Owner uses a password as additional evidence only", async ({ page, request }) => {
  await request.post(mode + "installer");
  await enablePasskey(page);
  await page.goto("/staff/recover");
  const password = randomUUID();
  const bad = await page.request.post(api + "start", { headers: { origin }, data: { password, username: "Fixture-Owner" } });
  expect(bad.status()).toBe(400);
  await submit(page, randomCode(), password);
});

test("new enrollment invalidates the previous tab's context without deleting its replacement", async ({ page, request }) => {
  await request.post(mode + "installer");
  const post = () => page.request.post(api + "start", {
    headers: { origin }, data: { username: "Fixture-Owner", code: randomCode(), password: randomUUID() },
  });
  const one = await post();
  const two = await post();
  const second = (await page.context().cookies()).find(c => c.name === cookie);
  expect(second?.httpOnly && second.secure && second.sameSite === "Strict").toBe(true);
  expect(Boolean(one.headers()[marker] && one.headers()[marker] !== two.headers()[marker])).toBe(true);
  const stale = await page.request.post(api + "finish", {
    headers: { origin, [marker]: one.headers()[marker] },
    data: { credential: { id: "AQID", rawId: "AQID", type: "public-key", clientExtensionResults: {},
      response: { attestationObject: "AQID", clientDataJSON: "AQID" } } },
  });
  expect(stale.status()).toBe(409);
  expect(stale.headers()["set-cookie"] === undefined).toBe(true);
  expect((await page.context().cookies()).some(c => c.name === cookie && c.value === second?.value)).toBe(true);
});
