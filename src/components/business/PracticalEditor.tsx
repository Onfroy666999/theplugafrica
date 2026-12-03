"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { MultiChips } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Switch";
import { call } from "@/lib/call";
import { DAYS, PAYMENT_METHODS, TIMES, type DayKey, type Hours } from "@/lib/hours";

// Opening hours, payment methods, areas served, year started (issue #175, canvas board L "Hours & payment").

type Saver = (data: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;
type State = { hours: Hours; payments: string[]; areas: string; sinceYear: string };

const timeOptions = TIMES.map((t) => ({ value: t, label: t }));

export function PracticalEditor({ initial, save, readOnly = false }: { initial: State; save: Saver; readOnly?: boolean }) {
  const router = useRouter();
  const [s, setS] = useState<State>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(s) !== saved;
  const setDay = (k: DayKey, v: Hours[DayKey]) => !readOnly && setS((x) => ({ ...x, hours: { ...x.hours, [k]: v } }));
  const copyMonday = () => !readOnly && setS((x) => ({ ...x, hours: { ...x.hours, tue: x.hours.mon, wed: x.hours.mon, thu: x.hours.mon, fri: x.hours.mon } }));

  return (
    <div className="space-y-5">
      <section className="rounded-panel border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 md:px-6">
          <div>
            <h2 className="font-heading text-[17px] font-bold">Opening hours</h2>
            <p className="mt-0.5 text-[13.5px] text-navy/60">Customers see &ldquo;Open now&rdquo; or when you open next.</p>
          </div>
          {!readOnly && s.hours.mon && (
            <button type="button" onClick={copyMonday} className="press h-10 rounded-full px-3 text-[13.5px] font-semibold text-navy hover:bg-navy/[0.05]">
              Copy Monday to weekdays
            </button>
          )}
        </div>
        <ul className="divide-y divide-line">
          {DAYS.map((d) => {
            const h = s.hours[d.key];
            const open = Boolean(h);
            return (
              <li key={d.key} className="grid grid-cols-[96px_auto_1fr] items-center gap-3 px-5 py-3 md:grid-cols-[120px_auto_1fr] md:px-6">
                <span className="font-medium">{d.long}</span>
                <Toggle label={`Open on ${d.long}`} checked={open} onChange={(v) => setDay(d.key, v ? { open: "08:00", close: "18:00" } : null)} />
                {h ? (
                  <div className="flex items-center gap-2">
                    <div className="w-[112px]"><Select label={`${d.long} opens`} options={timeOptions} value={h.open} onChange={(v) => setDay(d.key, { ...h, open: v })} /></div>
                    <span className="text-[13px] text-navy/55">to</span>
                    <div className="w-[112px]"><Select label={`${d.long} closes`} options={timeOptions} value={h.close} onChange={(v) => setDay(d.key, { ...h, close: v })} /></div>
                  </div>
                ) : (
                  <span className="text-[14px] text-navy/50">{d.key in s.hours ? "Closed" : "Not set"}</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-5 rounded-panel border border-line bg-white px-5 py-5 md:px-6">
        <div>
          <h2 className="mb-3 font-heading text-[17px] font-bold">How customers can pay you</h2>
          <MultiChips label="Payment methods" options={PAYMENT_METHODS.map((p) => p.label)} value={s.payments.map((v) => PAYMENT_METHODS.find((p) => p.value === v)?.label ?? v)} onChange={(labels) => !readOnly && setS((x) => ({ ...x, payments: PAYMENT_METHODS.filter((p) => labels.includes(p.label)).map((p) => p.value) }))} />
        </div>
        <div className="grid gap-5 md:grid-cols-[1fr_200px]">
          <Field label="Areas you serve" hint="optional">
            <Input label="Areas you serve" placeholder="e.g. East Legon, Airport, Cantonments" maxLength={200} readOnly={readOnly} value={s.areas} onChange={(e) => setS((x) => ({ ...x, areas: e.target.value }))} />
          </Field>
          <Field label="In business since" hint="year">
            <Input label="In business since" inputMode="numeric" placeholder="2016" maxLength={4} readOnly={readOnly} value={s.sinceYear} onChange={(e) => setS((x) => ({ ...x, sinceYear: e.target.value.replace(/\D/g, "") }))} />
          </Field>
        </div>
      </section>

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
                const r = await call(save(s));
                setBusy(false);
                if (!r.ok) return setMsg({ ok: false, text: r.error });
                setSaved(JSON.stringify(s));
                setMsg({ ok: true, text: "Saved." });
                router.refresh();
              }}
            >
              {busy && <Spinner />}
              Save
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
