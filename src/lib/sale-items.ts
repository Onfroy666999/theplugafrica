import type { DetailField, Details } from "./category-details";
import { ghs } from "./prices";

// Items a business sells one by one (issue #183, canvas boards J, L, N): cars first. Each kind lists its own questions
// (same shapes as the category questions); a business sells a kind when it offers that kind's service. Safe for client
// components.

const YEAR_NOW = new Date().getUTCFullYear();

export const CAR_MAKES = [
  "Toyota", "Honda", "Hyundai", "Kia", "Nissan", "Mercedes-Benz", "BMW", "Lexus", "Ford", "Mitsubishi", "Volkswagen",
  "Mazda", "Suzuki", "Peugeot", "Land Rover", "Audi", "Chevrolet", "Jeep", "Other",
];

export type ItemKind = {
  key: string;
  /** The service (slug) that turns this on for a business. */
  service: string;
  one: string;
  many: string;
  title: string;
  fields: (DetailField & { required?: boolean })[];
};

export const ITEM_KINDS: ItemKind[] = [
  {
    key: "car",
    service: "vehicles",
    one: "car",
    many: "cars",
    title: "Cars for sale",
    fields: [
      { key: "condition", label: "Condition", kind: "choice", options: ["Foreign used", "Local used", "Brand new"], filter: true, required: true },
      { key: "make", label: "Make", kind: "choice", options: CAR_MAKES, required: true },
      { key: "model", label: "Model", kind: "text", max: 60, hint: "e.g. Camry SE" },
      { key: "year", label: "Year", kind: "number", min: 1980, max: YEAR_NOW + 1, required: true },
      { key: "mileage", label: "Mileage", kind: "number", unit: "km", min: 0, max: 2_000_000, required: true },
      { key: "transmission", label: "Gearbox", kind: "choice", options: ["Automatic", "Manual"], filter: true, required: true },
      { key: "fuel", label: "Fuel", kind: "choice", options: ["Petrol", "Diesel", "Hybrid", "Electric", "Gas"], required: true },
      { key: "colour", label: "Colour", kind: "text", max: 30 },
      { key: "customs", label: "Customs duty", kind: "choice", options: ["Cleared", "Dealer pays", "Buyer pays"] },
      { key: "registered", label: "Registered", kind: "yesno", yes: "Registered in Ghana", filter: true },
      { key: "exchange", label: "Exchange", kind: "yesno", yes: "Exchange possible", filter: true },
    ],
  },
];

export const itemKind = (key: string) => ITEM_KINDS.find((k) => k.key === key);

/** The kind of item this business sells, from the services it offers; null if none. */
export const itemKindFor = (serviceSlugs: string[]) => ITEM_KINDS.find((k) => serviceSlugs.includes(k.service)) ?? null;

export const ITEM_STATUSES = [
  { value: "shown", label: "Shown" },
  { value: "arriving", label: "Arriving" },
  { value: "sold", label: "Sold" },
] as const;

export const PUBLIC_ITEM_STATUSES = ["shown", "arriving"];

/** A few good photos sell a car; fewer than this gets a nudge in the editor. */
export const GOOD_PHOTO_COUNT = 5;
export const MAX_ITEM_PHOTOS = 12;

/** "2019 BMW X3 xDrive30i". With make "Other" the model carries the make. */
export function itemTitle(kind: string, d: Details): string {
  if (kind === "car") {
    const make = d.make === "Other" ? "" : String(d.make ?? "");
    return [d.year, make, d.model].filter((x) => x !== undefined && x !== "").join(" ").trim();
  }
  return String(d.name ?? "");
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
};

const km = (n: number) => `${n.toLocaleString("en-GB")} km`;
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Accra" }).format(new Date(iso));

/** The short line under a car's title: "68,000 km · Automatic · Petrol". */
export function itemSpecs(i: Pick<SaleItemView, "kind" | "details">): string[] {
  const d = i.details;
  if (i.kind !== "car") return [];
  return [typeof d.mileage === "number" ? km(d.mileage) : null, d.transmission, d.fuel].filter(Boolean).map(String);
}

export type Badge = { label: string; tone: "ok" | "plain" | "gold" };

