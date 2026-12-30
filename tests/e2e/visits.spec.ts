import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { approve, click, issue, join, mode, next, origin, prepare, scan, seat, stage } from "./guest-visit";
import { checkPrivacy } from "./pairing";

test.use({ baseURL: origin, trace: "off", screenshot: "off", video: "off" });
test.beforeEach(async ({ request }) => { await request.post(mode + "staff"); });

test("a table address is public and a malformed QR cannot grant access or trigger a join", async ({ page, browser }) => {
  const { path } = await seat(page);
  const guest = await browser.newPage({ baseURL: origin });
  try {
    let joins = 0;
    guest.on("request", r => { if (r.url().endsWith("/api/visits/join")) joins++; });
    await guest.goto(path);
    await stage(guest, "open");
    await expect(guest.getByRole("main")).toContainText("สแกน QR");
    await expect(guest.locator("input,[data-action=join],[data-action=orders]")).toHaveCount(0);
    await scan(guest, path, "invalid");
    await stage(guest, "error");
    expect(new URL(guest.url()).hash.length).toBe(0);
    await guest.reload();
    await stage(guest, "open");
    expect(joins).toBe(0);
  } finally { await guest.close(); }
});

test("opening the QR again keeps the first link valid, and each scan submits only once", async ({ page, browser }) => {
  const { path, token } = await seat(page);
  const another = await issue(page);
  const guest = await browser.newPage({ baseURL: origin });
  const second = await browser.newPage({ baseURL: origin });
  try {
    let joins = 0, safe = true;
    guest.on("request", request => {
      if (request.url().includes(token) || request.headers().referer?.includes(token)) safe = false;
      if (request.url().endsWith("/api/visits/join")) {
        joins++;
        const data = request.postDataJSON();
        safe &&= data.token === token && Object.keys(data).length === 2 && !request.headers().referer;
      }
    });
    await guest.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (input, init) => {
        if (input === "/api/visits/join" && location.hash) throw new Error("Fragment still present");
        return original(input, init);
      };
    });
    const session = await join(guest, path, token);
    expect(await join(second, path, another) === session).toBe(true);
    await guest.reload();
    await stage(guest, "active");
    expect(joins).toBe(1);
    expect(safe).toBe(true);
    await expect(guest.locator("[data-scan-hint]")).toHaveCount(0);
  } finally { await guest.close(); await second.close(); }
});

test("old QR cannot join a closed visit or the next party on the same table", async ({ page, browser }) => {
  const { path, token } = await seat(page);
  const guest = await browser.newPage({ baseURL: origin });
  try {
    await approve(page, "closeEmpty");
    await expect(page.locator('[data-status="available"]')).toBeVisible();
    for (const status of [410, 422]) {
      if (status === 422) {
        await approve(page, "openTable");
        await expect(page.locator('[data-status="occupied"]')).toBeVisible();
        await issue(page);
      }
      const rejected = next(guest, "join");
      await scan(guest, path, token);
      expect((await rejected).status()).toBe(status);
      await stage(guest, "error");
      await checkPrivacy(guest, token);
      expect((await guest.context().cookies()).some(c => c.name === "__Host-guest-session")).toBe(false);
    }
  } finally { await guest.close(); }
});

test("guest distinguishes closed, unseated, retired, then an open visit with no account", async ({ page, browser }) => {
  const path = await prepare(page);
  const guest = await browser.newPage({ baseURL: origin, viewport: { width: 320, height: 680 } });
  try {
    await guest.goto("/t/" + randomUUID());
    await stage(guest, "retired");
    await guest.goto(path);
    await stage(guest, "closed");
    await approve(page, "openShift");
    await expect(page.locator("[data-shift=open]")).toBeVisible();
    await guest.reload();
    await stage(guest, "vacant");
    await approve(page, "openTable");
    await join(guest, path, await issue(page));
    expect(await guest.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
    await click(guest, "staff");
    await expect(guest.locator("[data-action=staff]")).toBeDisabled();
    await click(guest, "bill");
    await expect(guest.locator("[data-action=bill]")).toBeDisabled();
    await click(page, "refresh");
    const calls = page.locator("[data-requests] [data-action=ack]");
    await expect(calls).toHaveCount(2);
    await page.locator("[data-kind=staff] [data-action=ack]").click();
    await expect(calls).toHaveCount(1);
    await click(guest, "refreshVisit");
    await expect(guest.locator("[data-action=staff]")).toBeEnabled();
    await expect(guest.locator("[data-action=bill]")).toBeDisabled();
  } finally { await guest.close(); }
});

test("previous tab cannot issue service calls on the next party's cookie or read the next visit on reload", async ({ page, browser }) => {
  const path = await prepare(page);
  await approve(page, "openShift");
  await approve(page, "openTable");
  const ctx = await browser.newContext({ baseURL: origin });
  let resumeReads!: () => void;
  const paused = new Promise<void>(resolve => { resumeReads = resolve; });
  try {
    const previous = await ctx.newPage();
    const old = await join(previous, path, await issue(page));
    // Keep the old view until the click. Either background read can otherwise
    // expire it first, including a refresh triggered by the event stream.
    await expect(previous.locator("[data-live-stage=online]")).toBeVisible();
    await previous.route("**/api/{visits,orders}/state", async route => {
      await paused;
      await route.continue();
    });
    await approve(page, "closeEmpty");
    await approve(page, "openTable");
    const current = await ctx.newPage();
    const latest = await join(current, path, await issue(page));
    expect(latest === old).toBe(false);
    const [response] = await Promise.all([next(previous, "call"), click(previous, "staff")]);
    expect(response.status()).toBe(409);
    expect((await response.json()).code).toBe("session_changed");
    await stage(previous, "expired");
    resumeReads();
    await previous.reload();
    await stage(previous, "expired");
    const [state] = await Promise.all([next(current, "state"), click(current, "refreshVisit")]);
    expect(state.status()).toBe(200);
    await expect(current.locator("[data-action=staff]")).toBeEnabled();
  } finally {
    resumeReads();
    await ctx.close();
  }
});
