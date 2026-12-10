import { ok, route } from "@/lib/api";
import { REVIEW_TAGS } from "@/lib/review-tags";

/** The quick tags a review can carry (#219): send the keys with a review, show the labels. New ones are added at the end. */
export const GET = route(async () => ok({ tags: REVIEW_TAGS.map((t) => ({ key: t.key, label: t.label })) }, { cache: true }));
