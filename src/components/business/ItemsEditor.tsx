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
import { MAX_IMPORT_BYTES, columnHelp, templateCsv } from "@/lib/item-import";
import { ghs } from "@/lib/prices";
import { GOOD_PHOTO_COUNT, ITEM_STATUSES, MAX_ITEM_PHOTOS, arrivalLabel, itemKind, itemSpecs, type ItemField, type SaleItemView } from "@/lib/sale-items";
import { PHOTO_SIZES, shrinkPhotos } from "@/lib/shrink-photo";

// Items for sale (issues #183 and #187, canvas board L): the list with Shown / Arriving / Sold, and the add-or-edit form beside
// it (above it on phones). Used by the business on its dashboard and by the team on the business's admin page.

type Res = { ok: true; id: string } | { ok: false; error: string; field?: string };
type Upload = (fd: FormData) => Promise<{ ok: true; paths: string[] } | { ok: false; error: string }>;
type Imported = { ok: true; added: number; problems: { row: number; title: string; error: string }[] } | { ok: false; error: string };
export type ItemActions = {
  save: (item: unknown) => Promise<Res>;
  setStatus: (id: string, status: string) => Promise<Res>;
  remove?: (id: string) => Promise<Res>;
  upload: Upload;
  /** #224: copy an item (no photos, hidden), answer "Still for sale?", add many from a spreadsheet. */
  copy?: (id: string) => Promise<Res>;
  still?: (id: string, answer: string) => Promise<Res>;
  import?: (kind: string, csv: string) => Promise<Imported>;
};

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

