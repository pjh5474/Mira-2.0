import { useSyncExternalStore } from "react";

/** Layout breakpoints (Stage B D8): ≥1280 full workspace, <1024 panels become drawers, <768 collapsed navigation. Guidelines, not rules. */
export const WIDE = "(min-width: 1280px)";
export const MEDIUM = "(min-width: 1024px)";
export const SMALL = "(min-width: 768px)";
/** Wide enough to open the conversation context panel by default without narrowing the thread. */
export const ROOMY = "(min-width: 1600px)";

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches
  );
}
