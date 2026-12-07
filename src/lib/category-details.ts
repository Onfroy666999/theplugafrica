import type { CatKey } from "./directory";

// The questions each category asks a business (issue #175), shown on its listing as key facts and, where `filter` is
// set, used as search filters (step 2). Edit this list to change what's asked: answers are stored by `key`, so renaming
// a label is safe; removing a question hides its old answers. Safe for client components.
//
// kinds: choice (one of the options; 2 to 4 options show as a segmented control, more as a dropdown) · multi (several,
// as chips) · yesno (a switch) · number · text.

export type DetailField =
  | { key: string; label: string; kind: "choice"; options: string[]; filter?: boolean; hint?: string }
  | { key: string; label: string; kind: "multi"; options: string[]; filter?: boolean; hint?: string }
  | { key: string; label: string; kind: "yesno"; filter?: boolean; hint?: string; yes?: string }
  | {
      key: string; label: string; kind: "number"; unit?: string; filter?: boolean; hint?: string; min?: number; max?: number;
      /** "At least" choices offered as a filter (default 1 to 4, as for bedrooms); a car's year uses 2010, 2015 … */
      steps?: number[];
      /** How a picked step reads as a chip: "2015 or newer" instead of "2015+ year". */
      stepSuffix?: string;
    }
  | { key: string; label: string; kind: "text"; filter?: boolean; hint?: string; max?: number };

export const CATEGORY_DETAILS: Record<CatKey, DetailField[]> = {
  rentals: [
    { key: "type", label: "Type", kind: "choice", options: ["Apartment", "House", "Room", "Office", "Shop", "Event space", "Equipment"], filter: true },
    { key: "bedrooms", label: "Bedrooms", kind: "number", min: 0, max: 20, filter: true },
    { key: "bathrooms", label: "Bathrooms", kind: "number", min: 0, max: 20 },
    { key: "furnished", label: "Furnished", kind: "choice", options: ["Furnished", "Semi-furnished", "Unfurnished"], filter: true },
    { key: "minStay", label: "Shortest stay", kind: "choice", options: ["A night", "A week", "A month", "A year"], filter: true },
    { key: "power", label: "Backup power", kind: "yesno", yes: "Generator or solar backup" },
    { key: "parking", label: "Parking", kind: "yesno", yes: "Parking on site" },
  ],
  "jobs-hr": [
    { key: "services", label: "What they do", kind: "multi", options: ["Recruitment", "Payroll", "Work permits", "Relocation", "Training", "Staffing"], filter: true },
    { key: "sectors", label: "Sectors", kind: "text", max: 120, hint: "e.g. Mining, NGOs, Tech" },
    { key: "feeBasis", label: "How they charge", kind: "choice", options: ["Per hire", "Monthly", "Per project"] },
  ],
  education: [
    { key: "levels", label: "Levels", kind: "multi", options: ["Nursery", "Primary", "JHS", "SHS", "University", "Adults"], filter: true },
    { key: "curriculum", label: "Curriculum", kind: "multi", options: ["GES", "Cambridge", "IB", "American", "French"], filter: true },
    { key: "mode", label: "Where", kind: "choice", options: ["In person", "Online", "Both"], filter: true },
    { key: "subjects", label: "Subjects", kind: "text", max: 160, hint: "e.g. Maths, French, coding" },
    { key: "boarding", label: "Boarding", kind: "yesno", yes: "Boarding available" },
  ],
  entertainment: [
    { key: "type", label: "Type", kind: "choice", options: ["Restaurant", "Bar or club", "Events", "Tours", "Venue", "Culture"], filter: true },
    { key: "capacity", label: "Capacity", kind: "number", unit: "people", min: 1, max: 100000 },
    { key: "booking", label: "Booking", kind: "choice", options: ["Walk in", "Book ahead"] },
    { key: "outdoor", label: "Outdoor space", kind: "yesno", yes: "Outdoor seating or space" },
  ],
  "special-services": [
    { key: "team", label: "Team", kind: "text", max: 40, hint: "e.g. 2 to 6 cleaners" },
    { key: "notice", label: "Notice needed", kind: "choice", options: ["Same day", "1 day", "2 to 3 days", "A week"], filter: true },
    { key: "supplies", label: "Supplies", kind: "yesno", yes: "Supplies included" },
    { key: "insured", label: "Insured", kind: "yesno", yes: "Insured for damage", filter: true },
    { key: "checked", label: "Staff checks", kind: "yesno", yes: "Staff police-checked", filter: true },
  ],
  "new-business": [
    { key: "experience", label: "Experience", kind: "number", unit: "years", min: 0, max: 80 },
    { key: "firstCall", label: "First consultation", kind: "choice", options: ["Free", "Paid"], filter: true },
    { key: "remote", label: "Works remotely", kind: "yesno", yes: "Works with clients abroad" },
  ],
  "invest-ngos": [
    { key: "focus", label: "Focus", kind: "multi", options: ["Agriculture", "Health", "Education", "Housing", "Energy", "Tech", "Women and youth"], filter: true },
    { key: "registration", label: "Registered as", kind: "text", max: 80, hint: "e.g. Company limited by guarantee" },
  ],
  emergency: [
    { key: "always", label: "24 hours", kind: "yesno", yes: "Open 24 hours", filter: true },
    { key: "coverage", label: "Covers", kind: "text", max: 120, hint: "e.g. Greater Accra" },
  ],
  classifieds: [
    { key: "condition", label: "Condition", kind: "multi", options: ["Brand new", "Foreign used", "Local used"], filter: true },
    { key: "delivery", label: "Delivery", kind: "yesno", yes: "Delivers", filter: true },
    { key: "warranty", label: "Warranty", kind: "text", max: 80, hint: "e.g. 3 months on parts" },
  ],
};

