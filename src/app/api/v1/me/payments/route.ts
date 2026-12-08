import { ok, userRoute } from "@/lib/api";
import { accountFees } from "@/lib/account-data";
import { ghs } from "@/lib/prices";
import { abs } from "@/lib/site";

/**
 * The Plug's own fees on this person's concierge requests (issue #215), due first. Paying happens on the website:
 * open `payUrl` in the browser. A business is always paid directly; The Plug never holds that money.
 */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) =>
  ok({
    results: (await accountFees(user)).map((f) => ({
      ref: f.ref,
      status: f.status,
      amount: { pesewas: f.amountPesewas, currency: "GHS", text: ghs(f.amountPesewas) },
      description: f.deal.description,
      businessName: f.deal.businessName,
      date: (f.paidAt ?? f.createdAt).toISOString(),
      payUrl: f.status === "due" ? abs(`/pay/${f.token}`) : null,
    })),
  }),
);
