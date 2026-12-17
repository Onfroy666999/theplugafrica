import { badJson, callerId, fail, ok, readJson, route, tooMany, userOut } from "@/lib/api";
import { startAppSession } from "@/lib/app-auth";
import { appGoogleEnabled, checkAppIdToken } from "@/lib/google";
import { isMember } from "@/lib/membership";
import { hit, sha256 } from "@/lib/protect";
import { userFromGoogle } from "@/lib/users";

/**
 * Signing in from the app with Google (issue #229). Body: { idToken, device? }: the ID token the phone got from
 * Google's own sign-in. The account is the same one the website's Google sign-in and the email code use; the answer is
 * the same as /auth/verify's. 503 `unavailable` while Google sign-in is off.
 */
export const POST = route(async (req: Request) => {
  if (!appGoogleEnabled()) return fail(503, "unavailable", "Signing in with Google isn't available right now. Use your email instead.");
  const body = await readJson(req);
  if (!body) return badJson();
  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
  if (!idToken || idToken.length > 4096) return fail(400, "invalid", "Google didn't send what we need. Please try again.");
  if ((await hit(`api-google:${await callerId(req)}`, 15 * 60)) > 30) return tooMany(15 * 60, "Too many tries. Please wait a while, then try again.");

  const checked = await checkAppIdToken(idToken);
  if (!checked.ok) {
    console.error("App Google sign-in refused:", checked.reason);
    return fail(401, "google_refused", "We couldn't sign you in with Google. Please try again, or use your email.");
  }
  // Each Google token works once: a copied token can't open a second session.
  if ((await hit(`google-token:${await sha256(checked.tokenId)}`, 2 * 60 * 60)) > 1) return fail(401, "google_refused", "We couldn't sign you in with Google. Please try again, or use your email.");

  const user = await userFromGoogle(checked.profile);
  const device = typeof body.device === "string" ? body.device.trim().slice(0, 80) : null;
  const tokens = await startAppSession(user.id, device);
  return ok({ ...tokens, tokenType: "Bearer", user: userOut(user, await isMember(user.id)) }, { cache: false });
});
