import "server-only";
import { requestEmailOf } from "./business-emails";
import { publicWhere } from "./data";
import { db } from "./db";
import { pushTo } from "./push";
import { isMember } from "./membership";
import { notifyBusinessRequest, notifyConcierge, notifyContactMessage, notifyReview } from "./notify";
import { limitFor } from "./protect";
import { BusinessRequestSchema, ConciergeSchema, ContactSchema, ReviewSchema, makeRef, parseDetails } from "./validation";

// What a customer sends: asking for a business's details, a request to a business, a concierge request, a review, a
// message to the team. One copy of each rule, used by the website's forms (src/app/actions.ts, which first checks the
// sender is a person) and by the API for the mobile apps (issue #215, where the sender is signed in).

/** Who is sending: what their limit is counted against, and their account when they have one. */
export type Sender = { limitId: string; userId?: string; visitorHash?: string };

/** `code` is for the API; the website shows `error`. */
export type Refused = { ok: false; error: string; code: "not_listed" | "concierge_only" | "invalid" | "limited" | "ref_unknown" | "ref_used" };
export type Sent = { ok: true; ref: string } | Refused;

const no = (code: Refused["code"], error: string): Refused => ({ ok: false, code, error });
const CONCIERGE_ONLY = "This business is reached through a Plug concierge. Send a concierge request from its page instead.";

/** "Contact this business": its details, with a reference that records the introduction. */
export async function revealContact(slug: string, by: Sender): Promise<{ ok: true; ref: string; contact: { phone?: string; whatsapp?: string; email?: string } } | Refused> {
  const b = await db.business.findFirst({ where: { slug, ...publicWhere() } });
  if (!b) return no("not_listed", "This business is no longer listed.");
  // Contact through the concierge only (issue #132): its details are never given out.
  if (b.mediated) return no("concierge_only", CONCIERGE_ONLY);
  if (await limitFor("reveal", by.limitId, 20)) return no("limited", "You've asked for several businesses' details in a short time. Please wait a while.");
  // Asking again for the same business within a day gives the same reference (issue #94), so review codes can't be
  // collected in bulk by revealing a business over and over.
  const same = by.visitorHash ? { visitorHash: by.visitorHash } : { userId: by.userId ?? "-" };
  const recent = await db.enquiry.findFirst({
    where: { businessId: b.id, kind: "contact", ...same, createdAt: { gt: new Date(Date.now() - 86_400_000) } },
    orderBy: { createdAt: "desc" },
    select: { ref: true },
  });
  const ref = recent?.ref ?? makeRef("PLG");
  if (!recent) {
    await db.enquiry.create({ data: { ref, businessId: b.id, userId: by.userId, visitorHash: by.visitorHash } });
    // The owner hears about it in the app (issue #227), unless they're looking at their own page.
    if (b.ownerId !== (by.userId ?? null)) await pushTo(b.ownerId, "leads", { title: "Someone asked for your details", body: `A customer took ${b.name}'s contact details on The Plug (${ref}). They may call you soon.`, url: "/leads" });
  }
  return { ok: true, ref, contact: { phone: b.phone ?? undefined, whatsapp: b.whatsapp ?? undefined, email: b.email ?? undefined } };
}

export async function createConciergeRequest(fields: Record<string, unknown>, by: Sender): Promise<Sent> {
  const parsed = ConciergeSchema.safeParse(fields);
  if (!parsed.success) return no("invalid", "Please fill in your name, phone and what you need.");
  const where = parseDetails(fields);
  if (!where.ok) return no("invalid", where.error);
  const d = parsed.data;
  const business = d.listing ? await db.business.findFirst({ where: { slug: d.listing, ...publicWhere() }, select: { id: true, name: true, kind: true, mediated: true, availability: true } }) : null;
  // Store the service name (not the slug) so the request still reads correctly if the service is renamed later.
  const service = d.service ? await db.service.findFirst({ where: { category: d.category, slug: d.service }, select: { name: true } }) : null;
  const over = await limitFor("concierge", by.limitId);
  if (over) return no("limited", over);
  const ref = makeRef("CNC");
  const fromMember = by.userId ? await isMember(by.userId) : false;
  await db.conciergeRequest.create({
    data: { ref, name: d.name, phone: d.phone, email: d.email, city: d.city, category: d.category, service: service?.name, details: d.details, timing: d.when, businessId: business?.id, userId: by.userId, fromMember, ...where.data },
  });
  notifyConcierge({
    ref, name: d.name, phone: d.phone, email: d.email, category: d.category, service: service?.name, details: d.details, timing: d.when, city: d.city, member: fromMember,
    // The business they asked about, so the concierge can start straight away (issue #132).
    business: business ? { name: business.name, kind: business.kind, mediated: business.mediated, availability: business.availability } : undefined,
    ...where.data,
  });
  return { ok: true, ref };
}

