/**
 * Translates the listings-page filter sidebar's selected values (ids from
 * components/create-alert/config, threaded through as URL query params —
 * see lib/listing-filters.ts's URL FORMAT contract) into Mongo query
 * clauses against the real Post fields for a given category/subcategory.
 *
 * Property's type filters offer each sub's form options (posting/form-schema/
 * defaults/property.ts) and match the saved value exactly; price lives on
 * different fields per sub (rentPrice / salePrice / rateNightly).
 *
 * Property and Vehicles have full filter mappings; Jobs, Services, Pets,
 * Business, Community and Education map the filters of each reworked sub's form. Other categories only get the
 * price range (see CATEGORY_PRICE_FIELD); their other filter toggles are
 * still UI-only.
 */

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BEDROOM_TO_BEDS: Record<string, unknown> = {
  studio: 0,
  "1br": 1,
  "2br": 2,
  "3br": 3,
  "4br": 4,
  "5br": { $gte: 5 },
};

// Floor Level: the post form saves the band the seller picked
// (`attributes.floorLevel`: ground / low / mid / high / top). Older posts
// saved an exact `floor` number instead and are bucketed by it — Low 1–3,
// Mid 4–8, High 9+ (the bands the form's hint shows). "Top" only matches a
// seller's own pick: a floor number can't say it's the top floor.
const FLOOR_BAND_TO_FLOOR: Record<string, unknown> = {
  ground: 0,
  low: { $gte: 1, $lte: 3 },
  mid: { $gte: 4, $lte: 8 },
  high: { $gte: 9 },
};
const floorBand = (band: string) => () => {
  const picked = { "attributes.floorLevel": band };
  const legacy = FLOOR_BAND_TO_FLOOR[band];
  return legacy === undefined
    ? picked
    : { $or: [picked, { "attributes.floorLevel": { $exists: false }, floor: legacy }] };
};
const FLOOR_LEVEL: Record<string, () => Record<string, unknown>> = Object.fromEntries(
  ["ground", "low", "mid", "high", "top"].map((band) => [band, floorBand(band)]),
);

// Bucket labels are the ranges themselves ("1-2", "3-4", ...), so these are
// direct, not guessed.
const GUESTS_TO_COUNT: Record<string, unknown> = {
  "1to2": { $gte: 1, $lte: 2 },
  "3to4": { $gte: 3, $lte: 4 },
  "5to6": { $gte: 5, $lte: 6 },
  "7up": { $gte: 7 },
  // Older links and saved alerts. The form now tops out at "7+" (saved as 7).
  "5to8": { $gte: 5 },
  "8up": { $gte: 7 },
};

interface SubFilterMap {
  /** filter id -> Post field holding the form's own option value, matched exactly (multi-value = OR via $in) */
  exact?: Record<string, string>;
  /** filter id -> { Post numeric field, bucket table } */
  bucket?: Record<string, { field: string; table: Record<string, unknown> }>;
  /** filter id -> option value -> Mongo clause; several picked = OR, options with no clause are ignored */
  choice?: Record<string, Record<string, () => Record<string, unknown>>>;
  /** The sub's post form asks Listed By (`attributes.listedBy`), so the listed_by filter applies */
  listedBy?: boolean;
  /** Post field the injected price_min/price_max filter range-queries — omitted where no single reliable price field exists for the sub */
  priceField?: string;
  /**
   * A rent-or-sale toggle backed by `attributes.listingFor`. `priceField`
   * is then the rent, and sale listings are priced on `salePrice`. Posts
   * from before the field existed count as `legacy`.
   */
  listingFor?: {
    filterId: string;
    rent: { option: string; stored: string };
    sale: { option: string; stored: string };
    legacy: "rent" | "sale";
  };
}

// listed_by option -> saved Listed By value (each sub's options mirror its
// post form). "Builder" is shown as "Developer" in GB / SG but saved as
// "Builder" everywhere.
const LISTED_BY: Record<string, string> = {
  owner: "Owner",
  agent: "Agent",
  middleman: "Middleman",
  builder: "Builder",
  developer: "Builder",
  tenant: "Tenant",
  operator: "Operator",
  university: "University",
  manager: "Manager",
  dealer: "Dealer",
  broker: "Broker",
  private: "Private",
  trade: "Trade",
};

// Holiday Rental: Minimum Stay is saved in nights ("1", "2", "3", "7", "30",
// "90"). A stay of a weekend / week / month fits listings whose minimum is
// no longer. SG listings are monthly-only (no nightly rate, no Minimum
// Stay), so they fit only a monthly stay.
const nightly = { rateNightly: { $exists: true, $ne: null } };
const minStayUpTo = (nights: string[]) => ({
  $and: [nightly, { $or: [{ "attributes.minStay": { $in: nights } }, { "attributes.minStay": { $exists: false } }] }],
});
const STAY_LENGTH: Record<string, () => Record<string, unknown>> = {
  weekend: () => minStayUpTo(["1", "2"]),
  weekly: () => minStayUpTo(["1", "2", "3", "7"]),
  monthly: () => ({ $or: [minStayUpTo(["1", "2", "3", "7", "30"]), { rateNightly: { $exists: false } }, { rateNightly: null }] }),
};

// New Projects: Possession is "6months" or a year, read as "by the end of
// that year" and bucketed by how far that is from today.
function possessionWithin(minMonths: number, maxMonths: number): Record<string, unknown> {
  const now = new Date();
  const values: string[] = minMonths === 0 ? ["6months"] : [];
  for (let year = now.getFullYear(); year <= now.getFullYear() + 15; year++) {
    const monthsAway = (year - now.getFullYear()) * 12 + (12 - (now.getMonth() + 1));
    if (monthsAway >= minMonths && monthsAway < maxMonths) values.push(String(year));
  }
  return { "attributes.constructionStatus": { $ne: "ReadyToMove" }, "attributes.possession": { $in: values } };
}
const COMPLETION: Record<string, () => Record<string, unknown>> = {
  ready: () => ({ "attributes.constructionStatus": "ReadyToMove" }),
  sub1y: () => possessionWithin(0, 12),
  "1to2y": () => possessionWithin(12, 24),
  "2yup": () => possessionWithin(24, Infinity),
};

// Wanted: buy / rent come from Want To; room / commercial / land from the
// Looking For type (config/property wanted.propertyTypes).
const WANTED_TYPE: Record<string, () => Record<string, unknown>> = {
  rent: () => ({ "attributes.wantTo": "Rent" }),
  buy: () => ({ "attributes.wantTo": "Buy" }),
  room: () => ({ propertyType: { $in: ["RoomPG", "Room"] } }),
  commercial: () => ({ propertyType: "Commercial" }),
  land: () => ({ propertyType: "Plot" }),
};

// To Buy: New or Resale and Chain Free (UK); To Rent: No brokerage (India),
// which an owner's own listing always is.
const SALE_TYPE: Record<string, () => Record<string, unknown>> = {
  new: () => ({ "attributes.saleType": "new" }),
  resale: () => ({ "attributes.saleType": "resale" }),
};
const CHAIN_FREE = { yes: () => ({ "attributes.chainFree": "Yes" }) };

// Furnishing: "partial" is each market's in-between option (IN Semi-furnished,
// GB Part Furnished, SG Partially Furnished).
const FURNISHING: Record<string, () => Record<string, unknown>> = {
  furnished: () => ({ furnishing: "Furnished" }),
  unfurnished: () => ({ furnishing: "Unfurnished" }),
  partial: () => ({ furnishing: { $in: ["Semi-furnished", "PartFurnished", "Partial"] } }),
};
// Tenure: every leasehold kind (SG 99 / 999-year, UK shared ownership).
const TENURE: Record<string, () => Record<string, unknown>> = {
  freehold: () => ({ ownership: "Freehold" }),
  leasehold: () => ({ ownership: { $in: ["Leasehold", "Leasehold99", "Leasehold999", "SharedOwnership"] } }),
};
// Room Rental's Preferred Tenant: a room open to anyone suits everyone.
const ROOM_TENANT: Record<string, () => Record<string, unknown>> = {
  male: () => ({ gender_pref: { $in: ["Male", "Any"] } }),
  female: () => ({ gender_pref: { $in: ["Female", "Any"] } }),
  couples: () => ({ gender_pref: "Couples" }),
};
// For Students: a co-ed place suits boys and girls alike.
const STUDENT_GENDER: Record<string, () => Record<string, unknown>> = {
  boys: () => ({ gender_pref: { $in: ["Boys", "CoEd"] } }),
  girls: () => ({ gender_pref: { $in: ["Girls", "CoEd"] } }),
  coed: () => ({ gender_pref: "CoEd" }),
};
const NO_BROKERAGE = { none: () => ({ $or: [{ "attributes.listedBy": "Owner" }, { "attributes.brokerage": "none" }] }) };

