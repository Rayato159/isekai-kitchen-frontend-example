import { expect, type Page } from "@playwright/test";
import { click, guestTest as test, mode, origin } from "./guest-visit";
import { signIn } from "./staff-login";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });

const fieldState = (p: Page, selector: string) => p.locator(selector).evaluate((element: HTMLTextAreaElement) => ({
  focused: document.activeElement === element,
  start: element.selectionStart, end: element.selectionEnd, text: element.value,
}));

async function draft(page: Page, selector: string) {
  await page.fill(selector, "ไม่ใส่ถั่วทั้งสองจาน");
  await page.locator(selector).evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(3, 6));
  return fieldState(page, selector);
}

test("a guest call reaches the floor and the acknowledgment returns while the guest is typing", async ({ page, guest }) => {
  await click(guest, "staff");
  await guest.locator(".dish").first().click();
  const before = await draft(guest, "[name=note]");
  expect(before.focused).toBe(true);
  const call = page.locator('[data-kind=staff] [data-action=ack]');
  await expect(call).toBeVisible({ timeout: 12000 });
  await call.click();
  await expect(guest.locator('[data-action=staff]')).toHaveAttribute("data-pending", "false", { timeout: 15000 });
  expect(await fieldState(guest, "[name=note]")).toEqual(before);
});

test("two cooks see a new status without losing the selection in a different cancellation", async ({ request, page, context }) => {
  await request.post(mode + "staff");
  await request.post(mode + "chef");
  await signIn(page);
  await request.post(mode + "stream-on");
  const second = await context.newPage();
  const opened = page.waitForResponse("**/api/queue/events");
  await Promise.all([page.goto("/staff/kitchen"), second.goto("/staff/kitchen")]);
  expect((await opened).headers()["content-type"]).toContain("text/event-stream");
  const target = "[data-queue-line='11']";
  await expect(page.locator(target)).toHaveAttribute("data-status", "pending");
  await page.click("[data-queue-line='12'] [data-action=cancel]");
  const before = await draft(page, "textarea[name=reason]");
  expect(before.focused).toBe(true);
  await second.click(target + " [data-action=accept]");
  await expect(second.locator(target)).toHaveAttribute("data-status", "cooking");
  await request.post(mode + "stream-refresh");
  await expect(page.locator(target)).toHaveAttribute("data-status", "cooking", { timeout: 2400 });
  expect(await fieldState(page, "textarea[name=reason]")).toEqual(before);
});

test("a guest rereads their ticket on an SSE hint before the five second poll", async ({ guest, request }) => {
  await request.post(mode + "stream-on");
  // The visit fixture may still have its first (offline-stream) request in flight.
  const opened = guest.waitForResponse(r => r.url().endsWith("/api/orders/events") && r.status() === 200);
  await guest.reload();
  const response = await opened;
  expect(response.headers()["content-type"]).toContain("text/event-stream");
  expect(response.headers()["cache-control"]).toContain("no-store");
  await guest.locator("button.dish:enabled").first().click();
  await click(guest, "add-line");
  await click(guest, "cart");
  await click(guest, "review");
  await click(guest, "place");
  await expect(guest.locator("dialog[data-orders] [data-status=pending]")).toBeVisible();
  await request.post(mode + "stream-cook");
  await expect(guest.locator("dialog[data-orders] [data-status=cooking]")).toBeVisible({ timeout: 3000 });
});

test("the admin keeps a draft but cannot overwrite a newer revision", async ({ page, request, context }) => {
  await request.post(mode + "staff");
  await signIn(page);
  const second = await context.newPage();
  await Promise.all([page.goto("/staff/menu"), second.goto("/staff/menu")]);
  await page.click("[data-item-id='1'] [data-action=edit]");
  const selector = "dialog [name=descriptionEn]";
  const before = await draft(page, selector);
  await second.click("[data-item-id='1'] [data-action=toggle]");
  await expect(page.locator("dialog [data-conflict]")).toBeVisible({ timeout: 12000 });
  await expect(page.locator("dialog [data-action=save]")).toBeDisabled();
  expect(await fieldState(page, selector)).toEqual(before);
});

test("a reconnect stays stale until the queue actually loads and never repeats a command", async ({ request, page }) => {
  await request.post(mode + "staff");
  await request.post(mode + "chef");
  await signIn(page);
  await page.goto("/staff/kitchen");
  const indicator = page.locator("[data-live-stage]").first();
  await expect(indicator).toHaveAttribute("data-live-stage", "online", { timeout: 10000 });
  await expect(indicator.locator("time")).toHaveCount(1);
  let writes = 0;
  page.on("request", req => { if (req.url().endsWith("/queue/command")) writes++; });
  await page.context().setOffline(true);
  await expect(indicator).toHaveAttribute("data-live-stage", "offline");
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/queue/state", async route => { await gate; await route.continue(); });
  const refresh = page.waitForRequest("**/api/queue/state");
  await page.context().setOffline(false);
  await refresh;
  try {
    await expect(indicator).not.toHaveAttribute("data-live-stage", "online");
  } finally { release(); }
  await expect(indicator).toHaveAttribute("data-live-stage", "online", { timeout: 12000 });
  expect(writes).toBe(0);
});
