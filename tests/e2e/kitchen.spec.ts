import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { checkPrivacy, scanFixture } from "./pairing";
import { prepareKey, signIn, switchSession } from "./staff-login";

const mode = "http://127.0.0.1:18432/mode/";
const origin = "http://localhost:13130";
const api = "/api/kitchen-devices/";
const headers = { origin };
const cookieName = "__Host-kitchen-device";
const marker = "x-kitchen-context";
const label = "Fixture kitchen";
const action = (page: Page, key: string) => page.locator('[data-action="' + key + '"]');
const waitFor = (page: Page, op: string) => page.waitForResponse(res => res.url().endsWith(api + op));
const stage = (page: Page, key: string) => page.locator('main[data-stage="' + key + '"]');
const post = (page: Page, op: string, data = {}, binding?: string) =>
  page.request.post(api + op, { headers: binding ? { origin, [marker]: binding } : headers, data });

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => {
  await request.post(mode + "staff");
});

async function issue(page: Page) {
  await signIn(page, "internal");
  await page.locator('a[href="/staff/devices"]').press("Enter");
  await expect(stage(page, "devices")).toBeVisible();
  return issueCode(page, label);
}

async function issueCode(page: Page, label: string) {
  await page.locator('input[name="label"]').fill(label);
  const started = waitFor(page, "manage-start");
  const finished = waitFor(page, "manage-finish");
  await action(page, "issue").click();
  const options = await started;
  expect(options.request().postDataJSON()).toEqual({ action: "issue", label });
  expect((await options.json()).publicKey.userVerification).toBe("required");
  const receipt = await finished;
  expect(receipt.status()).toBe(200);
  expect(receipt.headers()["cache-control"]).toContain("no-store");
  expect(Object.keys(receipt.request().postDataJSON()).sort()).toEqual(["attemptId", "credential"]);
  const { device } = await receipt.json();
  expect(Date.parse(device.expiresAt) - Date.parse(device.pairBy)).toBe((43_200 - 600) * 1000);
  const dialog = page.getByRole("dialog");
  const qr = dialog.locator("canvas");
  await expect(qr).toBeVisible();
  const frame = await qr.evaluate(node => (node as HTMLCanvasElement).toDataURL());
  const field = dialog.locator('input[name="pairingCode"]');
  await expect(field).toHaveAttribute("type", "password");
  const code = await field.inputValue();
  expect(/^[a-f0-9]{64}$/.test(code)).toBe(true);
  await action(page, "hide").click();
  await expect(dialog).toHaveCount(0);
  await checkPrivacy(page, code);
  return { code, frame };
}

async function pair(tablet: Page, code: string, frame?: string) {
  await tablet.goto("/kitchen");
  await expect(stage(tablet, "pair")).toBeVisible();
  const field = tablet.locator('input[name="code"]');
  if (frame) {
    await scanFixture(tablet, frame);
    await expect.poll(async () => (await field.inputValue()) === code).toBe(true);
  } else await field.fill(code);
  const pairing = waitFor(tablet, "pair");
  await action(tablet, "pair").click();
  const result = await pairing;
  expect(result.status()).toBe(200);
  expect(Object.keys(await result.json())).toEqual(["device"]);
  await expect(stage(tablet, "locked")).toBeVisible();
  const cookies = await tablet.context().cookies();
  const cookie = cookies.find(c => c.name === cookieName);
  if (!cookie) throw new Error("Missing kitchen device cookie");
  expect(cookie.httpOnly && cookie.secure && cookie.sameSite === "Strict" && cookie.path === "/").toBe(true);
  const lifetime = cookie.expires - Date.now() / 1000;
  expect(lifetime).toBeGreaterThan(0);
  expect(lifetime).toBeLessThanOrEqual(43_201);
  expect(cookies.some(c => c.name.startsWith("__Host-staff-"))).toBe(false);
  await checkPrivacy(tablet, code);
  await checkPrivacy(tablet, cookie.value);
  const binding = result.headers()[marker];
  expect(/^[A-Za-z0-9_-]{43}$/.test(binding)).toBe(true);
  expect(binding !== cookie.value && binding !== code).toBe(true);
  await checkPrivacy(tablet, binding);
  return binding;
}

