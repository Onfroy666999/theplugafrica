"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Spinner, Textarea } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { answerReportedDeal } from "../../actions";

/** Confirm or dispute a deal the customer reported after a follow-up (issue #163). The fee is due only on confirming. */
export function ReportedDeal({ dealId, fee }: { dealId: string; fee: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function send(response: "confirmed" | "disputed") {
    setBusy(response);
    setError(null);
    const r = await call(answerReportedDeal(dealId, response, note));
    setBusy(null);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div className="mt-3 rounded-card border border-gold/40 bg-gold/[0.06] p-4">
      <p className="text-[14px] text-navy/80">
        The customer told us you agreed this. Is it right? Confirming makes The Plug&apos;s fee of <strong>{fee}</strong> due.
      </p>
      {disputing && (
        <div className="mt-3">
          <Field label="What isn't right?" hint="only The Plug's team sees this">
            <Textarea label="What isn't right?" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. We agreed GHS 900, not 1,200, or we didn't do this job" />
          </Field>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[13.5px] font-medium text-ember">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {disputing ? (
          <>
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => send("disputed")}>
              {busy === "disputed" && <Spinner />}
              Send to The Plug&apos;s team
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDisputing(false)}>
              Back
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" disabled={busy !== null} onClick={() => send("confirmed")}>
              {busy === "confirmed" && <Spinner />}
              Yes, confirm it
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDisputing(true)}>
              That&apos;s not right
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
