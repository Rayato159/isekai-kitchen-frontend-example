import type { z } from "zod";
import { detailsFor, errorFor, menu, type Menu, type Section } from "./contract";

type Result<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "forbidden" | "invalid_session" | "unavailable" };

async function read<T>(
  action: "menu" | "section", body: object, schema: z.ZodType<T>, signal: AbortSignal,
): Promise<Result<T>> {
  try {
    const response = await fetch("/api/staff-access/" + action, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body), cache: "no-store", redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    const data: unknown = await response.json();
    if (response.status === 200) return { ok: true, data: schema.parse(data) };
    const { code } = errorFor(response.status, data);
    if (code === "forbidden" || code === "invalid_session") return { ok: false, reason: code };
  } catch {
    // Network failures and invalid responses never fall back to older grants.
  }
  return { ok: false, reason: "unavailable" };
}

export function readMenu(signal: AbortSignal) {
  return read("menu", {}, menu, signal);
}

export async function readSection(current: Menu, section: Section, signal: AbortSignal) {
  // The session could have changed in another tab since this button was drawn.
  const [latest, details] = await Promise.all([
    readMenu(signal),
    read("section", { section }, detailsFor(section), signal),
  ]);
  if (!latest.ok) return latest;
  const { name, role, expiresAt, sections } = latest.data;
  if (name !== current.name || role !== current.role || expiresAt !== current.expiresAt ||
      sections.length !== current.sections.length || sections.some(key => !current.sections.includes(key))) {
    return { ok: false, reason: "changed" } as const;
  }
  return details;
}
