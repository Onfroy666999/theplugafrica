"use client";

import { useEffect } from "react";

/** Tells the site a person opened this listing (issue #171), once the page has loaded in a real browser. */
export function ViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      if (!navigator.sendBeacon?.("/api/listing-view", slug)) fetch("/api/listing-view", { method: "POST", body: slug, keepalive: true }).catch(() => {});
    } catch {}
  }, [slug]);
  return null;
}
