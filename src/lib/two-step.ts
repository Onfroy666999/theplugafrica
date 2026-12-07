import "server-only";
import { db } from "./db";
import { cleanRecovery, matchCode, newRecoveryCodes } from "./totp";

// Two-step sign-in for the admin (issue #201). The authenticator key is stored encrypted (AES-GCM, with a key derived
// from AUTH_SECRET), so a copy of the database alone can't make codes. Recovery codes are stored only as hashes.

async function sealKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is missing or too short. Set it in .env.");
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("plug-admin-two-step") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function seal(text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(), new TextEncoder().encode(text)));
  return `${b64(iv)}.${b64(data)}`;
}

/** The sealed text again, or null when it was sealed with another AUTH_SECRET or has been altered. */
export async function unseal(sealed: string) {
  try {
    const [iv, data] = sealed.split(".");
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await sealKey(), unb64(data)));
  } catch {
    return null;
  }
}

export async function hashRecovery(code: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${process.env.AUTH_SECRET ?? ""}:recovery:${cleanRecovery(code)}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** New recovery codes: the plain ones to show once, and the hashes to store. */
export async function makeRecoveryCodes() {
  const codes = newRecoveryCodes();
  return { codes, hashes: await Promise.all(codes.map(hashRecovery)) };
}

type TwoStepAdmin = { id: string; totpSecret: string | null; recoveryCodes: string[] };

/**
 * Checks a typed second-step code: a 6-digit authenticator code, or (unless `recovery: false`) a recovery code.
 * Each can be used once: an authenticator code's time step is remembered, and a recovery code is removed. Both are
 * claimed with a single UPDATE, so two requests arriving together can't both use the same code.
 */
export async function claimSecondStep(admin: TwoStepAdmin, typed: string, o: { recovery?: boolean } = {}): Promise<"code" | "recovery" | null> {
  const secret = admin.totpSecret ? await unseal(admin.totpSecret) : null;
  if (!secret) return null;
  const step = await matchCode(secret, typed);
  if (step !== null) {
    const claimed = await db.admin.updateMany({ where: { id: admin.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return claimed.count === 1 ? "code" : null;
  }
  if (o.recovery === false || !cleanRecovery(typed)) return null;
  const hash = await hashRecovery(typed);
  if (!admin.recoveryCodes.includes(hash)) return null;
  const claimed = await db.admin.updateMany({
    where: { id: admin.id, recoveryCodes: { has: hash } },
    data: { recoveryCodes: admin.recoveryCodes.filter((h) => h !== hash) },
  });
  return claimed.count === 1 ? "recovery" : null;
}

/** The fields that switch two-step sign-in off for an account. */
export const TWO_STEP_OFF = { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] as string[] };
