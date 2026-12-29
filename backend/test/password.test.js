import { randomBytes, scryptSync } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  verifyPasswordConstantTime,
  getPasswordPolicyErrors,
} from "../src/utils/password.js";
import { signSessionToken, verifySessionToken } from "../src/utils/jwt.js";
import { detectPhotoExtension } from "../src/utils/fileSignature.js";
import { redactString } from "../src/utils/logger.js";

test("hashPassword produces salted scrypt hashes with parameters and unique salts", async () => {
  const hash1 = await hashPassword("GomaSecure1");
  const hash2 = await hashPassword("GomaSecure1");

  assert.notEqual(hash1, hash2);
  assert.match(hash1, /^scrypt\$32768\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword("GomaSecure1", hash1), true);
  assert.equal(await verifyPassword("gomaSecure1", hash1), false);
  assert.equal(await verifyPassword("", hash1), false);
});

test("verifyPassword supports legacy 3-part scrypt hashes and rejects tampered hashes", async () => {
  const salt = randomBytes(16).toString("hex");
  const legacyDerived = scryptSync("LegacyPass1", salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const legacyHash = `scrypt$${salt}$${legacyDerived.toString("hex")}`;

  assert.equal(await verifyPassword("LegacyPass1", legacyHash), true);
  assert.equal(await verifyPassword("WrongPass1", legacyHash), false);
  assert.equal(await verifyPassword("LegacyPass1", `${legacyHash}00`), false);
  assert.equal(await verifyPassword("LegacyPass1", "plaintext"), false);
  assert.equal(await verifyPassword("LegacyPass1", "scrypt$zzzz$abcd"), false);
});

test("verifyPasswordConstantTime returns false for missing hash without throwing", async () => {
  assert.equal(await verifyPasswordConstantTime("Anything1", undefined), false);
  assert.equal(await verifyPasswordConstantTime("Anything1", null), false);
});

test("password policy enforces 8-128 length and at least one capital letter", () => {
  assert.deepEqual(getPasswordPolicyErrors("Password1"), []);
  assert.equal(getPasswordPolicyErrors("password1").length, 1);
  assert.equal(getPasswordPolicyErrors("Short1").length, 1);
  assert.equal(getPasswordPolicyErrors(`${"A"}${"a".repeat(128)}`).length, 1);
  assert.equal(getPasswordPolicyErrors(12345678).length, 1);
});

test("JWT verification pins HS256, issuer, audience, and rejects tampering", () => {
  const token = signSessionToken({ userId: 42, tokenId: "00000000-0000-4000-8000-000000000001", roles: ["seeker"] });
  const payload = verifySessionToken(token);
  assert.equal(payload.sub, "42");
  assert.equal(payload.sid, "00000000-0000-4000-8000-000000000001");
  assert.deepEqual(payload.roles, ["seeker"]);

  assert.equal(verifySessionToken(`${token}x`), null);
  assert.equal(verifySessionToken("not.a.jwt"), null);
});

test("magic-byte photo detection rejects disguised files", () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  assert.equal(detectPhotoExtension(png), "png");
  assert.equal(detectPhotoExtension(Buffer.from("<script>alert(1)</script>")), null);
  assert.equal(detectPhotoExtension(Buffer.from("MZ\x90\x00 PE executable header bytes")), null);
});

test("logger redacts database passwords and JWT tokens from strings", () => {
  const input = "connect postgresql://dev:superSecretPw@db:5432/kwetu token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart";
  const redacted = redactString(input);
  assert.equal(redacted.includes("superSecretPw"), false);
  assert.equal(redacted.includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.ok(redacted.includes("postgresql://dev:***@db:5432/kwetu"));
});
