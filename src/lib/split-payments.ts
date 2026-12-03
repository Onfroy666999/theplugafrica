import "server-only";
import { db } from "./db";
import { dealUrl } from "./fee-server";
import { CONCIERGE_FEE_PERCENT } from "./fees";
import { formatGhs } from "./membership-plan";
import { notifyTeam } from "./notify";
import { PAYOUT_TERMS_VERSION } from "./payout-terms";
import { createSubaccount, initializeCharge, metadataOf, paystackKeySet, payoutBanks, type PaystackTransaction } from "./paystack";

// Pay through The Plug (issue #167, automatic deal recording C). The customer pays the agreed price by Paystack;
// Paystack settles the business's share straight to the business's subaccount and keeps The Plug's fee back
// (transaction_charge), so the commission is collected without a separate pay link. The Plug never holds the
// business's money. OFF until a lawyer clears it: needs SPLIT_PAYMENTS=on AND the team's switch on the business.
// Direct deals only for now: concierge deals keep their separate fee links.

/** Who pays Paystack's processing charge on these payments. Proposed: the business (its share is net of it). */
export const SPLIT_FEE_BEARER = "subaccount" as const;

export const splitPaymentsOn = () => process.env.SPLIT_PAYMENTS === "on" && paystackKeySet();

type Biz = { splitEnabled: boolean; payoutSubaccount: string | null; status: string };
/** This business can take payments through The Plug right now. */
export const takesPayments = (b: Biz | null | undefined) => Boolean(splitPaymentsOn() && b?.splitEnabled && b.payoutSubaccount && ["in_review", "verified"].includes(b.status));

export type Result = { ok: true } | { ok: false; error: string; field?: string };

/** "1234567890" → "••• 7890": all that's kept of an account number. */
const masked = (n: string) => `••• ${n.slice(-4)}`;

/** The business sets where it's paid. The account number goes to Paystack and is never stored here. */
export async function setUpPayouts(b: { id: string; name: string; splitEnabled: boolean }, ownerEmail: string, input: { bank: string; account: string; agree: boolean }): Promise<Result> {
  if (!splitPaymentsOn() || !b.splitEnabled) return { ok: false, error: "Payments through The Plug aren't open for your business yet." };
  if (!input.agree) return { ok: false, error: "Please read and accept the payment terms.", field: "agree" };
  const account = input.account.replace(/[\s-]/g, "");
  if (!/^\d{8,20}$/.test(account)) return { ok: false, error: "Enter the account or mobile money number, digits only.", field: "account" };
  const bank = (await payoutBanks()).find((x) => x.code === input.bank);
  if (!bank) return { ok: false, error: "Choose your bank or mobile money provider.", field: "bank" };
  const sub = await createSubaccount({ businessName: b.name, bankCode: bank.code, accountNumber: account, percent: CONCIERGE_FEE_PERCENT, email: ownerEmail, description: `The Plug Africa business ${b.id}` });
  if (!sub?.subaccount_code) return { ok: false, error: "Paystack couldn't set up that account. Check the number and provider, or try again in a minute." };
  await db.business.update({
    where: { id: b.id },
    data: { payoutSubaccount: sub.subaccount_code, payoutLabel: `${bank.name} ${masked(account)}`, payoutSetAt: new Date(), payoutTermsVersion: PAYOUT_TERMS_VERSION, payoutTermsAt: new Date() },
  });
  notifyTeam(`${b.name} set up payments through The Plug`, `${b.name} gave its payout account (${bank.name} ${masked(account)}) and accepted the payment terms, version ${PAYOUT_TERMS_VERSION}.`, `/admin/businesses/${b.id}`);
  return { ok: true };
}

const dealFor = (customerToken: string) =>
  db.conciergeDeal.findUnique({
    where: { customerToken },
    select: {
      id: true, kind: true, valuePesewas: true, customerEmail: true, customerToken: true, paidViaPlugAt: true, businessStatus: true,
      business: { select: { splitEnabled: true, payoutSubaccount: true, status: true } },
      fees: { where: { party: "business" }, select: { id: true, amountPesewas: true, status: true } },
    },
  });

/** The deal can be paid through The Plug from the customer's deal page. */
export function canPayDeal(d: { kind: string; paidViaPlugAt: Date | null; businessStatus: string; customerEmail: string | null; business: Biz | null }) {
  return d.kind === "direct" && !d.paidViaPlugAt && d.businessStatus === "confirmed" && Boolean(d.customerEmail) && takesPayments(d.business);
}

/** Starts the customer's Paystack checkout for the agreed price, split between the business and The Plug. */
export async function startDealPayment(customerToken: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const d = await dealFor(customerToken);
  if (!d) return { ok: false, error: "We couldn't find this deal." };
  if (!canPayDeal(d)) return { ok: false, error: d.paidViaPlugAt ? "This deal is already paid." : "This deal can't be paid through The Plug." };
  // The Plug keeps its fee on the deal if it's still due; nothing if it was paid or waived another way.
  const fee = d.fees.find((f) => f.status === "due");
  const checkout = await initializeCharge({
    email: d.customerEmail!,
    amountPesewas: d.valuePesewas,
    reference: `DEAL-${d.id}-${Date.now().toString(36)}`,
    callbackUrl: `${dealUrl(customerToken)}?paid=1`,
    metadata: { purpose: "deal_payment", dealId: d.id },
    split: { subaccount: d.business!.payoutSubaccount!, plugPesewas: fee?.amountPesewas ?? 0, bearer: SPLIT_FEE_BEARER },
  });
  return checkout ? { ok: true, url: checkout.authorization_url } : { ok: false, error: "We couldn't reach Paystack just now. Please try again in a minute." };
}

/**
 * A successful deal payment (from the return page or the webhook): checked with Paystack, never trusted from the
 * address. Marks the deal paid and its business fee paid "split". Safe to call twice.
 */
export async function confirmDealPayment(t: PaystackTransaction | null): Promise<"paid" | "already" | "no"> {
  if (!t || t.status !== "success" || (t.currency && t.currency !== "GHS")) return "no";
  const m = metadataOf(t);
  if (m.purpose !== "deal_payment" || typeof m.dealId !== "string") return "no";
  const d = await db.conciergeDeal.findUnique({ where: { id: m.dealId }, select: { id: true, valuePesewas: true, businessName: true, description: true, paidViaPlugAt: true } });
  if (!d) return "no";
  if (d.paidViaPlugAt) return "already";
  if (t.amount !== undefined && t.amount < d.valuePesewas) return "no";
  const paidAt = t.paid_at ? new Date(t.paid_at) : new Date();
  const claimed = await db.conciergeDeal.updateMany({ where: { id: d.id, paidViaPlugAt: null }, data: { paidViaPlugAt: paidAt, paystackRef: t.reference, paidPesewas: t.amount ?? d.valuePesewas } });
  if (!claimed.count) return "already";
  await db.conciergeFee.updateMany({ where: { dealId: d.id, party: "business", status: "due" }, data: { status: "paid", paidVia: "split", paystackRef: t.reference, paidAt } });
  notifyTeam(`Paid through The Plug: ${d.businessName}, ${formatGhs(d.valuePesewas)}`, `A customer paid ${formatGhs(d.valuePesewas)} for ${d.description} through The Plug. Paystack settles the business's share; The Plug's fee was kept back.`, "/admin/fees");
  return "paid";
}
