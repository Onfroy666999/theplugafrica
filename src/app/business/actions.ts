"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AGREEMENT_VERSION, agreementHash } from "@/lib/agreement";
import { ownedBusiness, onboarding } from "@/lib/business-owner";
import { db } from "@/lib/db";
import { LISTING_CATS, isConciergeCat, listsBusinesses } from "@/lib/directory";
import { notifyOnboardingReady, notifyTeam } from "@/lib/notify";
import { storePhotos } from "@/lib/photo-upload";
import { hit } from "@/lib/protect";
import { isAllowedPhoto } from "@/lib/storage";
import { getUser } from "@/lib/users";
import { createDeal, feeForEmail, sendDealThanks, sendFeeEmail } from "@/lib/fee-server";
import { businessRate, parseCedis } from "@/lib/fees";
import { canStartListingFee, getListingFee } from "@/lib/listing-fee";
import { formatGhs } from "@/lib/membership-plan";
import { disableSubscription, initializeSubscription, listingFeeReady, listingPlanCode, manageLink } from "@/lib/paystack";
import { abs } from "@/lib/site";
import { respondToReportedDeal } from "@/lib/follow-ups";
import { setUpPayouts } from "@/lib/split-payments";
import { AVAILABILITY } from "@/lib/availability";
import { saveDetails, savePractical, savePriceList, type ExtrasResult } from "@/lib/listing-extras";
import { QUOTE_DAYS, customerEmailOf, sendQuoteEmail } from "@/lib/quotes";
import { token as randomToken } from "@/lib/fee-server";
import { makeRef } from "@/lib/validation";
import { deleteItem, saveItem, setItemStatus, type ItemResult } from "@/lib/sale-items-server";

// The business owner's side of getting listed (issue #154). Every action checks, on the server, that the signed-in
// visitor owns the business; nothing here can touch another business.

type Result = { ok: true } | { ok: false; error: string; field?: string };

async function owner() {
  const user = await getUser();
  if (!user) return null;
  const business = await ownedBusiness(user);
  return business ? { user, business } : null;
}
const GONE = { ok: false as const, error: "Your session has ended. Please sign in again." };

/** The checks the team ticks off once they've seen each emailed document (decided 2 Dec 2026: no uploads). */
const CHECKS = ["Business registration certificate", "Owner's ID (Ghana Card or passport)", "Tax Identification Number (TIN)", "Proof of business address", "Licence or permit for the trade, if needed"];

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 70);

/**
 * "Start getting listed": the waitlist link, opened by the person who applied, signed in with the same email. Creates
 * their business as a draft (off the site) and makes them its owner. Opening the link again just takes them back.
 */
export async function startOnboarding(token: string): Promise<Result> {
  const user = await getUser();
  if (!user) return GONE;
  const entry = await db.waitlistEntry.findUnique({ where: { onboardToken: String(token) } });
  if (!entry) return { ok: false, error: "This link isn't valid any more. Ask us for a new one at hello@theplugafrica.org." };
  if (!entry.email || entry.email.toLowerCase() !== user.email.toLowerCase())
    return { ok: false, error: `This link was sent to ${entry.email ?? "the email on your application"}. Sign in with that email to continue.` };
  const mine = await ownedBusiness(user);
  if (mine) return mine.id === entry.businessId ? { ok: true } : { ok: false, error: "Your account already manages a business. Contact us to add another." };
  if (entry.businessId) return { ok: false, error: "This business is already being set up by someone else. Contact us if that's wrong." };

  const category = LISTING_CATS.some((c) => c.key === entry.category) ? entry.category : "special-services";
  let slug = slugify(entry.businessName) || "business";
  if (await db.business.findUnique({ where: { slug }, select: { id: true } })) slug = `${slug}-${entry.ref.slice(-4).toLowerCase()}`;
  await db.$transaction(async (tx) => {
    const b = await tx.business.create({
      data: {
        slug, name: entry.businessName, category, city: entry.city, kind: "", area: "", blurb: "", about: "", status: "draft",
        phone: entry.phone, email: entry.email, ownerId: user.id, mediated: isConciergeCat(category),
        credentials: { create: CHECKS.map((label, i) => ({ label, state: "pending", position: i })) },
      },
    });
    await tx.waitlistEntry.update({ where: { id: entry.id }, data: { businessId: b.id, status: entry.status === "new" ? "contacted" : entry.status } });
  });
  notifyTeam(`${entry.businessName} started getting listed`, `${user.email} opened their link and is setting up ${entry.businessName} (${entry.ref}).`, "/admin/waitlist");
  return { ok: true };
}

