import { createHash } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { click, guestTest as test, issue, join, mode, origin, stage } from "./guest-visit";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });

const action = (p: Page, name: string) => p.locator('[data-action="' + name + '"]');
const tickets = (p: Page) => p.locator("dialog[data-orders] [data-order-id]");
const total = (p: Page) => p.locator("[data-order-total]");
const sent = (p: Page, id: number) => expect(p.locator('[data-placed-id="' + id + '"]')).toBeVisible();

async function review(p: Page, quantity = 1) {
  await p.locator("button.dish").first().click();
  await p.fill("[name=quantity]", String(quantity));
  await p.fill("[name=note]", "  ไม่ใส่ถั่ว 🥜  ");
  await click(p, "add-line");
  await click(p, "cart");
  await click(p, "review");
  await expect(action(p, "place")).toBeEnabled();
}

test("one accepted ticket survives a lost reply and a manual retry after repricing", async ({ guest, request }) => {
  await review(guest);
  const attempts: string[] = [];
  let accepted = false;
  await guest.route("**/api/orders/place", async route => {
    // Compare the full command, including the idempotency key, without logging its contents.
    attempts.push(createHash("sha256").update(route.request().postData() ?? "").digest("hex"));
    if (attempts.length === 1) {
      const receipt = await route.fetch();
      accepted = receipt.status() === 200;
      return route.abort("connectionreset");
    }
    await route.continue();
  });
  await click(guest, "place");
  await expect(action(guest, "retry-order")).toBeVisible();
  expect(accepted).toBe(true);
  await expect(action(guest, "remove-line")).toHaveCount(0);
  await expect(action(guest, "edit-line")).toHaveCount(0);
  await request.post(mode + "cart-price");
  await click(guest, "retry-order");
  await sent(guest, 1);
  expect(attempts.length).toBe(2);
  expect(attempts[0] === attempts[1]).toBe(true);
  await expect(tickets(guest)).toHaveCount(1);
  await expect(total(guest)).toHaveText("฿120.00");
  await expect(action(guest, "cart")).toHaveCount(0);
});

test("two devices order separately while a double click only sends one command", async ({ guest, page, browser }) => {
  const second = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 700 } });
  try {
    await join(second, new URL(guest.url()).pathname.split("/v/")[0], await issue(page));
    await Promise.all([review(guest, 2), review(second)]);
    let attempts = 0;
    guest.on("request", req => { if (req.url().endsWith("/api/orders/place")) attempts++; });
    await action(guest, "place").evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await sent(guest, 1);
    expect(attempts).toBe(1);
    await click(second, "place");
    await sent(second, 2);
    await click(guest, "refresh-orders");
    for (const screen of [guest, second]) {
      await expect(tickets(screen)).toHaveCount(2);
      await expect(screen.locator("[data-order-line-id] [data-status=pending]")).toHaveCount(2);
      await expect(total(screen)).toHaveText("฿360.00");
      expect(await screen.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    }
    await guest.keyboard.press("Escape");
    await click(guest, "orders");
    await expect(tickets(guest)).toHaveCount(2);
  } finally { await second.close(); }
});

test("a price change after review preserves the cart and requires a fresh confirmation", async ({ guest, request }) => {
  await review(guest);
  await request.post(mode + "cart-price");
  await click(guest, "place");
  await expect(action(guest, "review")).toBeEnabled();
  await expect(action(guest, "place")).toHaveCount(0);
  await expect(guest.locator("dialog [data-line]")).toHaveCount(1);
  await click(guest, "review");
  await click(guest, "accept-changes");
  await click(guest, "place");
  await sent(guest, 1);
  await expect(total(guest)).toHaveText("฿130.09");
});

test("replacing the guest cookie after review blocks submission even at the same table", async ({ guest, page }) => {
  const tableId = new URL(guest.url()).pathname.split("/")[2];
  const token = await issue(page);
  await review(guest);
  const replacement = await guest.request.post("/api/visits/join", {
    headers: { origin }, data: { tableId, token },
  });
  expect(replacement.status()).toBe(200);
  const response = guest.waitForResponse(r => r.url().endsWith("/api/orders/place"));
  await click(guest, "place");
  expect((await response).status()).toBe(409);
  await stage(guest, "expired");
  await expect(guest.locator("dialog")).toHaveCount(0);
});
