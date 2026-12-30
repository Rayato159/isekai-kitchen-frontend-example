import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn, staffHeaders, switchSession } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/staff-accounts/";
const headers = { origin };
const sessionPath = "/api/staff-auth/session";
const marker = "x-staff-context";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "staff");
});

async function open(page: Page, section: "accounts" | "audit" = "accounts") {
  await signIn(page, "internal");
  await page.locator('button[data-section="' + section + '"]').press("Enter");
  await expect(page.getByRole("heading", { name: section === "accounts" ? "จัดการบัญชี" : "ประวัติสิทธิ์" })).toBeVisible();
}

const row = (page: Page, role: string) => page.locator("article[data-status]").filter({ hasText: "Fixture-" + role });
const waitFor = (page: Page, op: string) => page.waitForResponse(r => r.url().endsWith(api + op));

async function expectSessionChanged(page: Page, expectedOperations: string[]) {
  const main = page.getByRole("main");
  await expect(main.getByRole("alert")).toContainText("บัญชีที่เข้าสู่ระบบเปลี่ยนไป");
  await expect(main).not.toContainText("Test owner");
  await expect(main.locator("article")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const operations = await page.request.get(new URL("/account-operations", mode).href);
  expect(await operations.json()).toEqual(expectedOperations);
  await main.locator('[data-action="refresh"]').click();
}

async function confirm(page: Page, account: Locator, action: string) {
  await account.locator('[data-action="' + action + '"]').click();
  const dialog = page.getByRole("dialog");
  const submit = dialog.locator('[data-action="confirm"]');
  await expect(submit).toBeDisabled();
  await dialog.locator('input[name="confirmed"]').check();
  const permanent = dialog.locator('input[name="permanent"]');
  if (action === "deactivate") {
    await expect(submit).toBeDisabled();
    await permanent.check();
  } else {
    await expect(permanent).toHaveCount(0);
  }
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
}

async function change(page: Page, account: Locator, action: string) {
  const start = waitFor(page, "start");
  const finish = waitFor(page, "finish");
  await confirm(page, account, action);
  const started = await start;
  const input = started.request().postDataJSON();
  expect(Object.keys(input).sort()).toEqual(["action", "confirmed", "revision", "targetId"]);
  expect(input.action).toBe(action);
  expect(input.confirmed).toBe(true);
  const options = await started.json();
  expect(options.publicKey.userVerification).toBe("required");
  const finished = await finish;
  expect(finished.status()).toBe(200);
  const proof = finished.request().postDataJSON();
  expect(Object.keys(proof).sort()).toEqual(["attemptId", "credential"]);
  expect(proof.attemptId === options.attemptId).toBe(true);
  expect(proof.credential.authenticatorAttachment).toBe("platform");
  const result = await finished.json();
  expect(result.id === input.targetId && result.revision === input.revision + 1).toBe(true);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toContainText("บันทึกแล้ว");
  return proof;
}

test("Owner changes roles and kitchen access with a fresh platform assertion per change, then closes permanently", async ({ page, context }) => {
  await open(page);
  await expect(page.locator("article[data-status]")).toHaveCount(2);
  await expect(page.locator('article[data-role="Owner"]')).toHaveCount(0);
  await expect(row(page, "Admin").locator('[data-action="grantKitchen"]')).toBeVisible();
  const account = row(page, "Chef");
  await expect(account.locator("button").last()).toHaveAttribute("data-action", "deactivate");
  const search = page.getByRole("searchbox", { name: "ค้นหาชื่อพนักงาน" });
  await search.fill("fixture-chef");
  await expect(page.locator("article[data-status]")).toHaveCount(1);
  await expect(account).toBeVisible();
  await search.clear();
  const proof = await change(page, account, "promote");
  await expect(account).toHaveAttribute("data-role", "Admin");
  const replay = await context.request.post(api + "finish", { headers: await staffHeaders(page), data: proof });
  expect(replay.status()).toBe(422);
  expect(await replay.json()).toEqual({ code: "invalid_credential" });
  await change(page, account, "grantKitchen");
  await change(page, account, "revokeKitchen");
  await change(page, account, "demote");
  await expect(account).toHaveAttribute("data-role", "Chef");
  await change(page, account, "deactivate");
  await expect(account).toHaveAttribute("data-status", "Deactivated");
  await expect(account).not.toContainText("มีสิทธิ์ครัว");
  await expect(account.locator("[data-action]")).toHaveCount(0);
});

test("Owner can suspend and restore a Chef on a narrow screen, then loses the list as Admin", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  const chef = row(page, "Chef");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  const filterBox = await search.boundingBox();
  const firstCard = await chef.boundingBox();
  expect(filterBox && firstCard && filterBox.y + filterBox.height <= firstCard.y).toBe(true);
  await expect(page.locator("article[data-status]")).toHaveCount(2);
  await change(page, chef, "suspend");
  await expect(chef).toHaveAttribute("data-status", "Suspended");
  await expect(chef.locator("[data-action=recover]")).toHaveCount(0);
  await change(page, chef, "restore");
  await expect(chef).toHaveAttribute("data-status", "Active");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  await request.post(mode + "admin");
  await page.locator('[data-action="refresh"]').click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("ไม่มีสิทธิ์");
  await expect(page.locator("article[data-status]")).toHaveCount(0);
});

