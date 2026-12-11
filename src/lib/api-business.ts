import "server-only";
import { fail, ok, userRoute } from "./api";
import { availabilityOf } from "./availability";
import type { BusinessDeal, Lead } from "./business-dashboard";
import { onboarding } from "./business-owner";
import { parseImages } from "./data";
import { OVERDUE_DAYS, feeStatusLabel, isOverdue, percentLabel } from "./fees";
import { leadStateLabel } from "./lead-states";
import { ghs } from "./prices";
import { ownerOf, type Owner, type OwnerResult } from "./owner-server";
import { REVIEW_TAGS } from "./review-tags";
import { GOOD_PHOTO_COUNT, MAX_ITEM_PHOTOS, arrivalLabel, itemSpecs, quickFields, type ItemKind, type SaleItemView } from "./sale-items";
import { abs } from "./site";

// The apps' business mode (issue #221): what an owner sees and does, under /api/v1/business. The same rules as the
// dashboard at /business: the business comes from the signed-in person, never from the request, and nothing about a
// customer beyond their name ever leaves the server (no phone, no email). Shapes are a contract like the rest of v1:
// add fields freely, never rename or remove one.

/**
 * A route for business owners. Signed out: 401, as for every signed-in route. Signed in without a business: 404
 * `not_an_owner`, which the app reads as "no business mode for this person".
 */
export function ownerRoute<C>(handler: (req: Request, ctx: C, owner: Owner) => Response | Promise<Response>) {
  return userRoute<C>(async (req, ctx, user) => {
    const owner = await ownerOf(user);
    if (!owner) return fail(404, "not_an_owner", "This account doesn't own a business on The Plug.");
    return handler(req, ctx, owner);
  });
}

/** An owner action's answer: 200 `{ ok: true }` (plus extras), or 422 `invalid` with the reason and the field it's about. */
export function ownerAnswer(r: OwnerResult & Record<string, unknown>) {
  if (r.ok) return ok(r, { cache: false });
  const res = fail(422, "invalid", r.error);
  // The field goes alongside the message, so the app can mark the right input.
  return r.field ? new Response(JSON.stringify({ error: { code: "invalid", message: r.error, field: r.field } }), { status: 422, headers: res.headers }) : res;
}

const money = (pesewas: number) => ({ pesewas, currency: "GHS", text: ghs(pesewas) });
const STATUS_LABEL: Record<string, string> = { draft: "Not on the site yet", in_review: "On the site, being checked", verified: "Verified by The Plug", hidden: "Hidden from the site" };

/** The owner's business, for the switch card, the Today header and the menu. */
export function businessOut(o: Owner, extra: { completeness: { percent: number; next: { key: string; label: string; hint: string } | null }; listingFee: string }) {
  const b = o.business;
  const steps = onboarding(b);
  const image = parseImages(b.images)[0];
  const a = availabilityOf(b.availability);
  return {
    id: b.id,
    slug: b.slug,
    name: b.name,
    category: b.category,
    kind: b.kind,
    city: b.city,
    area: b.area,
    image: image ? abs(image) : null,
    status: b.status,
    statusLabel: STATUS_LABEL[b.status] ?? b.status,
    verified: b.status === "verified",
    live: ["in_review", "verified"].includes(b.status),
    isExample: b.isExample,
    rating: b.reviewCount ? b.rating : null,
    reviewCount: b.reviewCount,
    availability: { value: a.value, label: a.label, short: a.short },
    completeness: extra.completeness,
    listingFee: extra.listingFee,
    onboarding: { done: steps.done, total: steps.total, steps: steps.steps },
    url: abs(`/listing/${b.slug}`),
    // Pages the apps open on the website: editing the page, prices, paying and settings stay there for now.
    links: { dashboard: abs("/business"), page: abs("/business/listing"), prices: abs("/business/prices"), fees: abs("/business/fees"), settings: abs("/business/settings") },
  };
}

export function leadOut(l: Lead) {
  return {
    id: l.id,
    ref: l.ref,
    via: l.via,
    name: l.name,
    summary: l.summary,
    when: l.when,
    createdAt: l.createdAt.toISOString(),
    state: l.state,
    stateLabel: leadStateLabel(l.state),
    canRecord: l.canRecord,
    canQuote: l.canQuote,
    // Only enquiries can be marked replied or closed; the concierge keeps its own requests up to date.
    canSetState: l.via !== "concierge",
    quote: l.quote && { id: l.quote.id, ref: l.quote.ref, status: l.quote.status, description: l.quote.description, price: money(l.quote.pricePesewas), validUntil: l.quote.validUntil.toISOString() },
    deal: l.deal && { value: money(l.deal.valuePesewas), customerStatus: l.deal.customerStatus, businessStatus: l.deal.businessStatus },
  };
}

const firstName = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] || "Your customer";

