import type { DetailField, Details } from "./category-details";
import { ghs } from "./prices";

// Items a business sells one by one (issues #183 and #187, canvas boards J, L, N): cars, phones and electronics,
// furniture. Each kind is described here, in one place: its questions (same shapes as the category questions), how its
// title, card and facts read, its quick filters and its safety advice. A business sells a kind when it offers that
// kind's service. To add a kind, add an entry to ITEM_KINDS. Safe for client components.

const YEAR_NOW = new Date().getUTCFullYear();

export type Tone = "ok" | "plain";

/** A question about an item: a category-style question, plus how its answer shows on cards and pages. */
export type ItemField = DetailField & {
  required?: boolean;
  /** Offered as chips over a seller's items on its listing. */
  quick?: boolean;
  /** Answers worth a tag on the card: the option's text, or "yes" for a yes/no question. */
  badges?: Record<string, { label: string; tone: Tone }>;
  /** How an answer reads in the key facts, where the option's own text is too short. */
  factValues?: Record<string, string>;
};

export type ItemKind = {
  key: string;
  /** The service (slug) that turns this on for a business. */
  service: string;
  one: string;
  many: string;
  /** Heading on the listing and tab in the editor. */
  title: string;
  /** What the sellers are called where items and sellers are listed side by side. */
  sellers: string;
  fields: ItemField[];
  /** Answers that make the title, in order ("2019" "BMW" "X3"). An answer of "Other" is left out. */
  titleKeys: string[];
  /** The short line under the title on a card. */
  specKeys: string[];
  /** Left out of the key facts (already in the title). */
  factSkip: string[];
  sorts: string[];
  /** What a good set of photos shows, for the editor. */
  photoHint: string;
  /** The guided photos the apps ask for, in order (#224): the first is the cover. */
  shots: string[];
  photoNudge: string;
  aboutHint: string;
  /** "Before you pay" advice on the item's page. */
  tips: string[];
  schema: "Car" | "Product";
};

