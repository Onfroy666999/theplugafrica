"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { SPRING } from "@/lib/motion";

/**
 * A segmented control (issue #175): two to four mutually exclusive choices on one pill track, the chosen one lifted
 * in white. For more choices use Select; for several at once, chips. `allowNone` lets a second tap clear it.
 */
export function Segmented({
  options,
  value,
  onChange,
  label,
  allowNone = false,
  className = "",
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  label: string;
  allowNone?: boolean;
  className?: string;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={label} className={`grid rounded-full bg-navy/[0.05] p-1 ${className}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on && allowNone ? "" : o.value)}
            className={`press relative h-10 min-w-0 rounded-full px-3 text-[14px] ${on ? "font-semibold text-navy" : "font-medium text-navy/65 hover:text-navy"}`}
          >
            {on && <motion.span layoutId={reduce ? undefined : `seg-${id}`} transition={SPRING} className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgb(20_23_58/0.14)]" />}
            <span className="relative block truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Several choices at once as chips (issue #175): navy when chosen, with a check. */
export function MultiChips({ options, value, onChange, label }: { options: string[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={`press flex h-10 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium transition-colors duration-150 ${on ? "border-navy bg-navy text-white" : "border-navy/15 text-navy hover:border-navy/35"}`}
          >
            {on && (
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
                <path fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
            {o}
          </button>
        );
      })}
    </div>
  );
}
