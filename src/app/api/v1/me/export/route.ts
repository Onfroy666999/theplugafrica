import { fail, ok, userRoute } from "@/lib/api";
import { emailMyData } from "@/lib/app-settings";

/** "Get a copy of my data" (issue #227): emailed to the account's own address as a JSON file. At most once a day (429). */
export const POST = userRoute(async (_req: Request, _ctx: unknown, user) => {
  const r = await emailMyData(user);
  if (!r.ok) return fail(r.code === "limited" ? 429 : 503, r.code, r.error);
  return ok({ sent: true, email: user.email });
});
