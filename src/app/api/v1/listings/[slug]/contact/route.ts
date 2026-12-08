import { created, isSlug, notFound, refused, senderOf, userRoute } from "@/lib/api";
import { revealContact } from "@/lib/requests-server";

/**
 * "Contact this business" (issue #215): its phone, WhatsApp and email, with a PLG reference to quote, recorded as an
 * enquiry so the business can be told the customer came through The Plug. The only place a business's details are
 * given out, and only to a signed-in person, 20 businesses an hour. Asking again within a day gives the same reference.
 * 409 `concierge_only`: this business is reached through a concierge request instead.
 */
export const POST = userRoute(async (_req: Request, { params }: { params: Promise<{ slug: string }> }, user) => {
  const { slug } = await params;
  if (!isSlug(slug)) return notFound("That listing");
  const r = await revealContact(slug, senderOf(user));
  if (!r.ok) return refused(r);
  return created({
    ref: r.ref,
    contact: { phone: r.contact.phone ?? null, whatsapp: r.contact.whatsapp ?? null, email: r.contact.email ?? null },
    disclaimer: "The Plug Africa is a directory. It doesn't handle payments or guarantee outcomes. Check a business's credentials before you pay.",
  });
});
