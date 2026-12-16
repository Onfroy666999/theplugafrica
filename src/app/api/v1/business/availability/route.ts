import { badJson, readJson } from "@/lib/api";
import { ownerAnswer, ownerRoute } from "@/lib/api-business";
import { setAvailabilityFor } from "@/lib/owner-server";

/** Body: { availability: "available" | "limited" | "unavailable" }. Shown on the business's listing at once. */
export const POST = ownerRoute(async (req: Request, _ctx: unknown, o) => {
  const body = await readJson(req);
  if (!body) return badJson();
  return ownerAnswer(await setAvailabilityFor(o, String(body.availability ?? "")));
});
