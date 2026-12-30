import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { checkPrivacy, scanFixture } from "./pairing";
import { enablePasskey, signIn, staffHeaders, switchSession } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/staff-invitations/";
const headers = { origin };
const enrollment = "__Host-staff-enrollment";
const username = "fixture-cook";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "staff");
});

const action = (page: Page, key: string) => page.locator('[data-action="' + key + '"]');
const response = (page: Page, key: string) => page.waitForResponse(r => r.url().endsWith(api + key));

async function openWorkspace(page: Page) {
  await signIn(page);
  await page.getByRole("button", { name: "พนักงานใหม่" }).press("Enter");
  await expect(page.getByRole("heading", { name: "คำเชิญพนักงาน" })).toBeVisible();
  await expect(page.locator('input[name="username"]')).toBeEnabled();
}

async function readAndHide(page: Page) {
  const dialog = page.getByRole("dialog");
  const qr = dialog.locator("canvas");
  await expect(qr).toBeVisible();
  const frame = await qr.evaluate(node => (node as HTMLCanvasElement).toDataURL());
  const field = dialog.locator('input[name="invitationCode"]');
  await expect(field).toHaveAttribute("type", "password");
  const code = await field.inputValue();
  expect(/^[0-9a-f]{64}$/.test(code)).toBe(true);
  await action(page, "hide").click();
  await expect(field).toHaveCount(0);
  await checkPrivacy(page, code);
  return { code, frame };
}

test("owner invites an Admin, a separate browser registers, then the owner verifies again to approve", async ({ page, browser }) => {
  await openWorkspace(page);
  await page.locator('input[name="username"]').fill(username);
  await page.locator('select[name="role"]').selectOption("Admin");
  const issued = response(page, "issue");
  await page.getByRole("button", { name: "ออกคำเชิญ" }).click();
  const receipt = await issued;
  expect(receipt.headers()["cache-control"]).toContain("no-store");
  const { id, expiresAt } = await receipt.json();
  const { code, frame } = await readAndHide(page);

  const guest = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 680 } });
  try {
    await enablePasskey(guest);
    await guest.goto("/staff/login");
    await guest.locator('a[href="/staff/join"]').click();
    await expect(guest.getByRole("heading", { name: "รับคำเชิญพนักงาน" })).toBeVisible();
    await guest.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
    await scanFixture(guest, frame);
    await expect(guest.getByText(/QR scanned/)).toBeVisible();
    await guest.locator('input[name="username"]').fill(username);
    const exchanging = response(guest, "exchange");
    await guest.getByRole("button", { name: "Accept invitation" }).click();
    const exchange = await exchanging;
    expect(Object.keys(exchange.request().postDataJSON()).sort()).toEqual(["token", "username"]);
    const row = await exchange.json();
    expect(Object.keys(row).sort()).toEqual(["expiresAt", "id", "role", "status", "username"]);
    expect(row).toEqual({ id, username, role: "Admin", status: "Enrolling", expiresAt });
    await expect(guest.locator("main[data-stage=Enrolling]")).toBeVisible();
    await checkPrivacy(guest, code);
    const cookie = (await guest.context().cookies()).find(c => c.name === enrollment);
    expect(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict" && cookie.path === "/").toBe(true);
    expect(await guest.evaluate(() => document.cookie.includes("__Host-staff-"))).toBe(false);
    const guestApi = guest.context().request;
    expect((await guestApi.post(api + "list", { headers, data: {} })).status()).toBe(401);
    await guest.reload();
    const registration = response(guest, "start");
    const finished = response(guest, "finish");
    await guest.getByRole("button", { name: "Create passkey" }).click();
    const options = await (await registration).json();
    expect(options.publicKey.pubKeyCredParams).toEqual([
      { type: "public-key", alg: -7 }, // ES256 first
      { type: "public-key", alg: -257 }, // RS256 fallback
    ]);
    expect((await finished).status()).toBe(200);
    await expect(guest.getByRole("heading", { name: "Awaiting approval" })).toBeVisible();
    expect(await guest.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
    expect((await guestApi.post(api + "approval-start", { headers, data: { id, confirmed: true } })).status()).toBe(401);

    await page.bringToFront();
    await action(page, "refresh").click();
    const pending = page.locator("article[data-status=PendingApproval]");
    await expect(pending).toContainText(username);
    await expect(pending).toContainText(id.slice(0, 8));
    await action(page, "approve").click();
    const approve = action(page, "confirm-approve");
    await expect(approve).toBeDisabled();
    await page.getByRole("dialog").getByRole("checkbox").check();
    const start = response(page, "approval-start");
    const finish = response(page, "approval-finish");
    await approve.press("Enter");
    const approval = await start;
    expect(approval.request().postDataJSON()).toEqual({ id, confirmed: true });
    expect((await approval.json()).publicKey.pubKeyCredParams).toBeUndefined();
    expect((await finish).status()).toBe(200);
    await expect(page.getByRole("main").getByRole("status")).toContainText("อนุมัติแล้ว");
    await expect(pending).toHaveCount(0);
    await guest.bringToFront();
    // Headless Chromium can keep both pages visible, skipping a visibility-triggered refresh.
    await guest.evaluate(() => document.querySelector<HTMLButtonElement>(
      'main[data-stage=PendingApproval] [data-action=refresh]:enabled',
    )?.click());
    await expect(guest.getByRole("heading", { name: "Approved", exact: true })).toBeVisible();
    expect((await guest.context().cookies()).some(c => [enrollment, "__Host-staff-session"].includes(c.name))).toBe(false);
  } finally {
    await guest.close();
  }
});

