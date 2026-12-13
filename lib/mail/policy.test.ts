// Run: npm test. Sending must stay off unless MAIL_ENABLED=1 is set explicitly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SENDING_DISABLED, sendPolicy } from "./policy.ts";

const full = { RESEND_API_KEY: "re_example", MAIL_FROM: "CellLedger <x@example.org>" };

test("default: nothing can be sent", () => {
  const p = sendPolicy({});
  assert.equal(p.enabled, false);
  assert.equal(p.ready, false);
  assert.equal(p.live, false);
});
test("a key and a sender alone do not enable sending", () => {
  assert.equal(sendPolicy(full).ready, false);
  assert.equal(sendPolicy({ ...full, MAIL_LIVE: "1" }).live, false);
});
test("MAIL_ENABLED=1 with key and sender is ready, still in test mode", () => {
  const p = sendPolicy({ ...full, MAIL_ENABLED: "1" });
  assert.equal(p.ready, true);
  assert.equal(p.live, false);
});
test("MAIL_ENABLED=1 without a key is not ready", () => {
  assert.equal(sendPolicy({ MAIL_ENABLED: "1", MAIL_FROM: "x@example.org" }).ready, false);
});
test("live only with MAIL_ENABLED=1 and MAIL_LIVE=1", () => {
  assert.equal(sendPolicy({ ...full, MAIL_ENABLED: "1", MAIL_LIVE: "1" }).live, true);
  assert.equal(sendPolicy({ ...full, MAIL_ENABLED: "0", MAIL_LIVE: "1" }).live, false);
});
test("test recipient defaults to Resend's inbox and can be overridden", () => {
  assert.equal(sendPolicy({}).testRecipient, "delivered@resend.dev");
  assert.equal(sendPolicy({ MAIL_TEST_RECIPIENT: " me@example.org " }).testRecipient, "me@example.org");
});
test("sending is disabled in code (copy-only drafts, user decision 2026-12-13)", () => {
  assert.equal(SENDING_DISABLED, true);
});
