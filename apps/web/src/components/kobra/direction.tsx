// Direction (Kobra): turns every component inside it right to left, for Arabic, Hebrew, Persian
// and other RTL scripts. DirectionProvider sets `dir` (and optionally `lang`) on a wrapper, so CSS
// logical properties and the rtl: variant flip, and feeds Radix's direction context, so arrow-key
// navigation in tabs, menus, accordions and sliders follows the reading order. useDirection()
// reads the current direction for your own components.
import type { ReactNode } from "react";
import { Direction } from "radix-ui";
import { cn } from "./_shared";

export type Dir = "ltr" | "rtl";

export interface DirectionProviderProps {
  dir: Dir;
  /** BCP 47 language of the content, e.g. "ar"; helps fonts, hyphenation and screen readers. */
  lang?: string;
  className?: string;
  children?: ReactNode;
}

export function DirectionProvider({ dir, lang, className, children }: DirectionProviderProps) {
  return (
    <Direction.Provider dir={dir}>
      <div data-slot="direction" dir={dir} lang={lang} className={cn("contents", className)}>
        {children}
      </div>
    </Direction.Provider>
  );
}

/** The direction from the nearest DirectionProvider ("ltr" outside one). */
export function useDirection(): Dir {
  return Direction.useDirection() as Dir;
}
