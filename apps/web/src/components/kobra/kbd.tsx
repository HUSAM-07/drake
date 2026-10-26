// Kbd (Kobra): keyboard input and shortcut hints, in four sizes (sm, md, lg, xl). KbdGroup sets a
// run of keys side by side (⌘ K). Platform-aware: `mod` renders ⌘ on Apple devices and Ctrl
// elsewhere, and Shortcut reads the combination out in words for screen readers. Keys adapt to
// where they sit: flat and inverted inside a tooltip, tinted on a solid button, borderless in a
// menu row.
import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./_shared";

const kbdVariants = cva(
  [
    "pointer-events-none inline-flex w-fit shrink-0 items-center justify-center gap-0.5 bg-background font-sans font-medium text-muted-foreground tabular-nums k-raise select-none [&_svg]:size-[1em]",
    // Inside a tooltip (ink on paper inverted): a faint plate in the tooltip's own text colour.
    "in-data-[slot=tooltip-content]:bg-background/15 in-data-[slot=tooltip-content]:text-background in-data-[slot=tooltip-content]:shadow-none",
    // On a solid (ink) button: the same idea, from the button's foreground.
    "in-[[data-slot=button][data-variant=default]]:bg-primary-foreground/15 in-[[data-slot=button][data-variant=default]]:text-primary-foreground/80 in-[[data-slot=button][data-variant=default]]:shadow-none",
    // In a menu row the row is already the surface.
    "in-data-[slot=dropdown-menu-item]:bg-transparent in-data-[slot=command-item]:bg-transparent",
  ],
  {
    variants: {
      size: {
        sm: "h-4 min-w-4 rounded-[4px] px-1 text-[10px]",
        md: "h-5 min-w-5 rounded-[5px] px-1.5 text-[11px]",
        lg: "h-6 min-w-6 rounded-md px-1.5 text-xs",
        xl: "h-7 min-w-7 rounded-lg px-2 text-[13px]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export interface KbdProps extends HTMLAttributes<HTMLElement>, VariantProps<typeof kbdVariants> {}

export function Kbd({ className, size, ...props }: KbdProps) {
  return <kbd data-slot="kbd" data-size={size ?? "md"} className={cn(kbdVariants({ size }), className)} {...props} />;
}

export function KbdGroup({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="kbd-group" className={cn("inline-flex items-center gap-1", className)} {...props} />;
}

const isApple = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** The platform's modifier: ⌘ on Apple devices, Ctrl elsewhere. */
export const MOD_KEY = isApple ? "⌘" : "Ctrl";

const GLYPH: Record<string, string> = {
  mod: MOD_KEY,
  cmd: "⌘",
  meta: isApple ? "⌘" : "Win",
  ctrl: isApple ? "⌃" : "Ctrl",
  shift: "⇧",
  alt: isApple ? "⌥" : "Alt",
  option: "⌥",
  enter: "↵",
  return: "↵",
  esc: "Esc",
  escape: "Esc",
  space: "Space",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
  tab: "⇥",
  backspace: "⌫",
  delete: "⌦",
};

const SPOKEN: Record<string, string> = {
  mod: isApple ? "Command" : "Control",
  cmd: "Command",
  meta: isApple ? "Command" : "Windows",
  ctrl: "Control",
  shift: "Shift",
  alt: isApple ? "Option" : "Alt",
  option: "Option",
  enter: "Enter",
  return: "Return",
  esc: "Escape",
  escape: "Escape",
  space: "Space",
  up: "Up arrow",
  down: "Down arrow",
  left: "Left arrow",
  right: "Right arrow",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
};

/** A shortcut like "mod+K" or "shift+enter" as a group of keys, read out in words ("Command K"). */
export function Shortcut({ keys, size, className }: { keys: string; size?: KbdProps["size"]; className?: string }) {
  const raw = keys.split("+").map((k) => k.trim()).filter(Boolean);
  const parts = raw.map((k) => GLYPH[k.toLowerCase()] ?? k.toUpperCase());
  const spoken = raw.map((k) => SPOKEN[k.toLowerCase()] ?? k.toUpperCase()).join(" ");
  return (
    <KbdGroup className={className} role="img" aria-label={spoken}>
      {parts.map((p, i) => (
        <Kbd key={i} size={size} aria-hidden>
          {p}
        </Kbd>
      ))}
    </KbdGroup>
  );
}