for (const role of ["admin", "chef"]) {
  test(role + " cannot manage staff through direct links or bound requests", async ({ page, request }) => {
    await request.post(mode + role);
    await signIn(page);
    const bound = await staffHeaders(page);
    for (const section of ["accounts", "audit"]) {
      await page.goto("/staff/" + section);
      await expect(page.locator("main [role=alert]")).toContainText("ไม่มีสิทธิ์");
      await expect(page.locator("main article, main [data-action=suspend], main [data-action=recover]")).toHaveCount(0);
    }
    const start = { targetId: randomUUID(), revision: 0, action: "suspend", confirmed: true };
    for (const op of ["list", "audit", "start"]) {
      const denied = await page.request.post(api + op, { headers: bound, data: op === "start" ? start : {} });
      expect(denied.status()).toBe(403);
      expect(await denied.json()).toEqual({ code: "forbidden" });
    }
  });
}

test("cancelled, stale and expired proofs do not change the account or expose device details", async ({ page, request }) => {
  await open(page);
  const chef = row(page, "Chef");
  const alert = page.getByRole("main").getByRole("alert");
  await page.evaluate(() => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    let first = true;
    Object.defineProperty(navigator.credentials, "get", {
      value: async (options: CredentialRequestOptions) => {
        if (!first) return get(options);
        first = false;
        throw new DOMException("private device detail", "NotAllowedError");
      },
    });
  });
  let finishes = 0;
  page.on("request", r => { if (r.url().endsWith(api + "finish")) finishes++; });
  await confirm(page, chef, "suspend");
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText("private device detail");
  expect(finishes).toBe(0);
  for (const [fixture, status, message] of [
    ["accounts-stale", 409, "ข้อมูลเปลี่ยนไป"], ["accounts-expired", 410, "หมดเวลา"],
    ["accounts-mismatch", 200, "ข้อมูลเปลี่ยนไป"],
  ] as const) {
    await request.post(mode + fixture);
    const finish = waitFor(page, "finish");
    await confirm(page, chef, "suspend");
    expect((await finish).status()).toBe(status);
    await expect(alert).toContainText(message);
    await expect(chef).toHaveAttribute("data-status", "Active");
  }
});

test("Owner sees local audit times and exact large cursors, then loses all history on session revocation", async ({ page, request }) => {
  await open(page, "audit");
  const suspended = page.locator('article[data-event="staff.suspended"]');
  await expect(suspended).toContainText("Fixture-Admin");
  await expect(suspended).toContainText("Fixture-Chef");
  await page.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await expect(suspended.locator("time")).toContainText("04:05");
  const more = page.locator('[data-action="more"]');
  const next = waitFor(page, "audit");
  await more.press("Enter");
  expect((await next).request().postDataJSON()).toEqual({ before: "9007199254740993" });
  await expect(page.locator("article[data-event]")).toHaveCount(3);
  await expect(page.locator('article[data-event="staff.approved"] dd').first()).toHaveText("system");
  await expect(page.locator('article[data-event="staff.expired"] dd').first()).toHaveText("System");
  await expect(more).toHaveCount(0);
  await request.post(mode + "revoked");
  await page.locator('[data-action="refresh"]').click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Your session has ended");
  await expect(page.locator("article[data-event]")).toHaveCount(0);
});

for (const op of ["list", "audit"] as const) {
  test("switching after the session check rejects the old actor before " + op, async ({ page }) => {
    await signIn(page, "internal");
    await page.route("**" + sessionPath, async route => {
      const response = await route.fetch();
      await switchSession(page, op === "list" ? "admin" : "repeat-owner");
      await route.fulfill({ response });
    }, { times: 1 });
    const rejected = waitFor(page, op);
    await page.goto(op === "list" ? "/staff/accounts" : "/staff/audit");
    expect((await rejected).status()).toBe(409);
    await expectSessionChanged(page, []);
    await expect(page.getByRole("main")).toContainText(op === "list" ? "ไม่มีสิทธิ์" : "Test owner");
    await expect(page.locator("main article")).toHaveCount(op === "list" ? 0 : 1);
  });
}

