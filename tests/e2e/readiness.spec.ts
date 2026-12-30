import { expect, type Page } from "@playwright/test";
import { click, guestTest as test, mode, origin } from "./guest-visit";
import { signIn } from "./staff-login";
import { checkPrivacy } from "./pairing";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });

const phone = { width: 320, height: 680 };
const tablet = { width: 768, height: 1024 };
const desktop = { width: 1366, height: 900 };

async function fits(page: Page) {
  const widths = await page.evaluate(async () => {
    await document.fonts.ready;
    const elements = [document.documentElement, ...document.querySelectorAll("dialog[open]")];
    return elements.map(element => {
      const limit = element.getBoundingClientRect().right;
      const sources = [...element.querySelectorAll("*")].filter(node =>
        node.getBoundingClientRect().right > limit + 1).slice(0, 8)
        .map(node => [node.tagName, node.getAttribute("class"), Math.ceil(node.getBoundingClientRect().right)]);
      return { excess: element.scrollWidth - element.clientWidth, sources };
    });
  });
  // A dialog can scroll horizontally even if the underlying document fits.
  for (const { excess, sources } of widths) expect(excess, JSON.stringify(sources)).toBeLessThanOrEqual(1);
}

async function enter(page: Page, action: string) {
  const button = page.locator('[data-action="' + action + '"]');
  await expect(button).toBeEnabled();
  await button.press("Enter");
}

test("a phone order and keyboard checkout agree with the recorded cash sale", async ({ guest, page }) => {
  await guest.setViewportSize(phone);
  await page.setViewportSize(desktop);
  await guest.getByRole("button", { name: "เปลี่ยนเป็นภาษาอังกฤษ" }).click();
  const dish = guest.getByRole("button", { name: /Shrimp Pad Thai/ }).first();
  await expect(dish).toBeVisible();
  await fits(guest);
  await dish.press("Enter");
  await guest.fill("dialog [name=quantity]", "2");
  const note = "fixture-" + crypto.randomUUID();
  await guest.fill("dialog [name=note]", note);
  await fits(guest);
  for (const action of ["add-line", "cart", "review", "place"]) await enter(guest, action);
  await expect(guest.locator("[data-placed-id]")).toBeVisible();
  const total = await guest.locator("[data-order-total]").innerText();
  expect(total).toContain("240.00");
  await fits(guest);

  await click(page, "refresh");
  await expect(page.locator("[data-action=billing]")).toBeEnabled();
  await fits(page);
  await enter(page, "billing");
  await expect(page.locator("[data-billing-total]")).toHaveText(total);
  const methods = page.getByRole("group", { name: "วิธีจ่ายของลูกค้า" });
  const cash = methods.getByRole("radio", { name: "เงินสด" });
  await expect(cash).toBeEnabled();
  await fits(page);
  await page.setViewportSize(phone);
  await fits(page);
  await cash.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(methods.getByRole("radio", { name: "สแกนจ่าย" })).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(cash).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-action=settle]")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-billing-result=paid]")).toContainText(total);
  await fits(page);
  await enter(page, "back-to-floor");
  await page.goto("/staff/sales");
  await expect(page.locator("[data-sales-count]")).toHaveText("1");
  await expect(page.locator("[data-method=cash]")).toContainText(total);
  await expect(page.locator("[data-sales-total]")).toHaveText(total);
  await fits(page);
  await enter(page, "receipt");
  await expect(page.locator("[data-copy=customer]")).toContainText(total);
  await fits(page);
  await checkPrivacy(page, note);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-action=receipt]")).toBeFocused();
  await expect(guest.locator("[data-stage=expired]")).toBeVisible({ timeout: 12000 });
  await checkPrivacy(guest, note);
});

test("a mismatched receipt on recheck prevents print and clears the previous preview", async ({ request, page }) => {
  await request.post(mode + "staff");
  await signIn(page);
  await page.goto("/staff/sales");
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = "yes"; }; });
  await enter(page, "receipt");
  await expect(page.locator("[data-copy=customer]")).toBeVisible();
  await request.post(mode + "other-bill");
  const verification = page.waitForResponse("**/api/sales/receipt");
  await enter(page, "print-two");
  expect((await verification).status()).toBe(502);
  await expect(page.locator("dialog [role=alert]")).toBeVisible();
  await expect(page.locator("[data-copy], [data-print-copy], [data-printed]")).toHaveCount(0);
  await checkPrivacy(page, "Test cashier");
});

test("kitchen actions stay usable on the tablet and offline cancellation stays local", async ({ request, page }) => {
  await request.post(mode + "staff");
  await request.post(mode + "chef");
  await signIn(page);
  await page.setViewportSize(tablet);
  await page.goto("/staff/kitchen");
  await expect(page.locator("[data-queue-line]")).toHaveCount(2);
  await fits(page);
  const cancel = page.locator("[data-queue-line='11'] [data-action=cancel]");
  await expect(cancel).toBeEnabled();
  await cancel.press("Enter");
  const field = page.locator("dialog [name=reason]");
  await field.fill("หมดชั่วคราว");
  const confirm = page.locator("[data-action=confirm-cancel]");
  await expect(confirm).toBeEnabled();
  await fits(page);
  await page.context().setOffline(true);
  await expect(confirm).toBeDisabled();
  await expect(field).toBeFocused();
  await page.context().setOffline(false);
  await expect(confirm).toBeEnabled({ timeout: 12000 });
  await expect(field).toHaveValue("หมดชั่วคราว");
  await page.keyboard.press("Escape");
  await expect(cancel).toBeFocused();
  await expect(page.locator("[data-queue-line]")).toHaveCount(2);
});
