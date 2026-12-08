import { badJson, fail, ok, readJson, route } from "@/lib/api";
import { refreshAppSession } from "@/lib/app-auth";

/**
 * A new access token for the app (issue #213), when the old one has run out. Body: { refreshToken }.
 * 401 means the session has ended (signed out, account deleted, or unused for too long): show the sign-in screen.
 */
export const POST = route(async (req: Request) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const tokens = typeof body.refreshToken === "string" ? await refreshAppSession(body.refreshToken) : null;
  if (!tokens) return fail(401, "sign_in_required", "Your session has ended. Please sign in again.");
  return ok({ ...tokens, tokenType: "Bearer" }, { cache: false });
});
