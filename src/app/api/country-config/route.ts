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
 *   countries:  [{ code: "IN", name: "India", defaultCategories: ["property", …] }],
 *   categories: [{ id, label, subcategories: [{ id, label }] }]
 * }
 */

import { COUNTRY_CONFIGS } from "@/config";
import { CATEGORIES } from "@/config/categories";

export function GET() {
  return Response.json(
    {
      countries: Object.values(COUNTRY_CONFIGS).map((cfg) => ({
        code: cfg.isoCode,
        name: cfg.displayName,
        defaultCategories: cfg.enabledCategories,
      })),
      categories: CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        subcategories: c.subcategories.map((s) => ({ id: s.id, label: s.label })),
      })),
    },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}