/** "I've emailed my documents." */
export async function markDocumentsSent(): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  if (!o.business.documentsSentAt) {
    const b = await db.business.update({ where: { id: o.business.id }, data: { documentsSentAt: new Date() }, include: { credentials: true } });
    notifyTeam(`Documents on the way: ${b.name}`, `${o.user.email} says they've emailed their documents for ${b.name}. Check hello@ and mark each check in the admin.`, `/admin/businesses/${b.id}`);
    await afterStep(o.user.email, b);
  }
  revalidatePath("/business");
  return { ok: true };
}

const SignSchema = z.object({
  name: z.string().trim().min(3, "Type your full name to sign.").max(120),
  agree: z.literal("on", { message: "Tick the box to say you agree." }),
});

/** Signs the business agreement: the typed name, when, from where, and a fingerprint of the exact text. */
export async function signAgreement(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  if (o.business.agreementSignedAt) return { ok: true };
  const parsed = SignSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const h = await headers();
  const b = await db.business.update({
    where: { id: o.business.id },
    data: {
      agreementVersion: AGREEMENT_VERSION,
      agreementHash: await agreementHash(),
      agreementSignedAt: new Date(),
      agreementSignedName: parsed.data.name,
      agreementSignedIp: (h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim().slice(0, 64) || null,
      agreementUserAgent: (h.get("user-agent") ?? "").slice(0, 300) || null,
    },
    include: { credentials: true },
  });
  notifyTeam(`Agreement signed: ${b.name}`, `${parsed.data.name} signed The Plug's business agreement (version ${AGREEMENT_VERSION}) for ${b.name}.`, `/admin/businesses/${b.id}`);
  await afterStep(o.user.email, b);
  revalidatePath("/business");
  return { ok: true };
}

/** Once the documents are sent and the agreement signed: the summary email with the link to build the listing. */
async function afterStep(email: string, b: { id: string; name: string; documentsSentAt: Date | null; agreementSignedAt: Date | null; agreementSignedName: string | null; agreementVersion: string | null }) {
  if (!b.documentsSentAt || !b.agreementSignedAt) return;
  notifyOnboardingReady({ email, business: b.name, signedBy: b.agreementSignedName ?? "", signedAt: b.agreementSignedAt, version: b.agreementVersion ?? AGREEMENT_VERSION });
}

const ListingSchema = z.object({
  name: z.string().trim().min(2, "Add your business name.").max(160),
  kind: z.string().trim().min(2, "Say what kind of business it is, for example \"Cleaning company\".").max(80),
  city: z.string().trim().min(2, "Add your city.").max(60),
  area: z.string().trim().min(2, "Add your area or neighbourhood.").max(80),
  blurb: z.string().trim().min(10, "Add a one-line summary customers see on cards.").max(200),
  about: z.string().trim().min(40, "Describe what you offer in a few sentences (at least 40 characters).").max(4000),
  price: z.string().trim().max(80).default("Price on request"),
  responds: z.string().trim().max(80).default("Usually replies within a day"),
  languages: z.string().trim().max(120).default("English"),
  phone: z.string().trim().min(6, "Add a phone number customers can call.").max(40),
  whatsapp: z.string().trim().max(40).optional().transform((v) => v || null),
  email: z.union([z.literal(""), z.email("Check the email address.")]).optional().transform((v) => v || null),
  images: z.string().transform((s, ctx) => {
    try {
      const v = JSON.parse(s);
      if (Array.isArray(v) && v.length <= 12 && v.every((x) => typeof x === "string" && isAllowedPhoto(x))) return v as string[];
    } catch {}
    ctx.addIssue({ code: "custom", message: "The photos are invalid. Upload them again." });
    return z.NEVER;
  }),
  services: z.string().default("[]").transform((s, ctx) => {
    try {
      return z.array(z.string().min(1).max(40)).max(30).parse(JSON.parse(s));
    } catch {}
    ctx.addIssue({ code: "custom", message: "The services are invalid." });
    return z.NEVER;
  }),
  submit: z.string().optional(),
});

/**
 * The owner's listing: their details, services and their own photos. "Submit" (once the documents are sent and the
 * agreement signed) puts it on the site as In review; the team verifies it. A verified business's edits go live.
 */
export async function saveOwnerListing(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const parsed = ListingSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const { images, services: serviceIds, submit, ...d } = parsed.data;
  const b = o.business;
  const chosen = await db.service.findMany({ where: { id: { in: serviceIds }, category: b.category }, select: { id: true, slug: true } });
  if (chosen.length !== serviceIds.length || chosen.some((s) => !listsBusinesses(b.category, s.slug))) return { ok: false, error: "Choose services from your category.", field: "services" };

  const wantsReview = submit === "1" && b.status === "draft";
  if (wantsReview) {
    const step = onboarding(b);
    if (!step.canBuildListing) return { ok: false, error: "Email your documents and sign the agreement first." };
    if (!images.length) return { ok: false, error: "Add at least one photo of your own business or work.", field: "images" };
    if (!chosen.length && (await db.service.count({ where: { category: b.category, visible: true } })) > 0) return { ok: false, error: "Choose at least one service, so customers can find you.", field: "services" };
  }
  await db.business.update({
    where: { id: b.id },
    data: {
      ...d,
      images: JSON.stringify(images),
      services: { set: chosen.map((s) => ({ id: s.id })) },
      ...(wantsReview && { status: "in_review", submittedAt: new Date() }),
    },
  });
  if (wantsReview) notifyTeam(`Listing submitted: ${d.name}`, `${d.name} finished its listing. It now shows on the site as In review. Check its documents and verify it.`, `/admin/businesses/${b.id}`);
  revalidatePath("/business");
  revalidatePath(`/listing/${b.slug}`);
  return { ok: true };
}

/** Photo uploads for the owner's own listing, with the admin's checks; a few per hour per owner. */
export async function uploadOwnerPhotos(fd: FormData): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  const o = await owner();
  if (!o) return { ok: false, error: "Your session has ended. Please sign in again." };
  if ((await hit(`owner-photos:${o.business.id}`, 3600)) > 30) return { ok: false, error: "You've uploaded a lot of photos in the last hour. Please try again later." };
  return storePhotos(fd.getAll("files"));
}

