"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { markDocumentsSent, signAgreement } from "../actions";

/** "I've emailed my documents" (issue #154). */
export function DocumentsSentButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3">
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await call(markDocumentsSent());
          setBusy(false);
          if (r.ok) router.refresh();
          else setError(r.error);
        }}
      >
        {busy && <Spinner />}
        I&apos;ve emailed my documents
      </Button>
      {error && <p role="alert" className="mt-2 text-[13.5px] font-medium text-ember">{error}</p>}
    </div>
  );
}

/** Signing the business agreement: typed full name and a tick (a built-in e-signature, #154). */
export function SignForm({ business }: { business: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await call(signAgreement(new FormData(e.currentTarget)));
        setBusy(false);
        if (r.ok) router.refresh();
        else setError(r.error);
      }}
    >
      <Field label="Your full name" hint="as it appears on your ID">
        <Input label="Your full name" name="name" required minLength={3} maxLength={120} autoComplete="name" />
      </Field>
      <label className="flex items-start gap-3 text-[14.5px] leading-relaxed text-navy/80">
        <input type="checkbox" name="agree" required className="mt-1 h-5 w-5 shrink-0 accent-navy" />
        <span>I have read the business agreement, I agree to it on behalf of {business}, and I&apos;m allowed to sign for the business.</span>
      </label>
      {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        Sign the agreement
      </Button>
      <p className="text-[13px] text-navy/60">We record your name, the date and time, your device&apos;s address and browser, and the exact version you agreed to.</p>
    </form>
  );
}
