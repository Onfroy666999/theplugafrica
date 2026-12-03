// Price lists (issue #175). Safe for client components. Prices are kept in pesewas; shown as GH₵ like Ghana's own
// marketplaces (Jiji, Tonaton, Meqasa).

export const PRICE_UNITS = [
  { value: "fixed", label: "Fixed price", suffix: "" },
  { value: "from", label: "From", suffix: "" },
  { value: "hour", label: "Per hour", suffix: " / hour" },
  { value: "day", label: "Per day", suffix: " / day" },
  { value: "month", label: "Per month", suffix: " / month" },
  { value: "quote", label: "On request (quote)", suffix: "" },
] as const;

export type PriceUnit = (typeof PRICE_UNITS)[number]["value"];
export const isPriceUnit = (u: string): u is PriceUnit => PRICE_UNITS.some((x) => x.value === u);

export type PriceItemView = {
  id: string;
  group: string;
  name: string;
  note: string | null;
  duration: string | null;
  unit: string;
  pricePesewas: number | null;
  popular: boolean;
};

/** "GH₵ 1,050" (no pesewas unless there are some). */
export function ghs(pesewas: number) {
  const cedis = pesewas / 100;
  return `GH₵ ${cedis.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(cedis) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** Short form for chips and ranges: GH₵ 250K, GH₵ 1.2M. */
export function ghsShort(pesewas: number) {
  const c = pesewas / 100;
  if (c >= 1_000_000) return `GH₵ ${(c / 1_000_000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}M`;
  if (c >= 10_000) return `GH₵ ${Math.round(c / 1000)}K`;
  return ghs(pesewas);
}

/** How one item's price reads: "GH₵ 300", "from GH₵ 1,200", "GH₵ 60 / hour", "Quote". */
export function priceText(i: Pick<PriceItemView, "unit" | "pricePesewas">) {
  if (i.unit === "quote" || i.pricePesewas == null) return { lead: "", amount: "Quote", suffix: "" };
  const u = PRICE_UNITS.find((x) => x.value === i.unit);
  return { lead: i.unit === "from" ? "from " : "", amount: ghs(i.pricePesewas), suffix: u?.suffix ?? "" };
}

/** The headline price for a listing: the lowest one-off price, else the lowest per-period one. */
export function lowestPrice(items: Pick<PriceItemView, "unit" | "pricePesewas">[]): { pesewas: number; unit: string } | null {
  const priced = items.filter((i) => i.unit !== "quote" && i.pricePesewas != null && i.pricePesewas > 0);
  const oneOff = priced.filter((i) => i.unit === "fixed" || i.unit === "from");
  const pool = oneOff.length ? oneOff : priced;
  if (!pool.length) return null;
  const min = pool.reduce((a, b) => (b.pricePesewas! < a.pricePesewas! ? b : a));
  return { pesewas: min.pricePesewas!, unit: oneOff.length ? "from" : min.unit };
}

/** "From GH₵ 300", "From GH₵ 6,500 / month". */
export function fromLabel(pesewas: number, unit: string | null | undefined) {
  const u = PRICE_UNITS.find((x) => x.value === unit);
  const per = unit && unit !== "from" && unit !== "fixed" ? (u?.suffix ?? "") : "";
  return `From ${ghs(pesewas)}${per}`;
}

/** Items grouped in the order the business set, for tabs. Items without a group go under "Prices". */
export function groupItems<T extends { group: string }>(items: T[]) {
  const groups: { name: string; items: T[] }[] = [];
  for (const i of items) {
    const name = i.group.trim() || "Prices";
    const g = groups.find((x) => x.name === name);
    if (g) g.items.push(i);
    else groups.push({ name, items: [i] });
  }
  return groups;
}
