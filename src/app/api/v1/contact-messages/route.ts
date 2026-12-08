import { badJson, created, readJson, refused, senderOf, userRoute, withMine } from "@/lib/api";
import { createContactMessage } from "@/lib/requests-server";

/** A message to The Plug's team (issue #215). Body: { topic, message, name?, phone?, email? }. Answers the MSG reference. */
export const POST = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await createContactMessage(withMine(body, user), senderOf(user));
  return r.ok ? created({ ref: r.ref }) : refused(r);
});
