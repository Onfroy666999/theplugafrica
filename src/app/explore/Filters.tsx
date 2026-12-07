"use client";

import { Slider } from "@base-ui/react/slider";
import { Segmented } from "@/components/ui/Segmented";
import { Toggle } from "@/components/ui/Switch";
import { fieldsFor, type DetailField } from "@/lib/category-details";
import { ghsShort } from "@/lib/prices";
import { stepsOf, type FacetCounts, type Facets, type PriceBucket } from "@/lib/search";
import { Button } from "@/components/ui/Button";
import { PageSheet, SheetClose } from "@/components/ui/Sheet";

// Search filters (issue #178, canvas boards M and P): one panel for the desktop sidebar and the phone Refine page.
// Who's selling first (the filter that protects people most), then price, then the category's own questions.

export type FilterState = { verifiedOnly: boolean; priceMin: number | null; priceMax: number | null; facets: Facets };
export const EMPTY_FILTERS: FilterState = { verifiedOnly: false, priceMin: null, priceMax: null, facets: {} };

export function activeCount(s: FilterState) {
  return (s.verifiedOnly ? 1 : 0) + (s.priceMin != null || s.priceMax != null ? 1 : 0) + Object.values(s.facets).filter((v) => !(Array.isArray(v) && !v.length)).length;
}

const Shield = ({ className = "h-6 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2.5l8 3.4v6.2c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V5.9l8-3.4z" className="fill-gold" />
    <path d="M8.4 12.2l2.4 2.4 4.8-4.9" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex items-baseline justify-between gap-3">
      <h3 className="font-heading text-[16px] font-bold text-navy">{children}</h3>
      {aside}
    </div>
  );
}

/** Who's selling: a choice with its reason, not a toggle. */
function WhoSelling({ value, onChange, counts, stacked }: { value: boolean; onChange: (v: boolean) => void; counts: { verified: number; all: number }; stacked: boolean }) {
  const card = (on: boolean) =>
    `press relative flex w-full gap-3 rounded-[18px] p-4 text-left transition-colors duration-150 ${on ? "border-2 border-navy bg-white" : "border border-navy/12 bg-white hover:border-navy/30"} ${stacked ? "items-center" : "flex-col"}`;
  const check = (
    <span aria-hidden="true" className="absolute top-3 right-3 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-navy">
      <svg viewBox="0 0 24 24" className="h-3 w-3"><path fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    </span>
  );
  return (
    <div role="radiogroup" aria-label="Who's selling" className={stacked ? "grid gap-2.5" : "grid grid-cols-[1.3fr_1fr] gap-2.5"}>
      <button type="button" role="radio" aria-checked={value} onClick={() => onChange(true)} className={card(value)}>
        <Shield className="h-7 w-7 shrink-0" />
        <span className="min-w-0 pr-6">
          <span className="block text-[15px] font-bold text-navy">Verified by The Plug</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-navy/60">Registration, ID and address checked · {counts.verified}</span>
        </span>
        {value && check}
      </button>
      <button type="button" role="radio" aria-checked={!value} onClick={() => onChange(false)} className={card(!value)}>
        <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 text-navy/45" aria-hidden="true">
          <path fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" d="M9 11.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM3.5 19.5a5.5 5.5 0 0111 0M16 5.2a3 3 0 010 5.6M20.5 19.5a5.5 5.5 0 00-3.5-5.1" />
        </svg>
        <span className="min-w-0 pr-6">
          <span className="block text-[15px] font-semibold text-navy">Everyone</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-navy/60">{counts.all} in all, some unchecked</span>
        </span>
        {!value && check}
      </button>
    </div>
  );
}

