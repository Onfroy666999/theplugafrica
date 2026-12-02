// Emergency help (issues #11, #149): categories with services inside. Each service has government numbers the team
// verified (EmergencyContact) and, where they exist, private providers listed as businesses in the Emergency category
// (a Service with the same slug). Requests to a private provider go straight to it, with no commission. Pure, so the
// admin, the public page and the unit tests share one copy.
import { z } from "zod";

export const EMERGENCY_CATEGORIES = [
  {
    key: "health",
    label: "Health",
    line: "Ambulances, hospitals with an emergency unit, and pharmacies open late.",
    services: [
      { value: "ambulance", label: "Ambulance", hint: "National Ambulance Service and private ambulances" },
      { value: "hospital", label: "Hospitals & clinics", hint: "Hospitals and clinics with an emergency unit" },
      { value: "pharmacy", label: "Pharmacies", hint: "Late-night and 24-hour pharmacies" },
    ],
  },
  {
    key: "security",
    label: "Security",
    line: "Police, help with violence and abuse, and private security.",
    services: [
      { value: "police", label: "Police", hint: "Ghana Police Service" },
      { value: "violence", label: "Violence & abuse", hint: "Help for domestic violence and abuse, including of children" },
      { value: "security", label: "Private security", hint: "Guards, alarm response and patrols" },
    ],
  },
  {
    key: "fire",
    label: "Fire & rescue",
    line: "Fires, people trapped, and rescues.",
    services: [{ value: "fire", label: "Fire & rescue", hint: "Ghana National Fire Service" }],
  },
  {
    key: "roadside",
    label: "Roadside",
    line: "Breakdowns, towing and accidents on the road.",
    services: [{ value: "towing", label: "Towing & breakdown", hint: "Recovery trucks and roadside repair" }],
  },
  {
    key: "disaster",
    label: "Disaster",
    line: "Floods, building collapses and other disasters.",
    services: [{ value: "disaster", label: "Disasters & floods", hint: "National Disaster Management Organisation (NADMO)" }],
  },
  {
    key: "utilities",
    label: "Utilities",
    line: "Power cuts, dangerous cables, burst water mains and gas leaks.",
    services: [
      { value: "power", label: "Electricity faults", hint: "Fallen cables, sparks and power cuts" },
      { value: "water", label: "Water", hint: "Burst mains and no supply" },
      { value: "gas", label: "Gas leaks", hint: "Leaks and gas emergencies" },
    ],
  },
  {
    key: "embassies",
    label: "Embassies",
    line: "Consular help for foreign nationals: lost passports, arrests, emergencies abroad.",
    services: [{ value: "embassy", label: "Embassies", hint: "Consular help for foreign nationals" }],
  },
] as const;

export type EmergencyCategory = (typeof EMERGENCY_CATEGORIES)[number]["key"];

/**
 * Every service, in page order, with its category. "other" catches anything not filed yet. The values are also the
 * slugs of the Emergency category's services that private providers are listed under (src/lib/taxonomy.ts).
 */
export const EMERGENCY_SERVICES = [
  ...EMERGENCY_CATEGORIES.flatMap((c) => c.services.map((s) => ({ ...s, category: c.key as string }))),
  { value: "other", label: "Other", hint: "Other emergency help", category: "other" },
] as const;
export type EmergencyService = (typeof EMERGENCY_SERVICES)[number]["value"];

export const emergencyService = (v: string) => EMERGENCY_SERVICES.find((s) => s.value === v);
/** "Health › Ambulance", for the admin's pickers. */
export const emergencyServiceLabel = (v: string) => {
  const s = emergencyService(v);
  const c = EMERGENCY_CATEGORIES.find((x) => x.key === s?.category);
  return s ? (c && c.services.length > 1 ? `${c.label} › ${s.label}` : s.label) : v;
};

/** Cities on the Emergency page; "" means the whole country. */
export const EMERGENCY_CITIES = ["Accra", "Kumasi", "Takoradi", "Tamale"] as const;
export const NATIONWIDE = "";

/** Numbers checked longer ago than this are flagged in the admin to check again. */
export const RECHECK_DAYS = 180;
export const needsRecheck = (verifiedAt: Date | null, now = new Date()) => !!verifiedAt && now.getTime() - verifiedAt.getTime() > RECHECK_DAYS * 86_400_000;

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const phone = z.string().trim().regex(/^\+?[\d\s()-]{3,25}$/, "Use digits only, for example 112 or +233 30 277 3906");

export const EmergencySchema = z
  .object({
    id: z.string().optional(),
    city: z.union([z.literal(NATIONWIDE), z.enum(EMERGENCY_CITIES)]),
    service: z.enum(EMERGENCY_SERVICES.map((s) => s.value) as [EmergencyService, ...EmergencyService[]]),
    name: z.string().trim().min(2, "Add the name, for example National Ambulance Service").max(120),
    phone,
    altPhone: z.union([z.literal(""), phone]).optional().transform((v) => v || null),
    address: opt(200),
    notes: opt(200),
    source: opt(200),
    sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/, message: "Use a full web address starting with https://" })]).optional().transform((v) => v || null),
    verified: z.enum(["true", "false"]).default("false"),
  })
  // A number can only be public once we've written down where it was confirmed.
  .refine((d) => d.verified === "false" || d.source, { message: "Say where you confirmed the number before marking it verified.", path: ["source"] });

/** A tel: link that works from any phone. */
export const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;