export const ITEM_KINDS: ItemKind[] = [
  {
    key: "car",
    service: "vehicles",
    one: "car",
    many: "cars",
    title: "Cars for sale",
    sellers: "Dealers",
    fields: [
      { key: "condition", label: "Condition", kind: "choice", options: ["Foreign used", "Local used", "Brand new"], filter: true, quick: true, required: true },
      {
        key: "make", label: "Make", kind: "choice", filter: true, required: true,
        options: ["Toyota", "Honda", "Hyundai", "Kia", "Nissan", "Mercedes-Benz", "BMW", "Lexus", "Ford", "Mitsubishi", "Volkswagen", "Mazda", "Suzuki", "Peugeot", "Land Rover", "Audi", "Chevrolet", "Jeep", "Other"],
      },
      { key: "model", label: "Model", kind: "text", max: 60, hint: "e.g. Camry SE" },
      { key: "year", label: "Year", kind: "number", min: 1980, max: YEAR_NOW + 1, filter: true, steps: [2010, 2015, 2018, 2021], stepSuffix: "or newer", required: true },
      { key: "mileage", label: "Mileage", kind: "number", unit: "km", min: 0, max: 2_000_000, required: true },
      { key: "transmission", label: "Gearbox", kind: "choice", options: ["Automatic", "Manual"], filter: true, quick: true, required: true },
      { key: "fuel", label: "Fuel", kind: "choice", options: ["Petrol", "Diesel", "Hybrid", "Electric", "Gas"], filter: true, required: true },
      { key: "colour", label: "Colour", kind: "text", max: 30 },
      {
        key: "customs", label: "Customs duty", kind: "choice", options: ["Cleared", "Dealer pays", "Buyer pays"],
        badges: { Cleared: { label: "Customs cleared", tone: "ok" }, "Dealer pays": { label: "Duty paid by dealer", tone: "plain" }, "Buyer pays": { label: "Buyer pays duty", tone: "plain" } },
        factValues: { "Dealer pays": "Paid by the dealer", "Buyer pays": "Paid by the buyer" },
      },
      { key: "registered", label: "Registered", kind: "yesno", yes: "Registered in Ghana", filter: true, quick: true, badges: { yes: { label: "Registered", tone: "ok" } } },
      { key: "exchange", label: "Exchange", kind: "yesno", yes: "Exchange possible", filter: true, quick: true, badges: { yes: { label: "Exchange possible", tone: "plain" } } },
    ],
    titleKeys: ["year", "make", "model"],
    specKeys: ["mileage", "transmission", "fuel"],
    factSkip: ["make", "model"],
    sorts: ["newest", "price-asc", "price-desc", "year", "mileage"],
    photoHint: "Show the outside from each side, the inside, the engine and the papers.",
    shots: ["Front, at an angle", "Front", "Side", "Back", "Inside, front seats", "Back seats", "Dashboard and mileage", "Engine", "Boot", "Papers"],
    photoNudge: "add the inside, the engine and the papers",
    aboutHint: "History, service record, extras, what's been replaced.",
    tips: ["See the car and its papers in person, and take a test drive.", "Check the chassis number against the documents, and the papers with DVLA.", "Never send a deposit to hold a car you haven't seen."],
    schema: "Car",
  },
  {
    key: "phone",
    service: "phones-electronics",
    one: "item",
    many: "items",
    title: "Phones & electronics for sale",
    sellers: "Sellers",
    fields: [
      { key: "type", label: "Type", kind: "choice", options: ["Phone", "Tablet", "Laptop", "TV", "Audio", "Camera", "Gaming", "Accessory", "Other"], filter: true, quick: true, required: true },
      { key: "condition", label: "Condition", kind: "choice", options: ["Brand new", "Foreign used", "Refurbished", "Local used"], filter: true, quick: true, required: true },
      {
        key: "brand", label: "Brand", kind: "choice", filter: true, required: true,
        options: ["Apple", "Samsung", "Tecno", "Infinix", "Itel", "Xiaomi", "Huawei", "Google", "Oppo", "Nokia", "HP", "Dell", "Lenovo", "LG", "Sony", "Other"],
      },
      { key: "model", label: "Model", kind: "text", max: 60, hint: "e.g. iPhone 13 Pro", required: true },
      { key: "storage", label: "Storage", kind: "choice", options: ["32GB", "64GB", "128GB", "256GB", "512GB", "1TB"], filter: true },
      { key: "colour", label: "Colour", kind: "text", max: 30 },
      { key: "warranty", label: "Warranty", kind: "text", max: 40, hint: "e.g. 3 months" },
      { key: "boxed", label: "In its box", kind: "yesno", yes: "Comes in its box", badges: { yes: { label: "In its box", tone: "plain" } } },
      { key: "delivery", label: "Delivery", kind: "yesno", yes: "Delivers", filter: true, quick: true, badges: { yes: { label: "Delivers", tone: "ok" } } },
      { key: "exchange", label: "Swap", kind: "yesno", yes: "Swap possible", filter: true, badges: { yes: { label: "Swap possible", tone: "plain" } } },
    ],
    titleKeys: ["brand", "model", "storage"],
    specKeys: ["type", "colour"],
    factSkip: ["brand", "model"],
    sorts: ["newest", "price-asc", "price-desc"],
    photoHint: "Show the front, the back, the screen switched on, and the box or receipt if you have them.",
    shots: ["Front, screen on", "Back", "Sides and buttons", "Any marks", "Box or receipt"],
    photoNudge: "add the back, the screen switched on and the box",
    aboutHint: "Battery health, what's in the box, any marks or repairs.",
    tips: ["See it switched on and test it before you pay: screen, camera, sound, charging.", "Check it isn't locked to an account or a network, and ask for the receipt or box.", "Never pay to have something held or sent before you've seen it."],
    schema: "Product",
  },
  {
    key: "furniture",
    service: "furniture-home",
    one: "item",
    many: "items",
    title: "Furniture & home for sale",
    sellers: "Sellers",
    fields: [
      { key: "name", label: "What it is", kind: "text", max: 70, hint: "e.g. 3-seater leather sofa", required: true },
      { key: "type", label: "Type", kind: "choice", options: ["Sofa", "Bed", "Table", "Chair", "Wardrobe", "Storage", "Office", "Outdoor", "Appliance", "Decor", "Other"], filter: true, quick: true, required: true },
      { key: "condition", label: "Condition", kind: "choice", options: ["Brand new", "Used", "Made to order"], filter: true, quick: true, required: true },
      { key: "material", label: "Material", kind: "text", max: 40, hint: "e.g. Odum wood, leather" },
      { key: "size", label: "Size", kind: "text", max: 40, hint: "e.g. 200 × 90 × 85 cm" },
      { key: "colour", label: "Colour", kind: "text", max: 30 },
      { key: "delivery", label: "Delivery", kind: "yesno", yes: "Delivers", filter: true, quick: true, badges: { yes: { label: "Delivers", tone: "ok" } } },
      { key: "assembly", label: "Assembly", kind: "yesno", yes: "Assembly included", filter: true, badges: { yes: { label: "Assembly included", tone: "plain" } } },
    ],
    titleKeys: ["name"],
    specKeys: ["material", "size"],
    factSkip: ["name"],
    sorts: ["newest", "price-asc", "price-desc"],
    photoHint: "Show the whole piece, close-ups of the material and joints, and any marks.",
    shots: ["The whole piece", "From another side", "Material, close up", "Joints and legs", "Any marks"],
    photoNudge: "add close-ups of the material and any marks",
    aboutHint: "Age, wear, what it's made of, how it's delivered.",
    tips: ["See it in person and check the joints, the fabric and the finish.", "Agree delivery and assembly, and who pays for them, before you pay.", "For made-to-order pieces, get the size, material, price and date in writing."],
    schema: "Product",
  },
];

