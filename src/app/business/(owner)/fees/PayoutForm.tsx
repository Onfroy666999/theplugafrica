"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Field, Input, Select, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { PAYOUT_TERMS, PAYOUT_TERMS_VERSION } from "@/lib/payout-terms";
import { savePayoutAccount } from "../../actions";

/** Where the business is paid when customers pay through The Plug (issue #167). The number goes to Paystack only. */
export function PayoutForm({ banks }: { banks: { code: string; name: string; type: string }[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const momo = banks.filter((b) => b.type === "mobile_money");
  const others = banks.filter((b) => b.type !== "mobile_money");
  const [bank, setBank] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      ref={form}
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("bank", bank);
        setBusy(true);
        setError(null);
        const r = await call(savePayoutAccount(fd));
        setBusy(false);
        if (r.ok) return router.refresh();
        setError(r.error);
        const field = "field" in r ? r.field : undefined;
        if (field) form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank or mobile money">
          <Select
            label="Bank or mobile money"
            value={bank}
            onChange={(v) => setBank(String(v))}
            options={[{ value: "", label: "Choose…" }, ...momo.map((b) => ({ value: b.code, label: `${b.name} (mobile money)` })), ...others.map((b) => ({ value: b.code, label: b.name }))]}
          />
        </Field>
        <Field label="Account or mobile money number">
          <Input label="Account or mobile money number" name="account" inputMode="numeric" autoComplete="off" required maxLength={24} />
        </Field>
      </div>
      <div className="max-h-[220px] overflow-y-auto rounded-card border border-line bg-cream/50 p-4 text-[14px] leading-relaxed text-navy/80" tabIndex={0} aria-label="Payment terms">
        <p className="font-semibold text-navy">Payment terms, version {PAYOUT_TERMS_VERSION}</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          {PAYOUT_TERMS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <label className="flex items-start gap-3 text-[14.5px] leading-relaxed text-navy/80">
        <input type="checkbox" name="agree" required className="mt-1 h-5 w-5 shrink-0 accent-navy" />
        <span>I accept the payment terms, and the account is in my business&apos;s name or mine.</span>
      </label>
      {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        Save payout account
      </Button>
      <p className="text-[13px] text-navy/60">The number goes straight to Paystack. The Plug keeps only the provider and the last four digits.</p>
    </form>
  );
}
