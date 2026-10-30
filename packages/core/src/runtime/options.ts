// Model option descriptors (effort, fast mode, service tier…): the UI renders them without
// per-provider code, and each driver maps the chosen values to its own wire format.
import type { ModelSelection, OptionDescriptor } from "./types";

export type OptionValues = Record<string, string | boolean>;

/** Each descriptor's default value. */
export function defaultOptions(descriptors: OptionDescriptor[] = []): OptionValues {
  const out: OptionValues = {};
  for (const d of descriptors) {
    if (d.kind === "boolean") out[d.id] = d.default;
    else {
      const def = d.options.find((o) => o.default) ?? d.options[0];
      if (def) out[d.id] = def.id;
    }
  }
  return out;
}

/**
 * The values a selection asks for, checked against the model's descriptors: unknown ids and values
 * a descriptor doesn't offer are dropped (the default stays), so a stale selection never reaches a
 * driver as a bad flag.
 */
export function resolveOptions(descriptors: OptionDescriptor[] = [], chosen: ModelSelection["options"] = []): OptionValues {
  const out = defaultOptions(descriptors);
  for (const c of chosen ?? []) {
    const d = descriptors.find((x) => x.id === c.id);
    if (!d) continue;
    if (d.kind === "boolean" && typeof c.value === "boolean") out[d.id] = c.value;
    if (d.kind === "select" && typeof c.value === "string" && d.options.some((o) => o.id === c.value)) out[d.id] = c.value;
  }
  return out;
}

/** Values applied by rewriting the prompt (a select's `promptInjected` values), as words to prepend. */
export function promptInjections(descriptors: OptionDescriptor[] = [], values: OptionValues): string[] {
  return descriptors.flatMap((d) => (d.kind === "select" && typeof values[d.id] === "string" && d.promptInjected?.includes(values[d.id] as string) ? [values[d.id] as string] : []));
}
