"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { call } from "@/lib/call";
import { movePhotosToR2 } from "../../photo-move-actions";

/** Owners: move photos uploaded before #223 from Supabase Storage to R2, a batch at a time, until none are left. */
export function MovePhotos({ records }: { records: number }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function run() {
    setBusy(true);
    setMsg(null);
    let copied = 0;
    for (;;) {
      const r = await call(movePhotosToR2());
      if (!r.ok) {
        setMsg(r.error);
        break;
      }
      copied += r.copied;
      if (r.left === 0) {
        setDone(true);
        setMsg(`Done. ${copied} ${copied === 1 ? "photo" : "photos"} copied; ${r.rewritten} ${r.rewritten === 1 ? "record" : "records"} now load from R2.`);
        break;
      }
      if (r.copied === 0) {
        setMsg(`${r.left} ${r.left === 1 ? "photo" : "photos"} couldn't be copied. Try again later; nothing has been changed yet.`);
        break;
      }
      setMsg(`Copied ${copied} so far, ${r.left} to go…`);
    }
    setBusy(false);
  }

  return (
    <section className="mb-8 rounded-card border border-line bg-white p-5" aria-labelledby="move-photos">
      <h2 id="move-photos" className="text-[16px] font-bold text-navy">Move older photos to R2</h2>
      <p className="mt-1 max-w-[60ch] text-[14px] text-navy/70">
        {done
          ? "Every photo now loads from R2."
          : `${records} saved ${records === 1 ? "record still loads its photos" : "records still load their photos"} from Supabase Storage. Moving copies each photo to R2, then updates the addresses. The copies in Supabase are kept.`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!done && (
          <Button size="sm" onClick={run} disabled={busy}>
            {busy ? "Moving…" : "Move photos"}
          </Button>
        )}
        {msg && <span role="status" className="text-[13.5px] text-navy/70">{msg}</span>}
      </div>
    </section>
  );
}
