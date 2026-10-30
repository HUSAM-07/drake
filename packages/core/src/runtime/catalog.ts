// The model catalog: what we know about models that their vendors' lists don't say (tier, label,
// option descriptors, price, "update your CLI first"). A copy is bundled with the server and a live
// copy is served from R2, so new models and advisories ship without a release (T3 Code's
// model-manifest.json). Live model lists are merged with it, never replaced by it.
import { modelLabel, modelVendor } from "../models";
import type { ConnectionStatus, Model, ModelTier, OptionDescriptor } from "./types";

export interface CatalogModel extends Omit<Model, "options" | "label" | "vendor" | "tier"> {
  label?: string;
  vendor?: string;
  tier?: ModelTier;
  /** A shared option set from `profiles`. */
  profile?: string;
  options?: OptionDescriptor[];
}

export interface CompatRule {
  /** A semver range: ">=2.1.0", "<2.0.0", ">=1.2 <2". */
  range: string;
  status: "supported" | "update" | "unsupported";
  message?: string;
  command?: string;
}

export interface Catalog {
  version: 1;
  updatedAt: string;
  profiles: Record<string, { options: OptionDescriptor[] }>;
  /** Keyed by driver id (`claude-code`, `anthropic`, `openai-compatible:groq`…). */
  drivers: Record<string, { compat?: CompatRule[]; models: CatalogModel[] }>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const TIERS: ModelTier[] = ["frontier", "strong", "fast"];

function validOption(o: unknown): boolean {
  if (!isObj(o) || typeof o.id !== "string" || typeof o.label !== "string") return false;
  if (o.kind === "boolean") return typeof o.default === "boolean";
  return o.kind === "select" && Array.isArray(o.options) && o.options.every((x) => isObj(x) && typeof x.id === "string" && typeof x.label === "string");
}

/** A catalog, or null if it doesn't have the shape we serve. A remote copy must pass this before it replaces the cached one. */
export function validateCatalog(raw: unknown): Catalog | null {
  if (!isObj(raw) || raw.version !== 1 || typeof raw.updatedAt !== "string" || !Number.isFinite(Date.parse(raw.updatedAt))) return null;
  if (!isObj(raw.profiles) || !isObj(raw.drivers)) return null;
  for (const p of Object.values(raw.profiles)) if (!isObj(p) || !Array.isArray(p.options) || !p.options.every(validOption)) return null;
  for (const d of Object.values(raw.drivers)) {
    if (!isObj(d) || !Array.isArray(d.models)) return null;
    for (const m of d.models) {
      if (!isObj(m) || typeof m.id !== "string" || !m.id || m.id === "default") return null;
      if (m.tier !== undefined && !TIERS.includes(m.tier as ModelTier)) return null;
      if (m.profile !== undefined && (typeof m.profile !== "string" || !(m.profile in raw.profiles))) return null;
      if (m.options !== undefined && (!Array.isArray(m.options) || !m.options.every(validOption))) return null;
    }
    if (d.compat !== undefined && (!Array.isArray(d.compat) || !d.compat.every((c) => isObj(c) && typeof c.range === "string" && ["supported", "update", "unsupported"].includes(c.status as string)))) return null;
  }
  return raw as unknown as Catalog;
}

/** The newer of two catalogs (by updatedAt); an invalid one never wins. */
export function newerCatalog(current: Catalog | null, candidate: unknown): Catalog | null {
  const c = validateCatalog(candidate);
  if (!c) return current;
  if (!current) return c;
  return Date.parse(c.updatedAt) > Date.parse(current.updatedAt) ? c : current;
}

// ---------------------------------------------------------------- versions

/** -1, 0 or 1. Missing parts count as 0; anything after a `-` or `+` is ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.trim().replace(/^v/, "").split(/[-+ ]/)[0].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Whether a version satisfies a space-separated list of comparators (">=2.1.0 <3"). */
export function satisfies(version: string, range: string): boolean {
  return range
    .trim()
    .split(/\s+/)
    .every((c) => {
      const m = /^(>=|<=|>|<|=)?(.+)$/.exec(c);
      if (!m) return false;
      const d = compareVersions(version, m[2]);
      switch (m[1] ?? "=") {
        case ">=":
          return d >= 0;
        case "<=":
          return d <= 0;
        case ">":
          return d > 0;
        case "<":
          return d < 0;
        default:
          return d === 0;
      }
    });
}

/** The advisory for a CLI version (an update to run, or unsupported), from the driver's compat rules. */
export function compatAdvisory(catalog: Catalog | null, driverId: string, version: string | null): ConnectionStatus["advisory"] {
  if (!catalog || !version) return null;
  const rule = catalog.drivers[driverId]?.compat?.find((r) => satisfies(version, r.range));
  if (!rule || rule.status === "supported") return null;
  return { kind: rule.status === "unsupported" ? "unsupported" : "update", message: rule.message ?? "Update this CLI to keep using it.", ...(rule.command ? { command: rule.command } : {}) };
}

// ---------------------------------------------------------------- merge

/** A model's tier from its id, for models the catalog doesn't know. */
export function tierHeuristic(id: string): ModelTier {
  const m = id.toLowerCase();
  if (/(haiku|mini|nano|flash|lite|small|tiny|instant|luna|\b\d{1,2}b\b|-[1-9]b\b)/.test(m)) return "fast";
  if (/(opus|ultra|\bpro\b|-pro\b|max|large|405b|terra|o\d(?!-mini))/.test(m)) return "frontier";
  return "strong";
}

function fromCatalog(catalog: Catalog, m: CatalogModel, cliVersion: string | null): Model {
  const { profile, ...rest } = m;
  const options = m.options ?? (profile ? catalog.profiles[profile]?.options : undefined);
  const out: Model = { ...rest, label: m.label ?? modelLabel(m.id), vendor: m.vendor ?? modelVendor(m.id), tier: m.tier ?? tierHeuristic(m.id), ...(options ? { options } : {}) };
  if (m.minCliVersion && cliVersion && compareVersions(cliVersion, m.minCliVersion) < 0) out.status = "update_required";
  return out;
}

/** A model only the live list knows: defaults and a heuristic tier. Still selectable. */
export const unknownModel = (id: string): Model => ({ id, label: modelLabel(id), vendor: modelVendor(id), tier: tierHeuristic(id) });

/**
 * The models a connection offers: the live list (from the vendor or the runner) merged with the
 * catalog. Catalog entries add tier, label, options, price and status; live ids the catalog lacks
 * get defaults. With no live list (an agent that can't list), the catalog's models.
 */
export function mergeModels(input: { catalog: Catalog | null; driverId: string; live: (string | Model)[] | null; cliVersion?: string | null }): Model[] {
  const cat = input.catalog;
  const known = cat?.drivers[input.driverId]?.models ?? [];
  const cli = input.cliVersion ?? null;
  const out = new Map<string, Model>();
  for (const m of known) out.set(m.id, fromCatalog(cat!, m, cli));
  for (const l of input.live ?? []) {
    const live = typeof l === "string" ? unknownModel(l) : l;
    const have = out.get(live.id);
    // The catalog's metadata wins; the live entry fills what it doesn't say.
    out.set(live.id, have ? { ...live, ...have } : live);
  }
  return [...out.values()];
}
