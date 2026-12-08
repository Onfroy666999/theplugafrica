import { isSlug, notFound, ok, userRoute } from "@/lib/api";
import { setSaved } from "@/lib/account-server";

type Ctx = { params: Promise<{ slug: string }> };

const set = (saved: boolean) =>
  userRoute(async (_req: Request, { params }: Ctx, user) => {
    const { slug } = await params;
    if (!isSlug(slug) || !(await setSaved(user.id, slug, saved))) return notFound("That listing");
    return ok({ slug, saved });
  });

/** Saves a business (the heart). Saving one that is already saved changes nothing. */
export const PUT = set(true);
/** Unsaves it. */
export const DELETE = set(false);