async function unlock(tablet: Page, key = "unlock") {
  const started = waitFor(tablet, "start");
  const finished = waitFor(tablet, "finish");
  await action(tablet, key).click();
  const options = await (await started).json();
  expect(options.publicKey.userVerification).toBe("required");
  const result = await finished;
  expect(result.status()).toBe(200);
  const input = result.request().postDataJSON();
  expect(input.credential.authenticatorAttachment).toBe("cross-platform");
  expect(input.attemptId === options.attemptId).toBe(true);
  const { station, operatorId } = await result.json();
  await expect(stage(tablet, "active")).toContainText(station.operator.name);
  await checkPrivacy(tablet, operatorId);
  return { operatorId, idleUntil: station.operator.idleUntil };
}

test("pairing cannot accept a code or submit it in a URL before hydration", async ({ browser }) => {
  const tablet = await browser.newPage({ baseURL: origin, javaScriptEnabled: false });
  try {
    await tablet.goto("/kitchen");
    const form = stage(tablet, "pair").locator("form");
    await expect(form).toHaveAttribute("method", "post");
    await expect(form.locator('input[name="code"]')).toBeDisabled();
    await expect(action(tablet, "scan")).toBeDisabled();
    await expect(action(tablet, "pair")).toBeDisabled();
  } finally { await tablet.close(); }
});

