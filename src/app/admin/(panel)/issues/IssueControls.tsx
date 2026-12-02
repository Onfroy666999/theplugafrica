"use client";

import { useState, useTransition } from "react";
import { Spinner, Textarea } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { call } from "@/lib/call";
import { ISSUE_STATUS } from "@/lib/deals";
import { updateIssue } from "../../issue-actions";

/** Status and private notes for one reported issue (issue #144). */
export function IssueControls({ id, status, notes, canEdit }: { id: string; status: string; notes: string; canEdit: boolean }) {
  const [value, setValue] = useState(status);
  const [text, setText] = useState(notes);
  const [open, setOpen] = useState(Boolean(notes));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2" inert={!canEdit}>
        <div className="w-[200px]">
          <Select
            variant="pill"
            label="Status"
            options={ISSUE_STATUS.map((s) => ({ value: s.value, label: s.label }))}
            value={value}
            onChange={(v) => {
              const prev = value;
              setValue(v);
              setMsg(null);
              start(async () => {
                const r = await call(updateIssue(id, { status: v }));
                if (!r.ok) {
                  setValue(prev);
                  setMsg({ ok: false, text: r.error });
                }
              });
            }}
          />
        </div>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {text ? "Notes •" : "Notes"}
        </Button>
      </div>
      {open && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMsg(null);
            start(async () => {
              const r = await call(updateIssue(id, { notes: text }));
              setMsg(r.ok ? { ok: true, text: "Notes saved" } : { ok: false, text: r.error });
            });
          }}
        >
          <Textarea label="Private notes" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="Who you spoke to and what was agreed. Only the team sees this." readOnly={!canEdit} />
          {canEdit && (
            <Button type="submit" size="sm" variant="secondary" disabled={pending}>
              {pending && <Spinner />}
              Save notes
            </Button>
          )}
        </form>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-[13px] font-medium ${msg.ok ? "text-ok" : "text-ember"}`}>{msg.text}</p>}
    </div>
  );
}