test("Owner can save a Chef for later, invite and revoke the one-time code", async ({ page, request }) => {
  await openWorkspace(page);
  await expect(page.locator('select[name="role"] option[value="Owner"]')).toHaveCount(0);
  await page.locator('input[name="username"]').fill(username);
  await action(page, "nominate").click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("เสนอชื่อแล้ว");
  await expect(page.locator("article[data-status=Nominated]")).toContainText(username);
  await action(page, "issue-nomination").click();
  const { code } = await readAndHide(page);
  await expect(page.locator("article[data-status=Invited]")).toContainText(username);
  await action(page, "revoke").click();
  await action(page, "confirm-revoke").click();
  await expect(page.locator("article[data-status=Invited]")).toHaveCount(0);
  const stale = await request.post(api + "exchange", { headers, data: { username, token: code } });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toEqual({ code: "conflict" });
});

for (const role of ["admin", "chef"]) {
  test(role + " cannot access staff invitations by direct link or bound requests", async ({ page, request }) => {
    await request.post(mode + role);
    await signIn(page);
    const bound = await staffHeaders(page);
    await page.goto("/staff/invitations");
    await expect(page.locator("main [role=alert]")).toContainText("ไม่มีสิทธิ์");
    await expect(page.locator("main form, article, canvas")).toHaveCount(0);
    const id = randomUUID();
    for (const [operation, data] of [
      ["list", {}], ["nominate", { username }], ["issue", { username, role: "Chef" }],
      ["issue", { username, role: "Admin" }], ["approval-start", { id, confirmed: true }], ["revoke", { id }],
    ] as const) {
      const denied = await page.request.post(api + operation, { headers: bound, data });
      expect(denied.status()).toBe(403);
      expect(await denied.json()).toEqual({ code: "forbidden" });
    }
  });
}

test("switching accounts between session check and invitation list clears the workspace", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/staff-auth/session", async route => {
    const result = await route.fetch();
    await switchSession(page, "admin");
    await route.fulfill({ response: result });
  }, { times: 1 });
  const rejected = response(page, "list");
  await page.goto("/staff/invitations");
  expect((await rejected).status()).toBe(409);
  await expect(page.locator("main [role=alert]")).toContainText("บัญชีหรือรายการเปลี่ยนไป");
  await expect(page.locator("main form, article, canvas")).toHaveCount(0);
});

