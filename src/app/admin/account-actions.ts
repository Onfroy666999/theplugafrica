"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, startSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { hit } from "@/lib/protect";
import { matchCode, newSecret, otpauthUri, spaced } from "@/lib/totp";
import { TWO_STEP_OFF, claimSecondStep, makeRecoveryCodes, seal, unseal } from "@/lib/two-step";

// My account (issue #67): every team member can change their own name and password.

type Result = { ok: true } | { ok: false; error: string };

export async function updateMyName(fd: FormData): Promise<Result> {
  const me = await requireAdmin();
  const p = z.string().trim().min(2, "Add your name").max(120).safeParse(fd.get("name"));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (p.data === me.name) return { ok: true };
  await db.admin.update({ where: { id: me.id }, data: { name: p.data } });
  await audit({ id: me.id, name: p.data }, "account.name", `Changed their name from ${me.name} to ${p.data}`, { type: "admin", id: me.id });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const PasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    password: z.string().min(12, "Use at least 12 characters for your new password.").max(200),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "The two new passwords don't match." })
  .refine((d) => d.password !== d.current, { message: "Choose a password you haven't used here before." });

/** Changes your password after checking the current one. Every other session is signed out; this one stays. */
export async function changeMyPassword(fd: FormData): Promise<Result> {
  const me = await requireAdmin();
  const p = PasswordSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const row = await db.admin.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
  if (!row || !(await bcrypt.compare(p.data.current, row.passwordHash))) return { ok: false, error: "Your current password isn't right." };
  await db.admin.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(p.data.password, 12), sessionsSince: new Date() } });
  await startSession(me);
  await audit(me, "account.password", "Changed their password", { type: "admin", id: me.id });
  return { ok: true };
}

/* ---------------- Two-step sign-in (issue #201) ---------------- */

const WRONG_CODE = "That code isn't right. Check the time on your phone is set automatically, then try the next code.";

/** Code checks from a signed-in account are limited too: 10 in 15 minutes. */
async function tooManyCodes(adminId: string) {
  return (await hit(`two-step:${adminId}`, 15 * 60)) > 10 ? "Too many attempts. Wait a while and try again." : null;
}

/** Step 1 of turning it on: a new key for the authenticator app. Nothing changes at sign-in until a code confirms it. */
export async function startTwoStep(): Promise<{ ok: true; key: string; uri: string } | { ok: false; error: string }> {
  const me = await requireAdmin();
  const row = await db.admin.findUnique({ where: { id: me.id }, select: { totpEnabledAt: true } });
  if (row?.totpEnabledAt) return { ok: false, error: "Two-step sign-in is already on." };
  const secret = newSecret();
  await db.admin.update({ where: { id: me.id }, data: { totpSecret: await seal(secret), totpLastStep: null } });
  return { ok: true, key: spaced(secret), uri: otpauthUri(secret, me.email) };
}

/** Step 2: a code from the app proves it has the key. Turns it on, signs out other devices and returns the recovery codes, shown once. */
export async function confirmTwoStep(fd: FormData): Promise<{ ok: true; codes: string[] } | { ok: false; error: string }> {
  const me = await requireAdmin();
  const limited = await tooManyCodes(me.id);
  if (limited) return { ok: false, error: limited };
  const row = await db.admin.findUnique({ where: { id: me.id }, select: { totpSecret: true, totpEnabledAt: true } });
  if (row?.totpEnabledAt) return { ok: false, error: "Two-step sign-in is already on." };
  const secret = row?.totpSecret ? await unseal(row.totpSecret) : null;
  if (!secret) return { ok: false, error: "Start again: the setup has expired." };
  const step = await matchCode(secret, String(fd.get("code") ?? ""));
  if (step === null) return { ok: false, error: WRONG_CODE };
  const { codes, hashes } = await makeRecoveryCodes();
  await db.admin.update({ where: { id: me.id }, data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: hashes, sessionsSince: new Date() } });
  await startSession(me);
  await audit(me, "account.two_step_on", "Turned on two-step sign-in", { type: "admin", id: me.id });
  revalidatePath("/admin", "layout");
  return { ok: true, codes };
}

/** A fresh set of recovery codes; the old ones stop working. Needs a code from the app. */
export async function renewRecoveryCodes(fd: FormData): Promise<{ ok: true; codes: string[] } | { ok: false; error: string }> {
  const me = await requireAdmin();
  const limited = await tooManyCodes(me.id);
  if (limited) return { ok: false, error: limited };
  const row = await db.admin.findUnique({ where: { id: me.id }, select: { id: true, totpSecret: true, totpEnabledAt: true, recoveryCodes: true } });
  if (!row?.totpEnabledAt) return { ok: false, error: "Two-step sign-in is off." };
  if (!(await claimSecondStep(row, String(fd.get("code") ?? ""), { recovery: false }))) return { ok: false, error: WRONG_CODE };
  const { codes, hashes } = await makeRecoveryCodes();
  await db.admin.update({ where: { id: me.id }, data: { recoveryCodes: hashes } });
  await audit(me, "account.recovery_codes", "Made new recovery codes", { type: "admin", id: me.id });
  revalidatePath("/admin/account");
  return { ok: true, codes };
}

/** Turns it off: needs the password and a code (from the app, or a recovery code). */
export async function turnOffTwoStep(fd: FormData): Promise<Result> {
  const me = await requireAdmin();
  const limited = await tooManyCodes(me.id);
  if (limited) return { ok: false, error: limited };
  const row = await db.admin.findUnique({ where: { id: me.id }, select: { id: true, passwordHash: true, totpSecret: true, totpEnabledAt: true, recoveryCodes: true } });
  if (!row?.totpEnabledAt) return { ok: true };
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.passwordHash))) return { ok: false, error: "Your password isn't right." };
  if (!(await claimSecondStep(row, String(fd.get("code") ?? "")))) return { ok: false, error: WRONG_CODE };
  await db.admin.update({ where: { id: me.id }, data: TWO_STEP_OFF });
  await audit(me, "account.two_step_off", "Turned off two-step sign-in", { type: "admin", id: me.id });
  revalidatePath("/admin", "layout");
  return { ok: true };
}
