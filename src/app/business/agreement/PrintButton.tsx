"use client";

import { Button } from "@/components/ui/Button";

/** Opens the browser's print dialog, where "Save as PDF" gives a PDF of the agreement. */
export function PrintButton({ label = "Download PDF" }: { label?: string }) {
  return (
    <Button type="button" onClick={() => window.print()}>
      {label}
    </Button>
  );
}
