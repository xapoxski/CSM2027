import { test } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, generateTotpSecret, totpCode, verifyTotp } from "./totp.js";

// RFC 6238 bilag B: nøglen "12345678901234567890" (SHA-1), 8 cifre
const rfcKey = Buffer.from("12345678901234567890");
test("TOTP matcher RFC 6238-testvektorer", () => {
  assert.equal(totpCode(rfcKey, Math.floor(59 / 30), 8), "94287082");
  assert.equal(totpCode(rfcKey, Math.floor(1111111109 / 30), 8), "07081804");
  assert.equal(totpCode(rfcKey, Math.floor(1234567890 / 30), 8), "89005924");
  assert.equal(totpCode(rfcKey, Math.floor(2000000000 / 30), 8), "69279037");
});
test("base32 frem og tilbage", () => {
  const secret = generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal(base32Encode(base32Decode(secret)), secret);
});
test("verifyTotp accepterer aktuel og naboperiode, afviser andre", () => {
  const secret = base32Encode(rfcKey), now = 1234567890_000;
  const code = totpCode(rfcKey, Math.floor(now / 30000));
  assert.ok(verifyTotp(secret, code, now));
  assert.ok(verifyTotp(secret, code, now + 30_000));
  assert.ok(!verifyTotp(secret, code, now + 120_000));
  assert.ok(!verifyTotp(secret, "abc123", now));
});
