import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { setLeadStateFor } from "@/lib/owner-server";

/** Body: { state: "new" | "replied" | "closed" }. Only for leads with `canSetState`. */
export const POST = ownerRoute(async (req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await setLeadStateFor(o, id, String(body.state ?? "")));
});
