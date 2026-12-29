import test from "node:test";
import assert from "node:assert/strict";
import { createInvitationToken, hashInvitationToken, isValidInvitationToken } from "../server/invitationTokens.js";

test("invitation tokens are cryptographically random URL-safe capabilities", () => {
  const first = createInvitationToken();
  const second = createInvitationToken();
  assert.equal(first.length, 43);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  assert.equal(isValidInvitationToken(first), true);
});

test("invitation tokens are stored as deterministic SHA-256 hashes, never plaintext", () => {
  const token = createInvitationToken();
  const hash = hashInvitationToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hashInvitationToken(token), hash);
  assert.notEqual(hash, token);
});

test("malformed invitation tokens are rejected before hashing", () => {
  for (const value of ["", "short", "x".repeat(42), "x".repeat(44), "token with spaces", null, 123]) {
    assert.equal(isValidInvitationToken(value), false);
    assert.throws(() => hashInvitationToken(value), TypeError);
  }
});
