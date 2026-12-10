"use client";

import { useState } from "react";
import { MultiChips } from "@/components/ui/Segmented";
import { REVIEW_TAGS } from "@/lib/review-tags";

/** A review's tags (#219), as quiet pills. Takes labels. */
export function ReviewTagList({ tags, className = "" }: { tags: string[]; className?: string }) {
  return (
    <ul aria-label="What went well" className={`flex flex-wrap gap-1.5 ${className}`}>
      {tags.map((t) => (
        <li key={t} className="rounded-full bg-white px-3 py-1 text-[13px] font-medium text-navy/80 ring-1 ring-navy/10">{t}</li>
      ))}
    </ul>
  );
}

/** "What went well?" in a review form: chips, sent as one `tags` field per chosen key. */
export function ReviewTagPicker() {
  const [labels, setLabels] = useState<string[]>([]);
  return (
    <>
      <MultiChips label="What went well?" options={REVIEW_TAGS.map((t) => t.label)} value={labels} onChange={setLabels} />
      {REVIEW_TAGS.filter((t) => labels.includes(t.label)).map((t) => (
        <input key={t.key} type="hidden" name="tags" value={t.key} />
      ))}
    </>
  );
}