const PROPERTY_SUB_FILTERS: Record<string, SubFilterMap> = {
  to_rent: {
    exact: { prop_type: "propertyType" },
    bucket: { bedrooms: { field: "beds", table: BEDROOM_TO_BEDS } },
    choice: { furnishing: FURNISHING, brokerage: NO_BROKERAGE, floor_level: FLOOR_LEVEL },
    priceField: "rentPrice",
    listedBy: true,
  },
  to_buy: {
    exact: { prop_type: "propertyType" },
    bucket: { bedrooms: { field: "beds", table: BEDROOM_TO_BEDS } },
    choice: { tenure: TENURE, sale_type: SALE_TYPE, chain_free: CHAIN_FREE, floor_level: FLOOR_LEVEL },
    priceField: "salePrice",
    listedBy: true,
  },
  room_rental: {
    exact: { room_type: "type" },
    choice: { furnishing: FURNISHING, gender: ROOM_TENANT },
    priceField: "rentPrice",
    listedBy: true,
  },
  for_students: {
    exact: { room_type: "propertyType" },
    choice: { gender: STUDENT_GENDER },
    priceField: "rentPrice",
    listedBy: true,
  },
  commercial: {
    exact: { commercial_type: "propertyType" },
    priceField: "rentPrice",
    listedBy: true,
    // Listing For on the Commercial post form (since 2026-10-14).
    listingFor: {
      filterId: "listing_type",
      rent: { option: "rent", stored: "Rent" },
      sale: { option: "sale", stored: "Sale" },
      legacy: "rent",
    },
  },
  holiday_rental: {
    exact: { prop_type: "holidayType" },
    bucket: { guests: { field: "guests", table: GUESTS_TO_COUNT } },
    choice: { stay_length: STAY_LENGTH },
    listedBy: true,
    // The nightly rate where a listing has one. SG holiday listings are
    // monthly-only (no nightly rate), and search is scoped to one country,
    // so in SG the range applies to the monthly rate instead.
    priceField: "rateNightly",
  },
  land: {
    exact: { land_type: "propertyType" },
    priceField: "rentPrice",
    listedBy: true,
    // Listing For on the Land post form (since 2026-10-14); older land posts were sale-only.
    listingFor: {
      filterId: "land_action",
      rent: { option: "lease", stored: "Lease" },
      sale: { option: "sale", stored: "Sale" },
      legacy: "sale",
    },
  },
  wanted: {
    exact: { prop_type: "propertyType" },
    choice: { wanted_type: WANTED_TYPE },
    // No reliable single budget field: minBudget/maxBudget describe the
    // buyer's own acceptable range, which the generic price_min/price_max
    // filter would need to overlap-match rather than $gte/$lte a single
    // field — left unfiltered rather than guessed at.
  },
  new_projects: {
    exact: { prop_type: "propertyType" },
    choice: { completion: COMPLETION },
    listedBy: true,
    priceField: "salePrice",
  },
};


/**
 * Rent filters compare the rent per month. Some forms let the seller quote
 * it another way (Rent Period, saved as `attributes.rentPeriod` — see
 * posting/form-schema/defaults/property.ts), so the stored `rentPrice` is
 * converted first: per week × 52 / 12, per year / 12, and per-sq-ft rents
 * × `builtup_area`. A per-sq-ft rent with no floor area has no monthly
 * figure and is left out of a price-filtered search.
 */
function monthlyRentInRange(min: number | undefined, max: number | undefined): Record<string, unknown> {
  const monthly = {
    $switch: {
      branches: [
        { case: { $eq: ["$attributes.rentPeriod", "week"] }, then: { $divide: [{ $multiply: ["$rentPrice", 52] }, 12] } },
        { case: { $eq: ["$attributes.rentPeriod", "year"] }, then: { $divide: ["$rentPrice", 12] } },
        {
          case: { $eq: ["$attributes.rentPeriod", "areaYear"] },
          then: { $divide: [{ $multiply: ["$rentPrice", "$builtup_area"] }, 12] },
        },
        { case: { $eq: ["$attributes.rentPeriod", "areaMonth"] }, then: { $multiply: ["$rentPrice", "$builtup_area"] } },
      ],
      default: "$rentPrice",
    },
  };
  // $isNumber first: in $expr a missing value sorts below every number, so a
  // bare $lte would let posts with no rent through.
  const conditions: unknown[] = [{ $isNumber: monthly }];
  if (min !== undefined) conditions.push({ $gte: [monthly, min] });
  if (max !== undefined) conditions.push({ $lte: [monthly, max] });
  return { $expr: { $and: conditions } };
}

function buildPropertyQuery(sub: string, fv: Record<string, string[]>): Record<string, unknown> {
  const map = PROPERTY_SUB_FILTERS[sub];
  if (!map) return {};

  const clauses: Record<string, unknown>[] = [];

  for (const [filterId, field] of Object.entries(map.exact ?? {})) {
    const values = (fv[filterId] ?? []).filter((v) => v && v !== "any");
    if (values.length > 0) clauses.push({ [field]: { $in: values } });
  }

  for (const [filterId, { field, table }] of Object.entries(map.bucket ?? {})) {
    const values = (fv[filterId] ?? []).filter((v) => v !== "any" && v in table);
    if (values.length === 1) clauses.push({ [field]: table[values[0]] });
    else if (values.length > 1) clauses.push({ $or: values.map((v) => ({ [field]: table[v] })) });
  }

  for (const [filterId, options] of Object.entries(map.choice ?? {})) {
    const picked = (fv[filterId] ?? []).filter((v) => v in options).map((v) => options[v]());
    if (picked.length === 1) clauses.push(picked[0]);
    else if (picked.length > 1) clauses.push({ $or: picked });
  }

  if (map.listedBy) {
    const stored = [...new Set((fv.listed_by ?? []).map((v) => LISTED_BY[v]).filter(Boolean))];
    if (stored.length > 0) clauses.push({ "attributes.listedBy": { $in: stored } });
  }

  const priceMin = fv.price_min?.[0] ? Number(fv.price_min[0]) : undefined;
  const priceMax = fv.price_max?.[0] ? Number(fv.price_max[0]) : undefined;
  const hasPrice = priceMin !== undefined || priceMax !== undefined;
  const priceClause = (field: string): Record<string, unknown> => {
    if (field === "rentPrice") return monthlyRentInRange(priceMin, priceMax);
    const range: Record<string, number> = {};
    if (priceMin !== undefined) range.$gte = priceMin;
    if (priceMax !== undefined) range.$lte = priceMax;
    if (field === "rateNightly") {
      return { $or: [{ rateNightly: range }, { rateNightly: { $in: [null] }, rateMonthly: range }] };
    }
    return { [field]: range };
  };

  if (map.listingFor && map.priceField) {
    const { filterId, rent, sale, legacy } = map.listingFor;
    // Posts from before the field existed have none; they count as `legacy`.
    const forRent = { "attributes.listingFor": legacy === "rent" ? { $ne: sale.stored } : rent.stored };
    const forSale = { "attributes.listingFor": legacy === "sale" ? { $ne: rent.stored } : sale.stored };
    const picked = (fv[filterId] ?? []).find((v) => v === rent.option || v === sale.option);
    if (picked === rent.option) clauses.push(forRent, ...(hasPrice ? [priceClause(map.priceField)] : []));
    else if (picked === sale.option) clauses.push(forSale, ...(hasPrice ? [priceClause("salePrice")] : []));
    else if (hasPrice) {
      clauses.push({ $or: [{ $and: [forRent, priceClause(map.priceField)] }, { $and: [forSale, priceClause("salePrice")] }] });
    }
  } else if (map.priceField && hasPrice) {
    clauses.push(priceClause(map.priceField));
  }

  if (clauses.length === 0) return {};
  return clauses.length === 1 ? clauses[0] : { $and: clauses };
}

// Outside Property, a post's price is its `salePrice` (Jobs: `salary`).
// Free & Giveaway posts have no price to filter on.
const CATEGORY_PRICE_FIELD: Record<string, string | null> = {
  jobs: "salary",
  free_giveaway: null,
};
// Subs priced on another field than their category. Part Time jobs ask an
// hourly rate; part-time hours vary too much to turn it into a monthly figure,
// so it's compared per hour as entered.
const SUB_PRICE_FIELD: Record<string, string> = {
  "jobs/part_time": "hourlyRate",
  "jobs/freelance": "budgetAmount",
  "jobs/internship": "stipendAmount",
  // A Wanted ad's price is what the buyer will pay at most.
  "vehicles/wanted": "maxBudget",
  "services/wanted": "budgetAmount",
  "pets/wanted": "budget",
  "business/partnership": "budgetAmount",
  "business/wanted": "budgetAmount",
  "business/franchise": "attributes.investmentRequired",
  "community/wanted": "budgetAmount",
};
// Subs with no price to filter on (a Lost & Found reward isn't a search criterion;
// volunteering, notices and general posts are never paid).
const SUB_NO_PRICE = new Set([
  "pets/lost_found",
  "community/lost_found",
  "community/volunteering",
  "community/announcement",
  "community/general_others",
]);