export type DetailValue = string | string[] | boolean | number;
export type Details = Record<string, DetailValue>;

export const fieldsFor = (cat: string) => CATEGORY_DETAILS[cat as CatKey] ?? [];

export function parseDetails(json: string | null | undefined): Details {
  try {
    const v = JSON.parse(json || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Keeps only valid answers to this category's questions: what the server stores. */
export const cleanDetails = (cat: string, raw: Record<string, unknown>): Details => cleanAnswers(fieldsFor(cat), raw);

/** Keeps only valid answers to these questions (category details, and items for sale in #183). */
export function cleanAnswers(fields: DetailField[], raw: Record<string, unknown>): Details {
  const out: Details = {};
  for (const f of fields) {
    const v = raw[f.key];
    if (v === undefined || v === null || v === "") continue;
    if (f.kind === "choice" && typeof v === "string" && f.options.includes(v)) out[f.key] = v;
    if (f.kind === "multi" && Array.isArray(v)) {
      const xs = f.options.filter((o) => v.includes(o));
      if (xs.length) out[f.key] = xs;
    }
    if (f.kind === "yesno" && typeof v === "boolean") out[f.key] = v;
    if (f.kind === "number") {
      const n = Number(v);
      if (Number.isInteger(n) && n >= (f.min ?? 0) && n <= (f.max ?? 1_000_000)) out[f.key] = n;
    }
    if (f.kind === "text" && typeof v === "string" && v.trim()) out[f.key] = v.trim().slice(0, f.max ?? 120);
  }
  return out;
}

/** Answers as [label, value] for the listing's key facts, in the category's order. "No" answers are left out. */
export function factsFor(cat: string, d: Details): [string, string][] {
  const rows: [string, string][] = [];
  for (const f of fieldsFor(cat)) {
    const v = d[f.key];
    if (v === undefined) continue;
    if (f.kind === "yesno") {
      if (v === true) rows.push([f.label, f.yes ?? "Yes"]);
    } else if (f.kind === "multi" && Array.isArray(v)) rows.push([f.label, v.join(", ")]);
    else if (f.kind === "number") rows.push([f.label, `${v}${f.unit ? ` ${f.unit}` : ""}`]);
    else rows.push([f.label, String(v)]);
  }
  return rows;
}
