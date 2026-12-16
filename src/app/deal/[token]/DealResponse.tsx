"use client";

import { useState } from "react";
import { Field, Input, Select, Spinner, Textarea } from "@/components/market/Form";
import { FormGuard } from "@/components/market/FormGuard";
import { ReviewTagPicker } from "@/components/market/ReviewTags";
import { Check, Star } from "@/components/market/Icons";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { ISSUE_CATEGORIES } from "@/lib/deals";
import { confirmDeal, reportDealIssue, submitDealReview } from "../actions";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
type Step = "ask" | "review" | "issue" | "reviewed" | "reported" | "confirmed";

/** The customer's answer to their deal summary (issue #144): confirm it and review, or report an issue. */
export function DealResponse({
  token,
  status,
  startWithIssue,
  canReview,
  reviewed,
  business,
  name,
}: {
  token: string;
  status: string;
  startWithIssue: boolean;
  canReview: boolean;
  reviewed: boolean;
  business: string;
  name: string;
}) {
  const first: Step = startWithIssue ? "issue" : status === "disputed" ? "reported" : status === "confirmed" ? (canReview ? "review" : reviewed ? "reviewed" : "confirmed") : "ask";
  const [step, setStep] = useState<Step>(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issueRef, setIssueRef] = useState<string | null>(null);

  const panel = "mt-8 rounded-panel border border-line bg-white p-6 md:p-7";

  if (step === "ask")
    return (
      <form
        className={panel}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const r = await call(confirmDeal(token, new FormData(e.currentTarget)));
          setBusy(false);
          if (!r.ok) return setError(r.error);
          setStep(canReview ? "review" : "confirmed");
        }}
      >
        <h2 className="font-heading text-[20px] font-bold">Is this right?</h2>
        <p className="mt-1.5 text-[14.5px] text-navy/65">If the price or anything else isn&apos;t what you agreed, tell us. Only The Plug&apos;s team sees it.</p>
        <FormGuard />
        {error && <p role="alert" className="mt-4 rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            Yes, this is right
          </Button>
          <Button type="button" variant="secondary" onClick={() => setStep("issue")}>
            Something&apos;s not right
          </Button>
        </div>
      </form>
    );

  if (step === "issue")
    return (
      <form
        className={`${panel} space-y-5`}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const r = await call(reportDealIssue(token, new FormData(e.currentTarget)));
          setBusy(false);
          if (!r.ok) return setError(r.error);
          setIssueRef(r.ref ?? null);
          setStep("reported");
        }}
      >
        <div>
          <h2 className="font-heading text-[20px] font-bold">Report an issue</h2>
          <p className="mt-1.5 text-[14.5px] text-navy/65">Only The Plug&apos;s team sees this. We&apos;ll contact you and {business}, and follow up until it&apos;s sorted.</p>
        </div>
        <Field label="What went wrong">
          <Select label="What went wrong" name="category" options={ISSUE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} defaultValue="price" />
        </Field>
        <Field label="Tell us what happened" hint="for a price issue, say what you agreed and what you were charged">
          <Textarea label="Tell us what happened" name="details" required minLength={10} maxLength={2000} rows={5} />
        </Field>
        <FormGuard />
        {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            Send to The Plug
          </Button>
          {status === "awaiting" && !startWithIssue && (
            <Button type="button" variant="ghost" onClick={() => setStep("ask")}>Back</Button>
          )}
        </div>
      </form>
    );

  if (step === "review") return <ReviewStep token={token} business={business} name={name} panel={panel} onDone={() => setStep("reviewed")} />;

  const done = {
    reported: { title: "Thank you for telling us", body: `${issueRef ? `Your report is ${issueRef}. ` : ""}Someone from The Plug will contact you, usually within a working day.` },
    reviewed: { title: "Thank you for your review", body: "Our team reads every review before it appears. It helps others choose well." },
    confirmed: { title: "Thank you", body: "We've noted that your deal went as agreed." },
  }[step];
  return (
    <div className={panel}>
      <span className="flex h-11 w-11 items-center justify-center rounded-field bg-ok-soft text-ok"><Check className="h-5 w-5" /></span>
      <h2 className="mt-4 font-heading text-[20px] font-bold">{done.title}</h2>
      <p className="mt-1.5 text-[14.5px] text-navy/65">{done.body}</p>
      {step !== "reported" && (
        <button type="button" onClick={() => setStep("issue")} className="press mt-4 text-[14px] font-semibold underline-offset-4 hover:underline">
          Something&apos;s not right after all? Report an issue
        </button>
      )}
    </div>
  );
}

function ReviewStep({ token, business, name, panel, onDone }: { token: string; business: string; name: string; panel: string; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = hover || rating;
  return (
    <form
      className={`${panel} space-y-5`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rating) return setError("Choose a rating from 1 to 5 stars.");
        setBusy(true);
        setError(null);
        const fd = new FormData(e.currentTarget);
        fd.set("rating", String(rating));
        const r = await call(submitDealReview(token, fd));
        setBusy(false);
        if (r.ok) onDone();
        else setError(r.error);
      }}
    >
      <div>
        <h2 className="font-heading text-[20px] font-bold">How did it go with {business}?</h2>
        <p className="mt-1.5 text-[14.5px] text-navy/65">If the work isn&apos;t finished yet, come back to this page from your email once it is.</p>
      </div>
      <Field label="Your rating">
        <div role="radiogroup" aria-label="Your rating" className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}: ${LABELS[n]}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => setRating(n)}
              className="press flex h-11 w-11 items-center justify-center rounded-full hover:bg-gold/10"
            >
              <Star className={`h-7 w-7 transition-colors duration-150 ${n <= shown ? "text-gold" : "text-navy/15"}`} />
            </button>
          ))}
          <span className="ml-2 text-[14px] font-medium text-navy/60">{LABELS[shown]}</span>
        </div>
      </Field>
      <Field label="What went well?" hint="Tap any that fit">
        <ReviewTagPicker />
      </Field>
      <Field label="Your review" hint="Optional if you chose what went well">
        <Textarea label="Your review" name="body" maxLength={2000} rows={4} placeholder="What did they do for you, and how did it go?" />
      </Field>
      <Field label="Name to show" hint="e.g. Ama O.">
        <Input label="Name to show" name="name" required maxLength={60} defaultValue={name ? `${name.split(" ")[0]}${name.split(" ")[1] ? ` ${name.split(" ")[1][0]}.` : ""}` : ""} autoComplete="given-name" />
      </Field>
      <FormGuard />
      {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        Send review
      </Button>
    </form>
  );
}
