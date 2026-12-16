import { badJson, fail, ok, readJson, userRoute } from "@/lib/api";
import { getSettings, saveSettings } from "@/lib/app-settings";

/** The signed-in person's app settings (issue #227): city, interests and notification choices. */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) => ok({ settings: await getSettings(user.id) }));

/**
 * Changes some of them. Body: { city?, interests?, notifications?: { kinds?: { replies: false, ... }, quiet?: { on, from, until } } }.
 * Anything left out stays as it is.
 */
export const PATCH = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await saveSettings(user.id, body);
  if (!r.ok) return fail(400, "invalid", r.error);
  return ok({ settings: r.settings });
});
