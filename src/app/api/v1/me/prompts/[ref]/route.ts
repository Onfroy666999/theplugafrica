import { badJson, fail, notFound, ok, readJson, tooMany, userRoute } from "@/lib/api";
import { answerOwnContact } from "@/lib/follow-ups";
import { limitFor } from "@/lib/protect";
import { hidePrompt } from "@/lib/review-prompts";
import { REF_PATTERN } from "@/lib/validation";

/**
 * Answer a prompt card (#219). Body: { answer: "yes" | "talking" | "no" | "hide", description?, value? }.
 * "yes" needs what the deal was for and the price agreed in cedis, and records the deal exactly as the follow-up email's
 * page does (the business confirms it before any fee is due). "talking" asks again in a week; "no" and "hide" stop asking.
 */
export const POST = userRoute(async (req: Request, { params }: { params: Promise<{ ref: string }> }, user) => {
  const { ref } = await params;
  if (!REF_PATTERN.test(ref) || !ref.startsWith("PLG")) return notFound("That contact");
  const body = await readJson(req);
  if (!body) return badJson();
  const answer = String(body.answer ?? "");
  if (answer === "hide") return (await hidePrompt(user.id, ref)) ? ok({ ok: true }) : notFound("That contact");
  const over = await limitFor("follow-up", `u:${user.id}`);
  if (over) return tooMany(60 * 60, over);
  const r = await answerOwnContact(user.id, ref, answer, { description: String(body.description ?? ""), value: String(body.value ?? "") });
  if (r.ok) return ok({ ok: true });
  if (r.code === "not_found") return notFound("That contact");
  return r.code === "invalid" ? fail(422, "invalid", r.error) : fail(409, "already_answered", r.error);
});
