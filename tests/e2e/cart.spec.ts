import { expect, type Page } from "@playwright/test";
import { approve, click, guestTest as test, issue, join, mode, origin, stage } from "./guest-visit";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });

const note = (p: Page) => p.locator("dialog [name=note]");
const cart = (p: Page, step: string) => expect(p.locator('[data-cart-stage="' + step + '"]')).toBeVisible();
const padThai = (p: Page) => p.getByRole("button", { name: /ผัดไทยกุ้งสด|Shrimp Pad Thai/ }).first();

async function add(p: Page, text: string) {
  await padThai(p).click();
  await note(p).fill(text);
  await click(p, "add-line");
  await expect(p.getByRole("dialog")).toHaveCount(0);
}

test("Thai notes survive English, quantity changes, separate lines and removal", async ({ guest }) => {
  await guest.setViewportSize({ width: 320, height: 700 });
  const text = "  ไม่ใส่ถั่ว 🥜  ";
  await add(guest, text);
  await add(guest, "ใส่ถั่ว");
  await guest.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  await click(guest, "cart");
  await cart(guest, "editing");
  const lines = guest.locator("dialog [data-line]");
  await expect(lines).toHaveCount(2);
  const first = lines.filter({ hasText: "ไม่ใส่ถั่ว" });
  await expect(first.locator(".photo")).toHaveText("No photo");
  await expect(first.locator(".photo img")).toHaveCount(0);
  await expect(first).toContainText("Shrimp Pad Thai");
  await first.locator("[data-action=edit-line]").click();
  await expect(note(guest)).toHaveValue(text);
  await click(guest, "increment");
  await expect(guest.locator("dialog [name=quantity]")).toHaveValue("2");
  await note(guest).fill("ไม่ใส่ถั่วทั้งสองจาน");
  await click(guest, "save-line");
  await cart(guest, "editing");
  await expect(first).toContainText("ไม่ใส่ถั่วทั้งสองจาน");
  await expect(guest.getByRole("dialog")).toContainText("360.00");
  expect(await guest.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  await first.locator("[data-action=remove-line]").click();
  await expect(lines).toHaveCount(1);
  await click(guest, "review");
  await cart(guest, "review");
  await expect(guest.getByRole("dialog")).toContainText("120.00");
});

test("note input accepts 200 emoji and checks the byte limit independently", async ({ guest }) => {
  await padThai(guest).click();
  const submit = guest.locator("[data-action=add-line]");
  const input = note(guest);
  const quantity = guest.locator("dialog [name=quantity]");
  for (const invalid of ["0", "-1", "1.5"]) {
    await quantity.fill(invalid);
    await expect(submit).toBeDisabled();
  }
  await quantity.fill("1");
  await input.fill("🙂".repeat(201));
  await expect(input).toHaveValue("🙂".repeat(201));
  await expect(guest.locator("[data-note-length]")).toContainText("201/200");
  await expect(submit).toBeDisabled();
  await input.fill("👨‍👩‍👧‍👦".repeat(65));
  await expect(submit).toBeDisabled();
  await input.fill("🙂".repeat(200));
  await expect(submit).toBeEnabled();
  await submit.click();
  await click(guest, "cart");
  await click(guest, "edit-line");
  await expect(input).toHaveValue("🙂".repeat(200));
});

test("a new price needs explicit review and a sold-out dish blocks the next review", async ({ guest, request }) => {
  await add(guest, "ไม่ใส่ถั่ว");
  await click(guest, "cart");
  await request.post(mode + "cart-price");
  await click(guest, "review");
  await cart(guest, "changed");
  await expect(guest.getByRole("dialog")).toContainText("130.09");
  await click(guest, "accept-changes");
  await cart(guest, "review");
  await expect(guest.getByRole("dialog")).toContainText("130.09");
  await click(guest, "back-cart");
  await request.post(mode + "cart-sold");
  await click(guest, "review");
  await cart(guest, "unavailable");
  await expect(guest.getByRole("dialog")).toContainText("ไม่ใส่ถั่ว");
});

test("a dish rename is disclosed even when the price is unchanged", async ({ guest, request }) => {
  await add(guest, "no nuts");
  await click(guest, "cart");
  await request.post(mode + "cart-renamed");
  await click(guest, "review");
  await cart(guest, "changed");
  await click(guest, "accept-changes");
  await cart(guest, "review");
  await expect(guest.getByRole("dialog")).toContainText("ผัดไทยกุ้งแม่น้ำ");
  await expect(guest.getByRole("dialog")).toContainText("no nuts");
});

test("an outage during review keeps the basket and hides upstream details", async ({ guest, request }) => {
  await add(guest, "no nuts");
  await click(guest, "cart");
  await request.post(mode + "error");
  await click(guest, "review");
  await cart(guest, "error");
  await expect(guest.getByRole("dialog")).toContainText("no nuts");
  await expect(guest.getByRole("dialog")).not.toContainText("upstream error detail");
  await expect(guest.locator("[data-cart-stage=review]")).toHaveCount(0);
});

test("a second device and the next party at the same table start empty", async ({ page, guest, browser }) => {
  const path = new URL(guest.url()).pathname.split("/v/")[0];
  await add(guest, "no nuts");
  const second = await browser.newPage({ baseURL: origin });
  try {
    await join(second, path, await issue(page));
    await expect(second.locator("[data-action=cart]")).toBeHidden();
    await expect(guest.locator("[data-action=cart]")).toBeVisible();
    await approve(page, "closeEmpty");
    await approve(page, "openTable");
    await click(guest, "refreshVisit");
    await stage(guest, "expired");
    await expect(guest.locator("[data-action=cart]")).toBeHidden();
    await join(guest, path, await issue(page));
    await expect(guest.locator("[data-action=cart]")).toBeHidden();
  } finally { await second.close(); }
});
