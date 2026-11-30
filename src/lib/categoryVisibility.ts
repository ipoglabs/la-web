/**
 * lib/categoryVisibility.ts
 *
 * The pure part of lib/visibleCategories.ts (no database), safe for client
 * components: how a country's config and its back-office setting become the
 * list of categories shown there.
 */

import { COUNTRY_CONFIGS } from "@/config";
import type { CountryConfig } from "@/config";
import { CATEGORIES } from "@/config/categories";
import type { CategoryItem } from "@/config/categories/types";

/** ISO code ("IN") → categories shown there. */
export type VisibleCategoriesByCountry = Record<string, CategoryItem[]>;

export type Setting = { country: string; hidden?: boolean; categories: string[]; offSubcategories: string[] };

/** A country's visible categories: its setting, or the config defaults without one. */
export function buildVisibleCategories(cfg: CountryConfig, setting?: Setting): CategoryItem[] {
  const shown = new Set(setting ? setting.categories : cfg.enabledCategories);
  const offSubs = new Set(setting?.offSubcategories ?? []);
  const byId = new Map(CATEGORIES.map((c) => [c.id, c]));
  const order = [...new Set([...cfg.enabledCategories, ...CATEGORIES.map((c) => c.id)])];
  const out: CategoryItem[] = [];
  for (const id of order) {
    const cat = byId.get(id);
    if (!cat || !shown.has(id)) continue;
    const subcategories = cat.subcategories.filter((s) => !offSubs.has(`${id}/${s.id}`));
    if (subcategories.length) out.push({ ...cat, subcategories });
  }
  return out;
}

/** The config defaults, with nothing from the back office. */
export function defaultVisibleCategories(): VisibleCategoriesByCountry {
  return Object.fromEntries(Object.values(COUNTRY_CONFIGS).map((cfg) => [cfg.isoCode, buildVisibleCategories(cfg)]));
}
