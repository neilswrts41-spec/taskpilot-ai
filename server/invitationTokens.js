import { createHash, randomBytes } from "node:crypto";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function createInvitationToken() {
  return randomBytes(32).toString("base64url");
}

export function isValidInvitationToken(token) {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

export function hashInvitationToken(token) {
  if (!isValidInvitationToken(token)) throw new TypeError("Invalid invitation token.");
  return createHash("sha256").update(token).digest("hex");
}
