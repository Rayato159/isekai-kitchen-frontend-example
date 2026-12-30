import { expect, type Page } from "@playwright/test";

export async function enablePasskey(page: Page, transport: "usb" | "internal" = "usb") {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport, hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } });
  return cdp;
}

export async function prepareKey(page: Page, transport: "usb" | "internal" = "usb") {
  await enablePasskey(page, transport);
  await page.goto("/staff/login");
  await page.evaluate(async () => {
    await navigator.credentials.create({ publicKey: {
      rp: { name: "Test restaurant", id: "localhost" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "test", displayName: "Test" },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    } });
  });
}

export async function signIn(page: Page, transport: "usb" | "internal" = "usb") {
  await prepareKey(page, transport);
  await page.getByRole("button", { name: "เข้าสู่ระบบด้วย Passkey" }).click();
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบแล้ว" })).toBeVisible();
}

export async function staffHeaders(page: Page) {
  const origin = "http://localhost:13130";
  const marker = "x-staff-context";
  const response = await page.request.post("/api/staff-auth/session", {
    headers: { origin, [marker]: "read" }, data: {},
  });
  expect(response.status()).toBe(200);
  const binding = response.headers()[marker];
  expect(/^[A-Za-z0-9_-]{43}$/.test(binding)).toBe(true);
  return { origin, [marker]: binding };
}

// Complete a synthetic login through the real BFF in this browser's shared
// cookie jar. There is no BroadcastChannel event to warn the first tab.
export async function switchSession(page: Page, next: "admin" | "repeat-owner") {
  const sessionPath = "/api/staff-auth/session";
  const mode = "http://127.0.0.1:18432/mode/";
  const headers = { origin: "http://localhost:13130" };
  const post = (path: string, data = {}) => page.request.post(path, { headers, data });
  const session = async () => (await page.context().cookies()).find(c => c.name === "__Host-staff-session")?.value;
  const before = await session();
  const previous = await post(sessionPath);
  expect(previous.status()).toBe(200);
  await post(mode + next);
  expect((await post("/api/staff-auth/start")).status()).toBe(200);
  const login = await post("/api/staff-auth/finish", { credential: {
    type: "public-key", id: "AQID", rawId: "AQID", clientExtensionResults: {},
    response: { signature: "AQID", clientDataJSON: "AQID", authenticatorData: "AQID", userHandle: "AQID" },
  } });
  expect(login.status()).toBe(200);
  const current = await post(sessionPath);
  expect(current.status()).toBe(200);
  if (next === "repeat-owner") {
    expect(await current.json()).toEqual(await previous.json());
  }
  // Only compare in memory. Playwright should never print the two values.
  const after = await session();
  expect(Boolean(before && after && before !== after)).toBe(true);
}
