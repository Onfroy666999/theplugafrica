import { badJson, callerId, fail, ok, readJson, route, tooMany } from "@/lib/api";
import { emailEnabled } from "@/lib/email";
import { hit, sha256 } from "@/lib/protect";
import { issueCode, sendCodeEmail } from "@/lib/users";
import { SignInEmailSchema } from "@/lib/validation";

/**
 * Step 1 of signing in from the app (issue #213): email a 6-digit code, the same as the website's. Body: { email }.
 * The answer is the same whether or not an account exists: the account is made when the code is used.
 */
export const POST = route(async (req: Request) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const parsed = SignInEmailSchema.safeParse(body.email);
  if (!parsed.success) return fail(400, "invalid", "Please enter a valid email address.");
  const email = parsed.data;
  // Per caller and per email address, so nobody can flood an inbox with codes. The email's count is shared with the
  // website's sign-in page.
  if ((await hit(`api-signin:${await callerId(req)}`, 60 * 60)) > 10) return tooMany(60 * 60, "You've asked for several codes in a short time. Please wait a while, then try again.");
  if ((await hit(`signin-email:${await sha256(email)}`, 60 * 60)) > 5) return tooMany(60 * 60, "We've sent several codes to this address in the last hour. Use the newest one, or try again later.");
  const code = await issueCode(email);
  if (!emailEnabled()) {
    // On a developer's computer without email, the code goes to the terminal instead.
    if (process.env.NODE_ENV !== "production") console.log(`[dev] sign-in code for ${email}: ${code}`);
    else return fail(503, "unavailable", "Signing in isn't available right now. Please try again later.");
  } else if (!(await sendCodeEmail(email, code))) return fail(503, "unavailable", "We couldn't send the code just now. Please try again in a minute.");
  return ok({ sent: true, email }, { cache: false });
});
