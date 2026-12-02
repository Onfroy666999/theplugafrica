"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { startOnboarding } from "../../actions";

export function StartButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <Button
        size="lg"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await call(startOnboarding(token));
          if (r.ok) return router.push("/business");
          setBusy(false);
          setError(r.error);
        }}
      >
        {busy && <Spinner />}
        Start getting listed
      </Button>
      {error && <p role="alert" className="mt-4 rounded-field bg-ember-soft px-4 py-3 text-[14.5px] font-medium text-ember">{error}</p>}
    </div>
  );
}
