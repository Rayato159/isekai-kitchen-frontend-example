import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decisionFor, detailsFor, errorFor, menu, operation, requests,
} from "../src/features/staff-access/contract.ts";

const profile = { role: "Admin", name: "Staff", expiresAt: "2026-12-28T19:30:10Z" };
const targetId = "b6aeea21-6b6b-489a-86b1-b8b214ed753e";

test("menus use the exact sections returned by the server, including explicit kitchen access", () => {
  for (const sections of [[], ["tables"], ["tables", "kitchen", "history"]]) {
    assert.deepEqual(menu.parse({ ...profile, sections }).sections, sections);
  }
  for (const changes of [
    { sections: ["tables", "tables"] }, { sections: ["other"] }, { role: "Guest" },
    { expiresAt: "2026-12-28T19:30:10+00:00" }, { session: "hidden" },
  ]) {
    assert.ok(!menu.safeParse({ ...profile, sections: [], ...changes }).success);
  }
});

test("a stale response cannot grant staff-management destinations to an Admin or Chef", () => {
  for (const section of ["team", "accounts", "audit"]) {
    const sections = [section];
    assert.ok(menu.safeParse({ ...profile, role: "Owner", sections }).success);
    for (const role of ["Chef", "Admin"]) {
      assert.equal(menu.safeParse({ ...profile, role, sections }).success, false);
    }
  }
});

test("a section receipt cannot substitute another section, name a foreign permission, or send extra fields", () => {
  const section = detailsFor("team");
  assert.ok(section.safeParse({ section: "team", permissions: ["chef.nominate"] }).success);
  for (const permissions of [[], ["chef.nominate", "chef.nominate"], ["staff.changeRole"], ["invalid"]]) {
    assert.ok(!section.safeParse({ section: "team", permissions }).success);
  }
  assert.ok(!section.safeParse({ section: "sales", permissions: ["sales.view"] }).success);
  assert.ok(!section.safeParse({ section: "team", permissions: ["chef.invite"], session: "hidden" }).success);
});

test("access checks require known actions and canonical target IDs, with no browser assertions of authority", () => {
  const input = { permission: "chef.suspend", targetId };
  assert.ok(requests.check.safeParse(input).success);
  assert.ok(requests.check.safeParse({ permission: "kitchen.complete" }).success);
  for (const change of [
    { targetId: targetId.toUpperCase() }, { targetId: targetId.replaceAll("-", "") },
    { permission: "owner.invite" }, { role: "Owner" }, { actorId: targetId },
    { requiresReauthentication: false }, { targetId: null },
  ]) assert.ok(!requests.check.safeParse({ ...input, ...change }).success);
  assert.ok(!requests.section.safeParse({ section: "team", role: "Owner" }).success);
  assert.ok(!requests.menu.safeParse({ name: "Admin" }).success);
  assert.ok(!operation.safeParse("approve").success);
  const receipt = decisionFor("chef.suspend");
  assert.ok(receipt.safeParse({ permission: input.permission, requiresReauthentication: true }).success);
  assert.ok(!receipt.safeParse({ permission: input.permission }).success);
  assert.ok(!receipt.safeParse({ permission: "sales.view", requiresReauthentication: false }).success);
  assert.throws(() => errorFor(403, { code: "invalid_session" }));
  assert.throws(() => errorFor(401, { code: "invalid_session", private: "hidden" }));
});
