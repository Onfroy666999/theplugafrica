import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { answerDealFor } from "@/lib/owner-server";

/**
 * Answer a deal a customer reported (#163). Body: { response: "confirmed" | "disputed", note? }. Confirming makes
 * The Plug's fee due (its pay link is emailed); disputing needs a note and goes to the team.
 */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await answerDealFor(o, id, String(body.response ?? ""), String(body.note ?? "")));
});
