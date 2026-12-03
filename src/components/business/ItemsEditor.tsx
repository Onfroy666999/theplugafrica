"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Field, Input, Spinner, Textarea } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Switch";
import { call } from "@/lib/call";
import type { Details } from "@/lib/category-details";
import { ghs } from "@/lib/prices";
import { GOOD_PHOTO_COUNT, ITEM_STATUSES, MAX_ITEM_PHOTOS, arrivalLabel, itemKind, itemSpecs, type SaleItemView } from "@/lib/sale-items";

// Items for sale (issue #183, canvas board L): the list with Shown / Arriving / Sold, and the add-or-edit form beside
// it (above it on phones). Used by the business on its dashboard and by the team on the business's admin page.

type Res = { ok: true; id: string } | { ok: false; error: string; field?: string };
type Upload = (fd: FormData) => Promise<{ ok: true; paths: string[] } | { ok: false; error: string }>;
export type ItemActions = { save: (item: unknown) => Promise<Res>; setStatus: (id: string, status: string) => Promise<Res>; remove?: (id: string) => Promise<Res>; upload: Upload };

type Draft = { id?: string; details: Record<string, string | boolean>; price: string; was: string; about: string; images: string[]; status: string; arrivesOn: string };

const blank = (): Draft => ({ details: {}, price: "", was: "", about: "", images: [], status: "shown", arrivesOn: "" });
const cedis = (p: number) => String(p / 100);
const toDraft = (i: SaleItemView): Draft => ({
  id: i.id,
  details: Object.fromEntries(Object.entries(i.details).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])),
  price: cedis(i.pricePesewas),
  was: i.wasPesewas ? cedis(i.wasPesewas) : "",
  about: i.about,
  images: i.images,
  status: i.status,
  arrivesOn: i.arrivesOn ? i.arrivesOn.slice(0, 10) : "",
});

/** Typed answers back to what the server checks: numbers as numbers ("41,000" too), empty answers left out. */
function answers(kind: string, d: Draft["details"]): Details {
  const out: Details = {};
  for (const f of itemKind(kind)?.fields ?? []) {
    const v = d[f.key];
    if (v === undefined || v === "" || v === false) continue;
    out[f.key] = f.kind === "number" ? Number(String(v).replace(/[^\d]/g, "")) : v;
  }
  return out;
}

