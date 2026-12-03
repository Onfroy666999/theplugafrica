"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Switch";
import { call } from "@/lib/call";
import { PRICE_UNITS, priceText } from "@/lib/prices";
import { parseCedis } from "@/lib/fees";

// The price list editor (issue #175, canvas board L), used by the business on its dashboard and by the team in the
// admin. Sections (e.g. "Home cleaning") hold items; the whole list is saved at once.

export type EditableItem = { key: string; group: string; name: string; note: string; duration: string; unit: string; price: string; popular: boolean };
type Saver = (items: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;

let seq = 0;
const blank = (group: string): EditableItem => ({ key: `n${++seq}`, group, name: "", note: "", duration: "", unit: "fixed", price: "", popular: false });

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="press flex h-10 w-10 items-center justify-center rounded-full text-navy/65 hover:bg-navy/[0.06] hover:text-navy disabled:opacity-30">
      {children}
    </button>
  );
}

export function PriceListEditor({ initial, save, readOnly = false }: { initial: EditableItem[]; save: Saver; readOnly?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<EditableItem[]>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(items) !== saved;

  const groups = useMemo(() => {
    const out: string[] = [];
    for (const i of items) if (!out.includes(i.group)) out.push(i.group);
    return out;
  }, [items]);

  const update = (key: string, patch: Partial<EditableItem>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const move = (key: string, dir: -1 | 1) =>
    setItems((xs) => {
      const i = xs.findIndex((x) => x.key === key);
      const g = xs.at(i)!.group;
      let j = i + dir;
      while (j >= 0 && j < xs.length && xs.at(j)!.group !== g) j += dir;
      if (j < 0 || j >= xs.length) return xs;
      const copy = [...xs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  const renameGroup = (from: string, to: string) => setItems((xs) => xs.map((x) => (x.group === from ? { ...x, group: to } : x)));
  const addTo = (group: string) =>
    setItems((xs) => {
      const last = xs.map((x) => x.group).lastIndexOf(group);
      const copy = [...xs];
      copy.splice(last + 1, 0, blank(group));
      return copy;
    });

  async function onSave() {
    setBusy(true);
    setMsg(null);
    const r = await call(save(items.map(({ group, name, note, duration, unit, price, popular }) => ({ group, name, note, duration, unit, price, popular }))));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setSaved(JSON.stringify(items));
    setMsg({ ok: true, text: "Saved. Your listing shows the new prices." });
    router.refresh();
  }

  if (readOnly && !items.length) return <p className="text-[15px] text-navy/65">No price list yet.</p>;

  return (
    <div className="space-y-6">
      {!items.length && (
        <div className="rounded-panel border border-dashed border-navy/20 bg-white px-6 py-10 text-center">
          <p className="font-heading text-[18px] font-bold">Add your prices</p>
          <p className="mx-auto mt-1.5 max-w-[420px] text-[14.5px] text-navy/65">
            Customers compare prices before they call. List what you offer and what it costs, or mark something &ldquo;On request&rdquo; if you price it after a visit.
          </p>
          <Button className="mt-5" onClick={() => setItems([blank("")])}>
            Add your first price
          </Button>
        </div>
      )}

      {groups.map((g, gi) => (
        <section key={gi} className="rounded-panel border border-line bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Section name</span>
              <input
                value={g}
                readOnly={readOnly}
                onChange={(e) => renameGroup(g, e.target.value.slice(0, 40))}
                placeholder={groups.length > 1 ? "Section name, e.g. Deep cleaning" : "Section name (optional), e.g. Home cleaning"}
                className="w-full bg-transparent font-heading text-[17px] font-bold text-navy outline-none placeholder:font-sans placeholder:text-[14.5px] placeholder:font-normal placeholder:text-navy/45"
              />
            </label>
            <span className="text-[13px] text-navy/55">{items.filter((x) => x.group === g).length} prices</span>
          </div>
          <ul className="divide-y divide-line">
            {items
              .filter((x) => x.group === g)
              .map((it, i, arr) => {
                const quote = it.unit === "quote";
                const preview = !quote && parseCedis(it.price) ? priceText({ unit: it.unit, pricePesewas: parseCedis(it.price) }) : null;
                return (
                  <li key={it.key} className="px-5 py-4">
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px_170px]">
                      <Input label="Name" placeholder="e.g. Standard clean, 1 or 2 bedrooms" value={it.name} readOnly={readOnly} maxLength={120} onChange={(e) => update(it.key, { name: e.target.value })} />
                      <Select label="Price type" options={PRICE_UNITS.map((u) => ({ value: u.value, label: u.label }))} value={it.unit} onChange={(v) => !readOnly && update(it.key, { unit: v })} />
                      <div className={`flex h-12 items-center gap-2 rounded-field border px-4 transition-colors ${quote ? "border-navy/10 bg-navy/[0.03]" : "border-navy/15 bg-white focus-within:border-navy/40"}`}>
                        <span className="text-[14px] text-navy/55">GH₵</span>
                        <input
                          aria-label="Price in cedis"
                          inputMode="decimal"
                          disabled={quote || readOnly}
                          value={quote ? "" : it.price}
                          placeholder={quote ? "Quote" : "300"}
                          onChange={(e) => update(it.key, { price: e.target.value })}
                          className="w-full min-w-0 bg-transparent text-[15px] text-navy outline-none placeholder:text-navy/40 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-[150px_minmax(0,1fr)_auto] md:items-center">
                      <Input label="Duration" placeholder="Duration, e.g. 3 hrs" value={it.duration} readOnly={readOnly} maxLength={30} onChange={(e) => update(it.key, { duration: e.target.value })} />
                      <Input label="Short note" placeholder="Short note, e.g. 2 cleaners, supplies included" value={it.note} readOnly={readOnly} maxLength={200} onChange={(e) => update(it.key, { note: e.target.value })} />
                      <div className="flex items-center justify-between gap-1 md:justify-end">
                        <label className="mr-2 flex items-center gap-2.5 text-[13.5px] text-navy/75">
                          <Toggle label="Most asked for" checked={it.popular} onChange={(v) => !readOnly && update(it.key, { popular: v })} />
                          Most asked for
                        </label>
                        {!readOnly && (
                          <span className="flex">
                            <IconButton label="Move up" disabled={i === 0} onClick={() => move(it.key, -1)}>
                              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m6 15 6-6 6 6" /></svg>
                            </IconButton>
                            <IconButton label="Move down" disabled={i === arr.length - 1} onClick={() => move(it.key, 1)}>
                              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" /></svg>
                            </IconButton>
                            <IconButton label="Remove" onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}>
                              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9 7V4h6v3" /></svg>
                            </IconButton>
                          </span>
                        )}
                      </div>
                    </div>
                    {preview && (
                      <p className="mt-2 text-[12.5px] text-navy/55">
                        Shows as <span className="font-semibold text-navy">{preview.lead}{preview.amount}{preview.suffix}</span>
                      </p>
                    )}
                  </li>
                );
              })}
          </ul>
          {!readOnly && (
            <div className="border-t border-line px-5 py-3">
              <button type="button" onClick={() => addTo(g)} className="press flex h-10 items-center gap-2 rounded-full px-2 text-[14px] font-semibold text-navy hover:bg-navy/[0.04]">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
                Add a price
              </button>
            </div>
          )}
        </section>
      ))}

      {!readOnly && items.length > 0 && (
        <button type="button" onClick={() => setItems((xs) => [...xs, blank(`Section ${groups.length + 1}`)])} className="press flex h-11 items-center gap-2 rounded-full border border-dashed border-navy/25 px-5 text-[14px] font-semibold text-navy hover:border-navy/45">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
          Add a section
        </button>
      )}

      {!readOnly && (dirty || msg) && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-white/95 px-5 py-3 shadow-pop backdrop-blur">
          <p role={msg ? (msg.ok ? "status" : "alert") : undefined} className={`text-[14px] font-medium ${msg ? (msg.ok ? "text-ok" : "text-ember") : "text-navy/70"}`}>
            {msg ? msg.text : "You have unsaved changes."}
          </p>
          {dirty && (
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setItems(JSON.parse(saved)); setMsg(null); }} disabled={busy}>
                Undo
              </Button>
              <Button size="sm" onClick={onSave} disabled={busy}>
                {busy && <Spinner />}
                Save prices
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
