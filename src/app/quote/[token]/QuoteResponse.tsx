"use client";

import { useState } from "react";
import { Field, Spinner, SuccessIcon, Textarea } from "@/components/market/Form";
import { FormGuard } from "@/components/market/FormGuard";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { answerQuote } from "../actions";

/** Accept or decline a quote (issue #162). */
export function QuoteResponse({ token, business, price }: { token: string; business: string; price: string }) {
  const [step, setStep] = useState<"ask" | "decline" | "accepted" | "declined">("ask");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panel = "mt-8 rounded-panel border border-line bg-white p-6 md:p-7";

  async function send(answer: "accept" | "decline", fd: FormData) {
    setBusy(true);
    setError(null);
    const r = await call(answerQuote(token, answer, fd));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setStep(answer === "accept" ? "accepted" : "declined");
  }

  if (step === "accepted")
    return (
      <div className={panel}>
        <SuccessIcon />
        <h2 className="mt-4 font-heading text-[22px] font-bold">Accepted: the deal is recorded</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-navy/65">
          We&apos;ve told {business}. Pay them directly, as you agree. We&apos;ve emailed you a summary, with a link to review them once the work is done or to tell us if something isn&apos;t right.
        </p>
      </div>
    );
  if (step === "declined")
    return (
      <div className={panel}>
        <h2 className="font-heading text-[22px] font-bold">Declined</h2>
        <p className="mt-1.5 text-[15px] text-navy/65">We&apos;ve let {business} know. They can send you a new quote.</p>
      </div>
    );

  if (step === "decline")
    return (
      <form
        className={`${panel} space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          send("decline", new FormData(e.currentTarget));
        }}
      >
        <h2 className="font-heading text-[20px] font-bold">Decline the quote</h2>
        <FormGuard />
        <Field label="Why? (optional)" hint="the business sees this">
          <Textarea label="Why? (optional)" name="reason" rows={3} maxLength={500} placeholder="e.g. Over my budget, or I found someone closer" />
        </Field>
        {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy && <Spinner />}
            Decline the quote
          </Button>
          <Button type="button" variant="ghost" onClick={() => setStep("ask")}>
            Back
          </Button>
        </div>
      </form>
    );

  return (
    <form
      className={panel}
      onSubmit={(e) => {
        e.preventDefault();
        send("accept", new FormData(e.currentTarget));
      }}
    >
      <h2 className="font-heading text-[20px] font-bold">Accept this quote?</h2>
      <p className="mt-1.5 text-[14.5px] text-navy/65">
        You agree to {price} with {business}. You pay them directly; The Plug charges you nothing.
      </p>
      <FormGuard />
      {error && <p role="alert" className="mt-4 rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy && <Spinner />}
          Accept the quote
        </Button>
        <Button type="button" variant="secondary" onClick={() => setStep("decline")}>
          Decline
        </Button>
      </div>
    </form>
  );
}
