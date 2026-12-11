import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { answerStillForSale } from "@/lib/sale-items-server";

/** The answer to "Still for sale?" (#224). Body: { answer: "yes" | "sold" }. */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await answerStillForSale(o.business.id, id, String(body.answer ?? "")));
});
