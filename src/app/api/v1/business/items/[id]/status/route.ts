import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { setItemStatus } from "@/lib/sale-items-server";

/** Body: { status: "shown" | "arriving" | "sold" | "hidden", arrivesOn?: "YYYY-MM-DD" (with arriving) }. */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await setItemStatus(o.business.id, id, String(body.status ?? ""), typeof body.arrivesOn === "string" ? body.arrivesOn : undefined));
});