// ---- The dashboard (issue #156) ----

const DealSchema = z.object({
  enquiryId: z.string().trim().min(1).max(40),
  description: z.string().trim().min(3, "Say what the deal is for.").max(200),
  value: z.string().trim().min(1, "Enter the agreed price.").max(30),
});

export type OwnDealResult = { ok: true; fee: string; thanked: boolean } | { ok: false; error: string; field?: string };

/**
 * The business records a deal with a customer who reached it through The Plug (a PLG- reference). Only the business
 * pays The Plug's fee on a direct deal (#144). The customer is emailed the summary to confirm, or to report an issue.
 */
export async function recordOwnDeal(fd: FormData): Promise<OwnDealResult> {
  const o = await owner();
  if (!o) return GONE;
  const b = o.business;
  if (!["in_review", "verified"].includes(b.status)) return { ok: false, error: "You can record deals once your listing is on the site." };
  const parsed = DealSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const value = parseCedis(parsed.data.value);
  if (!value) return { ok: false, error: "Enter the agreed price in cedis, for example 12000 or 12,000.50.", field: "value" };
  const enquiry = await db.enquiry.findFirst({
    where: { id: parsed.data.enquiryId, businessId: b.id },
    select: { id: true, ref: true, name: true, email: true, phone: true, user: { select: { name: true, email: true, phone: true } } },
  });
  if (!enquiry) return { ok: false, error: "That lead isn't one of yours." };
  if ((await hit(`owner-deals:${b.id}`, 3600)) > 20) return { ok: false, error: "You've recorded a lot of deals in the last hour. Please try again later." };

  const deal = await createDeal({
    kind: "direct",
    requestId: null,
    enquiryId: enquiry.id,
    customerContact: { name: enquiry.name ?? enquiry.user?.name ?? "", email: enquiry.email ?? enquiry.user?.email ?? null, phone: enquiry.phone ?? enquiry.user?.phone ?? null },
    businessId: b.id,
    businessName: b.name,
    description: parsed.data.description,
    valuePesewas: value,
    customerRate: 0,
    businessRate: businessRate(),
    customer: null,
    business: { name: b.name, email: o.user.email, phone: b.phone },
    recordedById: null,
    recordedByBusiness: true,
  });
  const thanked = await sendDealThanks(deal.id);
  const fee = deal.fees[0];
  if (fee) {
    const full = await feeForEmail(fee.id);
    if (full) await sendFeeEmail(full);
  }
  notifyTeam(
    `${b.name} recorded a deal: ${formatGhs(value)}`,
    `${b.name} recorded a ${formatGhs(value)} deal on ${enquiry.ref} (${parsed.data.description}). ${thanked ? "The customer has been asked to confirm it." : "The customer has no email address, so they couldn't be asked to confirm it."}`,
    "/admin/fees",
  );
  revalidatePath("/business");
  return { ok: true, fee: fee ? formatGhs(fee.amountPesewas) : formatGhs(0), thanked };
}

