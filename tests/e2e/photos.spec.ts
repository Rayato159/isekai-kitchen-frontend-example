import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { click, mode, origin } from "./guest-visit";
import { signIn, switchSession } from "./staff-login";

// The in-memory object service lives outside the API origin and sees only binary transfers.
class Objects {
  readonly files = new Map<string, Buffer>();
  readonly operations: string[] = [];
  illustrationRequests = 0;
  expire = 0;
  rejectUpload = false;
  beforePutResponse?: () => Promise<void>;

  async install(context: BrowserContext) {
    context.on("request", req => {
      if (/\/menu\/plates|%2Fmenu%2Fplates/i.test(req.url())) this.illustrationRequests++;
    });
    await context.route("http://127.0.0.1:9081/**", async route => {
      const request = route.request();
      const headers = await request.allHeaders();
      const cors = {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "PUT, GET",
        "access-control-allow-headers": "content-type, x-goog-if-generation-match",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const match = new URL(request.url()).pathname.match(/^\/([a-f0-9-]+)\.(pending|thumb\.jpg|full\.jpg)$/);
      if (!match || headers.authorization || headers.cookie || headers.referer || headers["x-staff-context"] ||
          headers["x-request-id"] || headers.origin !== origin) {
        return route.fulfill({ status: 403, headers: cors });
      }
      const [, key, resource] = match;
      this.operations.push(request.method() + " " + resource);
      if (request.method() === "PUT") {
        const body = request.postDataBuffer();
        if (this.rejectUpload || !body || body[0] !== 255 || body[1] !== 216 || resource !== "pending" ||
          this.files.has(key) || headers["x-goog-if-generation-match"] !== "0" || headers["content-type"] !== "image/jpeg") {
          return route.fulfill({ status: 412, headers: cors });
        }
        this.files.set(key, body);
        await this.beforePutResponse?.();
        return route.fulfill({ status: 200, headers: cors });
      }
      if (this.expire > 0) {
        this.expire--;
        return route.fulfill({ status: 403, headers: cors });
      }
      const body = this.files.get(key);
      if (!body || resource === "pending") return route.fulfill({ status: 404, headers: cors });
      return route.fulfill({ status: 200, headers: cors, contentType: "image/jpeg", body });
    });
  }
}

const test = base.extend<{ objects: Objects }>({
  objects: [async ({ context }, use) => {
    const objects = new Objects();
    await objects.install(context);
    await use(objects);
  }, { auto: true }],
});

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
const dish = "[data-item-id='1'] ";
const picker = "dialog input[name=photo]";
const thumb = "img[data-photo=thumb]";

async function expectTextOnly(frame: Locator) {
  await expect(frame).toBeVisible();
  await expect(frame).toHaveText(/\S/);
  await expect(frame.locator("img, svg, picture")).toHaveCount(0);
  await expect(frame).not.toHaveCSS("background-image", /url\(/);
}

test.beforeEach(async ({ request, page }) => {
  await request.post(mode + "staff");
  await signIn(page);
  await page.goto("/staff/menu");
  await page.click(dish + "[data-action=edit]");
});

async function selectPhoto(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 20;
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const buffer = Buffer.from(data, "base64");
  await page.setInputFiles(picker, { name: "fixture.jpg", mimeType: "image/jpeg", buffer });
  await expect(page.locator("[data-photo-preview]")).toBeVisible();
  return buffer.byteLength;
}

async function newDish(page: Page) {
  await click(page, "cancel");
  await click(page, "add");
  for (const [key, value] of Object.entries({
    nameTh: "ชามะลิ", nameEn: "Jasmine tea", descriptionTh: "ชาหอม", descriptionEn: "Fragrant tea", price: "28.09",
  })) await page.fill('dialog [name="' + key + '"]', value);
  await page.selectOption("dialog [name=category]", "drinks");
  return selectPhoto(page);
}

async function upload(page: Page, revision: number, status = 200) {
  const size = await selectPhoto(page);
  const signed = page.waitForResponse("**/api/photos/prepare");
  const completed = status === 409 || status === 502 ? null : page.waitForResponse("**/api/photos/complete");
  await click(page, "save");
  const first = await signed;
  expect(first.headers()["cache-control"]).toContain("no-store");
  expect(first.request().headers()["content-type"]).toBe("application/json");
  expect(first.request().postDataJSON()).toEqual({ id: 1, revision, contentType: "image/jpeg", size });
  if (!completed) {
    expect(first.status()).toBe(status);
    return;
  }
  expect(first.status()).toBe(200);
  expect(first.headers()["server-timing"]).toContain("api;dur=");
  const last = await completed;
  expect(last.status()).toBe(status);
  expect(last.headers()["cache-control"]).toContain("no-store");
  expect(Object.keys(last.request().postDataJSON())).toEqual(["uploadId"]);
  if (status === 200) {
    await expect(page.locator(picker)).toHaveCount(0);
    await expect(page.locator(dish + thumb)).toHaveJSProperty("naturalWidth", 32);
    expect((await page.locator(dish + thumb).getAttribute("src"))?.startsWith("blob:")).toBe(true);
  }
}

test("only metadata crosses the BFF and a guest reads full size only on open", async ({ page, browser, objects }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.locator("[data-action=photo]")).toHaveCount(0);
  await expectTextOnly(page.locator("dialog .photo"));
  expect(objects.illustrationRequests).toBe(0);
  await upload(page, 1);
  expect(objects.operations).toEqual(["PUT pending", "GET thumb.jpg"]);
  const guest = await browser.newPage({ baseURL: origin });
  await objects.install(guest.context());
  try {
    await guest.goto("/");
    await expect(guest.locator(thumb)).toHaveJSProperty("naturalWidth", 32);
    expect(objects.operations.slice(2)).toEqual(["GET thumb.jpg"]);
    await guest.locator("button.dish").first().click();
    await expect(guest.locator("dialog img[data-photo=full]")).toHaveJSProperty("naturalWidth", 32);
    expect(objects.operations.slice(2)).toEqual(["GET thumb.jpg", "GET full.jpg"]);
    expect(await guest.evaluate(() => !document.documentElement.innerHTML.includes("?fixture=") &&
      !JSON.stringify([localStorage, sessionStorage]).includes("?fixture="))).toBe(true);
    await page.click(dish + "[data-action=edit]");
    await click(page, "remove-photo");
    await expect(page.locator("dialog [data-action=undo-photo]")).toBeVisible();
    await expectTextOnly(page.locator("dialog .photo"));
    await click(page, "undo-photo");
    await expect(page.locator("dialog " + thumb)).toBeVisible();
    await click(page, "remove-photo");
    const done = page.waitForResponse("**/api/photos/remove");
    await click(page, "save");
    expect((await done).request().postDataJSON()).toEqual({ id: 1, revision: 2 });
    await expect(page.locator(picker)).toHaveCount(0);
    await expectTextOnly(page.locator(dish + ".photo"));
    await guest.reload();
    await expectTextOnly(guest.locator("button.dish .photo").first());
    await expect(guest.locator(thumb)).toHaveCount(0);
    expect(objects.illustrationRequests).toBe(0);
  } finally { await guest.close(); }
});

test("new dish and photo save together against the returned ID despite identical names and fields", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await request.post(mode + "catalog-twins");
  const size = await newDish(page);
  expect(await page.locator("dialog").evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  const created = page.waitForResponse("**/api/catalog/command");
  const signed = page.waitForResponse("**/api/photos/prepare");
  await click(page, "save");
  const result = await created;
  expect(result.request().postDataJSON().item).not.toHaveProperty("art");
  expect(await result.json()).toMatchObject({ createdId: 7 });
  expect((await signed).request().postDataJSON()).toEqual({ id: 7, revision: 1, contentType: "image/jpeg", size });
  await expect(page.locator(picker)).toHaveCount(0);
  await page.locator("[data-item-id='7']").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-item-id='7'] " + thumb)).toBeVisible();
  await expect(page.locator("[data-item-id='8'] " + thumb)).toHaveCount(0);
  await expect(page.locator("[data-item-id='9'] " + thumb)).toHaveCount(0);
});

