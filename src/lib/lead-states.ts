// A lead's state on the business dashboard (issue #156). Safe to import in client components.

export type LeadState = "new" | "replied" | "quoted" | "closed" | "deal";

export const LEAD_STATES: { value: LeadState; label: string }[] = [
  { value: "new", label: "New" },
  { value: "replied", label: "Replied" },
  { value: "quoted", label: "Quote sent" },
  { value: "deal", label: "Deal done" },
  { value: "closed", label: "Closed" },
];
export const leadStateLabel = (s: string) => LEAD_STATES.find((x) => x.value === s)?.label ?? s;