/** The business marks a lead replied, closed (no deal), or new again. */
export async function setLeadState(enquiryId: string, state: string): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  if (!["new", "replied", "closed"].includes(state)) return { ok: false, error: "Unknown status." };
  const r = await db.enquiry.updateMany({ where: { id: String(enquiryId), businessId: o.business.id }, data: { businessState: state } });
  if (!r.count) return { ok: false, error: "That lead isn't one of yours." };
  revalidatePath("/business");
  return { ok: true };
}

export type CheckoutResult = { ok: true; url: string } | { ok: false; error: string };

/** Starts the monthly listing fee: a Paystack checkout on the listing plan. Only once the business is Verified. */
export async function startListingFee(): Promise<CheckoutResult> {
  const o = await owner();
  if (!o) return GONE;
  const b = o.business;
  if (b.status !== "verified") return { ok: false, error: "The listing fee starts once your business is Verified." };
  if (!listingFeeReady()) return { ok: false, error: "Paying online opens soon. We'll email you when it does." };
  if (!canStartListingFee(await getListingFee(b.id))) return { ok: false, error: "Your listing fee is already set up." };
  const checkout = await initializeSubscription({
    email: o.user.email,
    plan: listingPlanCode(),
    callbackUrl: abs("/business/fees"),
    metadata: { businessId: b.id, purpose: "listing_fee" },
  });
  if (!checkout) return { ok: false, error: "We couldn't reach Paystack just now. Please try again in a minute." };
  await db.listingSubscription.upsert({ where: { businessId: b.id }, create: { businessId: b.id, status: "pending" }, update: { status: "pending" } });
  return { ok: true, url: checkout.authorization_url };
}

