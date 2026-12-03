"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { cancelListingFee, listingCardLink, startListingFee } from "../../actions";

/** Start, change the card for, or cancel the monthly listing fee (issue #156). Paystack takes the payment. */
export function ListingFeeButtons({ mode, label }: { mode: "start" | "manage"; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function go(kind: "start" | "card") {
    setBusy(kind);
    setError(null);
    const r = await call(kind === "start" ? startListingFee() : listingCardLink());
    if (r.ok) return window.location.assign(r.url);
    setBusy(null);
    setError(r.error);
  }

  async function cancel() {
    setBusy("cancel");
    const r = await call(cancelListingFee());
    setBusy(null);
    setConfirming(false);
    if (r.ok) router.refresh();
    else setError(r.error);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {mode === "start" ? (
          <Button onClick={() => go("start")} disabled={busy !== null}>
            {busy === "start" && <Spinner />}
            {label ?? "Set up the listing fee"}
          </Button>
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={() => go("card")} disabled={busy !== null}>
              {busy === "card" && <Spinner />}
              Change card
            </Button>
            {confirming ? (
              <Button variant="ghost" size="sm" disabled={busy !== null} onClick={cancel}>
                {busy === "cancel" && <Spinner />}
                Yes, cancel it
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} disabled={busy !== null}>
                Cancel the listing fee
              </Button>
            )}
          </>
        )}
      </div>
      {confirming && <p className="mt-2 text-[13.5px] text-navy/65">Your listing stays up until the end of the month you&apos;ve paid for.</p>}
      {error && (
        <p role="alert" className="mt-2 text-[13.5px] font-medium text-ember">
          {error}
        </p>
      )}
    </div>
  );
}
