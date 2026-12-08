import { badJson, created, isSlug, notFound, readJson, refused, senderOf, userRoute } from "@/lib/api";
import { createReview } from "@/lib/requests-server";

/**
 * A review (issue #215). Body: { ref, rating (1 to 5), body, name? }. `ref` is the PLG or CNC reference from
 * contacting this business through The Plug; one review per reference. It shows after the team approves it.
 */
export const POST = userRoute(async (req: Request, { params }: { params: Promise<{ slug: string }> }, user) => {
  const { slug } = await params;
  if (!isSlug(slug)) return notFound("That listing");
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await createReview(slug, { ...body, name: body.name ?? user.name ?? undefined }, senderOf(user));
  return r.ok ? created({ ref: r.ref, status: "awaiting_approval" }) : refused(r);
});