export const itemKind = (key: string) => ITEM_KINDS.find((k) => k.key === key);

/** The questions asked when adding an item quickly (#224): every required one and those that make the title. The rest can wait. */
export const quickFields = (k: ItemKind) => k.fields.filter((f) => f.required || k.titleKeys.includes(f.key));

/** The kinds of item this business sells, from the services it offers. */
export const itemKindsFor = (serviceSlugs: string[]) => ITEM_KINDS.filter((k) => serviceSlugs.includes(k.service));

/** The kind sold under a service ("vehicles" -> cars), if any. */
export const itemKindForService = (serviceSlug: string) => ITEM_KINDS.find((k) => k.service === serviceSlug) ?? null;

export const ITEM_STATUSES = [
  { value: "shown", label: "Shown" },
  { value: "arriving", label: "Arriving" },
  { value: "sold", label: "Sold" },
  // Off the site, kept for later (#224): copies and spreadsheet rows start here, and so does an item nobody confirmed was still for sale.
  { value: "hidden", label: "Hidden" },
] as const;

export const PUBLIC_ITEM_STATUSES = ["shown", "arriving"];

/** A few good photos sell an item; fewer than this gets a nudge in the editor. */
export const GOOD_PHOTO_COUNT = 5;
export const MAX_ITEM_PHOTOS = 12;

/** "2019 BMW X3 xDrive30i", "Apple iPhone 13 Pro 256GB". A brand of "Other" is left out: the model carries it. */
export function itemTitle(kind: string, d: Details): string {
  const k = itemKind(kind);
  if (!k) return "";
  return k.titleKeys.map((key) => d[key]).filter((x) => x !== undefined && x !== "" && x !== "Other").join(" ").trim();
}

export type SaleItemView = {
  id: string;
  kind: string;
  title: string;
  pricePesewas: number;
  wasPesewas: number | null;
  details: Details;
  about: string;
  images: string[];
  status: string;
  arrivesOn: string | null;
  createdAt: string;
  /** Waiting for the seller's answer to "Still for sale?" (#224). Public pages never show it; the API leaves it out. */
  asked?: boolean;
};

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Accra" }).format(new Date(iso));