/** Price: the range in large type, the spread of prices as a chart under a two-handle slider, quick ranges. */
function PriceFilter({ prices, buckets, min, max, onChange }: { prices: number[]; buckets: PriceBucket[]; min: number | null; max: number | null; onChange: (min: number | null, max: number | null) => void }) {
  const sorted = [...prices].sort((a, b) => a - b);
  const lo = sorted[0] ?? 0;
  const hi = sorted.at(-1) ?? 0;
  const bins = 22;
  const width = hi > lo ? (hi - lo) / bins : 1;
  const hist = Array.from({ length: bins }, (_, i) => sorted.filter((p) => (i === bins - 1 ? p >= lo + i * width : p >= lo + i * width && p < lo + (i + 1) * width)).length);
  const peak = Math.max(...hist, 1);
  const a = min ?? lo;
  const b = max ?? hi;
  const step = Math.max(100, Math.round((hi - lo) / 200 / 100) * 100);
  const label =
    min == null && max == null ? "Any price" : min == null ? `Up to ${ghsShort(b)}` : max == null ? `${ghsShort(a)} and up` : `${ghsShort(a)} to ${ghsShort(b).replace("GH₵ ", "")}`;

  return (
    <div>
      <p className="font-heading text-[24px] font-bold tracking-[-0.02em] text-navy">{label}</p>
      {prices.length >= 3 && hi > lo && (
        // Inset by half a handle, so the handles at either end never hang outside the panel and get clipped.
        <div className="mt-4 px-3.5">
          <div aria-hidden="true" className="flex h-14 items-end gap-[3px]">
            {hist.map((n, i) => {
              const binLo = lo + i * width;
              const inside = binLo + width > a && binLo <= b;
              return <span key={i} className={`flex-1 rounded-t-[3px] ${inside ? "bg-navy" : "bg-navy/12"}`} style={{ height: `${Math.max(6, (n / peak) * 100)}%` }} />;
            })}
          </div>
          <Slider.Root
            value={[a, b]}
            min={lo}
            max={hi}
            step={step}
            minStepsBetweenValues={1}
            onValueChange={(v) => {
              const [x, y] = v as number[];
              onChange(x <= lo ? null : x, y >= hi ? null : y);
            }}
            className="relative"
          >
            <Slider.Control className="relative flex h-8 cursor-pointer touch-none items-center">
              <Slider.Track className="relative h-[3px] w-full rounded-full bg-navy/12">
                <Slider.Indicator className="absolute h-full rounded-full bg-navy" />
                <Slider.Thumb aria-label="Lowest price" className="block size-7 rounded-full bg-white shadow-[0_0_0_1px_rgb(20_23_58/0.12),0_3px_10px_rgb(20_23_58/0.22)] outline-none focus-visible:shadow-[0_0_0_4px_rgb(180_145_63/0.35)]" />
                <Slider.Thumb aria-label="Highest price" className="block size-7 rounded-full bg-white shadow-[0_0_0_1px_rgb(20_23_58/0.12),0_3px_10px_rgb(20_23_58/0.22)] outline-none focus-visible:shadow-[0_0_0_4px_rgb(180_145_63/0.35)]" />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
          <div aria-hidden="true" className="mt-1 flex justify-between text-[12px] text-navy/50">
            <span>{ghsShort(lo)}</span>
            <span>{ghsShort(hi)}</span>
          </div>
        </div>
      )}
      {buckets.length > 0 && (
        <div role="radiogroup" aria-label="Price ranges" className="mt-4 grid gap-1.5">
          {buckets.map((k) => {
            const on = min === k.min && max === k.max;
            const text = k.min == null ? `Under ${ghsShort(k.max! + 1)}` : k.max == null ? `${ghsShort(k.min)} and up` : `${ghsShort(k.min)} to ${ghsShort(k.max + 1)}`;
            return (
              <button
                key={text}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => (on ? onChange(null, null) : onChange(k.min, k.max))}
                className={`press flex h-11 items-center justify-between rounded-field px-3.5 text-[14px] transition-colors duration-150 ${on ? "bg-navy font-semibold text-white" : "text-navy hover:bg-navy/[0.04]"}`}
              >
                {text}
                <span className={on ? "text-white/80" : "text-navy/45"}>{k.count}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FieldFilter({ f, value, counts, onChange, noun }: { f: DetailField; value: Facets[string] | undefined; counts: Record<string, number> | undefined; onChange: (v: Facets[string] | undefined) => void; noun: [string, string] }) {
  if (f.kind === "yesno") {
    const on = value === true;
    return (
      <div className="flex min-h-[56px] items-center justify-between gap-4">
        <span className="min-w-0">
          <span className="block text-[15px] font-medium text-navy">{f.yes ?? f.label}</span>
          <span className="mt-0.5 block text-[12.5px] text-navy/55">{counts?.yes ?? 0} {counts?.yes === 1 ? noun[0] : noun[1]}</span>
        </span>
        <Toggle label={f.yes ?? f.label} checked={on} onChange={(v) => onChange(v ? true : undefined)} />
      </div>
    );
  }
  if (f.kind === "number") {
    const v = typeof value === "number" ? String(value) : "";
    const steps = stepsOf(f).filter((s) => counts?.[String(s)] || String(s) === v);
    return (
      <div>
        <SectionTitle>{f.label}</SectionTitle>
        <Segmented label={f.label} options={[{ value: "", label: "Any" }, ...steps.map((s) => ({ value: String(s), label: `${s}+` }))]} value={v} onChange={(x) => onChange(x ? Number(x) : undefined)} />
      </div>
    );
  }
  if (f.kind !== "choice" && f.kind !== "multi") return null;
  const picked = Array.isArray(value) ? value : [];
  const opts = f.options.filter((o) => counts?.[o] || picked.includes(o));
  return (
    <div>
      <SectionTitle>{f.label}</SectionTitle>
      <div role="group" aria-label={f.label} className="flex flex-wrap gap-2">
        {opts.map((o) => {
          const on = picked.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = on ? picked.filter((x) => x !== o) : [...picked, o];
                onChange(next.length ? next : undefined);
              }}
              className={`press flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[14px] transition-colors duration-150 ${on ? "border-navy bg-navy font-semibold text-white" : "border-navy/15 font-medium text-navy hover:border-navy/35"}`}
            >
              {o}
              <span className={on ? "text-white/75" : "text-navy/45"}>{counts?.[o] ?? 0}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FilterPanel({
  cat,
  state,
  onChange,
  counts,
  prices,
  buckets,
  sellers,
  stacked,
  fields: given,
  noun = ["business", "businesses"],
}: {
  /** The questions to filter by, when they aren't a category's (items for sale, #187). */
  fields?: DetailField[];
  /** What's being counted, for the yes/no rows: "businesses", "cars", "items". */
  noun?: [string, string];
  cat: string | null;
  state: FilterState;
  onChange: (s: FilterState) => void;
  counts: FacetCounts;
  prices: number[];
  buckets: PriceBucket[];
  sellers: { verified: number; all: number };
  stacked: boolean;
}) {
  const fields = (given ?? (cat ? fieldsFor(cat) : [])).filter((f) => f.filter && (counts[f.key] || state.facets[f.key] !== undefined));
  const toggles = fields.filter((f) => f.kind === "yesno");
  const rest = fields.filter((f) => f.kind !== "yesno");
  const setFacet = (key: string, v: Facets[string] | undefined) => {
    const facets = { ...state.facets };
    if (v === undefined) delete facets[key];
    else facets[key] = v;
    onChange({ ...state, facets });
  };
  const rule = <div aria-hidden="true" className="h-px bg-navy/[0.08]" />;

  return (
    <div className="space-y-7">
      <section>
        <SectionTitle>Who&apos;s selling</SectionTitle>
        <WhoSelling value={state.verifiedOnly} onChange={(v) => onChange({ ...state, verifiedOnly: v })} counts={sellers} stacked={stacked} />
      </section>
      {prices.length > 0 && (
        <>
          {rule}
          <section>
            <SectionTitle aside={<span className="text-[12.5px] text-navy/50">{prices.length} with prices</span>}>Price</SectionTitle>
            <PriceFilter prices={prices} buckets={buckets} min={state.priceMin} max={state.priceMax} onChange={(a, b) => onChange({ ...state, priceMin: a, priceMax: b })} />
          </section>
        </>
      )}
      {rest.map((f) => (
        <div key={f.key} className="space-y-7">
          {rule}
          <FieldFilter f={f} value={state.facets[f.key]} counts={counts[f.key]} onChange={(v) => setFacet(f.key, v)} noun={noun} />
        </div>
      ))}
      {toggles.length > 0 && (
        <>
          {rule}
          <section>
            <SectionTitle>More</SectionTitle>
            <div className="divide-y divide-navy/[0.08]">
              {toggles.map((f) => (
                <FieldFilter key={f.key} f={f} value={state.facets[f.key]} counts={counts[f.key]} onChange={(v) => setFacet(f.key, v)} noun={noun} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** The filters in use, as chips to remove one at a time. */
export function ActiveFilters({ cat, state, onChange, fields: given }: { cat: string | null; state: FilterState; onChange: (s: FilterState) => void; fields?: DetailField[] }) {
  const chips: { label: string; clear: () => void }[] = [];
  if (state.verifiedOnly) chips.push({ label: "Verified sellers", clear: () => onChange({ ...state, verifiedOnly: false }) });
  if (state.priceMin != null || state.priceMax != null)
    chips.push({
      label: state.priceMin == null ? `Up to ${ghsShort(state.priceMax!)}` : state.priceMax == null ? `${ghsShort(state.priceMin)} and up` : `${ghsShort(state.priceMin)} to ${ghsShort(state.priceMax)}`,
      clear: () => onChange({ ...state, priceMin: null, priceMax: null }),
    });
  const fields = given ?? (cat ? fieldsFor(cat) : []);
  for (const [key, v] of Object.entries(state.facets)) {
    const f = fields.find((x) => x.key === key);
    if (!f) continue;
    const drop = (keep?: string[]) => {
      const facets = { ...state.facets };
      if (keep?.length) facets[key] = keep;
      else delete facets[key];
      onChange({ ...state, facets });
    };
    if (Array.isArray(v)) v.forEach((o) => chips.push({ label: o, clear: () => drop(v.filter((x) => x !== o)) }));
    else if (v === true) chips.push({ label: f.kind === "yesno" ? (f.yes ?? f.label) : f.label, clear: () => drop() });
    else chips.push({ label: f.kind === "number" && f.stepSuffix ? `${v} ${f.stepSuffix}` : `${v}+ ${f.label.toLowerCase()}`, clear: () => drop() });
  }
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Filters in use">
      {chips.map((c) => (
        <button key={c.label} type="button" onClick={c.clear} aria-label={`Remove ${c.label}`} className="press flex h-9 items-center gap-1.5 rounded-full bg-navy/[0.06] pr-2.5 pl-3.5 text-[13.5px] font-medium text-navy hover:bg-navy/[0.1]">
          {c.label}
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-navy/60" aria-hidden="true">
            <path fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" d="M7 7l10 10M17 7L7 17" />
          </svg>
        </button>
      ))}
      <button type="button" onClick={() => onChange(EMPTY_FILTERS)} className="press h-9 px-2 text-[13.5px] font-semibold text-navy underline-offset-4 hover:underline">
        Clear all
      </button>
    </div>
  );
}

/**
 * Phones (#178, canvas board P): the filters as a full-screen page with a live count. Shared by Explore and the search
 * across items for sale (#187).
 */
export function RefineSheet({ open, onOpenChange, count, noun, context, onReset, children }: { open: boolean; onOpenChange: (o: boolean) => void; count: number; noun: [string, string]; context: string; onReset: () => void; children: React.ReactNode }) {
  const what = `${count} ${count === 1 ? noun[0] : noun[1]}`;
  return (
    <PageSheet open={open} onOpenChange={onOpenChange} title="Filters">
      <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-navy/[0.08] px-3">
        <SheetClose aria-label="Close filters" className="press flex h-11 w-11 items-center justify-center rounded-full hover:bg-navy/[0.05]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
          </svg>
        </SheetClose>
        <p className="font-heading text-[17px] font-bold text-navy">Filters</p>
        <button type="button" onClick={onReset} className="press h-11 px-3 text-[14.5px] font-semibold text-navy underline underline-offset-4">
          Reset
        </button>
      </header>
      <div className="flex-1 overflow-y-auto px-5 pt-5 pb-8">
        <p className="font-heading text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-navy">{what}</p>
        <p className="mt-1 mb-7 text-[14.5px] text-navy/60">{context}</p>
        {children}
      </div>
      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-navy/[0.08] bg-white px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={onReset} className="press h-12 text-[15px] font-semibold text-navy underline underline-offset-4">
          Clear all
        </button>
        <Button size="lg" onClick={() => onOpenChange(false)}>
          Show {what}
        </Button>
      </footer>
    </PageSheet>
  );
}

/** The "Filters · 2" pill that opens the sheet on phones. */
export function FiltersButton({ active, onClick }: { active: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`press flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[14px] font-medium lg:hidden ${active ? "border-navy bg-navy text-white" : "border-navy/15 bg-white text-navy hover:border-navy/35"}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
        <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" />
      </svg>
      Filters{active ? ` · ${active}` : ""}
    </button>
  );
}
