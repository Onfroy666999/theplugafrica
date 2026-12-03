"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Switch } from "@/components/ui/Switch";
import { call } from "@/lib/call";
import { setSplitPayments } from "@/app/admin/actions";

/** The team's per-business switch for payments through The Plug (issue #167). Instant, then saved. */
export function SplitSwitch({ id, initial, canEdit }: { id: string; initial: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  if (!canEdit) return <span className="text-[14px] text-navy/70">{on ? "Allowed" : "Off"}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-3">
      <Switch
        checked={on}
        label={on ? "Allowed" : "Off"}
        onChange={async (v) => {
          setOn(v);
          setError(null);
          const r = await call(setSplitPayments(id, v));
          if (!r.ok) {
            setOn(!v);
            setError(r.error);
          } else router.refresh();
        }}
      />
      {error && <span role="alert" className="text-[13px] font-medium text-ember">{error}</span>}
    </span>
  );
}