test("mismatched dish receipt blocks any photo preparation", async ({ page, request, objects }) => {
  await request.post(mode + "catalog-bad-receipt");
  await newDish(page);
  let prepares = 0;
  page.on("request", req => { if (req.url().endsWith("/api/photos/prepare")) prepares++; });
  const created = page.waitForResponse("**/api/catalog/command");
  await click(page, "save");
  expect((await created).status()).toBe(502);
  await expect(page.locator(picker)).toHaveCount(0);
  expect(prepares).toBe(0);
  expect(objects.operations).toHaveLength(0);
});

test("editing price and photo uses the new revision and a single save", async ({ page }) => {
  await page.fill("dialog [name=price]", "149.01");
  await upload(page, 2);
  await expect(page.locator(dish)).toContainText("149.01");
  await page.click(dish + "[data-action=edit]");
  await click(page, "remove-photo");
  await click(page, "cancel");
  await expect(page.locator(dish + thumb)).toBeVisible();
});

test("retry after a failed first upload only saves the photo without creating a duplicate dish", async ({ page, objects }) => {
  await newDish(page);
  objects.rejectUpload = true;
  const commands: string[] = [];
  page.on("request", req => {
    if (req.url().endsWith("/api/catalog/command")) commands.push(req.postDataJSON().action);
  });
  await click(page, "save");
  await expect(page.locator("dialog [data-photo-error]")).toBeVisible();
  await expect(page.locator("dialog [data-details-saved]")).toBeVisible();
  await expect(page.locator("dialog [name=price]")).toHaveValue("28.09");
  await expect(page.locator("[data-photo-preview]")).toBeVisible();
  objects.rejectUpload = false;
  await click(page, "save");
  await expect(page.locator(picker)).toHaveCount(0);
  await expect(page.locator("[data-item-id='7'] " + thumb)).toBeVisible();
  expect(commands).toEqual(["create"]);
  expect(objects.operations.filter(op => op === "PUT pending")).toHaveLength(2);
});

