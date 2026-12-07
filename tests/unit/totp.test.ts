// Two-step sign-in codes (issue #201): the published RFC 6238 test values, base32, and recovery codes.
import { describe, expect, it } from "vitest";
import { base32, cleanRecovery, codeAt, fromBase32, matchCode, newRecoveryCodes, newSecret, otpauthUri, stepAt } from "@/lib/totp";

// RFC 6238 appendix B uses the ASCII key "12345678901234567890" (SHA-1); its 8-digit values end in these 6 digits.
const RFC_KEY = base32(new TextEncoder().encode("12345678901234567890"));

describe("authenticator codes", () => {
  it("match the RFC 6238 test values", async () => {
    expect(RFC_KEY).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(await codeAt(RFC_KEY, stepAt(59_000))).toBe("287082");
    expect(await codeAt(RFC_KEY, stepAt(1_111_111_109_000))).toBe("081804");
    expect(await codeAt(RFC_KEY, stepAt(1_234_567_890_000))).toBe("005924");
    expect(await codeAt(RFC_KEY, stepAt(20_000_000_000_000))).toBe("353130");
  });

  it("accept the code from the step before or after, and nothing further", async () => {
    const now = 1_234_567_890_000;
    const step = stepAt(now);
    expect(await matchCode(RFC_KEY, "005924", now)).toBe(step);
    expect(await matchCode(RFC_KEY, " 005 924 ", now)).toBe(step);
    expect(await matchCode(RFC_KEY, await codeAt(RFC_KEY, step - 1), now)).toBe(step - 1);
    expect(await matchCode(RFC_KEY, await codeAt(RFC_KEY, step + 1), now)).toBe(step + 1);
    expect(await matchCode(RFC_KEY, await codeAt(RFC_KEY, step + 2), now)).toBeNull();
    expect(await matchCode(RFC_KEY, "12345", now)).toBeNull();
    expect(await matchCode(RFC_KEY, "abcdef", now)).toBeNull();
  });

  it("round-trip keys through base32", () => {
    const secret = newSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32(fromBase32(secret))).toBe(secret);
    expect(newSecret()).not.toBe(secret);
  });

  it("build the link an authenticator app reads", () => {
    expect(otpauthUri("ABCD", "ama@example.test")).toBe("otpauth://totp/The%20Plug%20Africa%3Aama%40example.test?secret=ABCD&issuer=The%20Plug%20Africa");
  });
});

describe("recovery codes", () => {
  it("are eight different codes without look-alike characters", () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });

  it("are read however they're typed", () => {
    expect(cleanRecovery("k7qm 2xpa-9rtd")).toBe("K7QM2XPA9RTD");
    expect(cleanRecovery("123456")).toBe("");
  });
});
