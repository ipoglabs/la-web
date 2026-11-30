import { Suspense } from "react";
import { cookies } from "next/headers";
import SelectCategoryClient from "./SelectCategoryClient";
import ResetEditFlags from "./ResetEditFlags";
import { CATEGORIES } from "@/config/categories";
import { COUNTRY_COOKIE, isAllowedCountry } from "@/lib/country-context";
import { getVisibleCategories } from "@/lib/visibleCategories";

export const dynamic = "force-dynamic";

export default async function Page() {
  // Only the categories / subcategories shown in the seller's country
  // (config + back-office ticks, see lib/visibleCategories.ts). Without a
  // country cookie (rare: the gate sets one first) every category is offered,
  // as before, and addPost saves the ad without a country.
  const country = (await cookies()).get(COUNTRY_COOKIE)?.value ?? "";
  const categories = isAllowedCountry(country) ? await getVisibleCategories(country) : CATEGORIES;

  return (
    <>
      <ResetEditFlags />
      <Suspense fallback={null}>
        <SelectCategoryClient categories={categories} />
      </Suspense>
    </>
  );
}
