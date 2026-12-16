import { badJson, fail, ok, readJson, userRoute } from "@/lib/api";
import { forgetDevice, registerDevice } from "@/lib/app-settings";

/** This phone gets the signed-in person's push notifications (issue #227). Body: { token: "ExponentPushToken[...]", platform: "ios" | "android" }. */
export const POST = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await registerDevice(user.id, body.token, body.platform);
  if (!r.ok) return fail(400, "invalid", r.error);
  return ok({ registered: true });
});

/** Signing out on this phone: it stops getting their pushes. Body: { token }. */
export const DELETE = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  await forgetDevice(user.id, body.token);
  return ok({ removed: true });
});
