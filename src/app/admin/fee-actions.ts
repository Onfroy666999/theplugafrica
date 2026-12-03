"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { createDeal, dealRef, feeForEmail, payUrl, sendDealThanks, sendFeeEmail } from "@/lib/fee-server";
import { businessRate, customerRate, parseCedis } from "@/lib/fees";
import { respondToReportedDeal } from "@/lib/follow-ups";
import { formatGhs } from "@/lib/membership-plan";

// Concierge fees in the admin (issue #84). Editors record deals and mark fees paid; owners waive or cancel them.

const text = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const email = z.string().trim().toLowerCase().max(160).optional().transform((v) => v || null).pipe(z.email().nullable());

const DealSchema = z.object({
  // One of the two: a concierge request (concierge deal) or an enquiry (direct deal, #144).
  requestId: optional(40),
  enquiryId: optional(40),
  businessId: optional(40),
  businessName: optional(160),
  description: text(200),
  value: text(30),
  chargeCustomer: z.string().optional(),
  chargeBusiness: z.string().optional(),
  customerName: optional(120),
  customerEmail: email,
  customerPhone: optional(40),
  businessEmail: email,
  businessPhone: optional(40),
  send: z.string().optional(),
});

export type DealResult =
  | { ok: true; dealId: string; thanked: boolean; fees: { party: string; ref: string; amount: string; url: string; emailed: boolean }[] }
  | { ok: false; error: string };

export async function recordDeal(fd: FormData): Promise<DealResult> {
  const admin = await requireAdmin("edit");
  const parsed = DealSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { ok: false, error: field === "customerEmail" || field === "businessEmail" ? "Check the email addresses." : "Fill in what the deal was for and its agreed price." };
  }
  const d = parsed.data;
  const value = parseCedis(d.value);
  if (!value) return { ok: false, error: "Enter the agreed price in cedis, for example 12500 or 12,500.50." };
  // Where the deal came from: a concierge request, or a direct contact (an enquiry with a PLG code, #144).
  const request = d.requestId
    ? await db.conciergeRequest.findUnique({ where: { id: d.requestId }, select: { id: true, ref: true, name: true, phone: true, email: true, fromMember: true } })
    : null;
  const enquiry = !request && d.enquiryId
    ? await db.enquiry.findUnique({ where: { id: d.enquiryId }, select: { id: true, ref: true, name: true, phone: true, email: true, businessId: true, user: { select: { name: true, email: true, phone: true } } } })
    : null;
  if (!request && !enquiry) return { ok: false, error: "That request or enquiry no longer exists." };
  const direct = !request;
  const business = d.businessId ? await db.business.findUnique({ where: { id: d.businessId }, select: { id: true, name: true, email: true, phone: true } }) : null;
  const businessName = business?.name ?? d.businessName;
  if (!businessName) return { ok: false, error: "Choose the business, or type its name if it isn't listed." };
  // Direct deals: only the business pays (decided 30 Nov 2026). The customer is never charged.
  const chargeCustomer = !direct && d.chargeCustomer === "on";
  const chargeBusiness = d.chargeBusiness === "on";
  if (!chargeCustomer && !chargeBusiness) return { ok: false, error: direct ? "Charge the business: on a direct deal, only the business pays." : "Charge at least one side." };

  const who = request ?? { name: enquiry!.name ?? enquiry!.user?.name ?? "", email: enquiry!.email ?? enquiry!.user?.email ?? null, phone: enquiry!.phone ?? enquiry!.user?.phone ?? null };
  const customer = { name: d.customerName ?? who.name ?? "", email: d.customerEmail ?? who.email ?? null, phone: d.customerPhone ?? who.phone ?? null };
  const deal = await createDeal({
    kind: direct ? "direct" : "concierge",
    requestId: request?.id ?? null,
    enquiryId: enquiry?.id ?? null,
    customerContact: customer,
    businessId: business?.id ?? null,
    businessName,
    description: d.description,
    valuePesewas: value,
    // The member rate applies if the request came from a member (#83). Direct deals charge the customer nothing.
    customerRate: direct ? 0 : customerRate(request!.fromMember),
    businessRate: businessRate(),
    customer: chargeCustomer ? customer : null,
    business: chargeBusiness ? { name: businessName, email: d.businessEmail ?? business?.email ?? null, phone: d.businessPhone ?? business?.phone ?? null } : null,
    recordedById: admin.id,
  });

  // The customer's thank-you email carries their fee and pay link (#144); the business gets its own fee email.
  const thanked = d.send === "on" ? await sendDealThanks(deal.id) : false;
  const fees = [];
  for (const f of deal.fees) {
    let emailed = false;
    if (f.party === "customer") emailed = thanked;
    else if (d.send === "on" && f.email) {
      const full = await feeForEmail(f.id);
      emailed = full ? await sendFeeEmail(full) : false;
    }
    fees.push({ party: f.party, ref: f.ref, amount: formatGhs(f.amountPesewas), url: payUrl(f.token), emailed });
  }
  await audit(admin, "fee.record", `Recorded a ${formatGhs(value)} ${direct ? "direct deal on" : "deal on concierge request"} ${dealRef(deal)}: ${fees.map((f) => `${f.party} ${f.amount}`).join(", ")}`, { type: "deal", id: deal.id });
  revalidatePath("/admin/fees");
  revalidatePath(direct ? "/admin/enquiries" : "/admin/concierge");
  return { ok: true, dealId: deal.id, thanked, fees };
}

