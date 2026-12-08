import { badJson, created, readJson, refused, senderOf, userRoute, withMine } from "@/lib/api";
import { createConciergeRequest } from "@/lib/requests-server";

/**
 * A concierge request (issue #215). Body: { category, city, details, when, name?, phone?, email?, service? (a service
 * slug), listing? (a business's slug, when asking about one), and where and when as for a request to a business }.
 * Name, phone and email default to the account's. Answers the CNC reference.
 */
export const POST = userRoute(async (req: Request, _ctx: unknown, user) => {
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await createConciergeRequest(withMine(body, user), senderOf(user));
  return r.ok ? created({ ref: r.ref }) : refused(r);
});