/** "a car", "an item". */
const an = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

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

  async function copy(i: SaleItemView) {
    if (!actions.copy) return;
    setBusy(`c:${i.id}`);
    const r = await call(actions.copy(i.id));
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setView("hidden");
    setMsg({ ok: true, text: `Copied. The copy is under Hidden: add its own photos, then show it.` });
    router.refresh();
  }

  async function still(i: SaleItemView, answer: "yes" | "sold") {
    if (!actions.still) return;
    setBusy(`q:${i.id}`);
    const r = await call(actions.still(i.id, answer));
    setBusy(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.refresh();
  }

  // Items on show that nobody has touched for a month (#224): answered here, in the app or from the email.
  const asked = items.filter((i) => i.asked && (i.status === "shown" || i.status === "arriving"));

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="order-2 space-y-5 lg:order-1">
      {!readOnly && actions.still && asked.length > 0 && (
        <section aria-label="Still for sale?" className="rounded-panel border border-warn-dot/40 bg-warn-soft px-4 py-4 md:px-5">
          <p className="font-semibold text-navy">{asked.length === 1 ? `Is this ${k.one} still for sale?` : `Are these ${asked.length} ${k.many} still for sale?`}</p>
          <p className="mt-0.5 text-[13.5px] text-navy/70">No changes in 30 days. Without an answer, {asked.length === 1 ? "it's" : "they're"} hidden after 14 days. Nothing is deleted.</p>
          <ul className="mt-3 space-y-2">
            {asked.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-white px-3 py-2.5">
                <span className="min-w-0 truncate text-[14.5px] font-semibold text-navy">{i.title} <span className="font-normal text-navy/60">· {ghs(i.pricePesewas)}</span></span>
                <span className="flex gap-1.5">
                  <Button size="sm" disabled={busy !== null} onClick={() => still(i, "yes")}>{busy === `q:${i.id}` ? <Spinner /> : "Still for sale"}</Button>
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => still(i, "sold")}>Sold</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label={`Your ${k.many}`} className="overflow-hidden rounded-panel border border-line bg-white">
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
              Add {an(k.one)}
            </Button>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-[14.5px] text-navy/60">
            {view === "shown" ? (items.length ? `No ${k.many} on show.` : `No ${k.many} yet. Add your first one: it shows on your listing as soon as you save.`) : view === "arriving" ? `No ${k.many} on the way.` : view === "hidden" ? `No hidden ${k.many}. Copies and spreadsheet rows wait here until they have photos.` : `No ${k.many} sold yet.`}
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
                    {few && <p className="mt-0.5 text-[12.5px] font-semibold text-warn">{i.images.length ? `Only ${i.images.length} ${i.images.length === 1 ? "photo" : "photos"}` : "No photos yet"}: {k.photoNudge}</p>}
                  </div>
                  <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end sm:justify-start">
                    <p className={`font-bold whitespace-nowrap ${i.status === "sold" ? "text-navy/60" : "text-navy"}`}>{ghs(i.pricePesewas)}</p>
                    {!readOnly && (
                      <span className="flex gap-1.5">
                        {i.status === "sold" || i.status === "hidden" ? (
                          <button type="button" disabled={busy !== null} onClick={() => quick(i, "shown")} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35 disabled:opacity-50">
                            {busy === `s:${i.id}` ? <Spinner /> : i.status === "sold" ? "Show again" : "Show"}
                          </button>
                        ) : (
                          <button type="button" disabled={busy !== null} onClick={() => quick(i, "sold")} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35 disabled:opacity-50">
                            {busy === `s:${i.id}` ? <Spinner /> : "Mark sold"}
                          </button>
                        )}
                        {actions.copy && (
                          <button type="button" disabled={busy !== null} onClick={() => copy(i)} aria-label={`Copy ${i.title} as a new ${k.one}`} className="press h-8 rounded-full border border-navy/15 px-3 text-[12.5px] font-semibold text-navy hover:border-navy/35 disabled:opacity-50">
                            {busy === `c:${i.id}` ? <Spinner /> : "Copy"}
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
        {msg && !open && <p role={msg.ok ? "status" : "alert"} className={`border-t border-line px-5 py-3 text-[14px] font-medium ${msg.ok ? "text-ok" : "text-ember"}`}>{msg.text}</p>}
      </section>
      {!readOnly && actions.import && <ImportPanel kind={kind} run={actions.import} onAdded={() => { setView("hidden"); router.refresh(); }} />}
      </div>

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
  // The kind's own questions, laid out by shape: up to three choices as a segmented control across the form, longer
  // lists as the shared dropdown, text and numbers as fields (two to a row), yes/no questions as switch rows at the end.
  const wide = (f: ItemField) => (f.kind === "choice" && f.options.length <= 3) || (f.kind === "text" && (f.max ?? 0) >= 70);
  const questions = k.fields.filter((f) => f.kind !== "yesno");
  const switches = k.fields.filter((f) => f.kind === "yesno");
  const rows: ItemField[][] = [];
  for (const f of questions) {
    const last = rows.at(-1);
    if (!wide(f) && last && last.length === 1 && !wide(last[0])) last.push(f);
    else rows.push([f]);
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_ITEM_PHOTOS - d.images.length;
    if (room <= 0) return setError({ text: `Up to ${MAX_ITEM_PHOTOS} photos.` });
    setBusy("upload");
    setError(null);
    // Made smaller in the browser first (#223), so a whole set of 12 goes up in one go.
    const list = await shrinkPhotos(Array.from(files).slice(0, room), PHOTO_SIZES.item);
    const big = list.find((f) => f.size > 6 * 1024 * 1024);
    if (big) {
      setBusy(null);
      return setError({ text: `${big.name} is over 6 MB. Make it smaller and try again.` });
    }
    const fd = new FormData();
    list.forEach((f) => fd.append("files", f));
    const r = await call(actions.upload(fd));
    setBusy(null);
    if (r.ok) setD((x) => ({ ...x, images: [...x.images, ...r.paths].slice(0, MAX_ITEM_PHOTOS) }));
    else setError({ text: r.error });
  }

  async function save() {
    setBusy("save");
    setError(null);
    const r = await call(actions.save({ id: d.id, kind, price: d.price, was: d.was, about: d.about, images: d.images, status: d.status, arrivesOn: d.status === "arriving" ? d.arrivesOn : "", details: answers(kind, d.details) }));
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

  const control = (f: ItemField) => {
    const star = f.required ? " *" : "";
    const v = String(d.details[f.key] ?? "");
    if (f.kind === "choice" && f.options.length <= 3)
      return (
        <fieldset key={f.key} data-field={f.key}>
          <legend className="mb-2 text-[14px] font-semibold">{f.label}{star}</legend>
          <Segmented label={f.label} allowNone={!f.required} options={f.options.map((o) => ({ value: o, label: o }))} value={v} onChange={(x) => set(f.key, x)} />
        </fieldset>
      );
    if (f.kind === "choice")
      return (
        <div key={f.key} data-field={f.key}>
          <Field label={`${f.label}${star}`}>
            <Select label={f.label} options={[{ value: "", label: f.required ? "Choose" : "Not set" }, ...f.options.map((o) => ({ value: o, label: o }))]} value={v} onChange={(x) => set(f.key, x)} />
          </Field>
        </div>
      );
    return (
      <div key={f.key} data-field={f.key}>
        <Field label={`${f.label}${star}`} hint={f.kind === "number" ? f.unit : undefined}>
          <Input label={f.label} value={v} onChange={(e) => set(f.key, e.target.value)} maxLength={f.kind === "text" ? f.max : 12} placeholder={f.kind === "number" ? undefined : f.hint} inputMode={f.kind === "number" ? "numeric" : undefined} />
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
        <h2 className="font-heading text-[19px] font-bold text-navy">{editing ? `Edit this ${k.one}` : `Add ${an(k.one)}`}</h2>
        <p className="mt-1 text-[13.5px] text-navy/60">Starred answers are needed. Customers filter by these answers, so fill in what you can.</p>
      </div>

      {rows.map((row) => (row.length === 2 ? <div key={row[0].key} className="grid grid-cols-2 gap-3">{row.map(control)}</div> : control(row[0])))}

      {switches.length > 0 && (
        <div className="divide-y divide-line rounded-field border border-line px-4">
          {switches.map((f) => {
            const label = f.kind === "yesno" ? (f.yes ?? f.label) : f.label;
            return (
              <div key={f.key} className="flex min-h-[56px] items-center justify-between gap-3 py-2">
                <span className="text-[14.5px] font-medium">{label}</span>
                <Toggle label={label} checked={d.details[f.key] === true} onChange={(v) => set(f.key, v)} />
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div data-field="price">
          <Field label="Price (GH₵) *">
            <Input label="Price in cedis" inputMode="decimal" value={d.price} onChange={(e) => setD((x) => ({ ...x, price: e.target.value }))} placeholder={k.key === "car" ? "212,000" : "4,500"} maxLength={20} />
          </Field>
        </div>
        <div data-field="was">
          <Field label="Earlier price" hint="optional">
            <Input label="Earlier price in cedis" inputMode="decimal" value={d.was} onChange={(e) => setD((x) => ({ ...x, was: e.target.value }))} placeholder="Shown crossed out" maxLength={20} />
          </Field>
        </div>
      </div>

      <div data-field="about">
        <Field label={`About this ${k.one}`} hint="optional">
          <Textarea label={`About this ${k.one}`} rows={3} maxLength={2000} value={d.about} onChange={(e) => setD((x) => ({ ...x, about: e.target.value }))} placeholder={k.aboutHint} />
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
        <p className="mt-2 text-[12.5px] text-navy/55">The first photo is the cover. {k.photoHint}</p>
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

/**
 * Add many items from a spreadsheet (#224): download the template made from this kind's questions, fill one row per
 * item, upload it as CSV. Good rows are added hidden (no photos yet); rows with a problem are listed by row number.
 */
function ImportPanel({ kind, run, onAdded }: { kind: string; run: NonNullable<ItemActions["import"]>; onAdded: () => void }) {
  const k = itemKind(kind)!;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Imported | null>(null);
  const [help, setHelp] = useState(false);

  function download() {
    const url = URL.createObjectURL(new Blob([templateCsv(k)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `the-plug-${k.many.replace(/\s+/g, "-")}-template.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setResult(null);
    if (file.size > MAX_IMPORT_BYTES) return setResult({ ok: false, error: "The file is too big. Split it into smaller files." });
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") return setResult({ ok: false, error: "Save the spreadsheet as CSV first (File › Save as › CSV), then upload that file." });
    setBusy(true);
    const r = await call(run(kind, await file.text()));
    setBusy(false);
    setResult(r);
    if (r.ok && r.added) onAdded();
  }

  return (
    <section aria-labelledby={`import-${kind}`} className="rounded-panel border border-line bg-white px-4 py-5 md:px-5">
      <h3 id={`import-${kind}`} className="font-semibold text-navy">Add many {k.many} at once</h3>
      <p className="mt-1 max-w-[62ch] text-[14px] text-navy/70">
        For 20 {k.many} or more: fill in a spreadsheet on a computer, one row per {k.one}. They&apos;re added under Hidden, so you can add each one&apos;s photos before it shows.
      </p>
      <ol className="mt-4 space-y-3 text-[14px] text-navy">
        <li className="flex flex-wrap items-center gap-3">
          <span className="font-semibold">1.</span>
          <Button size="sm" variant="secondary" onClick={download}>Download the template</Button>
          <button type="button" className="press text-[13.5px] font-semibold underline-offset-4 hover:underline" aria-expanded={help} onClick={() => setHelp((h) => !h)}>
            {help ? "Hide" : "What each column takes"}
          </button>
        </li>
        {help && (
          <li>
            <ul className="divide-y divide-line rounded-field border border-line text-[13px]">
              {columnHelp(k).map((c) => (
                <li key={c.column} className="grid gap-1 px-3 py-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <span className="font-semibold">{c.column}{c.required && <span className="text-ember"> *</span>}</span>
                  <span className="text-navy/70">{c.accepts}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[12.5px] text-navy/60"><span className="text-ember">*</span> Needed. Delete the example row before you upload.</p>
          </li>
        )}
        <li className="flex items-center gap-3"><span className="font-semibold">2.</span> Fill one row per {k.one}, then save it as CSV.</li>
        <li className="flex flex-wrap items-center gap-3">
          <span className="font-semibold">3.</span>
          <label className="press inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-navy px-4 text-[14px] font-semibold text-white hover:bg-navy-hover">
            {busy && <Spinner />}
            {busy ? "Adding…" : "Upload the CSV"}
            <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </li>
      </ol>
      {result && !result.ok && <p role="alert" className="mt-4 text-[14px] font-medium text-ember">{result.error}</p>}
      {result?.ok && (
        <div role="status" className="mt-4">
          <p className="text-[14px] font-semibold text-ok">
            {result.added ? `Added ${result.added} ${result.added === 1 ? k.one : k.many} under Hidden. Add their photos, then show them.` : `Nothing was added.`}
          </p>
          {result.problems.length > 0 && (
            <>
              <p className="mt-3 text-[14px] font-semibold text-ember">{result.problems.length} {result.problems.length === 1 ? "row needs" : "rows need"} fixing. Fix {result.problems.length === 1 ? "it" : "them"}, then upload a file with just {result.problems.length === 1 ? "that row" : "those rows"}:</p>
              <ul className="mt-2 max-h-[240px] divide-y divide-line overflow-y-auto rounded-field border border-line text-[13.5px]">
                {result.problems.map((p) => (
                  <li key={p.row} className="px-3 py-2">
                    <span className="font-semibold text-navy">Row {p.row}{p.title ? ` · ${p.title}` : ""}</span>
                    <span className="block text-ember">{p.error}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
