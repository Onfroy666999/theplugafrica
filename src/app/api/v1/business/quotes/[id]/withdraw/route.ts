import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { withdrawQuoteFor } from "@/lib/owner-server";

/** Withdraw an open quote, e.g. one sent by mistake. */
export const POST = ownerRoute(async (_req: Request, { params }: { params: Promise<{ id: string }> }, o) => ownerAnswer(await withdrawQuoteFor(o, (await params).id)));
