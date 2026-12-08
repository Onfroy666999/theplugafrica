import { badJson, fail, ok, readJson, userOut, userRoute } from "@/lib/api";
import { deleteUser } from "@/lib/account-server";
import { db } from "@/lib/db";
import { isMember } from "@/lib/membership";
import { ProfileSchema } from "@/lib/validation";

/** The signed-in person's own details (issue #213). */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) => ok({ user: userOut(user, await isMember(user.id)) }));

/** Changes their name or phone number. Body: { name?, phone? }; a field left out stays as it is, "" clears it. */
export const PATCH = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const parsed = ProfileSchema.safeParse({ name: body.name ?? user.name ?? undefined, phone: body.phone ?? user.phone ?? undefined });
  if (!parsed.success) return fail(400, "invalid", "Please keep your name under 80 characters and your phone number under 40.");
  const u = await db.user.update({ where: { id: user.id }, data: parsed.data });
  return ok({ user: userOut(u, await isMember(u.id)) });
});

/**
 * Deletes the account for good, as on the website. Body: { confirm: "DELETE" }, so it can't happen by accident.
 * 409 when a membership couldn't be cancelled first: nothing was deleted, try again later.
 */
export const DELETE = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (String(body?.confirm ?? "").trim().toLowerCase() !== "delete") return fail(400, "confirm_needed", 'Send { "confirm": "DELETE" } to delete the account.');
  const gone = await deleteUser(user);
  if (!gone.ok) return fail(409, "not_deleted", gone.error);
  return ok({ deleted: true });
});
