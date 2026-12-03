"use client";

import { useState } from "react";
import { Spinner } from "@/components/market/Form";
import { FormGuard } from "@/components/market/FormGuard";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { payDeal } from "../actions";

/** Opens Paystack to pay the agreed price through The Plug (issue #167). */
export function PayDealButton({ token, label }: { token: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await call(payDeal(token, new FormData(e.currentTarget)));
        if (r.ok) return window.location.assign(r.url);
        setBusy(false);
        setError(r.error);
      }}
    >
      <FormGuard />
      <Button type="submit" disabled={busy}>
        {busy && <Spinner />}
        {label}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-[13.5px] font-medium text-ember">
          {error}
        </p>
      )}
    </form>
  );
}
