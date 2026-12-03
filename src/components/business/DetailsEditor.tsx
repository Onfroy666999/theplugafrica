"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { MultiChips, Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Switch";
import { call } from "@/lib/call";
import type { DetailField, Details } from "@/lib/category-details";

// The category's own questions (issue #175, canvas board L "About the business"). Each kind gets one control:
// 2 to 4 choices = segmented, more = the shared dropdown, several = chips, yes/no = a switch row, numbers and text = fields.

type Saver = (answers: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;

export function DetailsEditor({ fields, initial, save, readOnly = false }: { fields: DetailField[]; initial: Details; save: Saver; readOnly?: boolean }) {
  const router = useRouter();
  const [d, setD] = useState<Details>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(d) !== saved;
  const set = (key: string, v: Details[string] | undefined) =>
    !readOnly &&
    setD((x) => {
      const copy = { ...x };
      if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete copy[key];
      else copy[key] = v;
      return copy;
    });

  if (!fields.length) return <p className="text-[15px] text-navy/65">This category has no extra questions yet.</p>;

  const toggles = fields.filter((f) => f.kind === "yesno");
  const others = fields.filter((f) => f.kind !== "yesno");

  return (
    <div className="space-y-5">
      <div className="rounded-panel border border-line bg-white px-5 py-2 md:px-6">
        {others.map((f) => (
          <div key={f.key} className="border-b border-line py-5 last:border-0">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <p className="font-semibold">{f.label}</p>
              {f.filter && <span className="text-[12px] font-medium text-navy/50">Customers can filter by this</span>}
            </div>
            {f.kind === "choice" && f.options.length <= 4 && (
              <Segmented label={f.label} allowNone options={f.options.map((o) => ({ value: o, label: o }))} value={String(d[f.key] ?? "")} onChange={(v) => set(f.key, v)} />
            )}
            {f.kind === "choice" && f.options.length > 4 && (
              <div className="max-w-[360px]">
                <Select label={f.label} options={[{ value: "", label: "Not set" }, ...f.options.map((o) => ({ value: o, label: o }))]} value={String(d[f.key] ?? "")} onChange={(v) => set(f.key, v)} />
              </div>
            )}
            {f.kind === "multi" && <MultiChips label={f.label} options={f.options} value={Array.isArray(d[f.key]) ? (d[f.key] as string[]) : []} onChange={(v) => set(f.key, v)} />}
            {f.kind === "number" && (
              <div className="flex max-w-[240px] items-center gap-3">
                <Input
                  label={f.label}
                  type="number"
                  inputMode="numeric"
                  min={f.min}
                  max={f.max}
                  readOnly={readOnly}
                  value={d[f.key] === undefined ? "" : String(d[f.key])}
                  onChange={(e) => set(f.key, e.target.value === "" ? undefined : Number(e.target.value))}
                />
                {f.unit && <span className="text-[14px] text-navy/60">{f.unit}</span>}
              </div>
            )}
            {f.kind === "text" && <Input label={f.label} placeholder={f.hint} maxLength={f.max} readOnly={readOnly} value={String(d[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} />}
            {f.hint && f.kind !== "text" && <p className="mt-2 text-[13px] text-navy/55">{f.hint}</p>}
          </div>
        ))}
      </div>

      {toggles.length > 0 && (
        <div className="rounded-panel border border-line bg-white px-5 md:px-6">
          {toggles.map((f) => (
            <div key={f.key} className="flex min-h-[68px] items-center justify-between gap-4 border-b border-line py-3 last:border-0">
              <div className="min-w-0">
                <p className="font-medium">{f.kind === "yesno" ? (f.yes ?? f.label) : f.label}</p>
                {f.filter && <p className="mt-0.5 text-[12.5px] text-navy/55">Customers can filter by this</p>}
              </div>
              <Toggle label={f.label} checked={d[f.key] === true} onChange={(v) => set(f.key, v ? true : undefined)} />
            </div>
          ))}
        </div>
      )}

      {!readOnly && (dirty || msg) && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-white/95 px-5 py-3 shadow-pop backdrop-blur">
          <p role={msg ? (msg.ok ? "status" : "alert") : undefined} className={`text-[14px] font-medium ${msg ? (msg.ok ? "text-ok" : "text-ember") : "text-navy/70"}`}>
            {msg ? msg.text : "You have unsaved changes."}
          </p>
          {dirty && (
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setMsg(null);
                const r = await call(save(d));
                setBusy(false);
                if (!r.ok) return setMsg({ ok: false, text: r.error });
                setSaved(JSON.stringify(d));
                setMsg({ ok: true, text: "Saved." });
                router.refresh();
              }}
            >
              {busy && <Spinner />}
              Save details
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
