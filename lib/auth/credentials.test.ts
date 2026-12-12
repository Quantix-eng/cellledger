// Run: npm test. Fictitious values only; nothing here is a real credential.
import assert from "node:assert/strict";
import { test } from "node:test";
import { credentialsMatch } from "./credentials.ts";

const env = { ADMIN_USERNAME: "test", ADMIN_PASSWORD: "example-pass" };

test("right username and password match", () => {
  assert.equal(credentialsMatch(env, "test", "example-pass"), true);
});
test("wrong password is refused", () => {
  assert.equal(credentialsMatch(env, "test", "nope"), false);
});
test("wrong username is refused", () => {
  assert.equal(credentialsMatch(env, "admin", "example-pass"), false);
});
test("username defaults to admin when ADMIN_USERNAME is unset", () => {
  assert.equal(credentialsMatch({ ADMIN_PASSWORD: "example-pass" }, "admin", "example-pass"), true);
  assert.equal(credentialsMatch({ ADMIN_PASSWORD: "example-pass" }, "test", "example-pass"), false);
});
test("no configured password means nobody gets in", () => {
  assert.equal(credentialsMatch({ ADMIN_USERNAME: "test" }, "test", ""), false);
  assert.equal(credentialsMatch({ ADMIN_USERNAME: "test" }, "test", "x"), false);
});
test("empty password is refused even when configured", () => {
  assert.equal(credentialsMatch(env, "test", ""), false);
});
