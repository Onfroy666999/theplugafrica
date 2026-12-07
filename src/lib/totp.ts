// Time-based one-time codes for the admin's two-step sign-in (issue #201): the 6-digit codes an authenticator app
// shows (RFC 6238: HMAC-SHA1, 30-second steps). Pure and edge-safe: Web Crypto only, no database.

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;
/** Codes from one step either side are accepted, for clocks that are a little out. */
const WINDOW = 1;

export function base32(bytes: Uint8Array) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(text: string) {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let i = 0;
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out[i++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

/** A new 160-bit key, as the base32 text authenticator apps take. */
export const newSecret = () => base32(crypto.getRandomValues(new Uint8Array(20)));

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

/** The 6-digit code for a key at a time step. */
export async function codeAt(secret: string, step: number) {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setUint32(4, step);
  new DataView(counter.buffer).setUint32(0, Math.floor(step / 2 ** 32));
  const key = await crypto.subtle.importKey("raw", fromBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const at = mac[mac.length - 1] & 15;
  const n = ((mac[at] & 127) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

/** Compares without stopping at the first difference. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The time step a typed code belongs to, or null when it matches none nearby. */
export async function matchCode(secret: string, typed: string, now = Date.now()) {
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const step = stepAt(now);
  let found: number | null = null;
  for (let d = -WINDOW; d <= WINDOW; d++) if (same(await codeAt(secret, step + d), code)) found = step + d;
  return found;
}

/** What the QR code holds: authenticator apps read the account name, the key and the issuer from it. */
export function otpauthUri(secret: string, email: string, issuer = "The Plug Africa") {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
}

/** The key in groups of four, easier to type by hand. */
export const spaced = (secret: string) => secret.replace(/(.{4})/g, "$1 ").trim();

// No 0/O or 1/I/L, the same alphabet as reference codes.
const RECOVERY_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const RECOVERY_COUNT = 8;

/** One-time codes for a lost phone, such as "K7QM-2XPA-9RTD" (about 59 bits each). */
export function newRecoveryCodes(n = RECOVERY_COUNT) {
  return Array.from({ length: n }, () => {
    const out: string[] = [];
    // Bytes that would favour some letters are thrown away, so every letter is equally likely.
    while (out.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && out.length < 12) out.push(RECOVERY_CHARS[b % 31]);
    return `${out.slice(0, 4).join("")}-${out.slice(4, 8).join("")}-${out.slice(8).join("")}`;
  });
}

/** A typed recovery code without spaces, dashes or lower case; "" when it can't be one. */
export function cleanRecovery(typed: string) {
  const c = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 12 ? c : "";
}
