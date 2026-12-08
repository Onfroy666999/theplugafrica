import { ok, readJson, route } from "@/lib/api";
import { appUser, endAppSession, endAppSessionByToken } from "@/lib/app-auth";

/**
 * Signs this device out (issue #213), by its access token or, when that has expired, its refresh token
 * (body: { refreshToken }). Always answers the same: there is nothing to learn from trying tokens here.
 */
export const POST = route(async (req: Request) => {
  const user = await appUser(req);
  if (user) await endAppSession(user.sessionId);
  const body = await readJson(req);
  if (typeof body?.refreshToken === "string") await endAppSessionByToken(body.refreshToken);
  return ok({ signedOut: true }, { cache: false });
});
