"use client";

import { useRef, useState } from "react";
import { Field, Input, Spinner, SuccessIcon } from "@/components/market/Form";
import { FormGuard } from "@/components/market/FormGuard";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { answerFollowUp } from "../actions";

/** The customer's answer to "Did you go ahead?" (issue #163). */
export function FollowUpForm({ token, business, startWithYes }: { token: string; business: string; startWithYes: boolean }) {
  const [step, setStep] = useState<"ask" | "yes" | "done-yes" | "done-talking" | "done-no">(startWithYes ? "yes" : "ask");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const yesForm = useRef<HTMLFormElement>(null);
  const panel = "mt-8 rounded-panel border border-line bg-white p-6 md:p-7";

  async function send(answer: "yes" | "talking" | "no", form: HTMLFormElement) {
    const fd = new FormData(form);
    fd.set("answer", answer);
    setBusy(answer);
    setError(null);
    const r = await call(answerFollowUp(token, fd));
    setBusy(null);
    if (!r.ok) {
      setError(r.error);
      const field = "field" in r ? r.field : undefined;
      if (field) form.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    setStep(answer === "yes" ? "done-yes" : answer === "talking" ? "done-talking" : "done-no");
  }

  if (step === "done-yes")
    return (
      <div className={panel}>
        <SuccessIcon />
        <h2 className="mt-4 font-heading text-[22px] font-bold">Thank you, we&apos;ve recorded it</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-navy/65">
          We&apos;ve asked {business} to confirm it. Once they do, we&apos;ll email you a link to review them, or to tell us if anything isn&apos;t right.
        </p>
      </div>
    );
  if (step === "done-talking" || step === "done-no")
    return (
      <div className={panel}>
        <h2 className="font-heading text-[22px] font-bold">Thanks for letting us know</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-navy/65">
          {step === "done-talking" ? "We'll check in once more in a few days." : "We won't ask again. If you need someone else, The Plug has other verified businesses, and our concierge can help."}
        </p>
      </div>
    );

  if (step === "yes")
    return (
      <form
        ref={yesForm}
        className={`${panel} space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          send("yes", e.currentTarget);
        }}
      >
        <h2 className="font-heading text-[20px] font-bold">What did you agree?</h2>
        <FormGuard />
        <Field label="What the deal was for">
          <Input label="What the deal was for" name="description" required minLength={3} maxLength={200} placeholder="e.g. Deep clean of a 3-bed house" />
        </Field>
        <Field label="Price you agreed (GHS)">
          <Input label="Price you agreed (GHS)" name="value" inputMode="decimal" required maxLength={30} placeholder="1,200" />
        </Field>
        <p className="text-[13.5px] text-navy/65">{business} is asked to confirm it. The Plug charges you nothing.</p>
        {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy !== null}>
            {busy === "yes" && <Spinner />}
            Record the deal
          </Button>
          <Button type="button" variant="ghost" onClick={() => setStep("ask")}>
            Back
          </Button>
        </div>
      </form>
    );

  return (
    <form className={panel} onSubmit={(e) => e.preventDefault()}>
      <FormGuard />
      {error && <p role="alert" className="mb-4 rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button type="button" onClick={() => setStep("yes")}>
          Yes, we agreed a deal
        </Button>
        <Button type="button" variant="secondary" disabled={busy !== null} onClick={(e) => send("talking", e.currentTarget.form!)}>
          {busy === "talking" && <Spinner />}
          Still talking
        </Button>
        <Button type="button" variant="secondary" disabled={busy !== null} onClick={(e) => send("no", e.currentTarget.form!)}>
          {busy === "no" && <Spinner />}
          No, we didn&apos;t
        </Button>
      </div>
    </form>
  );
}
