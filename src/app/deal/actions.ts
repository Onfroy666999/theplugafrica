"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { ISSUE_CATEGORIES, issueCategoryLabel, type IssueCategory } from "@/lib/deals";
import { dealRef } from "@/lib/fee-server";
import { formatGhs } from "@/lib/membership-plan";
import { notifyDealIssue, notifyReview } from "@/lib/notify";
import { limitForm, screenForm } from "@/lib/protect";
import { makeRef } from "@/lib/validation";
import { startDealPayment } from "@/lib/split-payments";

// The customer's answers on /deal/<token> (issue #144): the token in their thank-you email is their proof, so no
// account is needed. Each answer is screened for bots and counted against the visitor's limits like other forms.

type Result = { ok: true; ref?: string } | { ok: false; error: string };

const TOKEN = /^[a-f0-9]{32}$/;
const findDeal = (token: string) =>
  TOKEN.test(token)
    ? db.conciergeDeal.findUnique({
        where: { customerToken: token },
        include: { request: { select: { ref: true } }, enquiry: { select: { ref: true } }, business: { select: { id: true, name: true, isExample: true } } },
      })
    : Promise.resolve(null);

async function guard(fd: FormData, kind: string): Promise<Result | null> {
  const s = await screenForm(fd, { turnstile: false });
  if (s === "bot") return { ok: true };
  if (s) return { ok: false, error: s };
  const over = await limitForm(kind);
  return over ? { ok: false, error: over } : null;
}

/** "Yes, this is right." Confirming twice is harmless; a reported issue isn't overwritten. */
export async function confirmDeal(token: string, fd: FormData): Promise<Result> {
  const blocked = await guard(fd, "deal");
  if (blocked) return blocked;
  const deal = await findDeal(String(token));
  if (!deal) return { ok: false, error: "We couldn't find this deal. Use the link in your email." };
  await db.conciergeDeal.updateMany({ where: { id: deal.id, customerStatus: "awaiting" }, data: { customerStatus: "confirmed", customerRespondedAt: new Date() } });
  return { ok: true };
}

const IssueSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES.map((c) => c.value) as [IssueCategory, ...IssueCategory[]], { message: "Choose what went wrong." }),
  details: z.string().trim().min(10, "Tell us a little more, so we can follow up.").max(2000),
});

/** "Something's not right": goes to the team only, and marks the deal as disputed. */
export async function reportDealIssue(token: string, fd: FormData): Promise<Result> {
  const blocked = await guard(fd, "issue");
  if (blocked) return blocked;
  const deal = await findDeal(String(token));
  if (!deal) return { ok: false, error: "We couldn't find this deal. Use the link in your email." };
  const parsed = IssueSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const ref = makeRef("ISS");
  await db.$transaction([
    db.dealIssue.create({ data: { ref, dealId: deal.id, category: parsed.data.category, details: parsed.data.details, name: deal.customerName, email: deal.customerEmail } }),
    db.conciergeDeal.update({ where: { id: deal.id }, data: { customerStatus: "disputed", customerRespondedAt: new Date() } }),
  ]);
  notifyDealIssue({
    ref,
    category: issueCategoryLabel(parsed.data.category),
    details: parsed.data.details,
    name: deal.customerName,
    email: deal.customerEmail,
    deal: { ref: dealRef(deal), description: deal.description, businessName: deal.businessName, value: formatGhs(deal.valuePesewas) },
  });
  return { ok: true, ref };
}

const ReviewSchema = z.object({
  name: z.string().trim().min(2, "Add the name to show with your review.").max(60),
  rating: z.coerce.number().int().min(1, "Choose a rating from 1 to 5 stars.").max(5, "Choose a rating from 1 to 5 stars."),
  body: z.string().trim().min(20, "Write at least a sentence or two about your experience.").max(2000),
});

/**
 * A review from the deal page. The deal proves the contact, so no code needs typing; it's filed under the customer's
 * own reference (one review each) and, like every review, appears only after the team approves it.
 */
export async function submitDealReview(token: string, fd: FormData): Promise<Result> {
  const blocked = await guard(fd, "review");
  if (blocked) return blocked;
  const deal = await findDeal(String(token));
  if (!deal) return { ok: false, error: "We couldn't find this deal. Use the link in your email." };
  if (!deal.business || deal.business.isExample) return { ok: false, error: "Reviews aren't open for this business." };
  const parsed = ReviewSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const ref = dealRef(deal);
  if (await db.review.findUnique({ where: { ref }, select: { id: true } })) return { ok: false, error: "You've already reviewed this deal. Thank you!" };
  const d = parsed.data;
  await db.review.create({ data: { businessId: deal.business.id, ref, name: d.name, rating: d.rating, body: d.body } });
  notifyReview({ business: deal.business.name, name: d.name, rating: d.rating, body: d.body, ref });
  return { ok: true, ref };
}

/** Pay the agreed price through The Plug (#167): opens a Paystack checkout split between the business and The Plug. */
export async function payDeal(token: string, fd: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!TOKEN.test(String(token))) return { ok: false, error: "We couldn't find this deal. Use the link in your email." };
  const s = await screenForm(fd, { turnstile: false });
  if (s) return { ok: false, error: s === "bot" ? "Please try again." : s };
  const over = await limitForm("deal-pay");
  if (over) return { ok: false, error: over };
  return startDealPayment(String(token));
}
