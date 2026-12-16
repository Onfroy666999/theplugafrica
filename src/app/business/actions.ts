"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AGREEMENT_VERSION, agreementHash } from "@/lib/agreement";
import { ownedBusiness, onboarding } from "@/lib/business-owner";
import { answerDealFor, recordDealFor, sendQuoteFor, setLeadStateFor, withdrawQuoteFor, type OwnDealResult } from "@/lib/owner-server";
import { db } from "@/lib/db";
import { LISTING_CATS, isConciergeCat, listsBusinesses } from "@/lib/directory";
import { notifyOnboardingReady, notifyTeam } from "@/lib/notify";
import { storePhotos } from "@/lib/photo-upload";
import { hit } from "@/lib/protect";
import { isAllowedPhoto } from "@/lib/storage";
import { getUser } from "@/lib/users";
import { canStartListingFee, getListingFee } from "@/lib/listing-fee";
import { disableSubscription, initializeSubscription, listingFeeReady, listingPlanCode, manageLink } from "@/lib/paystack";
import { abs } from "@/lib/site";
import { setUpPayouts } from "@/lib/split-payments";
import { AVAILABILITY } from "@/lib/availability";
import { saveDetails, savePractical, savePriceList, type ExtrasResult } from "@/lib/listing-extras";
import { answerStillForSale, copyItem, deleteItem, importItems, saveItem, setItemStatus, type ImportResult, type ItemResult } from "@/lib/sale-items-server";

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

export type { OwnDealResult };

/** The business records a deal with a customer who reached it through The Plug (rules in owner-server.ts). */
export async function recordOwnDeal(fd: FormData): Promise<OwnDealResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await recordDealFor(o, Object.fromEntries(fd));
  if (r.ok) revalidatePath("/business");
  return r;
}

/** The business marks a lead replied, closed (no deal), or new again. */
export async function setLeadState(enquiryId: string, state: string): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const r = await setLeadStateFor(o, enquiryId, state);
  if (r.ok) revalidatePath("/business");
  return r;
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

/** The business sends a quote to someone who contacted it through The Plug (rules in owner-server.ts). */
export async function sendQuote(fd: FormData): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const r = await sendQuoteFor(o, Object.fromEntries(fd));
  if (r.ok) revalidatePath("/business/leads");
  return r;
}

/** Withdraws an open quote (e.g. sent by mistake). */
export async function withdrawQuote(quoteId: string): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const r = await withdrawQuoteFor(o, quoteId);
  if (r.ok) revalidatePath("/business/leads");
  return r;
}

/** The business confirms (fee due) or disputes (team told) a deal its customer reported after a follow-up. */
export async function answerReportedDeal(dealId: string, response: string, note = ""): Promise<Result> {
  const o = await owner();
  if (!o) return GONE;
  const r = await answerDealFor(o, dealId, response, note);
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

/** A new item like this one, without photos, hidden until it has them (#224). */
export async function copyMyItem(id: string): Promise<ItemResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await copyItem(o.business.id, id);
  if (r.ok) await afterItems(o.business.slug, r.id);
  return r;
}

/** "Still for sale?" (#224): yes, or sold. */
export async function answerMyStillForSale(id: string, answer: string): Promise<ItemResult> {
  const o = await owner();
  if (!o) return GONE;
  const r = await answerStillForSale(o.business.id, id, answer);
  if (r.ok) await afterItems(o.business.slug, r.id);
  return r;
}

/** Items from a spreadsheet (#224): the CSV's text; good rows are added hidden. Limited per hour. */
export async function importMyItems(kind: string, csv: string): Promise<ImportResult> {
  const o = await owner();
  if (!o) return GONE;
  if ((await hit(`owner-import:${o.business.id}`, 3600)) > 20) return { ok: false, error: "You've imported a lot in the last hour. Please try again later." };
  const r = await importItems(o.business.id, String(kind), String(csv));
  if (r.ok && r.added) revalidatePath("/business/prices");
  return r;
}
