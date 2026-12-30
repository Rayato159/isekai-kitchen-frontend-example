import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./staff-login";
import { checkPrivacy } from "./pairing";

export const mode = "http://127.0.0.1:18432/mode/";
export const origin = "http://localhost:13130";

export const click = (p: Page, name: string) => p.locator('[data-action="' + name + '"]').click();
export const stage = (p: Page, name: string) => expect(p.locator('[data-stage="' + name + '"]').first()).toBeVisible();
export const next = (p: Page, op: string) => p.waitForResponse(r => r.url().endsWith("/api/visits/" + op));
export const approve = async (p: Page, name: string) => {
  await click(p, name);
  await click(p, "confirm");
};

export async function prepare(page: Page) {
  await signIn(page);
  await page.goto("/staff/tables");
  await click(page, "addTable");
  await page.fill("input[name=number]", "7");
  const saved = page.waitForResponse(r => r.url().endsWith("/api/floor/command"));
  await click(page, "confirm");
  const id: string = (await (await saved).json()).tables[0].id;
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator("[data-action=qr]")).toHaveCount(0);
  return "/t/" + id;
}

export async function issue(p: Page) {
  await click(p, "qr");
  await expect(p.locator("dialog canvas")).toBeVisible();
  const href = await p.locator("dialog a[data-action=open-visit]").getAttribute("href");
  const token = href?.split("#join=")[1] ?? "";
  expect(/^[0-9a-f]{64}$/.test(token)).toBe(true);
  await p.keyboard.press("Escape");
  await expect(p.locator("dialog")).toHaveCount(0);
  await checkPrivacy(p, token);
  return token;
}

// Navigate inside the browser so a failed navigation cannot print a QR in a goto error.
export async function scan(p: Page, path: string, token: string) {
  await p.evaluate(url => { window.location.assign(url); }, origin + path + "#join=" + token);
}

export async function join(p: Page, path: string, token: string) {
  // Capture the response before the successful join replaces the document.
  // After navigation Chrome may already have discarded its body.
  let sessionId: string | undefined;
  let safe = false;
  await p.route("**/api/visits/join", async route => {
    const response = await route.fetch();
    const data = await response.json();
    safe = Object.keys(data).length === 1 && !!data.visit;
    sessionId = data.visit?.sessionId;
    await route.fulfill({ response });
  }, { times: 1 });
  const joined = next(p, "join");
  await scan(p, path, token);
  const response = await joined;
  expect(response.status()).toBe(200);
  expect(safe && !!sessionId).toBe(true);
  await stage(p, "active");
  expect(p.url() === origin + path + "/v/" + sessionId).toBe(true);
  const guest = (await p.context().cookies()).find(c => c.name === "__Host-guest-session");
  expect(guest?.secure && guest.httpOnly && guest.sameSite === "Strict").toBe(true);
  await checkPrivacy(p, token);
  return sessionId;
}

export async function seat(staff: Page) {
  const path = await prepare(staff);
  await approve(staff, "openShift");
  await approve(staff, "openTable");
  return { path, token: await issue(staff) };
}

export const guestTest = test.extend<{ guest: Page }>({
  guest: async ({ page, browser, request }, runWithGuest) => {
    await request.post(mode + "staff");
    const { path, token } = await seat(page);
    const guest = await browser.newPage({ baseURL: origin, viewport: { width: 390, height: 844 } });
    try {
      await join(guest, path, token);
      await runWithGuest(guest);
    } finally { await guest.close(); }
  },
});