export function ItemsEditor({ kind, items, actions, readOnly = false }: { kind: string; items: SaleItemView[]; actions: ItemActions; readOnly?: boolean }) {
  const k = itemKind(kind)!;
  const router = useRouter();
  const [view, setView] = useState<string>("shown");
  const [draft, setDraft] = useState<Draft>(blank);
  const [open, setOpen] = useState(false); // phones: the form shows only while adding or editing
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => Object.fromEntries(ITEM_STATUSES.map((s) => [s.value, items.filter((i) => i.status === s.value).length])), [items]);
  const shown = items.filter((i) => i.status === view);

  const startEdit = (d: Draft) => {
    setDraft(d);
    setMsg(null);
    setOpen(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  async function quick(i: SaleItemView, status: string) {
    setBusy(`s:${i.id}`);
    const r = await call(actions.setStatus(i.id, status));
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.refresh();
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section aria-label={`Your ${k.many}`} className="order-2 overflow-hidden rounded-panel border border-line bg-white lg:order-1">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-5">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {ITEM_STATUSES.map((s) => {
              const on = s.value === view;
              return (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setView(s.value)}
                  className={`press h-9 rounded-full px-3.5 text-[13.5px] ${on ? "bg-navy font-semibold text-white" : "border border-navy/15 font-medium text-navy hover:border-navy/35"}`}
                >
                  {s.label} <span className={on ? "text-white/70" : "text-navy/50"}>{counts[s.value]}</span>
                </button>
              );
            })}
          </div>
          {!readOnly && (
            <Button size="sm" className="lg:hidden" onClick={() => startEdit(blank())}>
              Add a {k.one}
            </Button>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-[14.5px] text-navy/60">
            {view === "shown" ? (items.length ? `No ${k.many} on show.` : `No ${k.many} yet. Add your first one: it shows on your listing as soon as you save.`) : view === "arriving" ? `No ${k.many} on the way.` : `No ${k.many} sold yet.`}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((i) => {
              const few = i.status !== "sold" && i.images.length < GOOD_PHOTO_COUNT;
              const arriving = arrivalLabel(i);
              return (
                <li key={i.id} className={`grid grid-cols-[72px_minmax(0,1fr)] gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-[88px_minmax(0,1fr)_auto] md:px-5 ${draft.id === i.id && open ? "bg-cream/60" : ""}`}>
                  <div className="relative h-[54px] w-[72px] overflow-hidden rounded-field bg-navy/[0.05] sm:h-[66px] sm:w-[88px]">
                    {i.images[0] && <Image src={i.images[0]} alt="" fill sizes="88px" className="object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <p className={`truncate font-semibold ${i.status === "sold" ? "text-navy/60" : "text-navy"}`}>{i.title}</p>
                    <p className="mt-0.5 truncate text-[13px] text-navy/60">
                      {[i.details.condition, itemSpecs(i)[0], arriving ?? (few ? null : `${i.images.length} photos`)].filter(Boolean).join(" · ")}
                    </p>
                    {few && <p className="mt-0.5 text-[12.5px] font-semibold text-warn">{i.images.length ? `Only ${i.images.length} ${i.images.length === 1 ? "photo" : "photos"}` : "No photos yet"}: add the inside, the engine and the papers</p>}
                  </div>
                  <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end sm:justify-start">
                    <p className={`font-bold whitespace-nowrap ${i.status === "sold" ? "text-navy/60" : "text-navy"}`}>{ghs(i.pricePesewas)}</p>
                    {!readOnly && (
                      <span className="flex gap-1.5">
                        {i.status === "sold" ? (
                          <button type="button" disabled={busy !== null} onClick={() => quick(i, "shown")} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35 disabled:opacity-50">
                            {busy === `s:${i.id}` ? <Spinner /> : "Show again"}
                          </button>
                        ) : (
                          <button type="button" disabled={busy !== null} onClick={() => quick(i, "sold")} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35 disabled:opacity-50">
                            {busy === `s:${i.id}` ? <Spinner /> : "Mark sold"}
                          </button>
                        )}
                        <button type="button" onClick={() => startEdit(toDraft(i))} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35">
                          Edit
                        </button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {msg && !open && <p role="alert" className="border-t border-line px-5 py-3 text-[14px] font-medium text-ember">{msg.text}</p>}
      </section>

      {!readOnly && (
        <div ref={formRef} className={`order-1 scroll-mt-24 lg:sticky lg:top-24 lg:order-2 ${open ? "" : "hidden lg:block"}`}>
          <ItemForm
            key={draft.id ?? "new"}
            kind={kind}
            draft={draft}
            actions={actions}
            onDone={(text) => {
              setDraft(blank());
              setOpen(false);
              setMsg(text ? { ok: true, text } : null);
              router.refresh();
            }}
            onCancel={() => {
              setDraft(blank());
              setOpen(false);
            }}
          />
          {msg?.ok && <p role="status" className="mt-3 rounded-field bg-ok-soft px-4 py-3 text-[14px] font-medium text-ok">{msg.text}</p>}
        </div>
      )}
    </div>
  );
}

function ItemForm({ kind, draft, actions, onDone, onCancel }: { kind: string; draft: Draft; actions: ItemActions; onDone: (msg: string | null) => void; onCancel: () => void }) {
  const k = itemKind(kind)!;
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState<"save" | "upload" | "delete" | null>(null);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const root = useRef<HTMLFormElement>(null);
  const set = (key: string, v: string | boolean) => setD((x) => ({ ...x, details: { ...x.details, [key]: v } }));
  const editing = Boolean(d.id);
  const field = (key: string) => k.fields.find((f) => f.key === key)!;
  const choice = (key: string) => {
    const f = field(key);
    return f.kind === "choice" ? f.options.map((o) => ({ value: o, label: o })) : [];
  };
  const req = (key: string) => (field(key).required ? " *" : "");

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const big = Array.from(files).find((f) => f.size > 6 * 1024 * 1024);
    if (big) return setError({ text: `${big.name} is over 6 MB. Make it smaller and try again.` });
    const room = MAX_ITEM_PHOTOS - d.images.length;
    if (room <= 0) return setError({ text: `Up to ${MAX_ITEM_PHOTOS} photos.` });
    const fd = new FormData();
    Array.from(files).slice(0, Math.min(6, room)).forEach((f) => fd.append("files", f));
    setBusy("upload");
    setError(null);
    const r = await call(actions.upload(fd));
    setBusy(null);
    if (r.ok) setD((x) => ({ ...x, images: [...x.images, ...r.paths].slice(0, MAX_ITEM_PHOTOS) }));
    else setError({ text: r.error });
  }

  async function save() {
    setBusy("save");
    setError(null);
    const r = await call(actions.save({ id: d.id, price: d.price, was: d.was, about: d.about, images: d.images, status: d.status, arrivesOn: d.status === "arriving" ? d.arrivesOn : "", details: answers(kind, d.details) }));
    setBusy(null);
    if (!r.ok) {
      setError({ text: r.error, field: "field" in r ? r.field : undefined });
      if ("field" in r && r.field) root.current?.querySelector<HTMLElement>(`[data-field="${r.field}"] input, [data-field="${r.field}"] button, [data-field="${r.field}"] textarea`)?.focus();
      return;
    }
    onDone(editing ? "Saved." : d.status === "shown" ? `Added. It now shows on your listing.` : "Added.");
  }

  async function remove() {
    if (!d.id || !actions.remove) return;
    setBusy("delete");
    const r = await call(actions.remove(d.id));
    setBusy(null);
    if (!r.ok) return setError({ text: r.error });
    onDone("Deleted.");
  }

  const text = (key: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const f = field(key);
    return (
      <div data-field={key}>
        <Field label={`${f.label}${req(key)}`} hint={f.kind === "number" ? f.unit : undefined}>
          <Input label={f.label} value={String(d.details[key] ?? "")} onChange={(e) => set(key, e.target.value)} maxLength={f.kind === "text" ? f.max : 12} placeholder={f.hint} {...extra} />
        </Field>
      </div>
    );
  };

  return (
    <form
      ref={root}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4 rounded-panel border border-line bg-white p-5 md:p-6"
    >
      <div>
        <h2 className="font-heading text-[19px] font-bold text-navy">{editing ? `Edit this ${k.one}` : `Add a ${k.one}`}</h2>
        <p className="mt-1 text-[13.5px] text-navy/60">Starred answers are needed. Customers can filter your {k.many} by condition, gearbox, registration and exchange.</p>
      </div>

      <fieldset data-field="condition">
        <legend className="mb-2 text-[14px] font-semibold">Condition *</legend>
        <Segmented label="Condition" options={choice("condition")} value={String(d.details.condition ?? "")} onChange={(v) => set("condition", v)} />
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div data-field="make">
          <Field label="Make *">
            <Select label="Make" options={[{ value: "", label: "Choose" }, ...choice("make")]} value={String(d.details.make ?? "")} onChange={(v) => set("make", v)} />
          </Field>
        </div>
        {text("model")}
        {text("year", { inputMode: "numeric", placeholder: "2020" })}
        {text("mileage", { inputMode: "numeric", placeholder: "41,000" })}
      </div>

      <fieldset data-field="transmission">
        <legend className="mb-2 text-[14px] font-semibold">Gearbox *</legend>
        <Segmented label="Gearbox" options={choice("transmission")} value={String(d.details.transmission ?? "")} onChange={(v) => set("transmission", v)} />
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div data-field="fuel">
          <Field label="Fuel *">
            <Select label="Fuel" options={[{ value: "", label: "Choose" }, ...choice("fuel")]} value={String(d.details.fuel ?? "")} onChange={(v) => set("fuel", v)} />
          </Field>
        </div>
        {text("colour")}
      </div>

      <fieldset data-field="customs">
        <legend className="mb-2 text-[14px] font-semibold">Customs duty</legend>
        <Segmented label="Customs duty" allowNone options={choice("customs")} value={String(d.details.customs ?? "")} onChange={(v) => set("customs", v)} />
      </fieldset>

      <div className="divide-y divide-line rounded-field border border-line px-4">
        {(["registered", "exchange"] as const).map((key) => {
          const f = field(key);
          return (
            <div key={key} className="flex min-h-[56px] items-center justify-between gap-3 py-2">
              <span className="text-[14.5px] font-medium">{f.kind === "yesno" ? f.yes : f.label}</span>
              <Toggle label={f.kind === "yesno" ? (f.yes ?? f.label) : f.label} checked={d.details[key] === true} onChange={(v) => set(key, v)} />
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div data-field="price">
          <Field label="Price (GH₵) *">
            <Input label="Price in cedis" inputMode="decimal" value={d.price} onChange={(e) => setD((x) => ({ ...x, price: e.target.value }))} placeholder="212,000" maxLength={20} />
          </Field>
        </div>
        <div data-field="was">
          <Field label="Earlier price" hint="optional">
            <Input label="Earlier price in cedis" inputMode="decimal" value={d.was} onChange={(e) => setD((x) => ({ ...x, was: e.target.value }))} placeholder="Shown crossed out" maxLength={20} />
          </Field>
        </div>
      </div>

      <div data-field="about">
        <Field label="About this car" hint="optional">
          <Textarea label="About this car" rows={3} maxLength={2000} value={d.about} onChange={(e) => setD((x) => ({ ...x, about: e.target.value }))} placeholder="History, service record, extras, what's been replaced." />
        </Field>
      </div>

      <div data-field="images">
        <p className="mb-2 text-[14px] font-semibold">Photos</p>
        {d.images.length > 0 && (
          <ul className="mb-3 grid grid-cols-3 gap-2">
            {d.images.map((src, i) => (
              <li key={src} className="relative aspect-[4/3] overflow-hidden rounded-field bg-navy/5">
                <Image src={src} alt="" fill sizes="120px" className="object-cover" />
                {i === 0 ? (
                  <span className="absolute top-1.5 left-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold">Cover</span>
                ) : (
                  <button type="button" aria-label="Make this the cover" onClick={() => setD((x) => ({ ...x, images: [src, ...x.images.filter((y) => y !== src)] }))} className="press absolute top-1.5 left-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold">
                    Cover
                  </button>
                )}
                <button type="button" aria-label="Remove photo" onClick={() => setD((x) => ({ ...x, images: x.images.filter((y) => y !== src) }))} className="press absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[13px] font-bold">
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {d.images.length < MAX_ITEM_PHOTOS && (
          <label className="press flex h-16 cursor-pointer items-center justify-center gap-2 rounded-field border border-dashed border-navy/25 bg-cream text-[14px] font-semibold text-navy hover:border-navy/45">
            {busy === "upload" ? <Spinner /> : <CameraIcon />}
            {busy === "upload" ? "Uploading" : d.images.length ? "Add more photos" : `Add photos of this ${k.one}`}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy !== null} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        <p className="mt-2 text-[12.5px] text-navy/55">The first photo is the cover. Show the outside from each side, the inside, the engine and the papers.</p>
      </div>

      <fieldset>
        <legend className="mb-2 text-[14px] font-semibold">On your listing</legend>
        <Segmented label="On your listing" options={ITEM_STATUSES.map((s) => ({ value: s.value, label: s.label }))} value={d.status} onChange={(v) => setD((x) => ({ ...x, status: v }))} />
        {d.status === "arriving" && (
          <div data-field="arrivesOn" className="mt-3">
            <Field label="Expected on" hint="optional">
              <Input label="Expected on" type="date" value={d.arrivesOn} onChange={(e) => setD((x) => ({ ...x, arrivesOn: e.target.value }))} />
            </Field>
            <p className="mt-1.5 text-[12.5px] text-navy/55">Shown as &ldquo;Arriving&rdquo; until you mark it Shown.</p>
          </div>
        )}
        {d.status === "sold" && <p className="mt-2 text-[12.5px] text-navy/55">Sold {k.many} leave your listing but stay here.</p>}
      </fieldset>

      {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error.text}</p>}

      <Button type="submit" full size="lg" disabled={busy !== null}>
        {busy === "save" && <Spinner />}
        {editing ? "Save changes" : d.status === "shown" ? "Save and show it" : "Save"}
      </Button>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onCancel} className={`press h-10 rounded-full px-2 text-[14px] font-semibold text-navy/70 hover:text-navy ${editing ? "" : "lg:hidden"}`}>
          Cancel
        </button>
        {editing && actions.remove && (
          confirmDelete ? (
            <span className="flex items-center gap-2 text-[13.5px]">
              <span className="text-navy/65">Delete for good?</span>
              <button type="button" disabled={busy !== null} onClick={remove} className="press h-9 rounded-full bg-ember px-3.5 font-semibold text-white disabled:opacity-50">
                {busy === "delete" ? <Spinner /> : "Delete"}
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="press h-9 rounded-full px-2 font-semibold text-navy/70">Keep</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="press h-10 rounded-full px-2 text-[14px] font-semibold text-ember">
              Delete
            </button>
          )
        )}
      </div>
    </form>
  );
}

function CameraIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7l2-3h4l2 3" />
      <circle cx="12" cy="13.5" r="3.5" />
    </svg>
  );
}