test("the tablet queue stays visible after lock while history and commands require a current operator", async ({ page, browser }) => {
  const { code } = await issue(page);
  const tablet = await browser.newPage({ baseURL: origin, viewport: { width: 390, height: 844 } });
  try {
    await prepareKey(tablet);
    await pair(tablet, code);
    const line = tablet.locator('[data-queue-line="11"]');
    await expect(line).toBeVisible();
    await expect(action(tablet, "accept")).toHaveCount(0);
    await expect(action(tablet, "history")).toHaveCount(0);
    await test.step("unlock and accept the ticket", async () => {
      await unlock(tablet);
      const accept = line.locator('[data-action="accept"]');
      await expect(accept).toBeEnabled();
      await accept.click();
      await expect(line).toHaveAttribute("data-status", "cooking");
    });
    await test.step("dismiss the open history and return focus to its trigger", async () => {
      const trigger = action(tablet, "history");
      await expect(trigger).toBeEnabled();
      await trigger.click();
      // React mounts the text before the effect calls showModal().
      const history = tablet.locator("dialog[data-history]");
      await expect(history).toBeVisible();
      await expect(history).toContainText("Fixture cook 1");
      await tablet.keyboard.press("Escape");
      await expect(history).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
    const lock = action(tablet, "lock");
    await expect(lock).toBeEnabled();
    await lock.click();
    await expect(stage(tablet, "locked")).toBeVisible();
    await expect(line).toHaveAttribute("data-status", "cooking");
    await expect(action(tablet, "complete")).toHaveCount(0);
    await expect(action(tablet, "history")).toHaveCount(0);
  } finally { await tablet.close(); }
});

// F08 owns real tickets. The fixture consults the operator-scoped activity endpoint
// for each deliberate action instead of treating a device or a displayed name as authority.
function queueFixture(tablet: Page, binding: string) {
  const acceptedBy: string[] = [];
  return {
    acceptedBy,
    async accept(operatorId?: string) {
      const response = await post(tablet, "activity", operatorId ? { operatorId } : {}, binding);
      if (response.ok()) {
        const { operator } = await response.json();
        if (operator) acceptedBy.push(operator.name);
      }
    },
  };
}

test("Owner pairs a dedicated tablet; switching and locking retire the previous ticket operator", async ({ page, browser, request }) => {
  const { code, frame } = await issue(page);
  const tablet = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 700 } });
  try {
    await prepareKey(tablet);
    const binding = await pair(tablet, code, frame);
    const replay = await request.post(api + "pair", { headers, data: { code } });
    expect(replay.status()).toBe(409);
    expect(await tablet.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(stage(tablet, "locked")).toContainText("ดูคิวเท่านั้น");
    await expect(action(tablet, "activity")).toHaveCount(0);
    const queue = queueFixture(tablet, binding);
    await queue.accept();
    expect(queue.acceptedBy).toHaveLength(0);
    const first = await unlock(tablet);
    await queue.accept(first.operatorId);
    expect(queue.acceptedBy).toEqual(["Fixture cook 1"]);
    const anonymous = await post(tablet, "status");
    expect(anonymous.headers()[marker] === binding).toBe(true);
    expect((await anonymous.json()).operator).toBeNull();
    const second = await unlock(tablet, "switch");
    expect(second.operatorId !== first.operatorId).toBe(true);
    await queue.accept(first.operatorId);
    expect(queue.acceptedBy).toHaveLength(1);
    await action(tablet, "lock").press("Enter");
    await expect(stage(tablet, "locked")).toBeVisible();
    await queue.accept(second.operatorId);
    expect(queue.acceptedBy).toHaveLength(1);
    expect((await post(tablet, "status")).status()).toBe(200);
    await tablet.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
    await expect(tablet.locator("html")).toHaveAttribute("lang", "en");
    expect(await tablet.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await action(tablet, "leave").click();
    await tablet.getByRole("dialog").locator('[data-action="confirm"]').click();
    await expect(stage(tablet, "pair")).toBeVisible();
    expect((await tablet.context().cookies()).some(c => c.name === cookieName)).toBe(false);
  } finally {
    await tablet.close();
  }
});

test("polling never extends the operator deadline; manual activity, idle lock and device expiry are distinct", async ({ page, browser, request }) => {
  const { code } = await issue(page);
  const tablet = await browser.newPage({ baseURL: origin, timezoneId: "Asia/Bangkok" });
  try {
    await tablet.clock.install();
    await prepareKey(tablet);
    const binding = await pair(tablet, code);
    const first = await unlock(tablet);
    let activity = 0;
    tablet.on("request", req => { if (req.url().endsWith(api + "activity")) activity++; });
    await request.post(mode + "kitchen-later");
    const poll = waitFor(tablet, "status");
    await tablet.clock.fastForward(16_000);
    const current = await (await poll).json();
    expect(current.operator.idleUntil).toBe(first.idleUntil);
    expect(activity).toBe(0);
    const renewed = waitFor(tablet, "activity");
    await action(tablet, "activity").click();
    const result = await (await renewed).json();
    expect(Date.parse(result.operator.idleUntil)).toBeGreaterThan(Date.parse(first.idleUntil));
    expect(result.device.expiresAt).toBe(current.device.expiresAt);
    const localTime = new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).format(new Date(result.operator.idleUntil));
    await expect(tablet.locator('time[datetime="' + result.operator.idleUntil + '"]')).toContainText(localTime);
    await request.post(mode + "kitchen-idle");
    await tablet.clock.fastForward(151_000);
    await expect(stage(tablet, "locked")).toBeVisible();
    await expect(tablet.getByRole("main")).not.toContainText("Fixture cook 1");
    expect((await post(tablet, "activity", { operatorId: first.operatorId }, binding)).status()).toBe(409);
    await request.post(mode + "kitchen-expired");
    await action(tablet, "refresh").click();
    await expect(stage(tablet, "pair")).toBeVisible();
    const expired = await post(tablet, "status");
    expect(expired.status()).toBe(410);
    expect(expired.headers()["set-cookie"] === undefined && expired.headers()[marker] === undefined).toBe(true);
  } finally {
    await tablet.close();
  }
});

