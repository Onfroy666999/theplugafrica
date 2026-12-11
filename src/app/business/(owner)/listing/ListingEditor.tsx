"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AccountPanel } from "@/components/account/AccountShell";
import { Field, Input, Spinner, Textarea } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { saveOwnerListing, uploadOwnerPhotos } from "../../actions";
import { PHOTO_SIZES, shrinkPhotos } from "@/lib/shrink-photo";

type Initial = {
  name: string; kind: string; city: string; area: string; blurb: string; about: string; price: string; responds: string; languages: string;
  phone: string; whatsapp: string; email: string; images: string[]; services: string[];
};

/** The owner's listing form (issue #154): save as you go, then submit it for review. */
export function ListingEditor({ initial, services, canSubmit, draft }: { initial: Initial; services: { id: string; name: string }[]; canSubmit: boolean; draft: boolean }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [images, setImages] = useState(initial.images);
  const [picked, setPicked] = useState(initial.services);
  const [busy, setBusy] = useState<"save" | "submit" | "upload" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(submit: boolean) {
    if (!form.current) return;
    const fd = new FormData(form.current);
    fd.set("images", JSON.stringify(images));
    fd.set("services", JSON.stringify(picked));
    if (submit) fd.set("submit", "1");
    setBusy(submit ? "submit" : "save");
    setMsg(null);
    const r = await call(saveOwnerListing(fd));
    setBusy(null);
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      const field = "field" in r ? r.field : undefined;
      if (field) form.current.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    setMsg({ ok: true, text: submit ? "Submitted. Your listing now shows on The Plug as In review." : "Saved." });
    router.refresh();
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy("upload");
    setMsg(null);
    // Made smaller in the browser first (#223): a phone photo goes up as a few hundred KB.
    const list = await shrinkPhotos(Array.from(files).slice(0, 12), PHOTO_SIZES.business);
    const big = list.find((f) => f.size > 6 * 1024 * 1024);
    if (big) {
      setBusy(null);
      return setMsg({ ok: false, text: `${big.name} is over 6 MB. Make it smaller and try again.` });
    }
    const fd = new FormData();
    list.forEach((f) => fd.append("files", f));
    const r = await call(uploadOwnerPhotos(fd));
    setBusy(null);
    if (r.ok) setImages((xs) => [...xs, ...r.paths].slice(0, 12));
    else setMsg({ ok: false, text: r.error });
  }

  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); save(false); }} className="space-y-5">
      <AccountPanel title="About your business">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Business name"><Input label="Business name" name="name" defaultValue={initial.name} required maxLength={160} /></Field>
          <Field label="What kind of business" hint="e.g. Cleaning company"><Input label="What kind of business" name="kind" defaultValue={initial.kind} required maxLength={80} /></Field>
          <Field label="City"><Input label="City" name="city" defaultValue={initial.city} required maxLength={60} /></Field>
          <Field label="Area or neighbourhood"><Input label="Area or neighbourhood" name="area" defaultValue={initial.area} required maxLength={80} /></Field>
        </div>
        <div className="mt-5 space-y-5">
          <Field label="One-line summary" hint="shown on cards"><Input label="One-line summary" name="blurb" defaultValue={initial.blurb} required maxLength={200} /></Field>
          <Field label="What you offer"><Textarea label="What you offer" name="about" defaultValue={initial.about} required rows={6} maxLength={4000} placeholder="What you do, for whom, how long you've been doing it, and what makes you reliable." /></Field>
          <div className="grid gap-5 md:grid-cols-3">
            <Field label="Prices"><Input label="Prices" name="price" defaultValue={initial.price || "Price on request"} maxLength={80} /></Field>
            <Field label="How fast you reply"><Input label="How fast you reply" name="responds" defaultValue={initial.responds || "Usually replies within a day"} maxLength={80} /></Field>
            <Field label="Languages" hint="comma-separated"><Input label="Languages" name="languages" defaultValue={initial.languages || "English"} maxLength={120} /></Field>
          </div>
        </div>
      </AccountPanel>

      {services.length > 0 && (
        <AccountPanel title="Services" >
          <p className="mb-3 text-[14px] text-navy/65">Where customers find you. Choose every service you offer.</p>
          <div role="group" aria-label="Services" className="flex flex-wrap gap-2" data-field="services">
            {services.map((s) => {
              const on = picked.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((xs) => (on ? xs.filter((x) => x !== s.id) : [...xs, s.id]))}
                  className={`press flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-medium ${on ? "border-navy bg-navy text-white" : "border-navy/15 text-navy hover:border-navy/35"}`}
                >
                  {on && <span aria-hidden="true">✓</span>}
                  {s.name}
                </button>
              );
            })}
          </div>
        </AccountPanel>
      )}

      <AccountPanel title="How customers reach you">
        <p className="mb-4 text-[14px] text-navy/65">Customers get these after they accept our disclaimer, with a reference code that shows they came through The Plug.</p>
        <div className="grid gap-5 md:grid-cols-3">
          <Field label="Phone"><Input label="Phone" name="phone" type="tel" defaultValue={initial.phone} required maxLength={40} /></Field>
          <Field label="WhatsApp" hint="optional"><Input label="WhatsApp" name="whatsapp" type="tel" defaultValue={initial.whatsapp} maxLength={40} /></Field>
          <Field label="Email" hint="optional"><Input label="Email" name="email" type="email" defaultValue={initial.email} maxLength={160} /></Field>
        </div>
      </AccountPanel>

      <AccountPanel title="Photos">
        <p className="mb-4 text-[14px] text-navy/65">Photos of your own business, premises or work. The first one is the cover. JPG, PNG or WebP, up to 6 MB each.</p>
        {images.length > 0 && (
          <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-field="images">
            {images.map((src, i) => (
              <li key={src} className="relative aspect-square overflow-hidden rounded-card bg-navy/5">
                <Image src={src} alt="" fill sizes="200px" className="object-cover" />
                {i === 0 && <span className="absolute top-2 left-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold">Cover</span>}
                <span className="absolute inset-x-2 bottom-2 flex justify-between">
                  <button type="button" aria-label="Make this the cover" disabled={i === 0} onClick={() => setImages((xs) => [src, ...xs.filter((x) => x !== src)])} className="press h-9 rounded-full bg-white/95 px-3 text-[12px] font-semibold disabled:opacity-0">Cover</button>
                  <button type="button" aria-label="Remove photo" onClick={() => setImages((xs) => xs.filter((x) => x !== src))} className="press h-9 w-9 rounded-full bg-white/95 text-[14px] font-bold">✕</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <label className="press inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-navy px-5 text-[14.5px] font-semibold text-white hover:bg-navy-hover">
          {busy === "upload" && <Spinner />}
          {busy === "upload" ? "Uploading" : "Upload photos"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy !== null} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        </label>
      </AccountPanel>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-field px-4 py-3 text-[14px] font-medium ${msg.ok ? "bg-ok-soft text-ok" : "bg-ember-soft text-ember"}`}>{msg.text}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={draft ? "secondary" : "primary"} disabled={busy !== null}>
          {busy === "save" && <Spinner />}
          Save
        </Button>
        {draft && (
          <Button type="button" disabled={busy !== null || !canSubmit} onClick={() => save(true)}>
            {busy === "submit" && <Spinner />}
            Submit for review
          </Button>
        )}
        {draft && !canSubmit && <span className="text-[13.5px] text-navy/65">Submit opens once you&apos;ve emailed your documents and signed the agreement.</span>}
      </div>
    </form>
  );
}