/** A price range on `field`, also matching older seed posts that saved their pay as `salary` instead. */
function rangeWithSalaryFallback(field: string, range: Record<string, number>): Record<string, unknown> {
  return { $or: [{ [field]: range }, { [field]: { $exists: false }, salary: range }] };
}

/**
 * Jobs filters each sub's form saves (posting/form-schema/defaults/jobs.ts).
 * A filter a sub's form doesn't save yet is ignored, so it can't empty the results.
 */
const JOBS_FORM_FILTERS: Record<string, string[]> = {
  full_time: ["field", "experience", "work_arrangement"],
  part_time: ["field", "experience", "work_arrangement"],
  freelance: ["field", "experience", "work_arrangement"],
  internship: ["field", "work_arrangement"],
  temp_seasonal: ["field", "work_arrangement"],
  wanted: ["job_type", "field", "experience", "work_arrangement"],
};

/**
 * Tutoring Level filter → the market-specific levels its form saves
 * (posting/form-schema/defaults/services.ts TUTORING_LEVELS).
 */
const TUTORING_LEVELS: Record<string, string[]> = {
  primary: ["primary"],
  secondary: ["middle", "secondary", "higher-secondary", "competitive", "ks3", "gcse", "a_level", "o_level", "ib"],
  college: ["college", "university"],
  adult: ["adult"],
};

/**
 * Services filters each reworked sub's form saves (posting/form-schema/defaults/services.ts):
 * filter id → the post path it matches, plus a value map where filter and form values differ.
 * Subs not listed here only filter on price.
 */
const SERVICES_FORM_FILTERS: Record<string, Record<string, string | { path: string; values: Record<string, string[]> }>> = {
  home_services: { service_type: "serviceType", frequency: "attributes.frequency", provider: "attributes.listedBy" },
  business_services: { service_type: "serviceType", provider: "attributes.listedBy" },
  health_fitness: { service_type: "serviceType", service_mode: "attributes.serviceMode" },
  tutoring: {
    subject: "attributes.subjects",
    level: { path: "attributes.levels", values: TUTORING_LEVELS },
    service_mode: "attributes.serviceMode",
  },
  education_learning: { category: "attributes.courseCategory", format: "attributes.courseFormat", service_mode: "attributes.serviceMode" },
  travel_tourism: { service_type: "serviceType", destination_type: "attributes.destinationType" },
  food_dining: { service_type: "serviceType", for_event: "attributes.occasions" },
  tech_gadgets: { service_type: "serviceType", service_mode: "attributes.serviceMode" },
  creative_services: { creative_type: "serviceType", service_mode: "attributes.serviceMode" },
  other_services: { service_type: "serviceType", service_mode: "attributes.serviceMode" },
  wanted: { service_category: "attributes.serviceCategory", service_mode: "attributes.serviceMode" },
};

function buildServicesFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  return Object.entries(SERVICES_FORM_FILTERS[sub] ?? {}).flatMap(([id, target]) => {
    const { path, values } = typeof target === "string" ? { path: target, values: null } : target;
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any").flatMap((v) => (values ? values[v] ?? [] : [v]));
    return picked.length ? [{ [path]: { $in: picked } }] : [];
  });
}

/**
 * Pets filters each sub's form saves (posting/form-schema/defaults/pets.ts):
 * filter id → the post path it matches. A Wanted ad open to any breed type
 * matches a Pure or Mixed pick too (`alsoAny`).
 */
const PETS_FORM_FILTERS: Record<string, Record<string, string | { path: string; alsoAny: true }>> = {
  for_sale: { animal_type: "petType", pet_age: "attributes.ageGroup", breed_type: "attributes.breedType", pet_gender: "gender" },
  adoption: { animal_type: "petType", pet_age: "attributes.ageGroup", vaccinated: "vaccination", pet_gender: "gender" },
  service: { service_type: "serviceType", for_animal: "attributes.forAnimals", service_mode: "attributes.serviceMode" },
  accessories: { for_animal: "attributes.forAnimals", condition: "condition", acc_category: "attributes.accessoryCategory" },
  lost_found: { lf_status: "reportType", animal_type: "petType", pet_size: "size" },
  wanted: { pet_intent: "attributes.lookingTo", animal_type: "wantedPetType", breed_type: { path: "attributes.breedType", alsoAny: true } },
};

function buildPetsFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  return Object.entries(PETS_FORM_FILTERS[sub] ?? {}).flatMap(([id, target]) => {
    const { path, alsoAny } = typeof target === "string" ? { path: target, alsoAny: false } : target;
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any");
    return picked.length ? [{ [path]: { $in: alsoAny ? [...picked, "any"] : picked } }] : [];
  });
}

/** A money band per filter option — GB / SG in thousands, IN in Lakh / Crore (1 Lakh = 100,000). */
const LAKH = 100_000;
const CRORE = 10_000_000;
const ANNUAL_REVENUE: Record<string, unknown> = {
  pre: 0,
  sub100: { $gt: 0, $lt: 100_000 },
  "500k": { $gte: 100_000, $lt: 500_000 },
  "1m": { $gte: 500_000, $lt: 1_000_000 },
  "1mup": { $gte: 1_000_000 },
  in_sub25l: { $gt: 0, $lt: 25 * LAKH },
  in_1cr: { $gte: 25 * LAKH, $lt: CRORE },
  in_5cr: { $gte: CRORE, $lt: 5 * CRORE },
  in_5crup: { $gte: 5 * CRORE },
};
const FRANCHISE_INVESTMENT: Record<string, unknown> = {
  sub50: { $lt: 50_000 },
  "200k": { $gte: 50_000, $lt: 200_000 },
  "500k": { $gte: 200_000, $lt: 500_000 },
  "500kup": { $gte: 500_000 },
  in_sub10l: { $lt: 10 * LAKH },
  in_50l: { $gte: 10 * LAKH, $lt: 50 * LAKH },
  in_1cr: { $gte: 50 * LAKH, $lt: CRORE },
  in_1crup: { $gte: CRORE },
};
const STAFF_SIZE: Record<string, unknown> = {
  solo: 0,
  "1to5": { $gte: 1, $lte: 5 },
  "6to20": { $gte: 6, $lte: 20 },
  "21to50": { $gte: 21, $lte: 50 },
  "50up": { $gt: 50 },
};

type BusinessTarget = string | { path: string; alsoAny: true } | { path: string; bands: Record<string, unknown> };

/**
 * Business filters each sub's form saves (posting/form-schema/defaults/business.ts):
 * filter id → the post path it matches. Startup Support's "All industries"
 * matches every Industry pick (`alsoAny`); money and staff filters match a band.
 */
const BUSINESS_FORM_FILTERS: Record<string, Record<string, BusinessTarget>> = {
  biz_for_sale: {
    biz_action: "attributes.listingType",
    biz_type: "attributes.businessType",
    annual_revenue: { path: "attributes.annualTurnover", bands: ANNUAL_REVENUE },
    staff_size: { path: "attributes.staffCount", bands: STAFF_SIZE },
  },
  b2b_service: { service_type: "serviceType", provider: "attributes.listedBy", engagement: "attributes.engagement" },
  b2c_service: { service_type: "serviceType", service_mode: "attributes.serviceMode", provider: "attributes.listedBy" },
  freelance_contractors: { field: "attributes.workField", experience: "experience", work_arrangement: "attributes.workArrangement" },
  partnership: { looking_for: "attributes.lookingFor", industry: "attributes.industry", stage: "attributes.stage" },
  equipment_supplies: { equip_action: "attributes.listingType", equip_category: "attributes.itemCategory", condition: "condition" },
  startup_support: {
    support_type: "serviceType",
    industry: { path: "attributes.industries", alsoAny: true },
    startup_stage: "attributes.stages",
  },
  training: { field: "attributes.workField", training_mode: "mode", duration: "duration" },
  franchise: {
    franchise_category: "attributes.franchiseCategory",
    investment_level: { path: "attributes.investmentRequired", bands: FRANCHISE_INVESTMENT },
    franchise_type: "attributes.franchiseType",
  },
  business_events: { event_type: "attributes.eventType", event_mode: "mode" },
  financial_services: { service_type: "serviceType", provider: "attributes.listedBy" },
  wanted: { looking_for: "attributes.lookingFor", industry: "attributes.industry", urgency: "urgency" },
};

function buildBusinessFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = Object.entries(BUSINESS_FORM_FILTERS[sub] ?? {}).flatMap(([id, target]) => {
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any");
    if (!picked.length) return [];
    if (typeof target === "string") return [{ [target]: { $in: picked } }];
    if ("bands" in target) {
      const ranges = picked.filter((v) => v in target.bands).map((v) => ({ [target.path]: target.bands[v] }));
      return ranges.length ? [ranges.length === 1 ? ranges[0] : { $or: ranges }] : [];
    }
    return [{ [target.path]: { $in: [...picked, "all"] } }];
  });
  // An event that has ended drops out of search (End Date, else Start Date; saved as YYYY-MM-DD).
  if (sub === "business_events") {
    const today = new Date().toISOString().slice(0, 10);
    clauses.push({ $or: [{ endDate: { $gte: today } }, { endDate: { $in: [null, ""] }, startDate: { $gte: today } }] });
  }
  return clauses;
}

