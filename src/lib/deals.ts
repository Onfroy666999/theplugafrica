// Deals between customers and businesses (issue #144): the labels shared by the admin, the customer's deal page and
// the emails. Pure, so it can run anywhere.

export const DEAL_KIND = [
  { value: "concierge", label: "Through the concierge" },
  { value: "direct", label: "Direct" },
] as const;
export const dealKindLabel = (v: string) => DEAL_KIND.find((k) => k.value === v)?.label ?? v;

/** The customer's answer to "Is this right?". */
export const CUSTOMER_STATUS = [
  { value: "awaiting", label: "Awaiting the customer" },
  { value: "confirmed", label: "Confirmed by the customer" },
  { value: "disputed", label: "Issue reported" },
] as const;
export const customerStatusLabel = (v: string) => CUSTOMER_STATUS.find((s) => s.value === v)?.label ?? v;

/** What a customer can report about a deal. */
export const ISSUE_CATEGORIES = [
  { value: "price", label: "The price isn't what we agreed" },
  { value: "not_delivered", label: "The service or goods weren't delivered" },
  { value: "quality", label: "Poor quality or not as described" },
  { value: "conduct", label: "The business behaved badly" },
  { value: "fee", label: "A question about The Plug's fee" },
  { value: "other", label: "Something else" },
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number]["value"];
export const issueCategoryLabel = (v: string) => ISSUE_CATEGORIES.find((c) => c.value === v)?.label ?? v;

export const ISSUE_STATUS = [
  { value: "new", label: "New" },
  { value: "in_progress", label: "Being handled" },
  { value: "resolved", label: "Resolved" },
] as const;
