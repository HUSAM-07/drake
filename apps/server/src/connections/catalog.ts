// The model catalog service. The bundled catalog.json is the floor; the live copy in R2
// (catalog/v1.json, written by scripts/push-catalog.mjs) replaces it when it's newer and passes
// validation. A failed or invalid fetch keeps the last good copy (T3 Code ModelManifest.ts).
import { mergeModels, newerCatalog, validateCatalog, type Catalog, type Model } from "@shipwith/core";
import type { Env } from "../env";
import bundled from "./catalog.json";

export const CATALOG_KEY = "catalog/v1.json";
const REFRESH_MS = 10 * 60_000;

const BUNDLED = validateCatalog(bundled);
if (!BUNDLED) throw new Error("connections/catalog.json doesn't match the catalog schema");

/** Per isolate: the best catalog seen, and when R2 was last asked. */
let cache: { catalog: Catalog; checkedAt: number } = { catalog: BUNDLED, checkedAt: 0 };

export async function getCatalog(env: Env, now = Date.now()): Promise<Catalog> {
  if (now - cache.checkedAt < REFRESH_MS) return cache.catalog;
  cache = { ...cache, checkedAt: now };
  try {
    const obj = await env.FILES.get(CATALOG_KEY);
    if (obj) cache = { catalog: newerCatalog(cache.catalog, await obj.json()) ?? cache.catalog, checkedAt: now };
  } catch (err) {
    console.warn("catalog refresh failed; keeping the last good copy", err);
  }
  return cache.catalog;
}

/** A connection's models: its live list merged with the catalog. */
export async function catalogModels(env: Env, driverId: string, live: (string | Model)[] | null, cliVersion?: string | null): Promise<Model[]> {
  return mergeModels({ catalog: await getCatalog(env), driverId, live, cliVersion });
}

/** The model a connection uses when nothing names one: the catalog's first "strong" model, else its first. */
export async function defaultModelFor(env: Env, driverId: string, tier: "strong" | "fast" = "strong"): Promise<string | null> {
  const models = (await getCatalog(env)).drivers[driverId]?.models ?? [];
  return (models.find((m) => m.tier === tier) ?? models[0])?.id ?? null;
}