/** Stops future listing-fee payments; the listing stays paid until the end of the month already paid for. */
export async function cancelListingFee(): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const s = await getListingFee(o.business.id);
  if (!s || !["active", "past_due"].includes(s.status)) return { ok: false, error: "There's no listing fee running to cancel." };
  if (!s.subscriptionCode || !s.emailToken) return { ok: false, error: "Your listing fee is still being set up with Paystack. Please try again in a few minutes." };
  if (!(await disableSubscription(s.subscriptionCode, s.emailToken))) return { ok: false, error: "We couldn't reach Paystack just now. Please try again in a minute." };
  await db.listingSubscription.update({ where: { businessId: o.business.id }, data: { status: "cancelled", cancelledAt: new Date(), lastEvent: "cancelled by owner" } });
  notifyTeam(`${o.business.name} cancelled its listing fee`, `${o.business.name} cancelled its monthly listing fee from the dashboard.`, `/admin/businesses/${o.business.id}`);
  revalidatePath("/business");
  return { ok: true };
}

/** A Paystack page to change the card the listing fee is charged to. */
export async function listingCardLink(): Promise<CheckoutResult> {
  const o = await owner();
  if (!o) return GONE;
  const s = await getListingFee(o.business.id);
  if (!s?.subscriptionCode) return { ok: false, error: "Your listing fee is still being set up with Paystack. Please try again in a few minutes." };
  const url = await manageLink(s.subscriptionCode);
  return url ? { ok: true, url } : { ok: false, error: "We couldn't reach Paystack just now. Please try again in a minute." };
}

// ---- Quotes and customer-reported deals (issues #162, #163) ----

const QuoteSchema = z.object({
  enquiryId: z.string().trim().min(1).max(40),
  description: z.string().trim().min(3, "Say what the quote is for.").max(200),
  details: z.string().trim().max(2000).optional().transform((v) => v || null),
  value: z.string().trim().min(1, "Enter the price.").max(30),
  days: z.coerce.number().int().refine((d) => (QUOTE_DAYS as readonly number[]).includes(d), "Choose how long the quote is valid."),
});

/**
 * The business sends a quote to someone who contacted it through The Plug. The customer gets an email link to accept
 * (the deal is then recorded automatically) or decline. A new quote on the same lead replaces an open one.
 */
export async function sendQuote(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const b = o.business;
  if (!["in_review", "verified"].includes(b.status)) return { ok: false, error: "You can send quotes once your listing is on the site." };
  const parsed = QuoteSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const value = parseCedis(parsed.data.value);
  if (!value) return { ok: false, error: "Enter the price in cedis, for example 1200 or 1,200.50.", field: "value" };
  const e = await db.enquiry.findFirst({ where: { id: parsed.data.enquiryId, businessId: b.id }, select: { id: true, email: true, user: { select: { email: true } }, _count: { select: { deals: true } } } });
  if (!e) return { ok: false, error: "That lead isn't one of yours." };
  if (e._count.deals) return { ok: false, error: "A deal is already recorded for this lead." };
  if (!customerEmailOf(e)) return { ok: false, error: "This customer didn't leave an email address, so we can't send them a quote. Record the deal instead once you agree." };
  if ((await hit(`owner-quotes:${b.id}`, 3600)) > 30) return { ok: false, error: "You've sent a lot of quotes in the last hour. Please try again later." };

  const q = await db.$transaction(async (tx) => {
    await tx.quote.updateMany({ where: { enquiryId: e.id, status: "sent" }, data: { status: "withdrawn" } });
    return tx.quote.create({
      data: {
        ref: makeRef("QTE"),
        token: randomToken(),
        businessId: b.id,
        enquiryId: e.id,
        description: parsed.data.description,
        details: parsed.data.details,
        pricePesewas: value,
        validUntil: new Date(Date.now() + parsed.data.days * 86_400_000),
      },
    });
  });
  if (!(await sendQuoteEmail(q.id))) {
    await db.quote.update({ where: { id: q.id }, data: { status: "withdrawn" } });
    return { ok: false, error: "The email to your customer didn't send. Please try again in a minute." };
  }
  await db.enquiry.updateMany({ where: { id: e.id, businessState: "new" }, data: { businessState: "replied" } });
  revalidatePath("/business/leads");
  return { ok: true };
}

