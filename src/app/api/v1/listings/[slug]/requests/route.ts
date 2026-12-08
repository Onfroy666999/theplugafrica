import { badJson, created, isSlug, notFound, readJson, refused, senderOf, userRoute, withMine } from "@/lib/api";
import { createBusinessRequest } from "@/lib/requests-server";

/**
 * A request to a business through The Plug (issue #215). Body: { message, city, name?, phone?, email?, and where and
 * when: serviceMode?, area?, areaOther?, landmark?, meetingPlace?, preferredDate?, timeOfDay? }. Name, phone and
 * email default to the account's. Answers the PLG reference.
 */
export const POST = userRoute(async (req: Request, { params }: { params: Promise<{ slug: string }> }, user) => {
  const { slug } = await params;
  if (!isSlug(slug)) return notFound("That listing");
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await createBusinessRequest(slug, withMine(body, user), senderOf(user));
  return r.ok ? created({ ref: r.ref }) : refused(r);
});
