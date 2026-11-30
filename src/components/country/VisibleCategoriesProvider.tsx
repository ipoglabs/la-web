"use client";

/**
 * Hands the back office's site settings (lib/visibleCategories.ts, loaded once
 * by the root layout) to client components: useVisibleCategories() gives the
 * active country's categories, useHiddenCountries() the countries switched
 * off, so nothing the back office hid appears in the UI.
 */

import { createContext, useContext } from "react";
import type { CategoryItem } from "@/config/categories/types";
import { useOptionalCountry } from "@/components/country/CountryProvider";
import { defaultVisibleCategories, type VisibleCategoriesByCountry } from "@/lib/categoryVisibility";

type SiteSettings = { categories: VisibleCategoriesByCountry; hiddenCountries: string[] };
const VisibleCategoriesContext = createContext<SiteSettings | null>(null);

export function VisibleCategoriesProvider({
  categories,
  hiddenCountries,
  children,
}: SiteSettings & { children: React.ReactNode }) {
  return (
    <VisibleCategoriesContext.Provider value={{ categories, hiddenCountries }}>{children}</VisibleCategoriesContext.Provider>
  );
}

/** ISO codes of the countries the back office switched off (none outside the provider). */
export function useHiddenCountries(): string[] {
  return useContext(VisibleCategoriesContext)?.hiddenCountries ?? [];
}

/** The active country's visible categories, in display order. */
export function useVisibleCategories(): CategoryItem[] {
  const all = useContext(VisibleCategoriesContext)?.categories;
  // Outside CountryProvider (design-system demos): India's list.
  const iso = useOptionalCountry() ?? "IN";
  return (all ?? defaultVisibleCategories())[iso] ?? [];
}