/** "Send a request through The Plug" on a listing (issue #50): stored as an enquiry with the sender's details. */
export async function createBusinessRequest(slug: string, fields: Record<string, unknown>, by: Sender): Promise<Sent> {
  const b = await db.business.findFirst({ where: { slug, ...publicWhere() }, select: { id: true, name: true, email: true, mediated: true, requestEmail: true, ownerId: true, owner: { select: { email: true } } } });
  if (!b) return no("not_listed", "This business is no longer listed.");
  if (b.mediated) return no("concierge_only", CONCIERGE_ONLY);
  const parsed = BusinessRequestSchema.safeParse(fields);
  if (!parsed.success) return no("invalid", "Please add your name, phone number and a sentence about what you need.");
  const where = parseDetails(fields);
  if (!where.ok) return no("invalid", where.error);
  const d = parsed.data;
  const over = await limitFor("request", by.limitId);
  if (over) return no("limited", over);
  const ref = makeRef("PLG");
  await db.enquiry.create({
    data: { ref, businessId: b.id, userId: by.userId, kind: "request", name: d.name, phone: d.phone, email: d.email, city: d.city, message: d.message, ...where.data },
  });
  await pushTo(b.ownerId, "leads", { title: `New request from ${d.name.split(" ")[0]}`, body: d.message.slice(0, 140), url: "/leads" });
  notifyBusinessRequest({ ref, name: d.name, phone: d.phone, email: d.email, message: d.message, city: d.city, business: { name: b.name, email: requestEmailOf(b) }, ...where.data });
  return { ok: true, ref };
}

/** Contact page (issue #29): a general message for The Plug team. */
export async function createContactMessage(fields: Record<string, unknown>, by: Sender): Promise<Sent> {
  const parsed = ContactSchema.safeParse(fields);
  if (!parsed.success) {
    const custom = parsed.error.issues.find((i) => i.code === "custom");
    return no("invalid", custom?.message ?? "Please add your name, a way to reply, and a message of at least a sentence.");
  }
  const d = parsed.data;
  const over = await limitFor("contact", by.limitId);
  if (over) return no("limited", over);
  const ref = makeRef("MSG");
  await db.contactMessage.create({ data: { ref, name: d.name, email: d.email, phone: d.phone, topic: d.topic, message: d.message } });
  notifyContactMessage({ ref, name: d.name, email: d.email, phone: d.phone, topic: d.topic, message: d.message });
  return { ok: true, ref };
}

/**
 * A review of a business (issue #14). It needs a reference code from contacting that business through The Plug (or a
 * concierge request about it), allows one review per code, and stays hidden until the team approves it.
 */
export async function createReview(slug: string, fields: Record<string, unknown>, by: Sender): Promise<Sent> {
  const b = await db.business.findFirst({ where: { slug, ...publicWhere(), isExample: false }, select: { id: true, name: true } });
  if (!b) return no("not_listed", "Reviews aren't open for this listing.");
  const parsed = ReviewSchema.safeParse(fields);
  if (!parsed.success) return no("invalid", parsed.error.issues[0].message);
  const d = parsed.data;
  // Counted before the reference is checked, so codes can't be guessed at speed.
  const over = await limitFor("review", by.limitId);
  if (over) return no("limited", over);
  const [enquiry, concierge] = await Promise.all([
    db.enquiry.findFirst({ where: { ref: d.ref, businessId: b.id }, select: { id: true } }),
    db.conciergeRequest.findFirst({ where: { ref: d.ref, businessId: b.id }, select: { id: true } }),
  ]);
  if (!enquiry && !concierge) return no("ref_unknown", `We couldn't find that reference for ${b.name}. It's the code you were shown when you contacted them through The Plug.`);
  if (await db.review.findUnique({ where: { ref: d.ref }, select: { id: true } })) return no("ref_used", "A review has already been sent with this reference.");
  await db.review.create({ data: { businessId: b.id, ref: d.ref, name: d.name, rating: d.rating, body: d.body, tags: d.tags } });
  notifyReview({ business: b.name, name: d.name, rating: d.rating, body: d.body, tags: d.tags, ref: d.ref });
  return { ok: true, ref: d.ref };
}
