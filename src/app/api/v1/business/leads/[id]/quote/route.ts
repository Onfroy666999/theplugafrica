import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { sendQuoteFor } from "@/lib/owner-server";

/**
 * Send a quote (#162). Body: { description, value (cedis, e.g. "650" or "1,200.50"), days: 7 | 14 | 30, details? }.
 * The customer is emailed a link to accept or decline; a new quote replaces an open one on the same lead.
 */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await sendQuoteFor(o, { enquiryId: id, description: body.description, details: body.details ?? undefined, value: body.value == null ? "" : String(body.value), days: body.days }));
});