/** Withdraws an open quote (e.g. sent by mistake). */
export async function withdrawQuote(quoteId: string): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const r = await db.quote.updateMany({ where: { id: String(quoteId), businessId: o.business.id, status: "sent" }, data: { status: "withdrawn" } });
  if (!r.count) return { ok: false, error: "That quote can't be withdrawn: it's been answered, has expired or isn't yours." };
  revalidatePath("/business/leads");
  return { ok: true };
}

/** The business confirms (fee due) or disputes (team told) a deal its customer reported after a follow-up. */
export async function answerReportedDeal(dealId: string, response: string, note = ""): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  if (response !== "confirmed" && response !== "disputed") return { ok: false, error: "Unknown answer." };
  const b = o.business;
  const r = await respondToReportedDeal(String(dealId), b.id, response, String(note), { name: b.name, email: o.user.email, phone: b.phone });
  if (r.ok) revalidatePath("/business");
  return r;
}

/** "Get paid through The Plug" (#167): the payout account goes to Paystack as a subaccount; only a label is kept. */
export async function savePayoutAccount(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  if ((await hit(`owner-payout:${o.business.id}`, 3600)) > 5) return { ok: false, error: "Too many tries in the last hour. Please try again later." };
  const r = await setUpPayouts(o.business, o.user.email, { bank: String(fd.get("bank") ?? ""), account: String(fd.get("account") ?? ""), agree: fd.get("agree") === "on" });
  if (r.ok) revalidatePath("/business/fees");
  return r;
}

// ---- Settings (issue #171) ----

const optionalEmail = z.string().trim().toLowerCase().max(160).optional().transform((v) => v || null).pipe(z.email("Check the email address.").nullable());
const SettingsSchema = z.object({
  availability: z.enum(AVAILABILITY.map((a) => a.value) as [string, ...string[]], { message: "Choose your availability." }),
  requestEmail: optionalEmail,
  alertEmail: optionalEmail,
});

/** The business's settings: availability (shown on the listing) and where The Plug's emails go. */
export async function saveBusinessSettings(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const parsed = SettingsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const d = parsed.data;
  await db.business.update({ where: { id: o.business.id }, data: { availability: d.availability, requestEmail: d.requestEmail, alertEmail: d.alertEmail } });
  revalidatePath("/business/settings");
  revalidatePath(`/listing/${o.business.slug}`);
  return { ok: true };
}

// ---- Prices, details and practical info (issue #175) ----

async function afterExtras(slug: string) {
  revalidatePath("/business/prices");
  revalidatePath(`/listing/${slug}`);
}

export async function saveMyPriceList(items: unknown): Promise<ExtrasResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await savePriceList(o.business.id, items);
  if (r.ok) await afterExtras(o.business.slug);
  return r;
}

export async function saveMyDetails(answers: unknown): Promise<ExtrasResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await saveDetails(o.business.id, o.business.category, answers);
  if (r.ok) await afterExtras(o.business.slug);
  return r;
}

export async function saveMyPractical(data: unknown): Promise<ExtrasResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await savePractical(o.business.id, data);
  if (r.ok) await afterExtras(o.business.slug);
  return r;
}

// ---- Items for sale (issue #183) ----

async function afterItems(slug: string, id?: string) {
  revalidatePath("/business/prices");
  revalidatePath(`/listing/${slug}`);
  if (id) revalidatePath(`/listing/${slug}/item/${id}`);
}

export async function saveMyItem(item: unknown): Promise<ItemResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await saveItem(o.business.id, item);
  if (r.ok) await afterItems(o.business.slug, r.id);
  return r;
}

export async function setMyItemStatus(id: string, status: string): Promise<ItemResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await setItemStatus(o.business.id, id, status);
  if (r.ok) await afterItems(o.business.slug, r.id);
  return r;
}

export async function deleteMyItem(id: string): Promise<ItemResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await deleteItem(o.business.id, id);
  if (r.ok) await afterItems(o.business.slug, r.id);
  return r;
}
