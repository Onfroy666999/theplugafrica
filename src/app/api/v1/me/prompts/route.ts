import { cardOut, ok, userRoute } from "@/lib/api";
import { promptsFor } from "@/lib/review-prompts";

/**
 * What to ask this person about (#219), newest contact first: `went_ahead` ("Did you go ahead with them?") or
 * `review` ("How was it?"). The apps show one at a time; answer with POST /me/prompts/{ref}.
 */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) =>
  ok({
    results: (await promptsFor(user.id)).map((p) => ({ ref: p.ref, ask: p.ask, contactedAt: p.contactedAt.toISOString(), listing: cardOut(p.listing) })),
  }),
);
