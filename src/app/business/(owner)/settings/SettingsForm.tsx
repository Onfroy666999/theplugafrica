"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AccountPanel } from "@/components/account/AccountShell";
import { Field, Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { saveBusinessSettings } from "../../actions";

type Initial = { availability: string; requestEmail: string; alertEmail: string };

/** The business's settings form (issue #171). Empty email fields fall back to the address shown under them. */
export function SettingsForm({ initial, options, fallbacks }: { initial: Initial; options: { value: string; label: string }[]; fallbacks: { request: string; alert: string } }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [availability, setAvailability] = useState(initial.availability);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      ref={form}
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("availability", availability);
        setBusy(true);
        setMsg(null);
        const r = await call(saveBusinessSettings(fd));
        setBusy(false);
        if (!r.ok) {
          setMsg({ ok: false, text: r.error });
          const field = "field" in r ? r.field : undefined;
          if (field) form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
          return;
        }
        setMsg({ ok: true, text: "Saved." });
        router.refresh();
      }}
    >
      <AccountPanel title="Availability">
        <p className="mb-4 text-[14.5px] text-navy/65">Shown on your listing, and to our concierge before they send you anyone.</p>
        <div role="radiogroup" aria-label="Availability" className="grid gap-2 sm:grid-cols-3">
          {options.map((o) => {
            const on = o.value === availability;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setAvailability(o.value)}
                className={`press min-h-12 rounded-field border px-4 py-3 text-left text-[14.5px] ${on ? "border-navy bg-navy text-white" : "border-navy/15 text-navy hover:border-navy/35"}`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </AccountPanel>

      <AccountPanel title="Emails">
        <div className="space-y-5">
          <Field label="Send customer requests to" hint={fallbacks.request ? `empty = ${fallbacks.request}` : "optional"}>
            <Input label="Send customer requests to" name="requestEmail" type="email" defaultValue={initial.requestEmail} maxLength={160} placeholder={fallbacks.request || "you@business.com"} />
          </Field>
          <Field label="Send quotes, deals to confirm and fees to" hint={fallbacks.alert ? `empty = ${fallbacks.alert}` : "optional"}>
            <Input label="Send quotes, deals to confirm and fees to" name="alertEmail" type="email" defaultValue={initial.alertEmail} maxLength={160} placeholder={fallbacks.alert || "you@business.com"} />
          </Field>
          <p className="text-[13.5px] text-navy/65">Receipts for payments you make by Paystack go to the address you pay with.</p>
        </div>
      </AccountPanel>

      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-field px-4 py-3 text-[14px] font-medium ${msg.ok ? "bg-ok-soft text-ok" : "bg-ember-soft text-ember"}`}>{msg.text}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        Save settings
      </Button>
    </form>
  );
}
