import { cardOut, isSlug, itemOut, notFound, ok, route } from "@/lib/api";
import { getPublicListing } from "@/lib/data";
import { toCardListing } from "@/lib/listings";
import { itemKind } from "@/lib/sale-items";
import { getPublicItem } from "@/lib/sale-items-server";

/** One item for sale (issue #209), with every photo, its key facts, the "before you pay" advice and its seller. */
export const GET = route(async (_: Request, { params }: { params: Promise<{ slug: string; id: string }> }) => {
  const { slug, id } = await params;
  if (!isSlug(slug) || !/^[a-z0-9]{1,40}$/i.test(id)) return notFound("That item");
  const [found, seller] = await Promise.all([getPublicItem(slug, id), getPublicListing(slug)]);
  if (!found || !seller || !itemKind(found.item.kind)) return notFound("That item");
  return ok({ item: itemOut(found.item, { full: true, listingSlug: slug }), tips: itemKind(found.item.kind)!.tips, seller: cardOut(toCardListing(seller)) });
});
