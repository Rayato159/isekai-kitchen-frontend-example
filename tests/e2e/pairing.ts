import { expect, type Page } from "@playwright/test";

export async function checkPrivacy(page: Page, value: string) {
  const leaked = await page.evaluate(text => [
    location.href, document.cookie, JSON.stringify(localStorage), JSON.stringify(sessionStorage),
    document.body.innerHTML, ...Array.from(document.querySelectorAll("input"), input => input.value),
    ...performance.getEntriesByType("resource").map(entry => entry.name),
  ].some(entry => entry.includes(text)), value);
  expect(leaked).toBe(false);
}

// Feed a locally rendered QR to the real decoder. No camera access or images on disk.
export async function scanFixture(page: Page, frame: string) {
  await page.evaluate(async data => {
    const image = new Image();
    image.src = data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
      const stream = canvas.captureStream(10);
      const paint = () => {
        if (!stream.active) return;
        canvas.getContext("2d")?.drawImage(image, 0, 0);
        requestAnimationFrame(paint);
      };
      paint();
      return stream;
    } });
  }, frame);
  await page.locator('[data-action="scan"]').click();
}