test("a missing completion response blocks replay if the image was already published", async ({ page, objects }) => {
  await newDish(page);
  await page.route("**/api/photos/complete", async route => {
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort();
  });
  await click(page, "save");
  await expect(page.locator("dialog [data-conflict]")).toBeVisible();
  await expect(page.locator("dialog [data-action=save]")).toBeDisabled();
  await expect(page.locator("dialog [data-details-saved]")).toBeVisible();
  await click(page, "cancel");
  await expect(page.locator("[data-item-id='7'] " + thumb)).toBeVisible();
  expect(objects.operations.filter(op => op === "PUT pending")).toHaveLength(1);
});

test("a mislabeled or rejected replacement cannot discard the current photo", async ({ page, request, objects }) => {
  await upload(page, 1);
  const original = await page.locator(dish + thumb).getAttribute("src");
  await page.click(dish + "[data-action=edit]");
  await page.setInputFiles(picker, { name: "bad.png", mimeType: "image/png", buffer: Buffer.from("bad") });
  await expect(page.locator("[data-photo-error]")).toBeVisible();
  await expect(page.locator("[data-action=save]")).toBeDisabled();
  await request.post(mode + "photo-error");
  await upload(page, 2, 400);
  await expect(page.locator("[data-photo-error]")).toBeVisible();
  expect((await page.locator(dish + thumb).getAttribute("src")) === original).toBe(true);
  await page.reload();
  await expect(page.locator(dish + thumb)).toHaveJSProperty("naturalWidth", 32);
  await page.click(dish + "[data-action=edit]");
  await request.post(mode + "photo-conflict");
  await upload(page, 2, 409);
  await expect(page.locator("[data-conflict]")).toBeVisible();
  await expect(page.locator("[data-action=save]")).toBeDisabled();
  expect(objects.operations.filter(op => op === "PUT pending")).toHaveLength(2);
});

test("a session change during photo review blocks the grant", async ({ page, objects }) => {
  await selectPhoto(page);
  await switchSession(page, "repeat-owner");
  const done = page.waitForResponse("**/api/photos/prepare");
  await click(page, "save");
  expect((await done).status()).toBe(409);
  await expect(page.locator(picker)).toHaveCount(0);
  expect(objects.operations).toHaveLength(0);
});

test("a session change while bytes are transferring blocks publication", async ({ page, objects }) => {
  objects.beforePutResponse = () => switchSession(page, "repeat-owner");
  await selectPhoto(page);
  const done = page.waitForResponse("**/api/photos/complete");
  await click(page, "save");
  expect((await done).status()).toBe(409);
  await expect(page.locator(picker)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(dish + "[data-action=edit]")).toBeVisible();
  await expect(page.locator(dish + thumb)).toHaveCount(0);
  expect(objects.operations).toEqual(["PUT pending"]);
});

test("a grant for the wrong object never reaches the browser", async ({ page, request, objects }) => {
  await request.post(mode + "photo-untrusted");
  await upload(page, 1, 502);
  expect(objects.operations).toHaveLength(0);
});

test("a failed direct upload does not trigger complete or an automatic retry", async ({ page, objects }) => {
  objects.rejectUpload = true;
  const actions: string[] = [];
  page.on("request", req => {
    if (req.url().includes("/api/photos/")) actions.push(req.url().split("/").at(-1) ?? "");
  });
  await selectPhoto(page);
  await click(page, "save");
  await expect(page.locator("dialog [data-photo-error]")).toBeVisible();
  await expect(page.locator("[data-photo-preview]")).toBeVisible();
  expect(actions).toEqual(["prepare"]);
  expect(objects.operations).toEqual(["PUT pending"]);
});

test("expired reads get one fresh grant, then text only without illustrations", async ({ page, objects }) => {
  objects.expire = 1;
  await upload(page, 1);
  expect(objects.operations).toEqual(["PUT pending", "GET thumb.jpg", "GET thumb.jpg"]);
  objects.expire = 2;
  await page.reload();
  await expect.poll(() => objects.expire).toBe(0);
  await expectTextOnly(page.locator(dish + ".photo"));
  expect(objects.illustrationRequests).toBe(0);
  expect(objects.operations).toHaveLength(5);
});
