import { confirmFeePayment } from "@/lib/fee-server";
import { applyListingEvent, isListingEvent } from "@/lib/listing-fee";
import { confirmDealPayment } from "@/lib/split-payments";
import { applyPaystackEvent, type PaystackEvent } from "@/lib/membership";
import { metadataOf, signatureOk, type PaystackTransaction } from "@/lib/paystack";

// Paystack's webhook (issue #83). Set its URL in Paystack › Settings › API Keys & Webhooks:
//   https://theplugafrica.org/api/paystack/webhook
// Every event is signed with the secret key; anything unsigned or wrongly signed is refused.

export async function POST(req: Request) {
  const raw = await req.text();
  if (!(await signatureOk(raw, req.headers.get("x-paystack-signature")))) return new Response("Invalid signature", { status: 401 });
  let event: PaystackEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  // Concierge fees (#84) are one-off charges marked in their metadata; the listing fee (#156) is its own plan;
  // everything else is the membership (#83).
  const purpose = event.event === "charge.success" ? metadataOf(event.data as PaystackTransaction).purpose : undefined;
  const outcome =
    purpose === "concierge_fee"
    ? `fee ${await confirmFeePayment(event.data as unknown as PaystackTransaction)}`
    : purpose === "deal_payment" // paid through The Plug (#167)
      ? `deal ${await confirmDealPayment(event.data as unknown as PaystackTransaction)}`
    : (await isListingEvent(event))
      ? await applyListingEvent(event)
      : await applyPaystackEvent(event);
  // The event name and outcome only: no customer details in the logs.
  console.log(`Paystack ${event.event}: ${outcome}`);
  return Response.json({ ok: true, outcome });
}
