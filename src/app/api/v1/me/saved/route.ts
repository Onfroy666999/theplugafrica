import { cardOut, ok, userRoute } from "@/lib/api";
import { accountSaved } from "@/lib/account-data";

/** The businesses this person has saved (issue #213), newest first; only those still listed. */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) => ok({ results: (await accountSaved(user)).map(cardOut) }));