test("expired pairing never sets a cookie; another Owner session cannot confirm the pending review", async ({ page, request }) => {
  const { code } = await issue(page);
  await request.post(mode + "kitchen-pair-expired");
  const expired = await request.post(api + "pair", { headers, data: { code } });
  expect(expired.status()).toBe(410);
  expect(expired.headers()["set-cookie"] === undefined).toBe(true);
  await page.locator('article[data-status="Pending"] [data-action="revoke"]').click();
  await switchSession(page, "repeat-owner");
  const start = waitFor(page, "manage-start");
  await page.getByRole("dialog").locator('[data-action="confirm"]').click();
  const result = await start;
  expect(result.status()).toBe(409);
  expect(await result.json()).toEqual({ code: "session_changed" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("article")).toHaveCount(0);
});

test("a rejected operator switch locks the old account and preserves display access", async ({ page, browser, request }) => {
  const { code } = await issue(page);
  const tablet = await browser.newPage({ baseURL: origin });
  try {
    await prepareKey(tablet);
    const binding = await pair(tablet, code);
    const { operatorId } = await unlock(tablet);
    await request.post(mode + "kitchen-denied");
    const finished = waitFor(tablet, "finish");
    await action(tablet, "switch").click();
    expect((await finished).status()).toBe(403);
    await expect(stage(tablet, "locked")).toBeVisible();
    await expect(tablet.getByRole("main")).not.toContainText("Fixture cook 1");
    expect((await post(tablet, "activity", { operatorId }, binding)).status()).toBe(409);
    expect((await post(tablet, "status")).status()).toBe(200);
  } finally {
    await tablet.close();
  }
});

test("Owner revokes a paired device using a fresh assertion and the tablet drops the old identity", async ({ page, browser }) => {
  const { code } = await issue(page);
  const tablet = await browser.newPage({ baseURL: origin });
  try {
    await prepareKey(tablet);
    await pair(tablet, code);
    await unlock(tablet);
    await page.bringToFront();
    await action(page, "refresh").click();
    const row = page.locator('article[data-status="Active"]');
    await expect(row).toContainText(label);
    await row.locator('[data-action="revoke"]').click();
    const start = waitFor(page, "manage-start");
    const finish = waitFor(page, "manage-finish");
    await page.getByRole("dialog").locator('[data-action="confirm"]').click();
    expect((await start).request().postDataJSON().action).toBe("revoke");
    const revoked = await finish;
    expect(revoked.status()).toBe(200);
    expect((await revoked.json()).code === null).toBe(true);
    const replacement = await issueCode(page, "Replacement");
    await tablet.bringToFront();
    await tablet.reload();
    await expect(stage(tablet, "pair")).toBeVisible();
    const denied = await post(tablet, "status");
    expect(denied.status()).toBe(401);
    expect(denied.headers()["set-cookie"] === undefined && denied.headers()[marker] === undefined).toBe(true);
    await pair(tablet, replacement.code);
    await expect(stage(tablet, "locked")).toContainText("Replacement");
  } finally {
    await tablet.close();
  }
});

async function replaceDisplay(page: Page, tablet: Page) {
  await page.bringToFront();
  const { code } = await issue(page);
  await tablet.bringToFront();
  const first = await pair(tablet, code);
  await page.bringToFront();
  const replacement = await issueCode(page, "Second display");
  await tablet.bringToFront();
  await action(tablet, "leave").click();
  const review = tablet.getByRole("dialog");
  await expect(review).toContainText(label);
  // Use the same browser cookie jar as a second tab, without notifying the reviewing tab.
  const pairAgain = () => post(tablet, "pair", { code: replacement.code });
  expect((await pairAgain()).status()).toBe(409);
  expect((await post(tablet, "leave", {}, first)).status()).toBe(200);
  const next = await pairAgain();
  expect(next.status()).toBe(200);
  const second = next.headers()[marker];
  expect(Boolean(second && first !== second)).toBe(true);
  return { first, second, review };
}

test("a status poll cannot transfer an unpair confirmation to a new display", async ({ page, browser }) => {
  const tablet = await browser.newPage({ baseURL: origin });
  try {
    const { review, second } = await replaceDisplay(page, tablet);
    const poll = waitFor(tablet, "status");
    await tablet.evaluate(() => window.dispatchEvent(new Event("online")));
    expect((await poll).headers()[marker] === second).toBe(true);
    await expect(review).toHaveCount(0);
    await expect(tablet.getByRole("main")).not.toContainText(label);
    expect((await post(tablet, "status")).status()).toBe(200);
  } finally {
    await tablet.close();
  }
});

test("an old unpair confirmation cannot revoke the replacement display in a shared cookie jar", async ({ page, browser }) => {
  const tablet = await browser.newPage({ baseURL: origin });
  try {
    const { first, second, review } = await replaceDisplay(page, tablet);
    const leave = waitFor(tablet, "leave");
    await review.locator('[data-action="confirm"]').click();
    const denied = await leave;
    expect(denied.status()).toBe(409);
    expect(await denied.json()).toEqual({ code: "session_changed" });
    await expect(review).toHaveCount(0);
    const operatorId = randomUUID();
    const credential = {
      type: "public-key", id: "AQID", rawId: "AQID", authenticatorAttachment: "cross-platform", clientExtensionResults: {},
      response: { signature: "AQID", clientDataJSON: "AQID", authenticatorData: "AQID", userHandle: "AQID" },
    };
    for (const binding of [undefined, first]) {
      for (const [op, body] of [
        ["start", {}], ["finish", { attemptId: randomUUID(), credential }],
        ["lock", { operatorId }], ["activity", { operatorId }], ["leave", {}],
      ] as const) {
        const stale = await post(tablet, op, body, binding);
        expect(stale.status()).toBe(409);
        expect(await stale.json()).toEqual({ code: "session_changed" });
        expect(stale.headers()["set-cookie"] === undefined).toBe(true);
      }
    }
    const current = await post(tablet, "status");
    expect(current.headers()[marker] === second).toBe(true);
    expect((await current.json()).device.label).toBe("Second display");
    await tablet.reload();
    await expect(stage(tablet, "locked")).toContainText("Second display");
  } finally {
    await tablet.close();
  }
});

test("paired browsers block personal enrollment, staff login, platform assertions and staff management", async ({ page, browser }) => {
  const { code } = await issue(page);
  expect((await post(page, "pair", { code })).status()).toBe(409);
  const tablet = await browser.newPage({ baseURL: origin });
  try {
    const binding = await pair(tablet, code);
    for (const service of ["owner-bootstrap", "staff-invitations", "staff-auth"]) {
      const denied = await tablet.request.post("/api/" + service + "/start", { headers, data: {} });
      expect(denied.status()).toBe(403);
    }
    expect((await post(tablet, "list")).status()).toBe(403);
    const { attemptId } = await (await post(tablet, "start", {}, binding)).json();
    const denied = await post(tablet, "finish", { attemptId, credential: {
      type: "public-key", id: "AQID", rawId: "AQID", authenticatorAttachment: "platform", clientExtensionResults: {},
      response: { signature: "AQID", clientDataJSON: "AQID", authenticatorData: "AQID", userHandle: "AQID" },
    } }, binding);
    expect(denied.status()).toBe(422);
    for (const path of ["/staff/login", "/staff/join"]) {
      await tablet.goto(path);
      await expect(tablet).toHaveURL(origin + "/kitchen");
      await expect(stage(tablet, "locked")).toBeVisible();
    }
  } finally {
    await tablet.close();
  }
});

test("device BFF checks Owner, origin, session context and payload before accepting controls", async ({ page, request }) => {
  const command = { action: "issue", label };
  const deviceId = randomUUID();
  const pair = { code: randomBytes(32).toString("hex") };
  const forged = { origin, authorization: "Bearer fake", "x-login-client": "injected" };
  for (const op of ["list", "status", "start", "leave"]) {
    expect((await request.post(api + op, { headers: forged, data: {} })).status()).toBe(401);
  }
  expect((await request.post(api + "pair", { data: pair })).status()).toBe(403);
  expect((await request.post(api + "pair", { headers: { origin: "https://other.example" }, data: pair })).status()).toBe(403);
  for (const [op, data] of [
    ["pair", { ...pair, deviceId }], ["status", { role: "Owner" }], ["activity", {}],
    ["manage-start", { ...command, deviceId }], ["list?role=Owner", {}],
  ] as const) expect((await request.post(api + op, { headers, data })).status()).toBe(400);
  await signIn(page);
  const session = await page.request.post("/api/staff-auth/session", { headers: { origin, "x-staff-context": "read" }, data: {} });
  const bound = { ...forged, "x-staff-context": session.headers()["x-staff-context"] };
  const list = () => page.request.post(api + "list", { headers: bound, data: {} });
  expect((await list()).status()).toBe(200);
  expect((await post(page, "manage-start", command)).status()).toBe(409);
  await request.post(mode + "kitchen-malformed");
  const malformed = await list();
  expect(malformed.status()).toBe(502);
  expect(await malformed.json()).toEqual({ code: "unavailable" });
  for (const role of ["admin", "chef"]) {
    await request.post(mode + role);
    expect((await list()).status()).toBe(403);
    expect((await page.request.post(api + "manage-start", { headers: bound, data: command })).status()).toBe(403);
    await page.reload();
    await expect(page.locator("main[data-stage=signed-in]")).toBeVisible();
    await expect(page.locator('a[href="/staff/devices"]')).toHaveCount(0);
  }
});
