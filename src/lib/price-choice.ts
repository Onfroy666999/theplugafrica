"use client";

import { useSyncExternalStore } from "react";

// The price a visitor chose on a listing (issue #175): the price list sets it, the contact card shows it and the
// request form starts from it. One small store, so the page's layout doesn't need to change.

export type ChosenPrice = { id: string; name: string; price: string; duration: string | null } | null;

let chosen: ChosenPrice = null;
const listeners = new Set<() => void>();

export function choosePrice(p: ChosenPrice) {
  chosen = p;
  listeners.forEach((l) => l());
}

export function useChosenPrice() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => chosen,
    () => null,
  );
}
