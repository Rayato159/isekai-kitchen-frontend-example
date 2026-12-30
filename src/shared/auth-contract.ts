import { z } from "zod";

export const secret = z.string().regex(/^[a-f0-9]{64}$/);
export const binary = z.string().regex(/^[a-zA-Z0-9_-]+$/);
export const empty = z.strictObject({});

export function validOrigin(configured: string, origin: string | null, site: string | null) {
  if (configured !== origin || (site !== null && site !== "same-origin")) return false;
  try {
    const url = new URL(configured);
    return url.origin === configured &&
      (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost"));
  } catch {
    return false;
  }
}
