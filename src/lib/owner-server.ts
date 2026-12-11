import "server-only";
import { z } from "zod";
import { AVAILABILITY } from "./availability";
import { ownedBusiness, type OwnedBusiness } from "./business-owner";
import { db } from "./db";
import { createDeal, feeForEmail, sendDealThanks, sendFeeEmail, token as randomToken } from "./fee-server";
import { businessRate, parseCedis } from "./fees";
import { respondToReportedDeal } from "./follow-ups";
import { formatGhs } from "./membership-plan";
import { notifyTeam } from "./notify";
import { hit } from "./protect";
import { QUOTE_DAYS, customerEmailOf, sendQuoteEmail } from "./quotes";
import { makeRef } from "./validation";

// What a business owner does with leads and deals (issues #156, #162, #163, #221). One function per action, called by
// the dashboard's server actions and by the apps' API, so a rule changes in one place. Each takes the owner already
// worked out from their session or token, never from what the request says, and only touches that owner's business.

export type Owner = { user: { id: string; email: string }; business: OwnedBusiness };
export type OwnerResult = { ok: true } | { ok: false; error: string; field?: string };

/** The business this person owns, or null. */
export async function ownerOf(user: { id: string; email: string }): Promise<Owner | null> {
  const business = await ownedBusiness(user);
  return business ? { user, business } : null;
}

const isLive = (b: OwnedBusiness) => ["in_review", "verified"].includes(b.status);
const firstIssue = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0].message, field: String(e.issues[0].path[0]) });

/** The business marks a lead replied, closed (no deal), or new again. */
export async function setLeadStateFor(o: Owner, enquiryId: string, state: string): Promise<OwnerResult> {
  if (!["new", "replied", "closed"].includes(state)) return { ok: false, error: "Unknown status." };
  const r = await db.enquiry.updateMany({ where: { id: String(enquiryId), businessId: o.business.id }, data: { businessState: state } });
  return r.count ? { ok: true } : { ok: false, error: "That lead isn't one of yours." };
}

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
export async function recordDealFor(o: Owner, input: Record<string, unknown>): Promise<OwnDealResult> {
  const b = o.business;
  if (!isLive(b)) return { ok: false, error: "You can record deals once your listing is on the site." };
  const parsed = DealSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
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
  return { ok: true, fee: fee ? formatGhs(fee.amountPesewas) : formatGhs(0), thanked };
}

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
export async function sendQuoteFor(o: Owner, input: Record<string, unknown>): Promise<OwnerResult> {
  const b = o.business;
  if (!isLive(b)) return { ok: false, error: "You can send quotes once your listing is on the site." };
  const parsed = QuoteSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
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
  return { ok: true };
}

/** Withdraws an open quote (e.g. sent by mistake). */
export async function withdrawQuoteFor(o: Owner, quoteId: string): Promise<OwnerResult> {
  const r = await db.quote.updateMany({ where: { id: String(quoteId), businessId: o.business.id, status: "sent" }, data: { status: "withdrawn" } });
  return r.count ? { ok: true } : { ok: false, error: "That quote can't be withdrawn: it's been answered, has expired or isn't yours." };
}

/** The business confirms (fee due) or disputes (team told) a deal its customer reported after a follow-up. */
export async function answerDealFor(o: Owner, dealId: string, response: string, note = ""): Promise<OwnerResult> {
  if (response !== "confirmed" && response !== "disputed") return { ok: false, error: "Unknown answer." };
  const b = o.business;
  return respondToReportedDeal(String(dealId), b.id, response, String(note), { name: b.name, email: o.user.email, phone: b.phone });
}

const AVAILABILITY_VALUES = AVAILABILITY.map((a) => a.value) as string[];

/** Whether the business is taking new customers; shown on its listing. */
export async function setAvailabilityFor(o: Owner, availability: string): Promise<OwnerResult> {
  if (!AVAILABILITY_VALUES.includes(availability)) return { ok: false, error: "Choose your availability.", field: "availability" };
  await db.business.update({ where: { id: o.business.id }, data: { availability } });
  return { ok: true };
}