/** Papers and terms worth seeing on a card: green for what's done, plain for terms, gold for arrival. */
export function itemBadges(i: Pick<SaleItemView, "kind" | "details" | "status" | "arrivesOn">): Badge[] {
  const d = i.details;
  const out: Badge[] = [];
  if (i.kind === "car") {
    if (d.customs === "Cleared") out.push({ label: "Customs cleared", tone: "ok" });
    if (d.registered === true) out.push({ label: "Registered", tone: "ok" });
    if (d.customs === "Dealer pays") out.push({ label: "Duty paid by dealer", tone: "plain" });
    if (d.customs === "Buyer pays") out.push({ label: "Buyer pays duty", tone: "plain" });
    if (d.exchange === true) out.push({ label: "Exchange possible", tone: "plain" });
  }
  return out;
}

export const arrivalLabel = (i: Pick<SaleItemView, "status" | "arrivesOn">) =>
  i.status === "arriving" ? (i.arrivesOn ? `Arriving ${day(i.arrivesOn)}` : "Arriving soon") : null;

/** The key facts grid on an item's page, in the kind's order. */
export function itemFacts(i: Pick<SaleItemView, "kind" | "details">): [string, string][] {
  const k = itemKind(i.kind);
  if (!k) return [];
  const d = i.details;
  const rows: [string, string][] = [];
  for (const f of k.fields) {
    if (f.key === "make" || f.key === "model") continue; // in the title
    const v = d[f.key];
    if (f.kind === "yesno") {
      rows.push([f.label, v === true ? "Yes" : "No"]);
      continue;
    }
    if (v === undefined || v === "") continue;
    if (f.key === "mileage" && typeof v === "number") rows.push([f.label, km(v)]);
    else if (f.key === "customs") rows.push([f.label, v === "Cleared" ? "Cleared" : v === "Dealer pays" ? "Paid by the dealer" : "Paid by the buyer"]);
    else rows.push([f.label, String(v)]);
  }
  return rows;
}

// ---- Quick filters and sorting on a dealer's listing (board J) ----

export type QuickFilter = { key: string; label: string; test: (i: SaleItemView) => boolean };

/** Chips over a dealer's cars: each condition, automatic, registered, exchange. Only chips that match something show. */
export function quickFilters(kind: string, items: SaleItemView[]): (QuickFilter & { count: number })[] {
  if (kind !== "car") return [];
  const all: QuickFilter[] = [
    ...["Foreign used", "Local used", "Brand new"].map((c) => ({ key: `c:${c}`, label: c, test: (i: SaleItemView) => i.details.condition === c })),
    { key: "auto", label: "Automatic", test: (i) => i.details.transmission === "Automatic" },
    { key: "reg", label: "Registered", test: (i) => i.details.registered === true },
    { key: "swap", label: "Exchange possible", test: (i) => i.details.exchange === true },
  ];
  return all.map((f) => ({ ...f, count: items.filter(f.test).length })).filter((f) => f.count > 0 && f.count < items.length);
}

/** Picked chips: conditions are alternatives (any of them), the rest must all hold. */
export function applyQuick(items: SaleItemView[], filters: QuickFilter[], picked: string[]) {
  const on = filters.filter((f) => picked.includes(f.key));
  const conds = on.filter((f) => f.key.startsWith("c:"));
  const rest = on.filter((f) => !f.key.startsWith("c:"));
  return items.filter((i) => (!conds.length || conds.some((f) => f.test(i))) && rest.every((f) => f.test(i)));
}

export const ITEM_SORTS = [
  { value: "newest", label: "Newest listed" },
  { value: "price-asc", label: "Lowest price" },
  { value: "price-desc", label: "Highest price" },
  { value: "year", label: "Newest year" },
  { value: "mileage", label: "Lowest mileage" },
];

export function sortItems(items: SaleItemView[], sort: string): SaleItemView[] {
  const num = (i: SaleItemView, k: string) => (typeof i.details[k] === "number" ? (i.details[k] as number) : null);
  const by = (f: (a: SaleItemView, b: SaleItemView) => number) => [...items].sort(f);
  // Missing values go last whichever way the sort runs.
  const nullsLast = (k: string, dir: 1 | -1) => (a: SaleItemView, b: SaleItemView) => {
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

/** "12 cars from GH₵ 148,000" for the contact card; "1 car: GH₵ 148,000" for one. */
export function forSaleHeadline(kind: string, count: number, fromPesewas: number) {
  const k = itemKind(kind);
  if (!k || !count) return null;
  return count === 1 ? `1 ${k.one}: ${ghs(fromPesewas)}` : `${count} ${k.many} from ${ghs(fromPesewas)}`;
}
