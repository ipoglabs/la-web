/**
 * app/api/country-config/route.ts
 *
 * What the back office (lokalads-bo → Countries & Categories) needs to let Super Admins
 * and Admins choose, per country, which categories and subcategories are open
 * for new ads: the countries la-web runs in (COUNTRY_CONFIGS), each with its
 * `enabledCategories` as the starting point, and every category with its
 * subcategories (CATEGORIES). The ticks themselves live in the
 * `postcategorysettings` collection (models/PostCategorySetting.ts).
 *
 * Public and read-only: the same names the site shows every visitor.
 *
 * Response: {
 *   countries:  [{ code: "IN", name: "India", defaultCategories: ["property", …], defaultMaxDrafts: 2 }],
 *   maxDraftsCeiling: 20,
 *   categories: [{ id, label, subcategories: [{ id, label }] }]
 * }
 */

import { COUNTRY_CONFIGS } from "@/config";
import { CATEGORIES } from "@/config/categories";
import { DEFAULT_MAX_DRAFTS, FALLBACK_MAX_DRAFTS, MAX_DRAFTS_CEILING } from "@/lib/drafts";

export function GET() {
  return Response.json(
    {
      countries: Object.values(COUNTRY_CONFIGS).map((cfg) => ({
        code: cfg.isoCode,
        name: cfg.displayName,
        defaultCategories: cfg.enabledCategories,
        // Post drafts one account may keep here until the back office sets `maxDrafts` (0 = off, max `maxDraftsCeiling`).
        defaultMaxDrafts: DEFAULT_MAX_DRAFTS[cfg.isoCode] ?? FALLBACK_MAX_DRAFTS,
      })),
      maxDraftsCeiling: MAX_DRAFTS_CEILING,
      categories: CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        subcategories: c.subcategories.map((s) => ({ id: s.id, label: s.label })),
      })),
    },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}
