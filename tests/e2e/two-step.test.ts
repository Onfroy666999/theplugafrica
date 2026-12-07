// Admin two-step sign-in (issue #201): turning it on, signing in with a code, one-time codes, recovery codes,
// turning it off, and an owner turning it off for someone else.
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codeAt, stepAt } from "@/lib/totp";
import { act, adminCredentials, db, form, page, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const EMAIL = `e2e-two-step-${tag}@example.test`;
const PASSWORD = `e2e-only-${tag}-password`;

const signIn = (code?: string) => act("login", [undefined, form({ email: EMAIL, password: PASSWORD, ...(code ? { code } : {}) }, { human: false })], { at: "/admin/login", ip: visitor() });
const fd = (fields: Record<string, string>) => form(fields, { human: false });

let cookie: string | null = null;
let key = "";
let codes: string[] = [];

/** Turns two-step sign-in on with the code for the current time step, as the My account screen does. */
async function turnOn() {
  const start = await act("startTwoStep", [], { cookie, at: "/admin/account", ip: visitor() });
  expect(start.result).toMatchObject({ ok: true });
  key = String(start.result!.key).replace(/\s/g, "");
  expect(String(start.result!.uri)).toContain(`secret=${key}`);
  const step = stepAt(Date.now());
  const done = await act("confirmTwoStep", [fd({ code: await codeAt(key, step) })], { cookie, at: "/admin/account", ip: visitor() });
  expect(done.result).toMatchObject({ ok: true });
  codes = done.result!.codes as string[];
  return { step, cookie: done.cookie };
}

beforeAll(async () => {
  await db.admin.create({ data: { email: EMAIL, name: "E2E Two Step", role: "editor", passwordHash: await bcrypt.hash(PASSWORD, 4) } });
});

afterAll(async () => {
  await db.admin.deleteMany({ where: { email: EMAIL } });
});

describe("two-step sign-in", () => {
  it("is off until a code from the app confirms the key", async () => {
    cookie = (await signIn()).cookie;
    expect((await page("/admin/account", cookie)).html).toContain("Turn on two-step sign-in");
    const start = await act("startTwoStep", [], { cookie, at: "/admin/account", ip: visitor() });
    expect(start.result).toMatchObject({ ok: true });
    const wrong = await act("confirmTwoStep", [fd({ code: "12345" })], { cookie, at: "/admin/account", ip: visitor() });
    expect(wrong.result).toMatchObject({ ok: false });
    // Still password only.
    expect((await signIn()).cookie).not.toBeNull();
  });

  it("asks for a code after the password once it's on, and each code works once", async () => {
    const before = cookie;
    const on = await turnOn();
    expect(codes).toHaveLength(8);
    // Turning it on signs out other devices; this one gets a new session.
    expect(on.cookie).not.toBeNull();
    cookie = on.cookie;
    const row = await db.admin.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(row.totpEnabledAt).not.toBeNull();
    // The key is stored encrypted and the recovery codes as hashes.
    expect(row.totpSecret).not.toContain(key);
    expect(row.recoveryCodes).toHaveLength(8);
    expect(row.recoveryCodes.join()).not.toContain(codes[0].replace(/-/g, ""));
    expect(before).not.toBe(cookie);

    // The right password alone no longer signs in.
    const first = await signIn();
    expect(first.result).toMatchObject({ step: "code" });
    expect(first.cookie).toBeNull();

    // A wrong code, and the code already used to turn it on, are both refused.
    expect((await signIn("000000")).cookie).toBeNull();
    const replay = await signIn(await codeAt(key, on.step));
    expect(replay.result).toMatchObject({ step: "code" });
    expect(replay.cookie).toBeNull();

    // The next code signs in.
    const next = await signIn(await codeAt(key, stepAt(Date.now()) + 1));
    expect(next.result).toMatchObject({ ok: true });
    expect((await page("/admin", next.cookie)).status).toBe(200);
    cookie = next.cookie;
  });

  it("accepts a recovery code once", async () => {
    const typed = codes[0].toLowerCase().replace(/-/g, " ");
    const ok = await signIn(typed);
    expect(ok.result).toMatchObject({ ok: true });
    expect((await signIn(codes[0])).cookie).toBeNull();
    expect((await db.admin.findUniqueOrThrow({ where: { email: EMAIL } })).recoveryCodes).toHaveLength(7);
    expect((await page("/admin/account", ok.cookie)).html).toContain("7 recovery codes left");
    cookie = ok.cookie;
  });

  it("turns off only with the password and a code", async () => {
    const at = { cookie, at: "/admin/account", ip: visitor() };
    expect((await act("turnOffTwoStep", [fd({ current: "not-the-password", code: codes[1] })], at)).result).toMatchObject({ ok: false });
    expect((await act("turnOffTwoStep", [fd({ current: PASSWORD, code: "000000" })], at)).result).toMatchObject({ ok: false });
    expect((await act("turnOffTwoStep", [fd({ current: PASSWORD, code: codes[1] })], at)).result).toMatchObject({ ok: true });
    const row = await db.admin.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(row).toMatchObject({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] });
    expect((await signIn()).result).toMatchObject({ ok: true });
  });

  it("can be turned off by an owner for someone locked out, which signs them out", async () => {
    cookie = (await turnOn()).cookie;
    expect((await signIn()).cookie).toBeNull();
    const me = await db.admin.findUniqueOrThrow({ where: { email: EMAIL } });

    // Not by the person themselves through the team action, and not by a non-owner.
    expect((await act("resetTwoStep", [me.id], { cookie, at: "/admin/team", ip: visitor() })).result?.ok).not.toBe(true);
    expect((await db.admin.findUniqueOrThrow({ where: { email: EMAIL } })).totpEnabledAt).not.toBeNull();

    const o = adminCredentials();
    const owner = await act("login", [undefined, form({ email: o.email, password: o.password }, { human: false })], { at: "/admin/login", ip: visitor() });
    expect((await page("/admin/team", owner.cookie)).html).toMatch(/Two-step sign-in (<!-- -->)?on/);
    expect((await act("resetTwoStep", [me.id], { cookie: owner.cookie, at: "/admin/team", ip: visitor() })).result).toMatchObject({ ok: true });

    await new Promise((r) => setTimeout(r, 1200));
    expect((await page("/admin", cookie)).status).not.toBe(200);
    const again = await signIn();
    expect(again.result).toMatchObject({ ok: true });
    expect((await page("/admin", again.cookie)).status).toBe(200);
  });
});
