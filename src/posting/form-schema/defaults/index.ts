// Code-default post-form schemas for every category × subcategory × country.
// They seed the `postformschemas` collection (scripts/seed-post-form-schemas.ts)
// and are the fallback /api/post-form-schema serves when no DB document
// exists. Once seeded, edit the DB documents — not these files — to change
// the live form.
//
// The category/subcategory list comes from config/categories, the same
// source the category picker uses, so a subcategory can't exist there without
// a form here (scripts/seed-post-form-schemas.ts fails loudly if one does).

import { CATEGORIES } from "@/config/categories";
import type { FormSection, PostFormSchemaData } from "../types";
import { goodToKnowFieldFor } from "../goodToKnow";
import { getDefaultPropertySchema } from "./property";
import { vehiclesSections } from "./vehicles";
import { jobsSections } from "./jobs";
import { servicesSections } from "./services";
import { petsSections } from "./pets";
import { businessSections } from "./business";
import { communitySections } from "./community";
import { educationSections } from "./education";
import { freeGiveawaySections } from "./free-giveaway";
import { homeFurnitureSections } from "./home-furniture";
import { fashionSections } from "./fashion";
import { foodDiningSections } from "./food-dining";
import { travelStaysSections } from "./travel-stays";
import { babyKidsSections } from "./baby-kids";
import { sportsOutdoorsSections } from "./sports-outdoors";
import { electronicsTechSections } from "./electronics-tech";
import { musicalInstrumentsSections } from "./musical-instruments";
import { booksMediaSections } from "./books-media";
import { healthBeautySections } from "./health-beauty";
import { specialOffersSections } from "./specialOffers";
import { ticketsVouchersSections } from "./tickets-vouchers";
import { applyLimits, COUNTRIES } from "./shared";

/** Bump when the code defaults change shape, so seeded docs can be told apart. */
const DEFAULTS_VERSION = 1;

type SectionsBuilder = (subcategory: string, country: string) => FormSection[] | null;

const BUILDERS: Record<string, SectionsBuilder> = {
  Vehicles: vehiclesSections,
  Jobs: jobsSections,
  Services: servicesSections,
  Pets: petsSections,
  Business: businessSections,
  Community: communitySections,
  Education: educationSections,
  "Free & Giveaway": freeGiveawaySections,
  "Home & Furniture": homeFurnitureSections,
  "Fashion & Clothing": fashionSections,
  "Health & Beauty": healthBeautySections,
  "Food & Dining": foodDiningSections,
  "Travel & Stays": travelStaysSections,
  "Baby & Kids": babyKidsSections,
  "Sports & Outdoors": sportsOutdoorsSections,
  "Electronics & Tech": electronicsTechSections,
  "Musical Instruments": musicalInstrumentsSections,
  "Books, Media & Collectibles": booksMediaSections,
  "Special Offers": specialOffersSections,
  "Tickets & Vouchers": ticketsVouchersSections,
};

export function getDefaultSchema(category: string, subcategory: string, country: string): PostFormSchemaData | null {
  const schema = buildDefaultSchema(category, subcategory, country);
  if (!schema) return null;
  // Good To Know carries its category's examples, hint and limits.
  return {
    ...schema,
    sections: schema.sections.map((section) => ({
      ...section,
      fields: section.fields.map((f) => (f.type === "goodToKnow" ? goodToKnowFieldFor(category, f) : f)),
    })),
  };
}

function buildDefaultSchema(category: string, subcategory: string, country: string): PostFormSchemaData | null {
  // Property predates this registry and keeps its own limits/version.
  if (category === "Property") return getDefaultPropertySchema(subcategory, country);

  const sections = BUILDERS[category]?.(subcategory, country);
  if (!sections) return null;
  return {
    category,
    subcategory,
    country,
    version: DEFAULTS_VERSION,
    sections: sections.map((section) => ({ ...section, fields: section.fields.map(applyLimits) })),
  };
}

/** Every (category, subcategory) the category picker offers. */
export function listCategorySubcategories(): { category: string; subcategory: string }[] {
  return CATEGORIES.flatMap((c) => c.subcategories.map((s) => ({ category: c.label, subcategory: s.label })));
}

/** All defaults, plus the pairs that have no default form (should be empty). */
export function getAllDefaultSchemas(): { schemas: PostFormSchemaData[]; missing: string[] } {
  const schemas: PostFormSchemaData[] = [];
  const missing: string[] = [];
  for (const { category, subcategory } of listCategorySubcategories()) {
    for (const country of COUNTRIES) {
      const schema = getDefaultSchema(category, subcategory, country);
      if (schema) schemas.push(schema);
      else missing.push(`${category} › ${subcategory} (${country})`);
    }
  }
  return { schemas, missing };
}
