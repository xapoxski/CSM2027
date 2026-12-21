// Tofaktor-login (TOTP, RFC 6238) – FORBEREDT, ikke slået til i brugerfladen endnu.
// Bruges sammen med apps som Microsoft Authenticator / Google Authenticator: 6 cifre, 30 sekunder, SHA-1.
// Datamodel: users.totp_enabled, users.totp_secret_encrypted, users.totp_recovery_hashes (se operations.ts).
// Login-flowet beder om kode, når users.totp_enabled er true (se /api/login i index.ts).
import crypto from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text: string) {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
/** Ny hemmelighed (160 bit) i base32 til authenticator-appen. */
export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}
export function totpCode(secret: Buffer, counter: number, digits = 6, algorithm = "sha1") {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac(algorithm, secret).update(msg).digest();
  const offset = h[h.length - 1] & 15;
  const code = ((h[offset] & 0x7f) << 24) | (h[offset + 1] << 16) | (h[offset + 2] << 8) | h[offset + 3];
  return String(code % 10 ** digits).padStart(digits, "0");
}
/** Kontrollér en 6-cifret kode. Tillader ±1 tidsvindue (30 sek.) for ure, der går lidt forkert. */
export function verifyTotp(secretBase32: string, code: string, now = Date.now(), window = 1) {
  const clean = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const secret = base32Decode(secretBase32), counter = Math.floor(now / 30000);
  for (let d = -window; d <= window; d++) {
    const expected = totpCode(secret, counter + d);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return true;
  }
  return false;
}
/** otpauth://-link til QR-kode i authenticator-appen. */
export function totpUri(secretBase32: string, account: string, issuer: string) {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
