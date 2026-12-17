// Quick tags on a review (#219): what went well, tapped instead of (or as well as) written. Client-safe.
// Keys are stored on the review and sent by the apps: never rename or remove a key; add new ones at the end.

export const REVIEW_TAGS = [
  { key: "on_time", label: "On time" },
  { key: "fair_price", label: "Fair price" },
  { key: "good_work", label: "Good work" },
  { key: "easy_to_reach", label: "Easy to reach" },
  { key: "honest", label: "Honest" },
  { key: "would_use_again", label: "Would use again" },
] as const;

export type ReviewTag = (typeof REVIEW_TAGS)[number]["key"];

export const REVIEW_TAG_KEYS = REVIEW_TAGS.map((t) => t.key) as [ReviewTag, ...ReviewTag[]];

/** Labels for stored keys, in the list's order; unknown keys are skipped. */
export function reviewTagLabels(keys: readonly string[]): string[] {
  return REVIEW_TAGS.filter((t) => keys.includes(t.key)).map((t) => t.label);
}

/** Without tags a review needs at least this many characters of text; with tags the words are optional. */
export const REVIEW_MIN_WORDS = 20;
