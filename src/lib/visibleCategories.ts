/**
 * lib/visibleCategories.ts
 *
 * Whether la-web is open in each country, and the categories and
 * subcategories it shows there, as the back office set them (lokalads-bo → Countries & Categories; models/PostCategorySetting.ts).
 * Before the back office saves a country, its `enabledCategories`
 * (config/countries) with every subcategory. In the config's order, then
 * CATEGORIES order; a category with no subcategory left is dropped.
 *
 * Used everywhere a category list is shown: the landing page grid, the footer,
 * the listings subcategory picker, the search bar, Create Alert and the post
 * flow (via the root layout's VisibleCategoriesProvider), and by addPost, which
 * refuses a new ad in a hidden category / subcategory.
 *
 * Existing ads in a hidden category stay where they are and open by their link.
 * The pure list-building lives in lib/categoryVisibility.ts (client-safe).
 */

export type { VisibleCategoriesByCountry };

import { COUNTRY_CONFIGS, getConfigByIso } from "@/config";
import type { CategoryItem } from "@/config/categories/types";
import dbConnect from "@/lib/db";
import {
  buildVisibleCategories,
  defaultVisibleCategories,
  type Setting,
  type VisibleCategoriesByCountry,
} from "@/lib/categoryVisibility";
import PostCategorySetting from "@/models/PostCategorySetting";

// Every page reads this (root layout), so keep it per server instance for a
// short while: a back-office change shows up within CACHE_MS.
const CACHE_MS = 30_000;
type SiteSettings = { categories: VisibleCategoriesByCountry; hiddenCountries: string[] };
let cache: { at: number; value: SiteSettings } | null = null;

/** Every country's visible categories and the countries switched off. A
 *  database hiccup falls back to the last good read, else the config
 *  defaults (every country open), rather than breaking every page. */
async function getSiteSettings(): Promise<SiteSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    await dbConnect();
    const settings = await PostCategorySetting.find({})
      .select("country hidden categories offSubcategories")
      .lean<Setting[]>();
    const byCountry = new Map(settings.map((s) => [s.country, s]));
    const value: SiteSettings = {
      categories: Object.fromEntries(
        Object.values(COUNTRY_CONFIGS).map((cfg) => [cfg.isoCode, buildVisibleCategories(cfg, byCountry.get(cfg.isoCode))]),
      ),
      hiddenCountries: settings.filter((s) => s.hidden).map((s) => s.country),
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (e) {
    console.error("[visibleCategories] falling back to config defaults:", e);
    return cache?.value ?? { categories: defaultVisibleCategories(), hiddenCountries: [] };
  }
}

export async function getAllVisibleCategories(): Promise<VisibleCategoriesByCountry> {
  return (await getSiteSettings()).categories;
}

/** ISO codes of the countries the back office switched off. */
export async function getHiddenCountries(): Promise<string[]> {
  return (await getSiteSettings()).hiddenCountries;
}

export async function getVisibleCategories(isoCode: string): Promise<CategoryItem[]> {
  const iso = isoCode.toUpperCase();
  if (!getConfigByIso(iso)) return [];
  return (await getAllVisibleCategories())[iso] ?? [];
}

/** Is this category › subcategory (labels, as saved on posts) shown in the country,
 *  and the country itself open? Reads the database fresh, so a just-hidden one
 *  is refused at once. */
export async function isCategoryOpen(isoCode: string, category: string, subcategory: string): Promise<boolean> {
  const iso = isoCode.toUpperCase();
  const cfg = getConfigByIso(iso)?.config;
  if (!cfg) return false;
  await dbConnect();
  const setting = await PostCategorySetting.findOne({ country: iso })
    .select("country hidden categories offSubcategories")
    .lean<Setting>();
  if (setting?.hidden) return false;
  return buildVisibleCategories(cfg, setting ?? undefined).some(
    (c) => c.label === category && c.subcategories.some((s) => s.label === subcategory),
  );
}