/** Seats filter: a ride with at least that many seats. */
const SEATS_AT_LEAST: Record<string, unknown> = { "1": { $gte: 1 }, "2": { $gte: 2 }, "3": { $gte: 3 }, "4plus": { $gte: 4 } };

type CommunityTarget =
  | string
  | { path: string; bands: Record<string, unknown> }
  /** Several paths, any of which may hold the value (Announcement's Urgency vs Emergency's alert level). */
  | { paths: string[] }
  /** Free / Paid on the fee: blank or 0 is free. */
  | { cost: string }
  /** A multiselect where the `none` option means nothing was picked. */
  | { path: string; noneValue: string };

/**
 * Community filters each sub's form saves (posting/form-schema/defaults/community.ts):
 * filter id → the post path it matches.
 */
const COMMUNITY_FORM_FILTERS: Record<string, Record<string, CommunityTarget>> = {
  lost_found: { lf_status: "reportType", item_category: "attributes.itemCategory" },
  events: {
    event_type: "attributes.eventType",
    event_cost: { cost: "salePrice" },
    event_format: "mode",
    age_suitability: "attributes.suitableFor",
  },
  volunteering: {
    cause: "attributes.cause",
    commitment: "attributes.commitment",
    skills_needed: { path: "attributes.skillsNeeded", noneValue: "none" },
    vol_format: "mode",
  },
  // Also takes the old "Classes" sub, merged in 2026-11 (postSubcategoryAliases).
  courses: { subject: "subject", qualification: "qualification", duration: "duration", course_format: "mode" },
  announcement: {
    ann_type: "attributes.annType",
    ann_from: "attributes.postedBy",
    urgency: { paths: ["urgency", "attributes.alertLevel"] },
  },
  child_family: {
    activity_type: "attributes.activityType",
    age_group: "attributes.ageGroup",
    activity_cost: { cost: "salePrice" },
    activity_format: "mode",
  },
  general_others: { gen_category: "attributes.topic", gen_action: "attributes.postType" },
  rideshare_carpool: {
    route_type: "attributes.routeType",
    seats: { path: "attributes.seatsAvailable", bands: SEATS_AT_LEAST },
    ride_offer: "attributes.rideType",
  },
  wanted: { looking_for: "attributes.lookingFor", urgency: "urgency" },
};

function buildCommunityFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = Object.entries(COMMUNITY_FORM_FILTERS[sub] ?? {}).flatMap(([id, target]) => {
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any");
    if (!picked.length) return [];
    if (typeof target === "string") return [{ [target]: { $in: picked } }];
    if ("cost" in target) {
      // Both Free and Paid picked is no filter at all.
      if (picked.includes("free") === picked.includes("paid")) return [];
      return [picked.includes("free") ? { [target.cost]: { $not: { $gt: 0 } } } : { [target.cost]: { $gt: 0 } }];
    }
    if ("paths" in target) return [{ $or: target.paths.map((path) => ({ [path]: { $in: picked } })) }];
    if ("bands" in target) {
      const ranges = picked.filter((v) => v in target.bands).map((v) => ({ [target.path]: target.bands[v] }));
      return ranges.length ? [ranges.length === 1 ? ranges[0] : { $or: ranges }] : [];
    }
    const values = picked.filter((v) => v !== target.noneValue);
    const either: Record<string, unknown>[] = values.length ? [{ [target.path]: { $in: values } }] : [];
    if (picked.includes(target.noneValue)) either.push({ [target.path]: { $in: [null, []] } });
    return [either.length === 1 ? either[0] : { $or: either }];
  });
  // Events and notices that are over drop out of search (dates saved as YYYY-MM-DD).
  const today = new Date().toISOString().slice(0, 10);
  if (sub === "events") {
    // A weekly or monthly event keeps running; a one-off ends on its End Date, else its Event Date.
    clauses.push({
      $or: [
        { "attributes.frequency": { $in: ["weekly", "monthly"] } },
        { endDate: { $gte: today } },
        { endDate: { $in: [null, ""] }, startDate: { $gte: today } },
      ],
    });
  }
  if (sub === "announcement") clauses.push({ $or: [{ endDate: { $gte: today } }, { endDate: { $in: [null, ""] } }] });
  return clauses;
}

/**
 * Education filters each sub's form saves (posting/form-schema/defaults/education.ts):
 * filter id → the post path it matches, plus a value map where filter and form
 * values differ. Tutors & Coaching matches Services › Tutoring's fields.
 */
const EDUCATION_FORM_FILTERS: Record<string, Record<string, string | { path: string; values: Record<string, string[]> }>> = {
  tutors: {
    subject: "attributes.subjects",
    level: { path: "attributes.levels", values: TUTORING_LEVELS },
    service_mode: "attributes.serviceMode",
  },
  online_courses: {
    category: "attributes.courseCategory",
    course_format: "attributes.deliveryFormat",
    duration: "duration",
    certificate: "attributes.certificate",
  },
  study_materials: { material_type: "attributes.materialType", level: "level", condition: "condition" },
  schools_colleges: { ad_type: "attributes.adType", institution_type: "attributes.institutionType", curriculum: "attributes.curriculum" },
  language_classes: { language: "attributes.language", level: "level", format: "mode", exam_prep: "attributes.examPrep" },
};

function buildEducationFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = Object.entries(EDUCATION_FORM_FILTERS[sub] ?? {}).flatMap(([id, target]) => {
    const { path, values } = typeof target === "string" ? { path: target, values: null } : target;
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any").flatMap((v) => (values ? values[v] ?? [] : [v]));
    return picked.length ? [{ [path]: { $in: picked } }] : [];
  });
  // An open day that has passed drops out of search (Event Date, saved as YYYY-MM-DD).
  if (sub === "schools_colleges") {
    const today = new Date().toISOString().slice(0, 10);
    clauses.push({ $or: [{ "attributes.adType": { $ne: "openday" } }, { startDate: { $gte: today } }] });
  }
  return clauses;
}

/**
 * Free & Giveaway filters each sub's form saves (posting/form-schema/defaults/free-giveaway.ts):
 * filter id → the post path it matches.
 */
const FREE_FORM_FILTERS: Record<string, Record<string, string>> = {
  furniture_free: { item_type: "attributes.itemType", condition: "condition", collection: "attributes.collectionMethod" },
  clothing_free: { gender: "gender", clothing_type: "attributes.clothingType", condition: "condition", collection: "attributes.collectionMethod" },
  electronics_free: { item_type: "attributes.itemType", working_status: "attributes.workingStatus", collection: "attributes.collectionMethod" },
  food_free: { food_type: "attributes.foodType", dietary: "attributes.dietary", collection: "attributes.collectionMethod" },
  kids_items: { item_type: "attributes.itemType", age_group: "attributes.ageGroup", condition: "condition", collection: "attributes.collectionMethod" },
  general_free: { item_category: "attributes.itemCategory", condition: "condition", collection: "attributes.collectionMethod" },
};

function buildFreeFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = Object.entries(FREE_FORM_FILTERS[sub] ?? {}).flatMap(([id, path]) => {
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any");
    return picked.length ? [{ [path]: { $in: picked } }] : [];
  });
  // Gone once its Best Before / Must Go By date has passed (saved as YYYY-MM-DD).
  const today = new Date().toISOString().slice(0, 10);
  clauses.push({ $or: [{ deadline: { $gte: today } }, { deadline: { $in: [null, ""] } }] });
  return clauses;
}

/**
 * Home & Furniture filters each sub's form saves (posting/form-schema/defaults/home-furniture.ts):
 * filter id → the post path it matches. Every sub saves its Type as `itemType`.
 */
const HOME_FORM_FILTERS: Record<string, Record<string, string>> = {
  sofas_seating: { type: "attributes.itemType", seats: "attributes.seats", upholstery: "attributes.upholstery", condition: "condition" },
  beds_bedroom: { item_type: "attributes.itemType", bed_size: "attributes.bedSize", condition: "condition" },
  tables_dining: { type: "attributes.itemType", seats: "attributes.seats", condition: "condition" },
  kitchen_appliances: { type: "attributes.itemType", condition: "condition" },
  storage_shelving: { type: "attributes.itemType", condition: "condition" },
  home_decor: { type: "attributes.itemType", condition: "condition" },
  garden_outdoor: { type: "attributes.itemType", power_source: "attributes.powerSource", condition: "condition" },
  diy_tools: { type: "attributes.itemType", power_source: "attributes.powerSource", condition: "condition" },
};

