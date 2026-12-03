"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/lib/call";
import { answerReportedDealForBusiness } from "../../fee-actions";

/** For a deal the customer reported (#163): the team confirms it for the business (fee due) or marks it disputed. */
export function ReportedDealControls({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(response: "confirmed" | "disputed") {
    setBusy(response);
    setError(null);
    const r = await call(answerReportedDealForBusiness(id, response));
    setBusy(null);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
      <span className="text-navy/65">The business confirmed it with you?</span>
      <button type="button" disabled={busy !== null} onClick={() => run("confirmed")} className="press h-9 rounded-full bg-navy px-3.5 font-semibold text-white hover:bg-navy-hover disabled:opacity-60">
        {busy === "confirmed" ? "Confirming…" : "Confirm for the business"}
      </button>
      <button type="button" disabled={busy !== null} onClick={() => run("disputed")} className="press h-9 rounded-full border border-navy/20 px-3.5 font-semibold text-navy hover:border-navy/40 disabled:opacity-60">
        {busy === "disputed" ? "Saving…" : "Mark disputed"}
      </button>
      {error && <span role="alert" className="font-medium text-ember">{error}</span>}
    </div>
  );
}
