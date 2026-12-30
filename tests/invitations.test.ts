import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  exchanged, failure, item, list, operation, receipts, requests,
} from "../src/features/staff-invitations/contract.ts";

const id = randomUUID();
const username = "fixture-chef";
const expiresAt = "2030-01-02T03:04:05Z";
const invite = { id, username, role: "Chef", status: "Invited", expiresAt };
const code = () => randomBytes(32).toString("hex");

test("staff invitations fix the recipient and role and require an explicit identity check", () => {
  assert.ok(requests.nominate.safeParse({ username }).success);
  assert.ok(!requests.nominate.safeParse({ username, role: "Chef" }).success);
  for (const role of ["Chef", "Admin"]) assert.ok(requests.issue.safeParse({ username, role }).success);
  for (const invalid of [{ role: "Owner" }, { username: "bad name" }, { expiresAt }, { kitchenAccess: true }]) {
    assert.ok(!requests.issue.safeParse({ username, role: "Chef", ...invalid }).success);
  }
  assert.ok(requests["approval-start"].safeParse({ id, confirmed: true }).success);
  for (const input of [{ id }, { id, confirmed: false }, { id, confirmed: true, actorId: id }]) {
    assert.ok(!requests["approval-start"].safeParse(input).success);
  }
  assert.ok(!requests["approval-finish"].safeParse({ id, confirmed: true }).success);
  assert.ok(!operation.safeParse("approve").success);
  assert.ok(!failure.safeParse({ code: "forbidden", detail: "private" }).success);
});

test("only open, unique, correctly timed items and team permissions can appear in the list", () => {
  const permissions = ["chef.nominate", "chef.invite", "chef.approve"];
  const nomination = { ...invite, id: randomUUID(), status: "Nominated", expiresAt: null };
  assert.ok(list.safeParse({ permissions, items: [invite, nomination] }).success);
  for (const invalid of [
    { ...nomination, role: "Admin" }, { ...nomination, expiresAt }, { ...invite, role: "Owner" },
    { ...invite, expiresAt: null }, { ...invite, expiresAt: "2030-01-02T10:04:05+07:00" },
    { ...invite, token: code() }, { ...invite, session: code() },
  ]) assert.ok(!item.safeParse(invalid).success);
  for (const status of ["Active", "Rejected", "Revoked", "Expired"]) {
    assert.ok(!list.safeParse({ permissions, items: [{ ...invite, status }] }).success);
  }
  assert.ok(!list.safeParse({ permissions, items: [invite, invite] }).success);
  assert.ok(!list.safeParse({ permissions: ["audit.view"], items: [] }).success);
  assert.ok(!list.safeParse({ permissions: [...permissions, "chef.invite"], items: [] }).success);
});

test("only issue returns a code, enrollment stays separate from activation and approval requires UV", () => {
  const token = code();
  const exchange = { username, token };
  assert.ok(requests.exchange.safeParse(exchange).success);
  for (const extra of [{ token: token.slice(1) }, { role: "Admin" }, { password: "private" }, { id }]) {
    assert.ok(!requests.exchange.safeParse({ ...exchange, ...extra }).success);
  }
  assert.ok(receipts.issue.safeParse({ ...invite, token }).success);
  const enrolling = { ...invite, status: "Enrolling", session: code() };
  assert.ok(exchanged.safeParse(enrolling).success);
  assert.ok(!receipts.exchange.safeParse(enrolling).success);
  const pending = { ...invite, status: "PendingApproval" };
  const active = { ...invite, status: "Active" };
  assert.ok(receipts.finish.safeParse(pending).success);
  assert.ok(!receipts.finish.safeParse(active).success);
  assert.ok(!receipts["approval-finish"].safeParse(pending).success);
  assert.ok(receipts["approval-finish"].safeParse(active).success);
  const publicKey = {
    challenge: randomBytes(32).toString("base64url"), rpId: "localhost",
    timeout: 120000, allowCredentials: [], userVerification: "required",
  };
  const approval = receipts["approval-start"];
  assert.ok(approval.safeParse({ publicKey }).success);
  assert.ok(!approval.safeParse({ publicKey: { ...publicKey, userVerification: "preferred" } }).success);
});