/**
 * Fashion & Clothing filters each sub's form saves (posting/form-schema/defaults/fashion.ts):
 * filter id → the post path it matches. Every sub saves its Type as `itemType`.
 */
const FASHION_FORM_FILTERS: Record<string, Record<string, string>> = {
  mens_clothing: { type: "attributes.itemType", size: "size", condition: "condition" },
  womens_clothing: { type: "attributes.itemType", size: "size", condition: "condition" },
  ethnic_traditional: { type: "attributes.itemType", gender: "gender", occasion: "attributes.occasion", condition: "condition" },
  shoes_footwear: { gender: "gender", type: "attributes.itemType", shoe_size: "attributes.shoeSize", condition: "condition" },
  bags_accessories: { type: "attributes.itemType", material: "attributes.material", condition: "condition" },
  jewellery_watches: { type: "attributes.itemType", metal: "attributes.metal", condition: "condition" },
  designer_luxury: { brand_tier: "attributes.brand", category: "attributes.itemType", authenticity: "attributes.authenticity", condition: "condition" },
  vintage_secondhand: { decade: "attributes.era", type: "attributes.itemType", condition: "condition" },
};

/**
 * Special Offers filters each sub's form saves (posting/form-schema/defaults/specialOffers.ts):
 * filter id → the post path it matches. Every sub saves what the offer is for as
 * `itemType`; Deal Type, Redeem At, Who Can Use It and Min Discount are handled in
 * buildSpecialOffersClauses.
 */
const SPECIAL_OFFERS_FORM_FILTERS: Record<string, Record<string, string>> = {
  banking_finance: { bf_category: "attributes.itemType" },
  travel_tourism: { travel_category: "attributes.itemType" },
  retail_shopping: { shop_category: "attributes.itemType" },
  food_dining: { cuisine: "attributes.itemType", meal_type: "attributes.mealType" },
  electronics_gadgets: { elec_category: "attributes.itemType" },
  health_wellness: { hw_type: "attributes.itemType" },
  education_learning: { edu_category: "attributes.itemType", edu_format: "mode" },
  holiday_seasonal: { occasion: "attributes.occasion", seasonal_category: "attributes.itemType" },
  entertainment: { ent_type: "attributes.itemType", ent_format: "mode" },
  home_living: { home_category: "attributes.itemType" },
  automotive: { auto_type: "attributes.itemType", for_vehicle: "attributes.forVehicle" },
  misc_offers: { misc_offer_category: "attributes.itemType" },
};

function buildSpecialOffersClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(SPECIAL_OFFERS_FORM_FILTERS[sub], fv);
  const deals = (fv.deal_type ?? []).filter(Boolean);
  if (deals.length) clauses.push({ "attributes.dealType": { $in: deals } });
  // An offer redeemable both ways matches In-store and Online.
  const at = fv.redemption?.[0];
  if (at && at !== "any") clauses.push({ "attributes.redemption": { $in: at === "both" ? ["both"] : [at, "both"] } });
  // Min Discount: "10" = at least 10% off; "Any deal" adds nothing.
  const pct = Number(fv.discount?.[0]);
  if (pct > 0) clauses.push({ "attributes.discountPct": { $gte: pct } });
  const offerFor = fv.offer_for?.[0];
  if (offerFor && offerFor !== "any") clauses.push({ "attributes.offerFor": offerFor });
  return clauses;
}

/**
 * Health & Beauty filters each sub's form saves (posting/form-schema/defaults/health-beauty.ts):
 * filter id → the post path it matches. Mode is handled in buildHealthFormClauses.
 */
const HEALTH_FORM_FILTERS: Record<string, Record<string, string>> = {
  gyms_fitness: { type: "attributes.itemType", suitable_for: "attributes.suitableFor", free_trial: "attributes.freeTrial" },
  salons_spas: { service: "attributes.services", suitable_for: "attributes.suitableFor", home_visits: "attributes.homeVisits", free_trial: "attributes.freeTrial" },
  medical: { type: "attributes.itemType", home_visits: "attributes.homeVisits", language: "attributes.languages", free_trial: "attributes.freeTrial" },
  beauty_products: { type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  wellness: { wellness_type: "attributes.itemType", suitable_for: "attributes.suitableFor", free_trial: "attributes.freeTrial" },
  mental_health: { mh_type: "attributes.itemType", language: "attributes.languages", free_trial: "attributes.freeTrial" },
};

function buildHealthFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(HEALTH_FORM_FILTERS[sub], fv);
  // A service given both ways matches In-person and Online.
  const mode = fv.mode?.[0];
  if (mode) clauses.push({ consultationMode: { $in: [mode, "both"] } });
  return clauses;
}

/**
 * Food & Dining filters each sub's form saves (posting/form-schema/defaults/food-dining.ts):
 * filter id → the post path it matches.
 */
const FOOD_FORM_FILTERS: Record<string, Record<string, string>> = {
  home_cooked: { cuisine: "attributes.cuisines", dietary: "dietaryOptions", meal_type: "attributes.mealType", delivery: "attributes.dealMethod" },
  catering: { event_type: "attributes.eventTypes", service_style: "attributes.serviceStyle", cuisine: "attributes.cuisines", dietary: "dietaryOptions" },
  tiffin_services: { dietary: "dietaryOptions", plan: "attributes.plans", meal_type: "attributes.mealType", cuisine: "attributes.cuisines" },
  restaurant_deals: { cuisine: "attributes.cuisines", deal_type: "attributes.dealType", meal_type: "attributes.mealType" },
  cloud_kitchens: { cuisine: "attributes.cuisines", dietary: "dietaryOptions", delivery_app: "attributes.deliveryApps" },
  baked_goods: { type: "attributes.itemType", dietary: "dietaryOptions", custom_orders: "attributes.customOrders", delivery: "attributes.dealMethod" },
};

/**
 * Travel & Stays filters each sub's form saves (posting/form-schema/defaults/travel-stays.ts):
 * filter id → the post path it matches. Bedrooms, Must Have and Includes are
 * handled in buildTravelClauses.
 */
const TRAVEL_FORM_FILTERS: Record<string, Record<string, string>> = {
  holiday_rentals: { property_type: "attributes.stayType", duration: "attributes.stayLengths" },
  hotels_guesthouses: { type: "attributes.itemType", star_rating: "attributes.starRating", free_cancellation: "attributes.freeCancellation" },
  tour_packages: { tour_type: "attributes.tourType", destination: "attributes.tripScope" },
  staycations: { type: "attributes.itemType", activity: "attributes.setting", pets: "amenities" },
  travel_services: { service_type: "serviceType" },
  travel_accessories: { type: "attributes.itemType", condition: "condition", cabin_size: "attributes.cabinSize", delivery: "attributes.dealMethod" },
};

function buildTravelClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(TRAVEL_FORM_FILTERS[sub], fv);
  // Bedrooms: "2" = at least 2.
  const beds = Number(fv.bedrooms?.[0]);
  if (sub === "holiday_rentals" && beds > 0) clauses.push({ "attributes.bedrooms": { $gte: beds } });
  // Must Have and Includes: a stay or tour with every option picked.
  const must = (fv.amenities ?? []).filter(Boolean);
  if (must.length && (sub === "holiday_rentals" || sub === "hotels_guesthouses")) clauses.push({ amenities: { $all: must } });
  const includes = (fv.includes ?? []).filter(Boolean);
  if (includes.length && sub === "tour_packages") clauses.push({ "attributes.inclusions": { $all: includes } });
  return clauses;
}

/**
 * Baby & Kids filters each sub's form saves (posting/form-schema/defaults/baby-kids.ts):
 * filter id → the post path it matches. Mode is handled in buildBabyClauses.
 */
const BABY_FORM_FILTERS: Record<string, Record<string, string>> = {
  toys_games: { type: "attributes.itemType", age_group: "attributes.ageGroup", condition: "condition", delivery: "attributes.dealMethod" },
  baby_gear: { item_type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  kids_clothing: { type: "attributes.itemType", age_group: "attributes.ageGroup", gender: "gender", condition: "condition", delivery: "attributes.dealMethod" },
  childcare: { care_type: "attributes.careType", age_group: "attributes.ages", hours: "attributes.hours", first_aid: "attributes.firstAid" },
  school_supplies: { type: "attributes.itemType", age_group: "attributes.ageGroup", condition: "condition", delivery: "attributes.dealMethod" },
  kids_activities: { activity_type: "attributes.activityType", age_group: "attributes.ages", free_trial: "attributes.freeTrial" },
};

function buildBabyClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(BABY_FORM_FILTERS[sub], fv);
  // A class run both ways matches In-person and Online.
  const mode = fv.mode?.[0];
  if (mode && sub === "kids_activities") clauses.push({ consultationMode: { $in: [mode, "both"] } });
  return clauses;
}

/**
 * Sports & Outdoors filters each sub's form saves (posting/form-schema/defaults/sports-outdoors.ts):
 * filter id → the post path it matches. Mode is handled in buildSportsClauses.
 */
