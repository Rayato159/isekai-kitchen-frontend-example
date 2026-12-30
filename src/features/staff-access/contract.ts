import { z } from "zod";
import { empty } from "../../shared/auth-contract.ts";
import { profile } from "../staff-auth/contract.ts";

// The API selects the allowed subset. Reject stale staff-management grants
// from an earlier API before any of them become clickable destinations.
const bySection = {
  tables: ["tables.manage", "payments.collect"],
  catalog: ["catalog.manage"],
  sales: ["sales.view"],
  store: ["store.manage"],
  kitchen: ["kitchen.accept", "kitchen.complete", "kitchen.cancel"],
  history: ["kitchen.history"],
  team: ["chef.nominate", "chef.invite", "chef.approve", "admin.invite", "admin.approve"],
  accounts: ["chef.suspend", "admin.suspend", "staff.changeRole"],
  audit: ["audit.view"],
} as const;
export type Section = keyof typeof bySection;
export type Permission = (typeof bySection)[Section][number];
const section = z.enum(Object.keys(bySection) as Section[]);
const permission = z.enum(Object.values(bySection).flat());
const unique = (entries: string[]) => new Set(entries).size === entries.length;
const targetId = z.guid().lowercase();

export const operation = z.enum(["menu", "section", "check"]);
export const requests = {
  menu: empty,
  section: z.strictObject({ section }),
  check: z.strictObject({ permission, targetId: targetId.optional() }),
};
export const menu = z.strictObject({
  ...profile.shape,
  sections: z.array(section).max(section.options.length).refine(unique),
}).refine(({ role, sections }) => role === "Owner" ||
  sections.every(key => key !== "team" && key !== "accounts" && key !== "audit"));
export type Menu = z.infer<typeof menu>;

export function detailsFor(requested: Section) {
  return z.strictObject({
    section: z.literal(requested),
    permissions: z.array(z.enum(bySection[requested])).min(1).max(bySection[requested].length).refine(unique),
  });
}

export function decisionFor(requested: Permission) {
  return z.strictObject({ permission: z.literal(requested), requiresReauthentication: z.boolean() });
}

const codes = { 400: "invalid", 401: "invalid_session", 403: "forbidden", 503: "unavailable" } as const;
export function errorFor(status: number, body: unknown) {
  const code = codes[status as keyof typeof codes];
  if (!code) throw new Error("Unexpected access status");
  return z.strictObject({ code: z.literal(code) }).parse(body);
}