/** One answer as text: "68,000 km", "2019", "Automatic". Years and other plain numbers aren't grouped. */
function answerText(f: ItemField, v: Details[string] | undefined): string | null {
  if (v === undefined || v === "") return null;
  if (f.kind === "yesno") return v === true ? "Yes" : "No";
  if (f.kind === "number" && typeof v === "number") return f.unit ? `${v.toLocaleString("en-GB")} ${f.unit}` : String(v);
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

/** The short line under an item's title: "68,000 km · Automatic · Petrol". */
export function itemSpecs(i: Pick<SaleItemView, "kind" | "details">): string[] {
  const k = itemKind(i.kind);
  if (!k) return [];
  return k.specKeys.map((key) => {
    const f = k.fields.find((x) => x.key === key);
    return f ? answerText(f, i.details[key]) : null;
  }).filter((x): x is string => Boolean(x));
}

export type Badge = { label: string; tone: Tone };

/** Papers and terms worth seeing on a card: what's done first (green), then terms. */
export function itemBadges(i: Pick<SaleItemView, "kind" | "details">): Badge[] {
  const k = itemKind(i.kind);
  if (!k) return [];
  const out: Badge[] = [];
  for (const f of k.fields) {
    const v = i.details[f.key];
    const b = f.badges?.[v === true ? "yes" : String(v)];
    if (b && v !== undefined && v !== false) out.push(b);
  }
  return [...out.filter((b) => b.tone === "ok"), ...out.filter((b) => b.tone !== "ok")];
}

export const arrivalLabel = (i: Pick<SaleItemView, "status" | "arrivesOn">) =>
  i.status === "arriving" ? (i.arrivesOn ? `Arriving ${day(i.arrivesOn)}` : "Arriving soon") : null;

/** The key facts grid on an item's page, in the kind's order. Yes/no questions always show, as Yes or No. */
export function itemFacts(i: Pick<SaleItemView, "kind" | "details">): [string, string][] {
  const k = itemKind(i.kind);
  if (!k) return [];
  const rows: [string, string][] = [];
  for (const f of k.fields) {
    if (k.factSkip.includes(f.key)) continue;
    const v = i.details[f.key];
    const text = f.kind === "yesno" ? (v === true ? "Yes" : "No") : answerText(f, v);
    if (text) rows.push([f.label, f.factValues?.[String(v)] ?? text]);
  }
  return rows;
}

// ---- Quick filters and sorting on a seller's listing (board J) ----

export type QuickFilter = { key: string; field: string; label: string; test: (i: SaleItemView) => boolean };

/** Chips over a seller's items, from the kind's `quick` questions. Only chips that narrow the list show. */
export function quickFilters(kind: string, items: SaleItemView[]): (QuickFilter & { count: number })[] {
  const k = itemKind(kind);
  if (!k) return [];
  const all: QuickFilter[] = [];
  for (const f of k.fields) {
    if (!f.quick) continue;
    if (f.kind === "choice") for (const o of f.options) all.push({ key: `${f.key}:${o}`, field: f.key, label: o, test: (i) => i.details[f.key] === o });
    if (f.kind === "yesno") all.push({ key: `${f.key}:yes`, field: f.key, label: f.badges?.yes?.label ?? f.yes ?? f.label, test: (i) => i.details[f.key] === true });
  }
  return all.map((f) => ({ ...f, count: items.filter(f.test).length })).filter((f) => f.count > 0 && f.count < items.length);
}

/** Picked chips: options of one question are alternatives (any of them); different questions must all hold. */
export function applyQuick(items: SaleItemView[], filters: QuickFilter[], picked: string[]) {
  const on = filters.filter((f) => picked.includes(f.key));
  const groups = new Map<string, QuickFilter[]>();
  for (const f of on) groups.set(f.field, [...(groups.get(f.field) ?? []), f]);
  return items.filter((i) => [...groups.values()].every((g) => g.some((f) => f.test(i))));
}

export const ITEM_SORTS = [
  { value: "newest", label: "Newest listed" },
  { value: "price-asc", label: "Lowest price" },
  { value: "price-desc", label: "Highest price" },
  { value: "year", label: "Newest year" },
  { value: "mileage", label: "Lowest mileage" },
];

/** The sort choices that make sense for a kind (no "Lowest mileage" for a sofa). */
export const sortsFor = (kind: string) => ITEM_SORTS.filter((s) => (itemKind(kind)?.sorts ?? ["newest", "price-asc", "price-desc"]).includes(s.value));

export function sortItems<T extends SaleItemView>(items: T[], sort: string): T[] {
  const num = (i: T, k: string) => (typeof i.details[k] === "number" ? (i.details[k] as number) : null);
  const by = (f: (a: T, b: T) => number) => [...items].sort(f);
  // Missing values go last whichever way the sort runs.
  const nullsLast = (k: string, dir: 1 | -1) => (a: T, b: T) => {
    const x = num(a, k), y = num(b, k);
    if (x == null) return y == null ? 0 : 1;
    if (y == null) return -1;
    return (x - y) * dir;
  };
  if (sort === "price-asc") return by((a, b) => a.pricePesewas - b.pricePesewas);
  if (sort === "price-desc") return by((a, b) => b.pricePesewas - a.pricePesewas);
  if (sort === "year") return by(nullsLast("year", -1));
  if (sort === "mileage") return by(nullsLast("mileage", 1));
  return by((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** "12 cars from GH₵ 148,000" for the contact card; "1 car: GH₵ 148,000" for one. Several kinds read as "items". */
export function forSaleHeadline(kind: string, count: number, fromPesewas: number) {
  if (!count) return null;
  const k = itemKind(kind);
  const one = k?.one ?? "item", many = k?.many ?? "items";
  return count === 1 ? `1 ${one}: ${ghs(fromPesewas)}` : `${count} ${many} from ${ghs(fromPesewas)}`;
}

/** An item as search sees it (issue #187): the item, plus who sells it and where. */
export type ItemHit = SaleItemView & {
  seller: { slug: string; name: string; area: string; city: string; status: "verified" | "in-review"; isExample?: boolean };
};