const SPORTS_FORM_FILTERS: Record<string, Record<string, string>> = {
  gym_fitness_equipment: { item_type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  team_sports: { sport: "attributes.sport", type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  outdoor_adventure: { activity: "attributes.activity", type: "attributes.itemType", bike_type: "attributes.bikeType", condition: "condition", delivery: "attributes.dealMethod" },
  water_sports: { activity: "attributes.activity", type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  sportswear: { gender: "gender", type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  fitness_coaching: { type: "attributes.itemType", level: "attributes.levels", free_trial: "attributes.freeTrial" },
};

function buildSportsClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(SPORTS_FORM_FILTERS[sub], fv);
  // Coaching given both ways matches In-person and Online.
  const mode = fv.mode?.[0];
  if (mode && sub === "fitness_coaching") clauses.push({ consultationMode: { $in: [mode, "both"] } });
  return clauses;
}

/**
 * Electronics & Tech filters each sub's form saves (posting/form-schema/defaults/electronics-tech.ts):
 * filter id → the post path it matches.
 */
const ELECTRONICS_FORM_FILTERS: Record<string, Record<string, string>> = {
  mobile_tablets: { type: "attributes.itemType", brand: "attributes.brand", storage: "attributes.storage", network: "attributes.network", condition: "condition", delivery: "attributes.dealMethod" },
  laptops_computers: { type: "attributes.itemType", brand: "attributes.brand", condition: "condition", delivery: "attributes.dealMethod" },
  tvs_audio: { type: "attributes.itemType", screen_size: "attributes.screenSize", condition: "condition", delivery: "attributes.dealMethod" },
  gaming: { platform: "attributes.platform", item_type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  cameras_photography: { type: "attributes.itemType", brand: "attributes.brand", condition: "condition", delivery: "attributes.dealMethod" },
  computer_parts: { type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  wearables_smart: { type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  tech_accessories: { type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
};

/**
 * Musical Instruments filters each sub's form saves (posting/form-schema/defaults/musical-instruments.ts):
 * filter id → the post path it matches.
 */
const MUSICAL_FORM_FILTERS: Record<string, Record<string, string>> = {
  guitars_bass: { guitar_type: "attributes.itemType", brand: "attributes.brand", left_handed: "attributes.leftHanded", condition: "condition", delivery: "attributes.dealMethod" },
  keyboards_piano: { keyboard_type: "attributes.itemType", keys: "attributes.keys", condition: "condition", delivery: "attributes.dealMethod" },
  drums_percussion: { drum_type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  dj_audio_gear: { dj_type: "attributes.itemType", condition: "condition", delivery: "attributes.dealMethod" },
  wind_brass_strings: { instrument_type: "attributes.itemType", size: "size", condition: "condition", delivery: "attributes.dealMethod" },
  accessories: { accessory_type: "attributes.itemType", for_instrument: "attributes.forInstrument", condition: "condition", delivery: "attributes.dealMethod" },
};

/**
 * Books, Media & Collectibles filters each sub's form saves (posting/form-schema/defaults/books-media.ts):
 * filter id → the post path it matches.
 */
const BOOKS_FORM_FILTERS: Record<string, Record<string, string>> = {
  books_comics: { genre: "attributes.genre", condition: "condition", delivery: "attributes.dealMethod" },
  vinyl_records: { genre: "attributes.genre", format: "attributes.format", pressing: "attributes.pressing", condition: "condition", delivery: "attributes.dealMethod" },
  dvds_blu_ray: { format: "attributes.format", genre: "attributes.genre", condition: "condition", delivery: "attributes.dealMethod" },
  board_games_puzzles: { item_type: "attributes.itemType", players: "attributes.players", complete: "attributes.complete", condition: "condition", delivery: "attributes.dealMethod" },
  collectibles_memorabilia: { item_type: "attributes.itemType", authenticated: "attributes.authenticated", condition: "condition", delivery: "attributes.dealMethod" },
};

/**
 * Tickets & Vouchers filters each sub's form saves (posting/form-schema/defaults/tickets-vouchers.ts):
 * filter id → the post path it matches. When, and dropping past events and
 * expired vouchers, are handled in buildTicketsClauses.
 */
const TICKETS_FORM_FILTERS: Record<string, Record<string, string>> = {
  event_tickets: { event_type: "attributes.itemType", seating: "attributes.seating", transfer: "attributes.transferMethod" },
  sport_tickets: { sport: "attributes.itemType", seating: "attributes.seating", transfer: "attributes.transferMethod" },
  gift_cards: { retailer_type: "attributes.itemType", format: "attributes.format" },
  experience_days: { activity: "attributes.itemType", for_people: "attributes.forPeople" },
  travel_vouchers: { voucher_type: "attributes.itemType", destination: "destination" },
};

/** When: an event within this many days from today. */
const WHEN_DAYS: Record<string, number> = { week: 7, month: 30, "3months": 92 };

function buildTicketsClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses = buildPathFormClauses(TICKETS_FORM_FILTERS[sub], fv);
  // Dates are saved as YYYY-MM-DD, so they compare as strings.
  const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const today = day();
  const unset = { $in: [null, ""] };
  if (sub === "event_tickets" || sub === "sport_tickets") {
    // An event that's over drops out of search (Last Day, else Event Date).
    clauses.push({ $or: [{ endDate: { $gte: today } }, { endDate: unset, startDate: { $gte: today } }] });
    const days = WHEN_DAYS[fv.date_scope?.[0] ?? ""];
    if (days) clauses.push({ startDate: { $lte: day(days) } });
  } else {
    // An expired voucher, or a booking whose travel date has passed, drops out.
    clauses.push({ $or: [{ deadline: unset }, { deadline: { $gte: today } }] });
    if (sub === "travel_vouchers") clauses.push({ $or: [{ startDate: unset }, { startDate: { $gte: today } }] });
  }
  return clauses;
}

/** Clauses for a sub whose filters each match one post path. */
function buildPathFormClauses(filters: Record<string, string> | undefined, fv: Record<string, string[]>): Record<string, unknown>[] {
  return Object.entries(filters ?? {}).flatMap(([id, path]) => {
    const picked = (fv[id] ?? []).filter((v) => v && v !== "any");
    return picked.length ? [{ [path]: { $in: picked } }] : [];
  });
}

// Wanted's Looking For values → the Open To values its form saves.
const WANTED_LOOKING_FOR: Record<string, string> = {
  fulltime: "full-time",
  parttime: "part-time",
  freelance: "freelance",
  intern: "internship",
  temp: "temporary",
  contract: "contract",
};

function buildJobsFormClauses(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
  const saved = JOBS_FORM_FILTERS[sub] ?? [];
  const picked = (id: string) => (saved.includes(id) ? (fv[id] ?? []).filter((v) => v && v !== "any") : []);

  const field = picked("field");
  if (field.length) clauses.push({ "attributes.jobCategory": { $in: field } });
  const experience = picked("experience");
  if (experience.length) clauses.push({ experience: { $in: experience } });
  const workMode = picked("work_arrangement");
  // A Wanted seeker picks several work modes (Preferred Work Mode); job ads have one
  if (workMode.length) clauses.push({ [sub === "wanted" ? "attributes.preferredWorkMode" : "workMode"]: { $in: workMode } });
  const lookingFor = picked("job_type").map((v) => WANTED_LOOKING_FOR[v]).filter(Boolean);
  if (lookingFor.length) clauses.push({ "attributes.employmentType": { $in: lookingFor } });
  return clauses;
}

/**
 * Part Time pay per hour. GB and SG ask an Hourly Rate; IN asks Pay with a
 * Pay Period, turned hourly with the post's Hours per Week (20 when unset).
 */
function hourlyPayInRange(range: Record<string, number>): Record<string, unknown> {
  const hoursPerWeek = { $ifNull: ["$attributes.hoursPerWeek", 20] };
  const hourly = {
    $cond: [
      { $isNumber: "$hourlyRate" },
      "$hourlyRate",
      {
        $switch: {
          branches: [
            { case: { $eq: ["$attributes.salaryPeriod", "day"] }, then: { $divide: ["$salary", { $divide: [hoursPerWeek, 5] }] } },
            { case: { $eq: ["$attributes.salaryPeriod", "month"] }, then: { $divide: ["$salary", { $multiply: [hoursPerWeek, 52 / 12] }] } },
          ],
          default: "$salary",
        },
      },
    ],
  };
  const conditions: unknown[] = [{ $isNumber: hourly }];
  if (range.$gte !== undefined) conditions.push({ $gte: [hourly, range.$gte] });
  if (range.$lte !== undefined) conditions.push({ $lte: [hourly, range.$lte] });
  return { $expr: { $and: conditions } };
}

/** Jobs subs whose pay fields need more than a plain range. */
function buildJobsQuery(sub: string, fv: Record<string, string[]>, range: Record<string, number> | null): Record<string, unknown> | null {
  const clauses: Record<string, unknown>[] = [];
  if (sub === "part_time") {
    if (range) clauses.push(hourlyPayInRange(range));
  } else if (sub === "freelance") {
    // Freelance budgets are fixed or hourly (Budget Type); the toggle keeps the range comparing like with like.
    const engagement = fv.engagement?.[0];
    if (engagement && engagement !== "any") clauses.push({ "attributes.engagement": engagement });
    const type = fv.budget_type?.[0];
    if (type === "fixed") clauses.push({ budgetType: { $ne: "hourly" } });
    if (type === "hourly") clauses.push({ budgetType: "hourly" });
    if (range) clauses.push(rangeWithSalaryFallback("budgetAmount", range));
  } else if (sub === "internship") {
    const stipend = fv.stipend?.[0];
    if (stipend === "paid") clauses.push({ $or: [{ stipendType: { $in: ["stipend", "salary"] } }, { stipendAmount: { $gt: 0 } }] });
    if (stipend === "unpaid") clauses.push({ stipendType: "unpaid" });
    // Duration is saved in months ("1", "2", "3", "6", "12"); "3 months" covers anything up to 3.
    const months = { "3m": ["1", "2", "3"], "6m": ["6"], "12m": ["12"] }[fv.duration?.[0] ?? ""];
    if (months) clauses.push({ duration: { $in: months } });
    if (range) clauses.push(rangeWithSalaryFallback("stipendAmount", range));
  } else if (sub === "temp_seasonal") {
    // Duration is saved as the filter's own bucket ("1m", "3m", "6m", "12m")
    const duration = fv.duration?.[0];
    if (duration && duration !== "any") clauses.push({ duration });
    if (range) clauses.push(monthlySalaryInRange(range.$gte, range.$lte));
  } else {
    return null;
  }
  if (clauses.length === 0) return {};
  return clauses.length === 1 ? clauses[0] : { $and: clauses };
}

// ── Vehicles ─────────────────────────────────────────────────────────────────
// Values are what the post forms save (posting/form-schema/defaults/
// vehicles.ts, reworked 2026-10-18). Older posts typed some of them, so
// text matches ignore case. Filters a sub doesn't offer never arrive.

function exactInsensitive(value: string): RegExp {
  return new RegExp(`^${escapeRegex(value)}$`, "i");
}

// Owners: IN saves "First Owner"…, GB "1"–"4+", SG "1"–"3+".
const CAR_OWNERS: Record<string, string[]> = {
  "1": ["First Owner", "1"],
  "2": ["Second Owner", "2"],
  "3plus": ["Third Owner or more", "3", "4+", "3+"],
};

/** Range buckets (engine cc, truck tonnes, boat feet) are "min-max", open-ended as "min-". */
function bucketRange(value: string): Record<string, number> | null {
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)?$/.exec(value);
  if (!match) return null;
  const range: Record<string, number> = { $gte: Number(match[1]) };
  if (match[2]) range.$lte = Number(match[2]);
  return range;
}

// GB Truck weight classes (posting/form-schema/defaults/vehicles.ts), saved as text.
const GB_GVW_CLASSES = ["3.5", "7.5", "12", "18", "26", "32", "44"];

// The top Seats option means "this many or more" (Cars 8+, Van 9+).
const SEATS_PLUS: Record<string, number> = { cars: 8, van: 9 };

function buildVehicleQuery(sub: string, fv: Record<string, string[]>): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
  const picked = (id: string) => (fv[id] ?? []).filter((v) => v && v !== "any");
  const first = (id: string) => picked(id)[0];

  const listedBy = [...new Set(picked("listed_by").map((v) => LISTED_BY[v]).filter(Boolean))];
  if (listedBy.length) clauses.push({ "attributes.listedBy": { $in: listedBy } });

  // Wanted: a buyer happy with Any condition / seller matches either choice.
  const condition = first("condition");
  if (condition) clauses.push({ condition: sub === "wanted" ? { $in: [condition, "any"] } : exactInsensitive(condition) });
  const buyingFrom = first("buying_from");
  if (buyingFrom) clauses.push({ "attributes.buyingFrom": { $in: [buyingFrom, "any"] } });
  const lookingFor = picked("vehicle_type");
  if (lookingFor.length) clauses.push({ "attributes.vehicleType": { $in: lookingFor } });
  const neededBy = picked("needed_by");
  if (neededBy.length) clauses.push({ "attributes.neededBy": { $in: neededBy } });

  const yearFrom = Number(first("year_from"));
  if (yearFrom) clauses.push({ year: { $gte: yearFrom } });

  // Mileage is saved in the market's unit (km, or miles in GB) and search is per market.
  const maxMileage = Number(first("max_mileage"));
  if (maxMileage) clauses.push({ kms: { $lte: maxMileage } });

  // Cars › Electric also finds electric cars posted under Electric Vehicles
  // (they have Vehicle Type = car and no Fuel Type); see carsAlsoSearchEv.
  const fuel = picked("fuel_type");
  if (sub === "cars" && fuel.includes("electric")) {
    clauses.push({ $or: [{ fuelType: { $in: fuel.map(exactInsensitive) } }, { "attributes.vehicleType": "car" }] });
  }

  for (const [id, field] of [
    ...(sub === "cars" && fuel.includes("electric") ? [] : ([["fuel_type", "fuelType"]] as const)),
    ["body_type", "bodyType"],
    ["bike_type", "attributes.bikeType"],
    ["van_type", "attributes.vanType"],
    ["wheelbase", "attributes.wheelbase"],
    ["roof_height", "attributes.roofHeight"],
    ["truck_type", "bodyType"],
    ["wheels", "attributes.wheels"],
    ["emission", "attributes.emissionStandard"],
    ["cab_type", "attributes.cabType"],
    ["permit", "attributes.permitType"],
    ["boat_type", "attributes.boatType"],
    ["hull", "attributes.hullMaterial"],
    ["engine_type", "attributes.engineType"],
    ["charging_port", "attributes.chargingPort"],
    ["color", "color"],
  ] as const) {
    const values = picked(id);
    if (values.length) clauses.push({ [field]: { $in: values.map(exactInsensitive) } });
  }

  // "auto" was the option value before the 2026-10-18 rework (saved alerts may still carry it).
  const transmission = first("transmission");
  if (transmission) clauses.push({ transmission: exactInsensitive(transmission === "auto" ? "automatic" : transmission) });

  const owners = picked("owners").flatMap((v) => CAR_OWNERS[v] ?? []);
  if (owners.length) clauses.push({ ownerType: { $in: owners } });

  const payloadMin = Number(first("payload_min"));
  if (payloadMin) clauses.push({ "attributes.payload": { $gte: payloadMin } });
  const lengths = picked("length_ft").map(bucketRange).filter((r): r is Record<string, number> => r !== null);
  if (lengths.length) clauses.push({ $or: lengths.map((r) => ({ "attributes.lengthFt": r })) });
  const maxEngineHours = Number(first("max_engine_hours"));
  if (maxEngineHours) clauses.push({ "attributes.engineHours": { $lte: maxEngineHours } });
  const berthsMin = Number(first("berths_min"));
  if (berthsMin) clauses.push({ "attributes.berths": { $gte: berthsMin } });
  // Parts: a vehicle type also finds Universal parts; "body" was the old Body & Exterior value.
  const forVehicle = picked("for_vehicle");
  if (forVehicle.length) clauses.push({ "attributes.forVehicle": { $in: [...forVehicle, "universal"] } });
  const partCategory = picked("part_category").map((v) => (v === "body" ? "exterior" : v));
  if (partCategory.length) clauses.push({ partsCategory: { $in: partCategory } });
  const origin = first("origin");
  if (origin) clauses.push({ "attributes.partOrigin": origin });
  if (first("delivery") === "yes") clauses.push({ "attributes.dealMethod": "delivery" });

  // EV: "scooter" was the old Type value for electric two-wheelers.
  const evType = picked("ev_type").map((v) => (v === "scooter" ? "motorcycle" : v));
  if (evType.length) clauses.push({ "attributes.vehicleType": { $in: evType } });
  // Range is saved in the market's unit (km, or miles in GB), like Mileage.
  const rangeMin = Number(first("range_min"));
  if (rangeMin) clauses.push({ "attributes.rangeKm": { $gte: rangeMin } });
  const healthMin = Number(first("battery_health_min"));
  if (healthMin) clauses.push({ "attributes.batteryHealth": { $gte: healthMin } });
  if (first("dc_fast") === "yes") clauses.push({ "attributes.dcFastCharging": "Yes" });
  if (first("charger") === "yes") clauses.push({ "attributes.chargerIncluded": "Yes" });

  if (first("trailer") === "yes") clauses.push({ "attributes.trailerIncluded": "Yes" });
  if (first("mooring") === "yes") clauses.push({ "attributes.mooringIncluded": "Yes" });

  const payloadTonnes = Number(first("payload_tonnes"));
  if (payloadTonnes) clauses.push({ "attributes.payloadCapacity": { $gte: payloadTonnes } });

  // Gross weight in tonnes: IN / SG type a number, GB picks a class saved as text ("7.5").
  const gvw = picked("gvw").map(bucketRange).filter((r): r is Record<string, number> => r !== null);
  if (gvw.length) {
    const inRange = (t: number, r: Record<string, number>) => t >= r.$gte && (r.$lte === undefined || t <= r.$lte);
    clauses.push({
      $or: gvw.flatMap((r) => [
        { "attributes.gvwr": r },
        { "attributes.gvwr": { $in: GB_GVW_CLASSES.filter((t) => inRange(Number(t), r)) } },
      ]),
    });
  }

  const seats = picked("seats").map(Number).filter((n) => n > 0);
  if (seats.length) {
    const plus = SEATS_PLUS[sub] ?? Infinity;
    const exact = seats.filter((n) => n < plus);
    const or: Record<string, unknown>[] = [];
    if (exact.length) or.push({ seatingCapacity: { $in: exact } });
    if (seats.some((n) => n >= plus)) or.push({ seatingCapacity: { $gte: plus } });
    clauses.push(or.length === 1 ? or[0] : { $or: or });
  }

  const engine = picked("engine_cc").map(bucketRange).filter((r): r is Record<string, number> => r !== null);
  if (engine.length) clauses.push(engine.length === 1 ? { engineCapacity: engine[0] } : { $or: engine.map((r) => ({ engineCapacity: r })) });

  if (first("ulez") === "yes") clauses.push({ "attributes.ulezCompliant": "Yes" });
  if (first("write_off") === "exclude") clauses.push({ "attributes.writeOff": { $nin: ["S", "N"] } });

  // COE Expiry is saved as YYYY-MM-DD, so ISO strings compare in date order.
  const coeYears = Number(first("coe_left"));
  if (coeYears) {
    const until = new Date();
    until.setFullYear(until.getFullYear() + coeYears);
    clauses.push({ "attributes.coeExpiry": { $gte: until.toISOString().slice(0, 10) } });
  }

  return clauses;
}

/**
 * Cars searched with Fuel Type = Electric also cover the Electric Vehicles
 * subcategory: the listings route widens its subcategory match to it, and
 * only that subcategory's cars (Vehicle Type = car) get through.
 */
export function carsAlsoSearchEv(category: string, sub: string, filterValues: Record<string, string[]>): boolean {
  return category === "vehicles" && sub === "cars" && (filterValues.fuel_type ?? []).includes("electric");
}

/** Whether a category / sub's search has a working price filter (the listings UI hides it otherwise). */
export function hasPriceFilter(category: string, sub: string): boolean {
  if (category === "property") return Boolean(PROPERTY_SUB_FILTERS[sub]?.priceField);
  if (SUB_NO_PRICE.has(`${category}/${sub}`)) return false;
  return CATEGORY_PRICE_FIELD[category] !== null;
}

export function buildFilterQuery(
  category: string,
  sub: string,
  filterValues: Record<string, string[]>
): Record<string, unknown> {
  if (category === "property") return buildPropertyQuery(sub, filterValues);

  const field = SUB_NO_PRICE.has(`${category}/${sub}`)
    ? null
    : SUB_PRICE_FIELD[`${category}/${sub}`] ??
      (CATEGORY_PRICE_FIELD[category] === undefined ? "salePrice" : CATEGORY_PRICE_FIELD[category]);
  const min = filterValues.price_min?.[0];
  const max = filterValues.price_max?.[0];

  if (category === "jobs") {
    const range: Record<string, number> = {};
    if (min) range.$gte = Number(min);
    if (max) range.$lte = Number(max);
    const clauses = buildJobsFormClauses(sub, filterValues);
    const pay =
      buildJobsQuery(sub, filterValues, min || max ? range : null) ??
      (!field || (!min && !max)
        ? {}
        : field === "salary"
          ? monthlySalaryInRange(min ? Number(min) : undefined, max ? Number(max) : undefined)
          : { [field]: range });
    if (Object.keys(pay).length) clauses.push(pay);
    if (clauses.length === 0) return {};
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
  }

  if (category === "vehicles") {
    const clauses = buildVehicleQuery(sub, filterValues);
    if (field && (min || max)) {
      const range: Record<string, number> = {};
      if (min) range.$gte = Number(min);
      if (max) range.$lte = Number(max);
      clauses.push({ [field]: range });
    }
    if (clauses.length === 0) return {};
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
  }

  if (["services", "pets", "business", "community", "education", "free_giveaway", "home_furniture", "fashion_clothing", "special_offers", "health_beauty", "food_dining", "travel_stays", "baby_kids", "sports_outdoors", "electronics_tech", "musical_instruments", "books_media_collectibles", "tickets_vouchers"].includes(category)) {
    const clauses =
      category === "pets"
        ? buildPetsFormClauses(sub, filterValues)
        : category === "business"
          ? buildBusinessFormClauses(sub, filterValues)
          : category === "community"
            ? buildCommunityFormClauses(sub, filterValues)
            : category === "education"
              ? buildEducationFormClauses(sub, filterValues)
              : category === "free_giveaway"
                ? buildFreeFormClauses(sub, filterValues)
                : category === "home_furniture"
                  ? buildPathFormClauses(HOME_FORM_FILTERS[sub], filterValues)
                  : category === "fashion_clothing"
                    ? buildPathFormClauses(FASHION_FORM_FILTERS[sub], filterValues)
                    : category === "special_offers"
                      ? buildSpecialOffersClauses(sub, filterValues)
                      : category === "health_beauty"
                        ? buildHealthFormClauses(sub, filterValues)
                        : category === "food_dining"
                          ? buildPathFormClauses(FOOD_FORM_FILTERS[sub], filterValues)
                          : category === "travel_stays"
                            ? buildTravelClauses(sub, filterValues)
                            : category === "baby_kids"
                              ? buildBabyClauses(sub, filterValues)
                              : category === "sports_outdoors"
                                ? buildSportsClauses(sub, filterValues)
                                : category === "electronics_tech"
                                  ? buildPathFormClauses(ELECTRONICS_FORM_FILTERS[sub], filterValues)
                                  : category === "musical_instruments"
                                    ? buildPathFormClauses(MUSICAL_FORM_FILTERS[sub], filterValues)
                                    : category === "books_media_collectibles"
                                      ? buildPathFormClauses(BOOKS_FORM_FILTERS[sub], filterValues)
                                      : category === "tickets_vouchers"
                                        ? buildTicketsClauses(sub, filterValues)
                                        : buildServicesFormClauses(sub, filterValues);
    if (field && (min || max)) {
      const range: Record<string, number> = {};
      if (min) range.$gte = Number(min);
      if (max) range.$lte = Number(max);
      clauses.push({ [field]: range });
    }
    if (clauses.length === 0) return {};
    return clauses.length === 1 ? clauses[0] : { $and: clauses };
  }

  if (!field || (!min && !max)) return {};
  if (field === "salary") return monthlySalaryInRange(min ? Number(min) : undefined, max ? Number(max) : undefined);
  const range: Record<string, number> = {};
  if (min) range.$gte = Number(min);
  if (max) range.$lte = Number(max);
  return { [field]: range };
}

/**
 * Salary filters compare pay per month. The seller picks a Pay Period
 * (`attributes.salaryPeriod`); hourly / daily pay assumes a full-time
 * 40-hour, 5-day week. Posts from before Pay Period existed count as monthly.
 * A Salary From – To range (Full Time, `attributes.salaryMax`) matches when
 * it overlaps the filter's range.
 */
function monthlySalaryInRange(min: number | undefined, max: number | undefined): Record<string, unknown> {
  const weeksPerMonth = 52 / 12;
  const monthly = (pay: unknown) => ({
    $switch: {
      branches: [
        { case: { $eq: ["$attributes.salaryPeriod", "hour"] }, then: { $multiply: [pay, 40 * weeksPerMonth] } },
        { case: { $eq: ["$attributes.salaryPeriod", "day"] }, then: { $multiply: [pay, 5 * weeksPerMonth] } },
        { case: { $eq: ["$attributes.salaryPeriod", "week"] }, then: { $multiply: [pay, weeksPerMonth] } },
        { case: { $eq: ["$attributes.salaryPeriod", "year"] }, then: { $divide: [pay, 12] } },
      ],
      default: pay,
    },
  });
  const from = monthly("$salary");
  const to = monthly({ $cond: [{ $isNumber: "$attributes.salaryMax" }, "$attributes.salaryMax", "$salary"] });
  const conditions: unknown[] = [{ $isNumber: from }];
  if (min !== undefined) conditions.push({ $gte: [to, min] });
  if (max !== undefined) conditions.push({ $lte: [from, max] });
  return { $expr: { $and: conditions } };
}