test("a second Owner session cannot issue from the old invitation form", async ({ page }) => {
  await openWorkspace(page);
  await page.locator('input[name="username"]').fill(username);
  await switchSession(page, "repeat-owner");
  const rejected = response(page, "issue");
  await action(page, "issue").click();
  expect((await rejected).status()).toBe(409);
  await expect(page.locator("main [role=alert]")).toContainText("บัญชีหรือรายการเปลี่ยนไป");
  await expect(page.locator("main form, article, canvas")).toHaveCount(0);
});

test("manual entry works when the camera is unavailable, and expired enrollment cannot be retried", async ({ page, context, request, browser }) => {
  await signIn(page);
  const issued = await context.request.post(api + "issue", { headers: await staffHeaders(page), data: { username, role: "Chef" } });
  const { token } = await issued.json();
  const claim = (name: string) => request.post(api + "exchange", { headers, data: { username: name, token } });
  expect((await claim("other-user")).status()).toBe(409);
  const guest = await browser.newPage({ baseURL: origin });
  try {
    await guest.goto("/staff/join");
    await guest.evaluate(() => void Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => { throw new DOMException("private", "NotAllowedError"); },
    }));
    await action(guest, "scan").click();
    await expect(guest.getByRole("main").getByRole("alert")).toContainText("เปิดกล้องไม่ได้");
    await guest.locator('input[name="username"]').fill(username);
    await guest.locator('input[name="token"]').fill(token);
    await action(guest, "exchange").click();
    await expect(action(guest, "register")).toBeVisible();
    expect((await claim(username)).status()).toBe(409);
    await request.post(mode + "invite-expired");
    const expired = response(guest, "status");
    await guest.reload();
    expect((await expired).status()).toBe(410);
    await expect(guest.getByRole("heading", { name: "คำเชิญหมดอายุแล้ว" })).toBeVisible();
    expect((await guest.context().cookies()).some(c => c.name === enrollment)).toBe(false);
    await checkPrivacy(guest, token);
  } finally {
    await guest.close();
  }
});

test("BFF blocks injected fields and forged identity and rejects a malformed list without returning secrets", async ({ page, context, request }) => {
  const id = randomUUID();
  const issue = { username, role: "Chef" };
  const list = api + "list";
  expect((await request.post(list, { data: {} })).status()).toBe(403);
  expect((await request.post(list, { data: {}, headers: { origin: "https://other.example" } })).status()).toBe(403);
  const forged = { origin, authorization: "Bearer fake", "x-login-client": "fake" };
  for (const key of ["list", "status", "start"]) {
    expect((await request.post(api + key, { headers: forged, data: {} })).status()).toBe(401);
  }
  for (const [key, data] of [
    ["issue", { ...issue, role: "Owner" }], ["nominate", issue], ["list", { actorId: id }],
    ["exchange", { ...issue, token: randomBytes(32).toString("hex") }], ["approval-start", { id, confirmed: false }],
    ["approval-finish", { id, confirmed: true }], ["revoke", { id, username }], ["list?role=Owner", {}],
  ] as const) expect((await request.post(api + key, { headers, data })).status()).toBe(400);
  await signIn(page);
  const unbound = await context.request.post(list, { headers: forged, data: {} });
  expect(unbound.status()).toBe(409);
  expect(await unbound.json()).toEqual({ code: "session_changed" });
  const bound = await staffHeaders(page);
  const fetchList = () => context.request.post(list, { headers: { ...forged, ...bound }, data: {} });
  expect((await fetchList()).status()).toBe(200);
  expect((await context.request.post(api + "start", { headers, data: {} })).status()).toBe(401);
  await request.post(mode + "invite-malformed");
  const malformed = await fetchList();
  expect(malformed.status()).toBe(502);
  expect(await malformed.json()).toEqual({ code: "unavailable" });
  await request.post(mode + "revoked");
  expect((await fetchList()).status()).toBe(401);
});
