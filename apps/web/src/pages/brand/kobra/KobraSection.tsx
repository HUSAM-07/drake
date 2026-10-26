// The Kobra section of /brand: every component from kobra.systems/components, rebuilt in
// components/kobra/ on our tokens, with its variants and states, grouped as Kobra groups them.
import { useState } from "react";
import { SoundProvider, SoundToggle } from "@/components/kobra/sound";
import { LazyMount, type KobraCategory, type KobraDemo } from "./_demo";
import { demos as agentsA } from "./agents-a";
import { demos as agentsB } from "./agents-b";
import { demos as content } from "./content";
import { demos as feedbackForm } from "./feedback-form";
import { demos as form } from "./form";
import { demos as free } from "./free";
import { demos as layoutNav } from "./layout-nav";
import { demos as overlays } from "./overlays";
import { demos as tables } from "./tables";

/** Kobra's own order (its sidebar), so the page reads like the original catalogue. */
const ORDER: [KobraCategory, string[]][] = [
  ["Free", ["input-otp", "navigation-menu", "video", "carousel", "ai-editor", "command-menu", "toast", "conversation", "halftone-dots", "sound"]],
  ["Agents", ["reasoning-steps", "chat-history", "trace-waterfall", "file-diff", "image-generation", "document-agent", "streaming-text", "inline-citations", "code-block", "task-list", "chat-input", "plan-card", "question-card", "message", "message-scroller"]],
  ["Content", ["table", "crm-table", "grouped-table", "chart", "item", "avatar", "badge", "marker", "kbd", "attachment", "lightbox", "qr-code", "advertisement"]],
  ["Feedback", ["alert", "progress", "spinner", "skeleton", "empty"]],
  ["Form controls", ["form", "input", "input-dissolve", "textarea", "button", "toggle-group", "filter-chips", "checkbox", "radio-group", "switch", "slider", "select", "combobox", "multi-select", "calendar", "color-palette", "color-picker", "icon-picker", "magnetic-dropzone"]],
  ["Layout", ["card", "accordion", "collapsible", "aspect-ratio", "logo-carousel", "separator", "scroll-area", "resizable", "direction"]],
  ["Navigation", ["tabs", "breadcrumb", "pagination", "sidebar", "menubar"]],
  ["Overlays", ["dialog", "sheet", "drawer", "popover", "hover-card", "tooltip", "dropdown-menu", "context-menu"]],
];

const ALL: KobraDemo[] = [...free, ...agentsA, ...agentsB, ...tables, ...content, ...feedbackForm, ...form, ...layoutNav, ...overlays];
const BY_SLUG = new Map(ALL.map((d) => [d.slug, d]));
const TOTAL = ORDER.reduce((n, [, slugs]) => n + slugs.length, 0);

export function KobraSection() {
  const built = ORDER.flatMap(([, s]) => s).filter((s) => BY_SLUG.has(s)).length;
  // One switch for the whole set: every control's data-sound cue plays while it's on.
  const [sound, setSound] = useState(false);
  return (
    <SoundProvider enabled={sound}>
      <div className="space-y-12">
        <nav aria-label="Kobra components" className="rounded-xl bg-card p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[15px] font-medium">
              {built} of {TOTAL} components
            </span>
            <span className="flex items-center gap-3">
              <SoundToggle enabled={sound} onEnabledChange={setSound} />
              <a href="https://kobra.systems/components" target="_blank" rel="noreferrer" className="text-[13px] text-muted-foreground underline-offset-4 hover:underline">
                The originals on kobra.systems
              </a>
            </span>
          </div>
          <div className="space-y-3">
            {ORDER.map(([cat, slugs]) => (
              <div key={cat} className="flex flex-col gap-1.5 sm:flex-row sm:gap-4">
                <span className="w-28 shrink-0 font-mono text-[11px] tracking-wide text-tertiary uppercase sm:pt-1">{cat}</span>
                <div className="flex flex-wrap gap-1.5">
                  {slugs.map((s) => {
                    const d = BY_SLUG.get(s);
                    return d ? (
                      <a key={s} href={`#kobra-${s}`} className="chip hover:bg-secondary">
                        {d.name}
                      </a>
                    ) : (
                      <span key={s} className="chip opacity-40">
                        {s}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </nav>

        {ORDER.map(([cat, slugs]) => (
          <div key={cat} className="space-y-6">
            <h3 className="eyebrow">{cat}</h3>
            {slugs.map((s) => {
              const d = BY_SLUG.get(s);
              if (!d) return null;
              return (
                <article key={s} id={`kobra-${s}`} className="scroll-mt-20 rounded-xl bg-card p-4 sm:p-6">
                  <header className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h4 className="text-[17px] font-medium">{d.name}</h4>
                    <span className="text-[13px] text-muted-foreground">{d.description}</span>
                    <a href={`https://kobra.systems/components/${s}`} target="_blank" rel="noreferrer" className="ml-auto font-mono text-[11px] text-tertiary hover:text-foreground">
                      /{s}
                    </a>
                  </header>
                  <LazyMount>{d.render()}</LazyMount>
                  {d.differences && <p className="mt-4 border-t border-border pt-3 text-[12.5px] text-muted-foreground">Differs from Kobra: {d.differences}</p>}
                </article>
              );
            })}
          </div>
        ))}
      </div>
    </SoundProvider>
  );
}