type Simple = { ok: true; message?: string } | { ok: false; error: string };

/** Resend, mark paid (e.g. paid by mobile money directly), waive or cancel one fee. */
const FEE_ACTIONS = ["resend", "paid", "waive", "cancel"] as const;

export async function updateFee(id: string, action: (typeof FEE_ACTIONS)[number], note?: string): Promise<Simple> {
  // Checked before the permission: an unknown action must never fall through to "cancel" with editor rights.
  if (!FEE_ACTIONS.includes(action)) return { ok: false, error: "Unknown action." };
  const admin = await requireAdmin(action === "waive" || action === "cancel" ? "delete" : "edit");
  const fee = await feeForEmail(String(id));
  if (!fee) return { ok: false, error: "That fee no longer exists." };
  const cleanNote = String(note ?? "").trim().slice(0, 300) || null;
  if (action === "resend") {
    if (fee.status !== "due") return { ok: false, error: "Only a fee that's still due can be sent again." };
    if (!fee.email) return { ok: false, error: "There's no email address for this fee. Copy the pay link and send it by WhatsApp." };
    if (!(await sendFeeEmail(fee))) return { ok: false, error: "The email didn't send. Check the email settings, or copy the link instead." };
    await audit(admin, "fee.resend", `Sent fee ${fee.ref} again`, { type: "fee", id: fee.id });
  } else {
    if (fee.status !== "due") return { ok: false, error: "This fee is no longer due." };
    const status = ({ paid: "paid", waive: "waived", cancel: "cancelled" } as const)[action];
    // Only while still due: a Paystack payment landing at the same moment wins, and isn't overwritten.
    const changed = await db.conciergeFee.updateMany({
      where: { id: fee.id, status: "due" },
      data: { status, note: cleanNote, ...(action === "paid" && { paidVia: "offline", paidAt: new Date() }) },
    });
    if (changed.count === 0) return { ok: false, error: "This fee changed a moment ago (it may just have been paid). Refresh to see it." };
    const verb = { paid: "Marked fee", waive: "Waived fee", cancel: "Cancelled fee" }[action];
    await audit(admin, action === "paid" ? "fee.paid" : action === "waive" ? "fee.waive" : "fee.cancel", `${verb} ${fee.ref} (${formatGhs(fee.amountPesewas)})${action === "paid" ? " as paid outside Paystack" : ""}`, { type: "fee", id: fee.id });
  }
  revalidatePath("/admin/fees");
  return { ok: true, message: action === "resend" ? "Sent." : undefined };
}

/**
 * The team answers for a business about a deal its customer reported after a follow-up (#163), e.g. a business with
 * no owner account, confirmed by phone. Confirming makes the business's fee due and emails its pay link.
 */
export async function answerReportedDealForBusiness(dealId: string, response: string, note = ""): Promise<Simple> {
  const admin = await requireAdmin("edit");
  if (response !== "confirmed" && response !== "disputed") return { ok: false, error: "Unknown answer." };
  const d = await db.conciergeDeal.findUnique({ where: { id: String(dealId) }, select: { id: true, businessName: true, valuePesewas: true, business: { select: { name: true, email: true, phone: true, owner: { select: { email: true } } } } } });
  if (!d) return { ok: false, error: "That deal no longer exists." };
  const r = await respondToReportedDeal(d.id, null, response, String(note) || (response === "disputed" ? `Marked disputed by ${admin.name}` : ""), {
    name: d.business?.name ?? d.businessName,
    email: d.business?.owner?.email ?? d.business?.email ?? null,
    phone: d.business?.phone ?? null,
  });
  if (!r.ok) return r;
  await audit(admin, "fee.record", `${response === "confirmed" ? "Confirmed" : "Disputed"} for ${d.businessName} a ${formatGhs(d.valuePesewas)} deal the customer reported`, { type: "deal", id: d.id });
  revalidatePath("/admin/fees");
  return { ok: true };
}
