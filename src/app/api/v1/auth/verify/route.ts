import { badJson, callerId, fail, ok, readJson, route, tooMany, userOut } from "@/lib/api";
import { startAppSession } from "@/lib/app-auth";
import { db } from "@/lib/db";
import { isMember } from "@/lib/membership";
import { hit } from "@/lib/protect";
import { CODE_LENGTH, cleanCode } from "@/lib/signin-code";
import { checkCode } from "@/lib/users";
import { SignInEmailSchema } from "@/lib/validation";

/**
 * Step 2 of signing in from the app (issue #213): check the code, make the account if it's new, and give the app its
 * tokens. Body: { email, code, device? }. A code works once, for 10 minutes, with 5 tries.
 */
export const POST = route(async (req: Request) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const email = SignInEmailSchema.safeParse(body.email);
  const code = cleanCode(body.code);
  if (!email.success || code.length !== CODE_LENGTH) return fail(400, "invalid", `Enter the ${CODE_LENGTH}-digit code from the email.`);
  // On top of the five tries each code allows: one caller can't work through many addresses.
  if ((await hit(`api-verify:${await callerId(req)}`, 15 * 60)) > 30) return tooMany(15 * 60, "Too many tries. Please wait a while, then try again.");
  const r = await checkCode(email.data, code);
  if (!r.ok) {
    if (r.reason === "expired") return fail(400, "code_expired", "That code has expired, or a newer one was sent. Ask for a new code.");
    if (r.reason === "locked" || r.left <= 0) return fail(400, "code_locked", "Too many wrong tries. Ask for a new code.");
    return fail(400, "code_wrong", `That code isn't right. ${r.left} ${r.left === 1 ? "try" : "tries"} left.`);
  }
  const now = new Date();
  const user = await db.user.upsert({ where: { email: email.data }, create: { email: email.data, lastSignInAt: now, lastSignInWith: "email" }, update: { lastSignInAt: now, lastSignInWith: "email" } });
  const device = typeof body.device === "string" ? body.device.trim().slice(0, 80) : null;
  const tokens = await startAppSession(user.id, device);
  return ok({ ...tokens, tokenType: "Bearer", user: userOut(user, await isMember(user.id)) }, { cache: false });
});