export function dealOut(d: BusinessDeal) {
  const fee = d.fees[0] ?? null;
  const dueBy = fee?.sentAt ? new Date(fee.sentAt.getTime() + OVERDUE_DAYS * 86_400_000) : null;
  return {
    id: d.id,
    kind: d.kind,
    source: d.source,
    ref: d.enquiry?.ref ?? d.request?.ref ?? null,
    description: d.description,
    value: money(d.valuePesewas),
    customerName: firstName(d.customerName),
    customerStatus: d.customerStatus,
    businessStatus: d.businessStatus,
    recordedByBusiness: d.recordedByBusiness,
    contactedAt: d.enquiry?.createdAt.toISOString() ?? null,
    createdAt: d.createdAt.toISOString(),
    // What The Plug's fee would be, shown before the business confirms; `fee` is the real one once it exists.
    rate: { basisPoints: d.businessRate, label: percentLabel(d.businessRate) },
    feeWouldBe: money(Math.round((d.valuePesewas * d.businessRate) / 10_000)),
    fee: fee && {
      ref: fee.ref,
      amount: money(fee.amountPesewas),
      status: fee.status,
      statusLabel: feeStatusLabel(fee.status),
      overdue: isOverdue(fee),
      dueBy: dueBy?.toISOString() ?? null,
      paidAt: fee.paidAt?.toISOString() ?? null,
      // The business's own pay link, the same one it was emailed; paying happens on the website.
      payUrl: fee.status === "due" ? abs(`/pay/${fee.token}`) : null,
    },
  };
}

const TAG_LABEL = new Map<string, string>(REVIEW_TAGS.map((t) => [t.key, t.label]));

export function ownerReviewOut(r: { id: string; name: string; rating: number; body: string; tags: string[]; response: string | null; createdAt: Date }) {
  return {
    id: r.id,
    name: r.name,
    rating: r.rating,
    body: r.body || null,
    tags: r.tags.filter((k) => TAG_LABEL.has(k)).map((k) => ({ key: k, label: TAG_LABEL.get(k)! })),
    response: r.response,
    createdAt: r.createdAt.toISOString(),
  };
}

// ---- Stock (#224): items for sale, for every seller (cars, phones, furniture and any kind added to ITEM_KINDS) ----

const ITEM_STATUS_LABEL: Record<string, string> = { shown: "Shown", arriving: "Arriving", sold: "Sold", hidden: "Hidden" };

/** A photo the owner uploaded: `path` is what to send back when saving an item, `url` is what to show. */
export const photoOut = (path: string) => ({ path, url: abs(path) });

/** A kind of item the business sells, with everything the app needs to build its forms (the website builds them from the same list). */
export function kindOut(k: ItemKind) {
  const quick = new Set(quickFields(k).map((f) => f.key));
  return {
    key: k.key,
    one: k.one,
    many: k.many,
    title: k.title,
    fields: k.fields.map((f) => ({
      key: f.key,
      label: f.label,
      kind: f.kind,
      required: Boolean(f.required),
      // Asked when adding an item quickly; the rest can wait.
      quick: quick.has(f.key),
      ...((f.kind === "choice" || f.kind === "multi") && { options: f.options }),
      ...(f.kind === "number" && { unit: f.unit ?? null, min: f.min ?? null, max: f.max ?? null }),
      ...(f.kind === "text" && { max: f.max ?? null }),
      ...(f.kind === "yesno" && { yes: f.yes ?? null }),
      hint: f.hint ?? null,
    })),
    // The guided photos, in order; the first is the cover.
    shots: k.shots,
    photoHint: k.photoHint,
    maxPhotos: MAX_ITEM_PHOTOS,
    goodPhotos: GOOD_PHOTO_COUNT,
  };
}

/** One of the owner's items. Includes hidden and sold ones, and whether "Still for sale?" is waiting for an answer. */
export function ownerItemOut(i: SaleItemView, slug: string) {
  return {
    id: i.id,
    kind: i.kind,
    title: i.title,
    specs: itemSpecs(i),
    status: i.status,
    statusLabel: i.status === "arriving" ? (arrivalLabel(i) ?? "Arriving") : (ITEM_STATUS_LABEL[i.status] ?? i.status),
    arrivesOn: i.arrivesOn ? i.arrivesOn.slice(0, 10) : null,
    price: money(i.pricePesewas),
    was: i.wasPesewas ? money(i.wasPesewas) : null,
    details: i.details,
    about: i.about,
    photos: i.images.map(photoOut),
    image: i.images[0] ? abs(i.images[0]) : null,
    stillForSale: Boolean(i.asked),
    createdAt: i.createdAt,
    // Its public page, while it's on show.
    url: ["shown", "arriving"].includes(i.status) ? abs(`/listing/${slug}/item/${i.id}`) : null,
  };
}
