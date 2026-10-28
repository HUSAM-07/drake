import { useSyncExternalStore } from "react";

/** Breakpoints, matching Tailwind's defaults. */
export const MD = "(min-width: 768px)";
export const LG = "(min-width: 1024px)";
export const XL = "(min-width: 1280px)";

/** Live `matchMedia` result, for behaviour CSS can't express (inert drawers, focus). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