test("a new session with identical profile metadata cannot append to earlier audit history", async ({ page }) => {
  await open(page, "audit");
  const more = page.locator('[data-action="more"]');
  await expect(more).toBeVisible();
  await switchSession(page, "repeat-owner");
  await more.click();
  await expectSessionChanged(page, ["audit"]);
  await expect(page.locator("article[data-event]")).toHaveCount(1);
  await expect(more).toBeVisible();
});

test("a reviewed command cannot start or prompt for a different session with the same profile", async ({ page }) => {
  await open(page);
  const chef = row(page, "Chef");
  await chef.locator('[data-action="suspend"]').click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[name="confirmed"]').check();
  const prompts = await page.evaluateHandle(() => {
    const calls = { count: 0 };
    Object.defineProperty(navigator.credentials, "get", { value: async () => {
      calls.count++;
      throw new DOMException("unexpected prompt", "NotAllowedError");
    } });
    return calls;
  });
  await switchSession(page, "repeat-owner");
  const rejected = waitFor(page, "start");
  await dialog.locator('[data-action="confirm"]').click();
  expect((await rejected).status()).toBe(409);
  await expectSessionChanged(page, ["list"]);
  expect(await prompts.evaluate(calls => calls.count)).toBe(0);
  await expect(chef).toHaveAttribute("data-status", "Active");
});

test("a session switch after start prevents finish from reaching the account API", async ({ page }) => {
  await open(page);
  const chef = row(page, "Chef");
  await page.route("**" + api + "start", async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await switchSession(page, "admin");
    await route.fulfill({ response });
  }, { times: 1 });
  const rejected = waitFor(page, "finish");
  await confirm(page, chef, "suspend");
  expect((await rejected).status()).toBe(409);
  await expectSessionChanged(page, ["list", "start"]);
  await expect(page.getByRole("main")).toContainText("ไม่มีสิทธิ์");
  await expect(chef).toHaveCount(0);
});

test("passive account session reads cannot clear a later login even when the old session expires", async ({ page, request }) => {
  await signIn(page, "internal");
  const regular = await page.request.post(sessionPath, { headers, data: {} });
  expect(regular.headers()[marker] === undefined).toBe(true);
  await request.post(mode + "revoked");
  const stale = await page.request.post(sessionPath, { headers: { ...headers, [marker]: "read" }, data: {} });
  expect(stale.status()).toBe(401);
  expect(stale.headers()["set-cookie"] === undefined && stale.headers()[marker] === undefined).toBe(true);
});

test("accounts BFF rejects cross-origin, unauthenticated and injected input and strips unsafe responses", async ({ page, context, request }) => {
  const targetId = randomUUID();
  const start = { targetId, action: "suspend", revision: 0, confirmed: true };
  const forged = { origin, authorization: "Bearer fake", "x-login-client": "untrusted" };
  for (const [op, data] of [["list", {}], ["audit", {}], ["start", start]] as const) {
    const path = api + op;
    expect((await request.post(path, { data })).status()).toBe(403);
    expect((await request.post(path, { data, headers: { origin: "https://other.example" } })).status()).toBe(403);
    expect((await request.post(path, { data, headers: forged })).status()).toBe(401);
    expect((await request.post(path, { headers, data: { ...data, actorId: targetId } })).status()).toBe(400);
    expect((await request.post(path + "?role=Owner", { headers, data })).status()).toBe(400);
  }
  await signIn(page, "internal");
  const bound = await staffHeaders(page);
  expect((await request.post(api + "list", { headers: bound, data: {} })).status()).toBe(401);
  for (const invalid of [headers, { origin, [marker]: "invalid" }, { origin, [marker]: "x".repeat(43) }]) {
    const result = await context.request.post(api + "list", { headers: invalid, data: {} });
    expect(result.status()).toBe(409);
    expect(await result.json()).toEqual({ code: "session_changed" });
  }
  const post = (op: string) => context.request.post(api + op, { headers: { ...forged, ...bound }, data: {} });
  const list = await post("list");
  expect(list.status()).toBe(200);
  expect(list.headers()["cache-control"]).toContain("no-store");
  expect(list.headers()["set-cookie"]).toBeUndefined();
  await request.post(mode + "audit-loop");
  const repeated = await context.request.post(api + "audit", { headers: bound, data: { before: "9007199254740993" } });
  expect(repeated.status()).toBe(502);
  for (const [op, fixture] of [["list", "accounts-malformed"], ["audit", "audit-malformed"]]) {
    await request.post(mode + fixture);
    const rejected = await post(op);
    expect(rejected.status()).toBe(502);
    expect(await rejected.json()).toEqual({ code: "unavailable" });
  }
});
