import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { recordDealFor } from "@/lib/owner-server";

/**
 * Record a deal already agreed with this customer (#144). Body: { description, value (cedis) }. The customer is
 * emailed the summary to confirm; The Plug's fee on it is due from the business. Answers { ok, fee, thanked }.
 */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await recordDealFor(o, { enquiryId: id, description: body.description, value: body.value == null ? "" : String(body.value) }));
});
